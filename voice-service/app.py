"""Indonesian-learning voice backend (Google Cloud Run).

Auth: shared access password (scrypt hash in Secret Manager) -> HMAC session
token (permanent until revoked). Quota counters + security state in Firestore. TTS via
Google Cloud Text-to-Speech synchronous MP3 synthesis.

Never log passwords or tokens.
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Flask, Response, g, jsonify, request

PROJECT_ID = os.environ.get("GOOGLE_CLOUD_PROJECT") or os.environ.get("PROJECT_ID", "")
ACCESS_PASSWORD_HASH = os.environ.get("ACCESS_PASSWORD_HASH", "")
SESSION_SIGNING_KEY = os.environ.get("SESSION_SIGNING_KEY", "")

VOICES = {
    "id-ID-Chirp3-HD-Aoede": "chirp",
    "id-ID-Chirp3-HD-Kore": "chirp",
    "id-ID-Chirp3-HD-Zephyr": "chirp",
    "id-ID-Chirp3-HD-Puck": "chirp",
    "id-ID-Wavenet-A": "wavenet",
    "id-ID-Wavenet-D": "wavenet",
    "id-ID-Wavenet-C": "wavenet",
}
AUTO_VOICE = "id-ID-Chirp3-HD-Aoede"
CHIRP_FALLBACK_VOICE = "id-ID-Wavenet-A"      # chirp full -> wavenet A
WAVENET_FALLBACK_VOICE = "id-ID-Chirp3-HD-Aoede"  # wavenet full -> chirp Aoede
RATES = {0.7, 0.8, 0.9, 1.0, 1.1, 1.2}
MAX_TEXT_CHARS = 1500

OFFICIAL_FREE = {"chirp": 1_000_000, "wavenet": 4_000_000}
SAFETY_CAP = {"chirp": 900_000, "wavenet": 3_600_000}

# One-time baseline for the month the service first went live: TTS usage that
# happened before this counter existed (estimated; see README). Applied only
# when the counter document for BASELINE_PERIOD is first created.
BASELINE_PERIOD = os.environ.get("BASELINE_PERIOD", "")
BASELINE_CHIRP = int(os.environ.get("BASELINE_CHIRP", "0"))
BASELINE_WAVENET = int(os.environ.get("BASELINE_WAVENET", "0"))
BASELINE_NOTE = os.environ.get(
    "BASELINE_NOTE",
    "初始化基线为估算值：计数器上线前当月已有约251次合成调用，"
    "Monitoring无字符量指标，按保守估算计入（Chirp 20000 / WaveNet 5000），非精确值。",
)

ALLOWED_ORIGINS = {
    "https://wenbubai2008-max.github.io",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
}

TOKEN_TTL_SECONDS = 100 * 365 * 24 * 3600  # effectively permanent; revocation is via revoke_version
IP_FAIL_LIMIT = 5
IP_LOCK_SECONDS = 15 * 60
GLOBAL_FAIL_WINDOW = 3600
GLOBAL_FAIL_SOFT_LIMIT = 100  # beyond this: delay + stricter per-IP limit, no hard global lock

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024

_db = None
_db_lock = threading.Lock()
_tts_client = None
_tts_lock = threading.Lock()
_tts_semaphore = threading.BoundedSemaphore(4)

# In-memory rate limiter; sound because max-instances=1 and one gunicorn worker.
_rate_lock = threading.Lock()
_rate_buckets = {}


def get_db():
    global _db
    if _db is None:
        with _db_lock:
            if _db is None:
                from google.cloud import firestore
                _db = firestore.Client(project=PROJECT_ID or None)
    return _db


def get_tts_client():
    global _tts_client
    if _tts_client is None:
        with _tts_lock:
            if _tts_client is None:
                from google.cloud import texttospeech
                _tts_client = texttospeech.TextToSpeechClient()
    return _tts_client


# ---------------------------------------------------------------- errors
def err(code, message, status, **extra):
    body = {"error": {"code": code, "message": message}}
    body["error"].update(extra)
    return jsonify(body), status


@app.errorhandler(400)
def _bad_request(e):
    return err("bad_request", "请求格式不正确。", 400)


@app.errorhandler(404)
def _not_found(e):
    return err("not_found", "接口不存在。", 404)


@app.errorhandler(405)
def _method(e):
    return err("method_not_allowed", "请求方法不允许。", 405)


@app.errorhandler(413)
def _too_large(e):
    return err("payload_too_large", "请求体过大。", 413)


@app.errorhandler(500)
def _server(e):
    return err("internal_error", "服务器内部错误。", 500)


# ---------------------------------------------------------------- CORS / headers
@app.before_request
def _cors_preflight():
    if request.method == "OPTIONS":
        origin = request.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            resp = Response(status=204)
            resp.headers["Access-Control-Allow-Origin"] = origin
            resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            resp.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
            resp.headers["Access-Control-Max-Age"] = "3600"
            resp.headers["Vary"] = "Origin"
            return resp
        return err("cors_forbidden", "该来源不允许访问。", 403)
    return None


@app.after_request
def _headers(resp):
    origin = request.headers.get("Origin", "")
    if origin in ALLOWED_ORIGINS:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Expose-Headers"] = (
            "X-Voice-Actual, X-Model-Actual, X-Quota-Switched, X-Chars-Charged, "
            "X-Quota-Chirp-Used, X-Quota-Chirp-Remaining-Safety, "
            "X-Quota-Wavenet-Used, X-Quota-Wavenet-Remaining-Safety"
        )
        resp.headers["Vary"] = "Origin"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Cache-Control"] = "no-store"
    return resp


# ---------------------------------------------------------------- helpers
def client_ip():
    # Cloud Run puts the real client first in X-Forwarded-For.
    xff = request.headers.get("X-Forwarded-For", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.remote_addr or "unknown"


def rate_limited(key, limit_per_minute):
    now = time.time()
    with _rate_lock:
        bucket = [t for t in _rate_buckets.get(key, []) if now - t < 60]
        if len(bucket) >= limit_per_minute:
            _rate_buckets[key] = bucket
            return True
        bucket.append(now)
        _rate_buckets[key] = bucket
        if len(_rate_buckets) > 5000:  # bound memory
            for k in [k for k, v in _rate_buckets.items() if not v or now - v[-1] >= 60]:
                del _rate_buckets[k]
        return False


def verify_password(password):
    """ACCESS_PASSWORD_HASH format: scrypt$n$r$p$salt_b64$hash_b64"""
    try:
        scheme, n, r, p, salt_b64, hash_b64 = ACCESS_PASSWORD_HASH.strip().split("$")
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(hash_b64)
        derived = hashlib.scrypt(
            password.encode("utf-8"), salt=salt,
            n=int(n), r=int(r), p=int(p), dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def issue_token(revoke_version):
    now = int(time.time())
    payload = {
        "sub": "voice-access",
        "iat": now,
        "exp": now + TOKEN_TTL_SECONDS,
        "jti": secrets.token_hex(16),
        "rev": revoke_version,
    }
    body = _b64url(json.dumps(payload, separators=(",", ":")).encode())
    sig = hmac.new(SESSION_SIGNING_KEY.encode(), body.encode(), hashlib.sha256).digest()
    return f"{body}.{_b64url(sig)}", payload["exp"]


def parse_token(token):
    try:
        body, sig = token.split(".", 1)
        expected = hmac.new(SESSION_SIGNING_KEY.encode(), body.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(_b64url_decode(sig), expected):
            return None
        payload = json.loads(_b64url_decode(body))
        # Sessions do not expire by time (owner decision): a token stays
        # valid until sessions are revoked or the password is rotated,
        # both of which bump revoke_version. exp is kept only as metadata,
        # so tokens issued under the old 30-day TTL also remain valid.
        return payload
    except Exception:
        return None


def security_state_ref(db):
    return db.collection("security").document("state")


def get_revoke_version(db):
    snap = security_state_ref(db).get()
    if snap.exists:
        return int((snap.to_dict() or {}).get("revoke_version", 1))
    return 1


def require_auth():
    """Returns (payload, error_response)."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None, err("unauthorized", "未登录或登录已失效，请重新输入访问密码。", 401)
    payload = parse_token(auth[7:].strip())
    if payload is None:
        return None, err("unauthorized", "未登录或登录已失效，请重新输入访问密码。", 401)
    try:
        current_rev = get_revoke_version(get_db())
    except Exception:
        return None, err("storage_unavailable", "服务暂时不可用，请稍后重试。", 503)
    if payload.get("rev") != current_rev:
        return None, err("unauthorized", "登录已被撤销，请重新输入访问密码。", 401)
    return payload, None


