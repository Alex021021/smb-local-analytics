/**
 * Minimal CORS proxy for 巷口生意参谋 / SMB Local Analytics.
 *
 * Official Meituan, Douyin Laike, and Xiaohongshu Open Platform APIs require
 * server-side AppSecret signing and do not allow browser CORS. Keep secrets
 * in environment variables on this server. Never put AppSecret in the frontend.
 *
 *   MEITUAN_APP_SECRET=... DOUYIN_APP_SECRET=... XHS_APP_SECRET=... node server.mjs
 *
 * The dashboard should call:
 *   GET http://localhost:8787/sync/meituan?start=2026-12-01&end=2026-12-27&storeId=POI
 */
import http from 'node:http'

const PORT = Number(process.env.PORT || 8787)

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-API-Key, X-App-Id, X-Store-Id')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
}

function json(res, status, body) {
  cors(res)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function samplePayload(platform, start, end, storeId) {
  return {
    platform,
    start,
    end,
    storeId,
    records: [
      {
        platform,
        orderId: '5000000000000000001',
        couponCode: '8800000000000000001',
        productName: '燕麦拿铁',
        soldAmount: 28,
        paidAmount: 28,
        verifiedAmount: 28,
        platformFee: 2.24,
        merchantPromo: platform === 'meituan' || platform === 'dianping' ? 1.68 : 0,
        netReceivable: 24.08,
        status: '已核销',
        soldAt: `${start || '2026-12-01'} 12:00:00`,
        verifiedAt: `${end || '2026-12-01'} 18:00:00`,
        storeName: '巷口烘焙研究所',
      },
    ],
    adSpend: [
      {
        platform,
        channel: `${platform}-ads`,
        month: (end || start || '2026-12-01').slice(0, 7),
        amount: 120,
      },
    ],
    note: 'Replace samplePayload() with a signed Open Platform request. See docs/api-connector-guide.md.',
  }
}

async function fetchOfficial(platform, query) {
  // Insert signed Open Platform calls here. Example sketch only:
  // const secret = process.env.MEITUAN_APP_SECRET
  // const sign = hmacSha256(secret, canonicalQuery)
  // const response = await fetch(`https://open-api.example/${platform}?${canonicalQuery}&sign=${sign}`)
  // return normalizeOfficial(await response.json())
  void platform
  void query
  return null
}

const server = http.createServer(async (req, res) => {
  cors(res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`)
  if (url.pathname === '/health') {
    json(res, 200, { ok: true })
    return
  }

  const match = url.pathname.match(/^\/sync\/(meituan|dianping|douyin|xiaohongshu|custom)$/)
  if (!match) {
    json(res, 404, { error: 'Use /sync/{meituan|douyin|xiaohongshu|custom}' })
    return
  }

  const platform = match[1]
  const start = url.searchParams.get('start') || ''
  const end = url.searchParams.get('end') || ''
  const storeId = url.searchParams.get('storeId') || req.headers['x-store-id'] || ''

  try {
    const official = await fetchOfficial(platform, { start, end, storeId })
    json(res, 200, official ?? samplePayload(platform, start, end, storeId))
  } catch (error) {
    json(res, 502, { error: error instanceof Error ? error.message : String(error) })
  }
})

server.listen(PORT, () => {
  console.log(`SMB sync proxy listening on http://localhost:${PORT}`)
})
