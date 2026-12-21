# Indo Voice Service（Google Cloud Run 语音后端）

印尼语学习网站的语音合成后端。同步 MP3 合成（前端分句 + 预取），不做流式。

## 接口

| 接口 | 鉴权 | 说明 |
|---|---|---|
| `GET /healthz`（run.app 域名下用 `GET /health`） | 无 | 健康检查，不消耗额度。注：Google Frontend 会拦截 run.app 域名上精确的 `/healthz` 路径返回其自有 404，故提供等价别名 `/health`；绑自定义域名后 `/healthz` 本身可用 |
| `POST /auth` `{password}` | 无 | 校验访问密码，返回 `{token, expires_at}`（永久有效，撤销/换密码才失效） |
| `POST /tts` `{text, voice, rate}` | Bearer token | 返回 `audio/mpeg`；响应头 `X-Voice-Actual` / `X-Model-Actual` / `X-Quota-Switched` / `X-Chars-Charged` 及两模型已用/剩余安全额度 |
| `GET /quota` | Bearer token | 当月（America/Los_Angeles）两模型 used / 官方免费 / 安全上限 / 剩余 / 比例 / 基线说明及后端支持的音色列表（voices） |

- 音色白名单：`id-ID-Chirp3-HD-Aoede/Kore/Zephyr/Puck`、`id-ID-Wavenet-A/D/C`、`auto`（默认 Chirp Aoede）
- 语速白名单：0.7 / 0.8 / 0.9 / 1.0 / 1.1 / 1.2；文本上限 1500 字符
- 错误统一 `{error:{code,message}}`，message 为中文

## 额度保护

- 官方免费额度：Chirp 3 HD 1,000,000 字符/月；WaveNet+Standard 共享 4,000,000/月（太平洋时间月初重置，按输入字符含空格标点计费）
- 安全上限：Chirp 900,000 / WaveNet 3,600,000。合成前在 Firestore 事务中原子预留字符数；某模型达上限自动切另一模型（Chirp→WaveNet A，WaveNet→Chirp Aoede）并在响应头标明；两者都满返回 429 `quota_exhausted`
- Firestore 不可用时拒绝新合成（503），绝不放行；合成失败已预留额度保守保留不退（防重试双花）
- 计数器上线当月含初始化基线估算（见 `/quota` 的 `baseline_note`）：上线前已有约 251 次合成调用、Monitoring 无字符量指标，按 Chirp 20,000 / WaveNet 5,000 保守估算计入，非精确值

## 安全

- 不用 Firebase Auth。独立访问密码：本地 scrypt 哈希存 Secret Manager（`indo-voice-access-password-hash`），明文不落盘/日志/Git
- 会话 token：HMAC-SHA256 签名（密钥在 Secret Manager `indo-voice-session-signing-key`），含 exp/iat/jti/撤销版本，永久有效（exp 仅作元数据，服务端不按时间过期；撤销版本提升或换密码才失效）
- 登录失败：单 IP 5 次失败锁 15 分钟；全局 1 小时内失败 ≥100 次时全体加 2 秒延迟且单 IP 阈值降为 3 次（不做全局硬锁，防 DoS 锁死本人）
- 限流：每 IP / 每 token 60 次/分钟（/tts），并发合成上限 4；CORS 仅允许 `https://wenbubai2008-max.github.io` 与本地 8000 预览
- 服务账号 `voice-tts-runner` 最小权限：Firestore 读写 + 指定两个 secret 的读取

## 设置 / 轮换访问密码（一条命令）

在自己的 Mac 终端运行（隐藏输入两次，≥8 位）：

```bash
~/.local/bin/python3.12 ~/Projects/indonesian-learning-tts/voice-service/scripts/set-access-password.py
```

脚本自动：本地 scrypt 哈希 → 写 Secret Manager 新版本 → 提升 Firestore 撤销版本（旧 token 立即失效）→ 触发 Cloud Run 新 revision 使新密码即刻生效。

只撤销所有会话不改密码：

```bash
~/.local/bin/python3.12 ~/Projects/indonesian-learning-tts/voice-service/scripts/revoke-sessions.py
```

## 部署

```bash
cd ~/Projects/indonesian-learning-tts/voice-service
gcloud run deploy indo-voice --source . --region asia-southeast2 \
  --project delta-env-518407-t0 \
  --service-account voice-tts-runner@delta-env-518407-t0.iam.gserviceaccount.com \
  --min-instances 0 --max-instances 1 --min 0 --max 1 --cpu 1 --memory 512Mi \
  --timeout 60 --concurrency 10 --allow-unauthenticated \
  --set-secrets ACCESS_PASSWORD_HASH=indo-voice-access-password-hash:latest,SESSION_SIGNING_KEY=indo-voice-session-signing-key:latest \
  --set-env-vars GOOGLE_CLOUD_PROJECT=delta-env-518407-t0,BASELINE_PERIOD=2026-12,BASELINE_CHIRP=20000,BASELINE_WAVENET=5000
```

（区域以双区域延迟实测结果为准，见交付报告。）

## 成本提示

min-instances=0、max-instances=1（修订级），且服务级 --min 0 --max 1（控制台显示的实例上限，缺省 20，部署必须显式设置）；空闲不计费，冷启动约数秒。TTS 在免费额度内为 0，安全上限保证不越过免费池。另有结算预算告警（IDR 10,000，50/90/100% 阈值）兜底，但预算只告警不自动停服，真正的硬闸是本服务的额度预留。
