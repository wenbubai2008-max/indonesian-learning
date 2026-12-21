#!/usr/bin/env python3
"""Set/rotate the voice service access password. Run on your own Mac:

    python3 voice-service/scripts/set-access-password.py

Prompts twice with hidden input (>=10 chars), hashes locally with scrypt,
writes ONLY the hash to Secret Manager, bumps the session revoke version in
Firestore (old tokens die immediately), and forces a new Cloud Run revision
so the new secret version is picked up. The plaintext password is never
written to disk, logs, or git.
"""
import argparse
import base64
import getpass
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.request

PROJECT = "delta-env-518407-t0"
SECRET = "indo-voice-access-password-hash"
SERVICE = "indo-voice"


def gcloud(*args, input_bytes=None, check=True):
    env = dict(os.environ)
    env["PATH"] = os.path.expanduser("~/google-cloud-sdk/bin") + ":" + \
        os.path.expanduser("~/.local/bin") + ":" + env.get("PATH", "")
    env.setdefault("CLOUDSDK_PYTHON", os.path.expanduser("~/.local/bin/python3.12"))
    result = subprocess.run(["gcloud", *args], input=input_bytes,
                            capture_output=True, env=env)
    if check and result.returncode != 0:
        sys.exit(f"gcloud {' '.join(args[:3])}... 失败:\n{result.stderr.decode(errors='replace')}")
    return result


def scrypt_hash(password: str) -> str:
    salt = os.urandom(16)
    n, r, p = 16384, 8, 1
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=32)
    return "scrypt${}${}${}${}${}".format(
        n, r, p,
        base64.b64encode(salt).decode(),
        base64.b64encode(derived).decode(),
    )


def firestore_bump_revoke_version(project: str) -> int:
    token = gcloud("auth", "print-access-token").stdout.decode().strip()
    base = (f"https://firestore.googleapis.com/v1/projects/{project}"
            f"/databases/(default)/documents/security/state")
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    current = 1
    try:
        req = urllib.request.Request(base, headers=headers)
        with urllib.request.urlopen(req) as resp:
            doc = json.load(resp)
        current = int(doc.get("fields", {}).get("revoke_version", {}).get("integerValue", 1))
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
    new_version = current + 1
    body = json.dumps({"fields": {
        "revoke_version": {"integerValue": str(new_version)},
    }}).encode()
    # updateMask limits the write to revoke_version, preserving other fields.
    req = urllib.request.Request(
        base + "?updateMask.fieldPaths=revoke_version",
        data=body, headers=headers, method="PATCH")
    with urllib.request.urlopen(req) as resp:
        resp.read()
    return new_version


def find_service_region(project: str):
    for region in ("asia-southeast2", "asia-southeast1"):
        result = gcloud("run", "services", "describe", SERVICE,
                        f"--project={project}", f"--region={region}",
                        "--format=value(metadata.name)", check=False)
        if result.returncode == 0 and result.stdout.decode().strip() == SERVICE:
            return region
    return None


def ensure_scrypt_python():
    """macOS system python3 may lack hashlib.scrypt; re-exec with the
    user's python3.12 (which has it) so plain `python3 script` still works."""
    if hasattr(hashlib, "scrypt"):
        return
    candidate = os.path.expanduser("~/.local/bin/python3.12")
    if os.path.exists(candidate) and os.path.abspath(sys.executable) != candidate:
        os.execv(candidate, [candidate] + sys.argv)
    sys.exit("当前 Python 缺少 hashlib.scrypt，请用 ~/.local/bin/python3.12 运行本脚本。")


def main():
    ensure_scrypt_python()
    parser = argparse.ArgumentParser(description="设置/轮换语音服务访问密码")
    parser.add_argument("--project", default=PROJECT)
    parser.add_argument("--from-env", metavar="VAR",
                        help="非交互模式：从环境变量读取密码（仅供自动化测试，日常请用交互输入）")
    parser.add_argument("--no-redeploy", action="store_true",
                        help="不触发新 Cloud Run revision")
    args = parser.parse_args()

    if args.from_env:
        password = os.environ.get(args.from_env, "")
        if len(password) < 10:
            sys.exit("环境变量中的密码长度不足 10 位。")
    else:
        password = getpass.getpass("请输入新的访问密码（至少 10 位，输入不显示）: ")
        if len(password) < 10:
            sys.exit("密码至少需要 10 位，已取消，未做任何修改。")
        again = getpass.getpass("请再次输入确认: ")
        if password != again:
            sys.exit("两次输入不一致，已取消，未做任何修改。")

    hashed = scrypt_hash(password)
    password = None  # drop plaintext reference ASAP

    exists = gcloud("secrets", "describe", SECRET, f"--project={args.project}",
                    check=False).returncode == 0
    if not exists:
        gcloud("secrets", "create", SECRET, f"--project={args.project}",
               "--replication-policy=automatic", "--quiet")
        print(f"已创建 secret {SECRET}")
    gcloud("secrets", "versions", "add", SECRET, f"--project={args.project}",
           "--data-file=-", input_bytes=hashed.encode())
    print("密码哈希已写入 Secret Manager（明文未落盘）。")

    new_version = firestore_bump_revoke_version(args.project)
    print(f"会话撤销版本已提升至 {new_version}，所有旧登录 token 立即失效。")

    if not args.no_redeploy:
        region = find_service_region(args.project)
        if region:
            gcloud("run", "services", "update", SERVICE,
                   f"--project={args.project}", f"--region={region}",
                   f"--update-env-vars=PASSWORD_ROTATED_AT={int(time.time())}",
                   "--quiet")
            print(f"已触发 {region} 新 revision，新密码即刻生效。")
        else:
            print("未找到已部署的 Cloud Run 服务，跳过 revision 触发；"
                  "首次部署时会自动读取最新 secret。")
    print("完成。下次登录请使用新密码。")


if __name__ == "__main__":
    main()
