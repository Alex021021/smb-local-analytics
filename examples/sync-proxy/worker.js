/**
 * Cloudflare Worker template. Set secrets with:
 *   wrangler secret put MEITUAN_APP_SECRET
 * Bind this worker to a route, then paste the worker URL into the dashboard connector card.
 */
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Key, X-App-Id, X-Store-Id',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    const url = new URL(request.url)
    const match = url.pathname.match(/^\/sync\/(meituan|dianping|douyin|xiaohongshu|custom)$/)
    if (!match) {
      return Response.json({ error: 'Use /sync/{meituan|douyin|xiaohongshu|custom}' }, { status: 404, headers: cors })
    }

    const platform = match[1]
    const start = url.searchParams.get('start') || ''
    const end = url.searchParams.get('end') || ''
    const storeId = url.searchParams.get('storeId') || request.headers.get('X-Store-Id') || ''

    // Replace this sample with a signed Open Platform request using env.MEITUAN_APP_SECRET etc.
    void env
    const body = {
      platform,
      start,
      end,
      storeId,
      records: [
        {
          platform,
          couponCode: '8800000000000000001',
          productName: '燕麦拿铁',
          soldAmount: 28,
          status: '已核销',
          verifiedAt: `${end || '2026-12-01'} 18:00:00`,
          soldAt: `${start || '2026-12-01'} 12:00:00`,
        },
      ],
      adSpend: [{ platform, month: (end || '2026-12').slice(0, 7), amount: 120, channel: `${platform}-ads` }],
    }
    return Response.json(body, { headers: cors })
  },
}
