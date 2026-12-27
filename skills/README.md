# Third-party skills / 第三方技能

This directory vendors four open-source agent skills used as source material for the consultant-grade **竞品观察** and **诊断报告** flows. Original YAML frontmatter is preserved. Local-commerce Chinese/English instruction blocks derived from these skills live in `src/lib/skillPrompts.ts`. Deterministic math stays in TypeScript; the app does not scrape platforms.

本目录收录 4 个开源技能原文，供竞品观察与诊断报告使用。原始 frontmatter 保持不变。面向本地生活的中英提示词见 `src/lib/skillPrompts.ts`。金额与比率一律由 TypeScript 计算，应用不抓取平台页面。

| Skill | Path | Source | License |
| --- | --- | --- | --- |
| competitor-profiling | `skills/competitor-profiling/SKILL.md` | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills/blob/main/skills/competitor-profiling/SKILL.md) | MIT · Copyright (c) 2025 Corey Haines |
| competitive-brief | `skills/competitive-brief/SKILL.md` | [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins/blob/main/marketing/skills/competitive-brief/SKILL.md) | Apache-2.0 |
| variance-analysis | `skills/variance-analysis/SKILL.md` | [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins/blob/main/finance/skills/variance-analysis/SKILL.md) | Apache-2.0 |
| performance-report | `skills/performance-report/SKILL.md` | [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins/blob/main/marketing/skills/performance-report/SKILL.md) | Apache-2.0 |

See `THIRD_PARTY_LICENSES.md` for copyright notices, the Apache License 2.0 text, and the modification notice covering derived prompts.
