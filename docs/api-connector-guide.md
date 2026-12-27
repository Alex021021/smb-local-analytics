# 开放平台自动同步接入说明 / Open Platform API connector guide

巷口生意参谋可以在 **导入清洗** 页选择：

1. **手动上传**：继续使用 Excel / CSV 拖拽、表头识别和列映射。
2. **自动链接 / API 接口同步**：按平台配置代理地址，拉取 JSON 或 CSV，再走同一套清洗、去重、美团平衡校验和看板刷新。

The Import page supports **Manual upload** and **Auto-connect / API sync**. Synced rows use the same normalized schema as Excel imports.

---

## 为什么需要代理 / Why a proxy is required

美团 / 大众点评、抖音来客、小红书官方开放平台通常要求：

- 服务端保存 `AppSecret` 并完成签名
- 官方域名不允许浏览器跨域（CORS）

因此前端只保存你自己的 **代理 Endpoint、Token、App ID、门店/POI ID**。这些值只写入浏览器 `localStorage`，可用「清除本地凭据」一键删除。仓库中不会出现任何真实密钥。

Official Open Platform APIs need server-side AppSecret signing and usually block browser CORS. Store only the proxy URL and tokens in `localStorage`. Never commit secrets.

---

## 前端卡片字段 / Connector card fields

| 字段 | 说明 |
| --- | --- |
| Endpoint URL | 自建代理地址，例如 `https://sync.example.com/sync/meituan` |
| 鉴权方式 | Bearer Token / API Key / OAuth Access Token + App ID |
| 门店 / POI ID | 传给代理的 `storeId` |
| 同步日期范围 | `start` / `end` 查询参数 |
| 测试连接 | 请求代理并显示成功、HTTP 错误或 CORS 提示 |
| 立即拉取同步 | 拉取后映射、去重、校验并刷新看板 |
| 定时自动同步 | 标签页打开期间每 15 分钟 / 1 小时 / 每天执行 |
| 一键模拟 API 同步 | 无开放平台资质时体验完整拉取 → 清洗 → 去重 → 看板刷新 |

---

## 代理应返回的数据格式 / Expected payload

JSON：

```json
{
  "records": [
    {
      "platform": "meituan",
      "couponCode": "8800000000000000001",
      "productName": "燕麦拿铁",
      "soldAmount": 28,
      "status": "已核销",
      "soldAt": "2026-12-01 12:00:00",
      "verifiedAt": "2026-12-01 18:00:00",
      "platformFee": 2.24,
      "merchantPromo": 1.68,
      "netReceivable": 24.08
    }
  ],
  "adSpend": [
    { "platform": "meituan", "channel": "美团推广通", "month": "2026-12", "amount": 120 }
  ]
}
```

也接受记录数组，或带中文表头的 CSV。字段名可使用标准英文或常见中文列名（券号、售价、核销时间等）。

CSV or a raw array of records is also accepted. Chinese headers such as `券号` / `售价` / `核销时间` are mapped automatically.

---

## 部署 Node 代理 / Deploy the Node proxy

```bash
cd examples/sync-proxy
PORT=8787 node server.mjs
```

把卡片 Endpoint 填为 `http://localhost:8787/sync/meituan`（或抖音 / 小红书 / custom）。生产环境请换成 HTTPS 域名，并在 `server.mjs` 的 `fetchOfficial()` 中加入官方签名请求。

## 部署 Cloudflare Worker / Deploy the Worker

1. 以 `examples/sync-proxy/worker.js` 创建 Worker。
2. `wrangler secret put MEITUAN_APP_SECRET`（以及抖音、小红书密钥）。
3. 将 `https://<your-worker>/sync/douyin` 填进对应卡片。

Worker 已返回 CORS 头和示例 JSON。把示例记录替换为官方接口的真实订单。

---

## 安全清单 / Security checklist

- AppSecret 只放在服务器或 Worker Secret，不放进前端、不提交 Git。
- 代理校验调用方 Token，并限制可访问的 `storeId`。
- 只返回经营分析需要的字段。
- 定期在导入页点击「清除本地凭据」。
