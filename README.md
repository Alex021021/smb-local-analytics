# 巷口生意参谋 · SMB Local Analytics

面向本地生活小店的开源、本地优先经营分析与竞品观察工具，覆盖 **美团 / 大众点评 / 抖音来客 / 小红书**。

Open-source, local-first marketing, redemption analytics, and competitor tracking for SMB stores on Meituan, Dianping, Douyin Laike, and Xiaohongshu.

**Live demo / 在线演示:** [https://alex021021.github.io/smb-local-analytics/](https://alex021021.github.io/smb-local-analytics/)

---

## 中文说明

### 解决什么问题

小店老板常把团购券挂在小红书、大众点评、美团和抖音来客。顾客线上下单、到店核销后，经营上通常卡在三件事：

1. 每月手工合并 Excel，慢，也无法随时查看。
2. 缺少统一分析口径，不确定清洗和结论是否可靠。
3. 看不到附近竞品最近的套餐、价格和促销变化。

本应用把导入、清洗、指标、诊断和竞品记录放在浏览器本地完成。

### 功能

- **多平台导入与清洗**：支持 `.xlsx` / `.xls` / `.csv` 多文件拖拽；按表头指纹自动识别平台；可交互改列映射；按「平台 + 表头哈希」缓存映射。也可切换到自动链接 / API 同步，对接美团、抖音来客、小红书或自建代理。
- **时间对比周期**：经营总览、商品分析、诊断报告和导出均支持自定义日期，以及昨天 / 上一周 / 上个月 / 前 3 个月 / 前半年 / 去年 / 全部数据。
- **内置平台模板**：抖音来客售卖明细、美团/大众点评开店宝团购收益明细、通用核销明细、小红书灵活映射（含分转元）、推广花费。
- **严格口径**：长订单号按字符串读取；分开统计售卖金额、核销金额、商家实收、退款/撤销；按券号/订单号去重；支持退款更新、次卡和商品别名。
- **确定性指标**：平台损益、核销率、退款率、抽佣率、推广费率、ROI/ROAS、客单价、SKU 排名、ABC 分类、下滑预警。全部在 TypeScript 中计算，不让大模型做算术。
- **AI 顾问（可选）**：使用你自己的 OpenRouter Key。默认只允许 `:free` 模型或 `openrouter/free`。无 Key 时仍可用本地规则引擎生成诊断。
- **合规竞品观察**：手工记录或上传截图后由视觉模型提取字段，需店主确认。应用不抓取平台页面。
- **诊断报告**：KPI 卡片、月度折线图、平台/商品柱状图、可排序财务表，以及结构化顾问结论与下月行动清单；页面不展示原始 Markdown 语法。
- **导出**：多工作表 Excel 诊断报告（经营总览、平台对账、SKU 明细、诊断行动）、Markdown、打印视图。
- **演示模式**：内置「巷口烘焙研究所」覆盖去年至今的多平台数据、推广花费和 3 家竞品，并提供样例文件与一键模拟 API 同步。

### 隐私

财务明细默认只存在你的浏览器（`localStorage` / `IndexedDB`）。只有你主动发起 OpenRouter 分析时，才会发送压缩后的汇总指标或竞品截图。API Key 只保存在本机，仓库中不会写入任何密钥。

### 本地运行

```bash
npm install
npm test
npm run dev
```

开发地址以终端输出为准。生产构建：

```bash
npm run build
npm run preview
```

GitHub Pages 使用 `base: '/smb-local-analytics/'`。

### OpenRouter 免费 Key

1. 打开 [https://openrouter.ai/](https://openrouter.ai/) 注册并创建 API Key。
2. 在应用「设置」中粘贴 Key。Key 只写入本机 `localStorage`。
3. 默认免费模型链：
   - 表头映射：`nvidia/nemotron-3.5-super-vl:free` → `prime-intellect/intellect-4:free` → `particle-ai/particle-1:free` → `openrouter/free`
   - 经营诊断：`particle-ai/particle-1:free` → `nvidia/nemotron-3.5-super-vl:free` → `prime-intellect/intellect-4:free` → `openrouter/free`
   - 截图识别：`nvidia/nemotron-3.5-super-vl:free` → `particle-ai/particle-1:free`
4. 免费额度大约每天 50 次。应用会在本地统计当日请求数，并按数据集哈希缓存报告。
5. 付费模型默认拦截，只有你手动打开设置中的开关并确认风险后才会放行。

### 支持的平台格式

| 平台 | 典型表头 |
| --- | --- |
| 抖音来客售卖明细 | `所属订单ID` `子订单ID` `券码状态` `核销时间` `订单实收` `售卖金额` `商品实付` `软件服务费` `达人佣金` `成交渠道` 等。自动跳过「说明」页和空行。 |
| 美团 / 大众点评开店宝 | `券号` `门店城市` `美团门店名称` `原价` `售价` `商家承担促销费` `服务费` `商家承担退款` `商家应得` `消费时间` 等。校验 `原价 = 售价 + 商家承担促销费 + 服务费 + 商家承担退款 + 商家应得`。 |
| 核销明细 | `券码` `券ID` `核销记录ID` `套餐ID` `套餐名称` `售价(元)` `核销时间` `状态` |
| 小红书 | 灵活映射；若金额像「分」，可打开分转元。 |
| 推广花费 | `平台` `月份` `推广花费`，或在导入页手工录入美团推广通 / 巨量本地推 / 小红书聚光。 |

样例文件位于 `public/samples/`，也可在导入页直接下载。

### 演示数据

打开应用后会自动载入演示店铺。也可在设置页重新载入或清空本地数据。

### 第三方技能 / Third-Party Skills

竞品观察与诊断报告参考了 4 个开源技能，原文位于 `skills/`，许可见 `THIRD_PARTY_LICENSES.md`：

- `competitor-profiling`（MIT, Corey Haines）
- `competitive-brief`、`variance-analysis`、`performance-report`（Apache-2.0, Anthropic knowledge-work-plugins）

应用内提示词见 `src/lib/skillPrompts.ts`。金额、折扣深度、差异桥与瀑布图均由 TypeScript 计算；竞品信息只来自店主手工记录或确认后的截图，不抓取平台。

---

## English

### Why this exists

SMB owners list vouchers on Xiaohongshu, Dianping, Meituan, and Douyin Laike. After customers buy online and redeem in store, three problems show up: monthly Excel merges are slow, there is no shared analysis standard, and nearby competitors stay invisible.

This app keeps import, cleaning, KPIs, diagnosis, and competitor notes in the browser.

### Features

- Multi-file Excel/CSV import with header-fingerprint detection, a mapping editor, and a local header-hash cache. Optional auto-connect cards sync Meituan, Douyin Laike, Xiaohongshu, or a self-hosted proxy.
- Shared date-range and comparison presets (yesterday, last week, last month, past 3/6 months, last year, all time) across overview, SKU, diagnosis, and exports.
- Verified presets for Douyin sales, Meituan/Dianping settlement, shared redemption sheets, flexible Xiaohongshu mapping, and ad spend.
- String-safe long IDs; separate GMV, verified revenue, net receivable, and refunds; dedupe; multi-use cards; product aliases.
- Deterministic P&L, efficiency KPIs, SKU ABC classes, and decline alerts.
- Optional OpenRouter consultant with a hard free-model guard, fallback chains, `max_tokens: 6144`, daily request tracking, and a rule-based offline report.
- Competitor tracker with screenshot extraction and owner confirmation. No scraping.
- Visual diagnosis report with KPI cards, trend/bar charts, Excel-style tables, and structured consultant actions. Pages do not dump raw Markdown.
- Multi-sheet Excel diagnosis workbook, Markdown, and print export.
- Built-in demo shop spanning last year through today, downloadable sample files, and one-click demo API sync.
- Self-hosted proxy templates in `examples/sync-proxy/` and setup notes in `docs/api-connector-guide.md`.

### Privacy

Merchant financial data stays on the owner's computer unless they explicitly call OpenRouter with compact summary metrics or a competitor screenshot. API keys are stored locally and are never committed.

### Local development

```bash
npm install
npm test
npm run build
```

The production build uses Vite `base: '/smb-local-analytics/'` for GitHub Pages.

### Third-Party Skills / 第三方技能

Competitor observation and the diagnosis report adapt four vendored skills under `skills/`. See `THIRD_PARTY_LICENSES.md` for the Corey Haines MIT notice and the Apache-2.0 license text. Runtime math stays in TypeScript; competitor facts come only from owner-entered notes or confirmed screenshots.

### License

MIT
