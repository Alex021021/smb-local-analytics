import type { Lang } from '../types'

const COMPETITOR_PROFILING_ZH = [
  '技能来源：competitor-profiling（MIT, Corey Haines）+ competitive-brief（Apache-2.0）。',
  '只使用给定的观察快照、确定性指标和本店对照，禁止抓取美团/点评/抖音/小红书页面，禁止编造未提供的价格、销量或评分。',
  '每条洞察必须标注证据层：观察 (Observed) / 推断 (Inferred) / 启示 (Implication)。',
  '未观察到 ≠ 不存在。缺失字段写「未观察到」，不要写成 0 或「没有」。',
  '禁止断言竞品动机（例如「他们想抢高端客」），只记录公开套餐、价格、促销、评分、已售的变化。',
  '应对动作优先套餐/价值组合，避免无利润跟价。',
].join('\n')

const COMPETITOR_PROFILING_EN = [
  'Skill sources: competitor-profiling (MIT, Corey Haines) + competitive-brief (Apache-2.0).',
  'Use only the given observation snapshots, deterministic metrics, and our-store comparison. Do not scrape Meituan/Dianping/Douyin/Xiaohongshu. Do not invent prices, sales, or ratings.',
  'Tag every insight as Observed / Inferred / Implication.',
  'Not observed ≠ absent. Write "未观察到" for missing fields; never coerce missing values to 0.',
  'Never assert competitor motives. Record public package, price, promo, rating, and sold-count changes only.',
  'Prefer package/value counter-moves over unprofitable price matching.',
].join('\n')

const VARIANCE_ZH = [
  '技能来源：variance-analysis（Apache-2.0）+ performance-report（Apache-2.0）。',
  '所有金额、比率、差异桥、瀑布图数字已由 TypeScript 计算。禁止重新计算或改写数字。',
  '差异叙事必须具体、量化、指出驱动因素，并说明是否可能延续。禁止循环解释（如「营收上升因为营收更高」）。',
  '重要性：环比 |Δ|≥20% 或期间对比 |Δ|≥15% 视为显著，并按绝对金额影响排序。',
  '输出必须是 JSON，不要 Markdown。',
].join('\n')

const VARIANCE_EN = [
  'Skill sources: variance-analysis (Apache-2.0) + performance-report (Apache-2.0).',
  'All amounts, rates, variance-bridge, and waterfall figures are precomputed in TypeScript. Do not recompute or rewrite numbers.',
  'Variance narratives must be specific, quantified, name the driver, and say whether the swing may continue. No circular explanations.',
  'Materiality: flag |Δ|≥20% MoM or |Δ|≥15% period-over-period, ranked by absolute yuan impact.',
  'Return JSON only, never Markdown.',
].join('\n')

export function competitorSkillInstructions(lang: Lang): string {
  return lang === 'zh' ? COMPETITOR_PROFILING_ZH : COMPETITOR_PROFILING_EN
}

export function diagnosisSkillInstructions(lang: Lang): string {
  return lang === 'zh' ? VARIANCE_ZH : VARIANCE_EN
}

export function competitorBriefPrompt(payload: unknown, lang: Lang): string {
  const schema =
    lang === 'zh'
      ? '返回 JSON，键为 biggestOpportunity, biggestThreat, quickWins, strategicMoves。quickWins 与 strategicMoves 为字符串数组。优先套餐与价值组合应对，避免盲目价格战。'
      : 'Return JSON with keys biggestOpportunity, biggestThreat, quickWins, strategicMoves. quickWins and strategicMoves are string arrays. Prefer package/value counters over blind price wars.'
  return [competitorSkillInstructions(lang), schema, JSON.stringify(payload)].join('\n\n')
}

export function diagnosisJsonPrompt(payload: unknown, lang: Lang): string {
  const schema =
    lang === 'zh'
      ? '返回 JSON，键为 executiveSummary, varianceNarrative, whatWorked, needsImprovement, actions, nextPeriodFocus。executiveSummary 含 situation, headlineMetricChange, keyWin, keyConcern, topPriorityAction。actions 每项含 title, impact(high|medium|low), effort(high|medium|low), quadrant。nextPeriodFocus 最多 3 项，含 goal, targetMetric, targetValue。'
      : 'Return JSON with keys executiveSummary, varianceNarrative, whatWorked, needsImprovement, actions, nextPeriodFocus. executiveSummary includes situation, headlineMetricChange, keyWin, keyConcern, topPriorityAction. Each action has title, impact(high|medium|low), effort(high|medium|low), quadrant. nextPeriodFocus has at most 3 items with goal, targetMetric, targetValue.'
  return [diagnosisSkillInstructions(lang), schema, JSON.stringify(payload)].join('\n\n')
}

export function visionSkillPrompt(): string {
  return [
    'Extract a competitor deal from the owner-provided screenshot. Do not scrape. Return JSON only with keys:',
    'dealName, originalPrice, groupBuyPrice, discountPct, soldCount, rating, reviewCount, promos, promoTypes, packageContents, observationDate.',
    'promoTypes is an array using only 满减, 新客, 限时, 买赠, 直播 when visibly present.',
    'If a field is not visible, use the string "未观察到" instead of 0 or an empty guess.',
    'observationDate should be YYYY-MM-DD when shown; otherwise "未观察到".',
  ].join(' ')
}
