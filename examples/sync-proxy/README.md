# Sync proxy templates

Official 美团 / 抖音来客 / 小红书 Open Platform APIs require server-side signing and block browser CORS. Run one of these templates, then paste the public URL into the dashboard **自动链接 / API 接口同步** cards.

## Node.js

```bash
cd examples/sync-proxy
MEITUAN_APP_SECRET=replace-me node server.mjs
```

Health check: `GET http://localhost:8787/health`  
Sync: `GET http://localhost:8787/sync/meituan?start=2026-12-01&end=2026-12-27&storeId=POI`

## Cloudflare Worker

Deploy `worker.js`, set platform secrets, and use `https://<worker>/sync/meituan`.

The sample handlers return the canonical JSON shape expected by the frontend. Replace `samplePayload` / the sample worker body with signed Open Platform calls. Never commit AppSecret values.

See `docs/api-connector-guide.md`.
