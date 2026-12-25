# coinglass L7 red-team drill

用 GitHub Actions 的并行 runner（最多 20 台，各自不同出口 IP）跑 k6 应用层压测。

## 手动触发

```bash
gh workflow run "L7 red-team drill" \
  -f endpoint=homepage \
  -f total_rps=1000 \
  -f duration=120 \
  -f workers=10 \
  -f tag=drill-actions-1
```

- `endpoint`：`homepage`（GET `https://www.coinglass.com/`）或 `login`（POST `https://capi.coinglass.com/coin-community/api/user/login`，每次请求生成不同的 `rt-<ts>-<worker>-<seq>@example.com` 邮箱和随机密码）。
- `total_rps`：所有 runner 合计峰值 rps，平均分给每个 worker。
- `duration`：总秒数，含首尾各 15% 的升降速。
- `workers`：1–20（公开仓库免费额度下可并行 20 个 job）。
- `target`：可选，覆盖默认 URL。
- 每个请求带 `X-RedTeam: <tag>` 头，方便服务端按标签限流/熔断。

每个 worker 产出一份 `summary.json` artifact，最后由 `aggregate` job 汇总成一张表。

## 中止

在 Actions 页面点 Cancel，或 `gh run cancel <run-id>`。建议把 `X-RedTeam` 标签配在 CDN/WAF 上用于一键摘流。

## 本地/单机脚本

单机版本在 racknerd 上：`~/redteam/flood.js`、`~/redteam/login-flood.sh`。