def current_period():
    return datetime.now(ZoneInfo("America/Los_Angeles")).strftime("%Y-%m")


def quota_doc_ref(db, period):
    return db.collection("quota").document(period)


def initial_quota(period):
    if period == BASELINE_PERIOD:
        chirp, wavenet, note = BASELINE_CHIRP, BASELINE_WAVENET, BASELINE_NOTE
    else:
        chirp, wavenet, note = 0, 0, ""
    return {
        "period": period,
        "chirp_used": chirp,
        "wavenet_used": wavenet,
        "chirp_baseline": chirp,
        "wavenet_baseline": wavenet,
        "baseline_note": note,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def quota_view(period, data):
    out = {"period": period, "voices": list(VOICES)}
    for model in ("chirp", "wavenet"):
        used = int(data.get(f"{model}_used", 0))
        out[model] = {
            "used": used,
            "official_free": OFFICIAL_FREE[model],
            "remaining_official_free": max(0, OFFICIAL_FREE[model] - used),
            "safety_cap": SAFETY_CAP[model],
            "remaining_safety": max(0, SAFETY_CAP[model] - used),
            "used_ratio": round(used / OFFICIAL_FREE[model], 6),
            "baseline": int(data.get(f"{model}_baseline", 0)),
        }
    out["auto_switch"] = {
        "chirp_safety_cap": SAFETY_CAP["chirp"],
        "chirp_fallback_voice": CHIRP_FALLBACK_VOICE,
        "wavenet_safety_cap": SAFETY_CAP["wavenet"],
        "wavenet_fallback_voice": WAVENET_FALLBACK_VOICE,
        "chirp_available": out["chirp"]["remaining_safety"] > 0,
        "wavenet_available": out["wavenet"]["remaining_safety"] > 0,
    }
    out["checked_at"] = datetime.now(timezone.utc).isoformat()
    out["baseline_note"] = data.get("baseline_note", "")
    return out


# ---------------------------------------------------------------- routes
@app.get("/healthz")
@app.get("/health")  # run.app's Google Frontend intercepts exact /healthz; /health is the usable alias there
def healthz():
    return jsonify({"status": "ok"})


@app.post("/auth")
def auth():
    ip = client_ip()
    if rate_limited(f"auth:{ip}", 20):
        return err("rate_limited", "请求过于频繁，请稍后再试。", 429)
    data = request.get_json(silent=True) or {}
    password = data.get("password")
    if not isinstance(password, str) or not password:
        return err("invalid_request", "请输入访问密码。", 400)
    if not ACCESS_PASSWORD_HASH or not SESSION_SIGNING_KEY:
        return err("not_configured", "服务尚未完成配置。", 503)

    db = get_db()
    ip_key = hashlib.sha256(ip.encode()).hexdigest()
    ip_ref = db.collection("auth_attempts").document(ip_key)
    state_ref = security_state_ref(db)
    now = time.time()

    try:
        ip_snap = ip_ref.get()
        state_snap = state_ref.get()
    except Exception:
        return err("storage_unavailable", "服务暂时不可用，请稍后重试。", 503)
    ip_data = ip_snap.to_dict() if ip_snap.exists else {}
    state = state_snap.to_dict() if state_snap.exists else {}
    revoke_version = int(state.get("revoke_version", 1))

    lock_until = float(ip_data.get("lock_until", 0))
    if lock_until > now:
        return err(
            "locked", "密码错误次数过多，已暂时锁定，请稍后再试。", 429,
            retry_after_seconds=int(lock_until - now) + 1,
        )

    # Global soft protection: many failures overall -> slow everyone down and
    # tighten the per-IP limit, but never hard-lock the legitimate user out.
    global_window_start = float(state.get("global_window_start", 0))
    global_fails = int(state.get("global_fail_count", 0))
    if now - global_window_start >= GLOBAL_FAIL_WINDOW:
        global_window_start, global_fails = now, 0
    under_global_pressure = global_fails >= GLOBAL_FAIL_SOFT_LIMIT
    if under_global_pressure:
        time.sleep(2)
    ip_limit = 3 if under_global_pressure else IP_FAIL_LIMIT

    if verify_password(password):
        try:
            ip_ref.set({"fail_count": 0, "lock_until": 0, "updated_at": now})
            if not state_snap.exists:
                state_ref.set({"revoke_version": revoke_version,
                               "global_fail_count": global_fails,
                               "global_window_start": global_window_start})
        except Exception:
            pass  # login itself succeeded; counter reset is best-effort
        token, exp = issue_token(revoke_version)
        return jsonify({
            "token": token,
            "expires_at": datetime.fromtimestamp(exp, timezone.utc).isoformat(),
        })

    # Failure: record per-IP and global counters.
    fail_count = int(ip_data.get("fail_count", 0)) + 1
    new_lock_until = 0
    if fail_count >= ip_limit:
        new_lock_until = now + IP_LOCK_SECONDS
        fail_count = 0
    try:
        ip_ref.set({"fail_count": fail_count, "lock_until": new_lock_until, "updated_at": now})
        state_ref.set({
            "revoke_version": revoke_version,
            "global_fail_count": global_fails + 1,
            "global_window_start": global_window_start,
        }, merge=True)
    except Exception:
        return err("storage_unavailable", "服务暂时不可用，请稍后重试。", 503)
    if new_lock_until:
        return err(
            "locked", "密码错误次数过多，已暂时锁定 15 分钟。", 429,
            retry_after_seconds=IP_LOCK_SECONDS,
        )
    time.sleep(0.5)  # blunt online guessing
    return err("invalid_password", "访问密码不正确。", 401)


@app.get("/quota")
def quota():
    payload, error = require_auth()
    if error:
        return error
    if rate_limited(f"quota:{payload['jti']}", 60):
        return err("rate_limited", "请求过于频繁，请稍后再试。", 429)
    period = current_period()
    db = get_db()
    try:
        snap = quota_doc_ref(db, period).get()
        if snap.exists:
            data = snap.to_dict()
        else:
            data = initial_quota(period)
            # GET is read-only. Only reserve_quota may initialize inside its transaction.
    except Exception:
        return err("storage_unavailable", "额度服务暂时不可用，请稍后重试。", 503)
    return jsonify(quota_view(period, data))


class QuotaExhausted(Exception):
    pass


def reserve_quota(db, period, requested_voice, chars):
    """Atomically reserve chars; returns (actual_voice, actual_model, switched, data)."""
    from google.cloud import firestore

    ref = quota_doc_ref(db, period)
    requested_model = VOICES[requested_voice]

    @firestore.transactional
    def _txn(transaction):
        snap = ref.get(transaction=transaction)
        data = snap.to_dict() if snap.exists else initial_quota(period)
        used = {m: int(data.get(f"{m}_used", 0)) for m in ("chirp", "wavenet")}
        if used[requested_model] + chars <= SAFETY_CAP[requested_model]:
            actual_voice, actual_model, switched = requested_voice, requested_model, False
        else:
            other = "wavenet" if requested_model == "chirp" else "chirp"
            if used[other] + chars > SAFETY_CAP[other]:
                raise QuotaExhausted()
            actual_model, switched = other, True
            actual_voice = CHIRP_FALLBACK_VOICE if other == "wavenet" else WAVENET_FALLBACK_VOICE
        data[f"{actual_model}_used"] = used[actual_model] + chars
        data["updated_at"] = datetime.now(timezone.utc).isoformat()
        transaction.set(ref, data)
        return actual_voice, actual_model, switched, data

    return _txn(db.transaction())


@app.post("/tts")
def tts():
    payload, error = require_auth()
    if error:
        return error
    ip = client_ip()
    if rate_limited(f"tts-ip:{ip}", 60) or rate_limited(f"tts-token:{payload['jti']}", 60):
        return err("rate_limited", "请求过于频繁，请稍后再试。", 429)

    data = request.get_json(silent=True) or {}
    text = data.get("text")
    voice = data.get("voice", "auto")
    rate = data.get("rate", 1.0)
    # Validate everything before reserving quota.
    if not isinstance(text, str) or not text.strip():
        return err("invalid_request", "文本不能为空。", 400)
    if len(text) > MAX_TEXT_CHARS:
        return err("text_too_long", f"文本过长，单次最多 {MAX_TEXT_CHARS} 个字符，请分句后重试。", 400)
    if voice == "auto":
        requested_voice = AUTO_VOICE
    elif voice in VOICES:
        requested_voice = voice
    else:
        return err("invalid_voice", "音色不在允许列表内。", 400)
    if not isinstance(rate, (int, float)) or isinstance(rate, bool) or float(rate) not in RATES:
        return err("invalid_rate", "语速只允许 0.7 / 0.8 / 0.9 / 1.0 / 1.1 / 1.2。", 400)
    rate = float(rate)

    if not _tts_semaphore.acquire(blocking=False):
        return err("busy", "当前合成请求较多，请稍后再试。", 429)
    try:
        period = current_period()
        chars = len(text)
        try:
            actual_voice, actual_model, switched, qdata = reserve_quota(
                get_db(), period, requested_voice, chars)
        except QuotaExhausted:
            return err("quota_exhausted", "本月免费语音额度已用完（已达安全上限），下月自动恢复。", 429)
        except Exception:
            return err("storage_unavailable", "额度服务暂时不可用，已拒绝合成以防超额，请稍后重试。", 503)

        # Quota is reserved from here on; on synthesis failure it is kept
        # (conservative: prevents double-spend on client retries).
        try:
            from google.cloud import texttospeech
            client = get_tts_client()
            response = client.synthesize_speech(
                input=texttospeech.SynthesisInput(text=text),
                voice=texttospeech.VoiceSelectionParams(
                    language_code="id-ID", name=actual_voice),
                audio_config=texttospeech.AudioConfig(
                    audio_encoding=texttospeech.AudioEncoding.MP3,
                    speaking_rate=rate),
            )
            audio = response.audio_content
            if not audio:
                raise RuntimeError("empty audio")
        except Exception:
            return err("synthesis_failed", "语音合成失败，请稍后重试。", 502)

        resp = Response(audio, mimetype="audio/mpeg")
        resp.headers["X-Voice-Actual"] = actual_voice
        resp.headers["X-Model-Actual"] = actual_model
        resp.headers["X-Quota-Switched"] = "true" if switched else "false"
        resp.headers["X-Chars-Charged"] = str(chars)
        for model in ("chirp", "wavenet"):
            used = int(qdata.get(f"{model}_used", 0))
            resp.headers[f"X-Quota-{model.capitalize()}-Used"] = str(used)
            resp.headers[f"X-Quota-{model.capitalize()}-Remaining-Safety"] = str(
                max(0, SAFETY_CAP[model] - used))
        return resp
    finally:
        _tts_semaphore.release()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
