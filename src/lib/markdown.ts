export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'quote'; text: string }
  | { type: 'hr' }

export interface DiagnosisSection {
  title: string
  kind: 'findings' | 'actions' | 'quality' | 'platform' | 'sku' | 'competitor' | 'other'
  items: string[]
  paragraphs: string[]
  tables: { headers: string[]; rows: string[][] }[]
}

const HEADING_RE = /^(#{1,3})\s+(.+)$/
const UL_RE = /^\s*[-*+]\s+(.+)$/
const OL_RE = /^\s*\d+[.)]\s+(.+)$/
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const TABLE_ROW_RE = /^\s*\|(.+)\|\s*$/
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/

export function stripMarkdownSyntax(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```\w*\n?/g, '').replace(/```/g, ''))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function containsRawMarkdownSyntax(text: string): boolean {
  return /(^|\n)\s{0,3}#{1,6}\s/.test(text) || /\*\*[^*]+\*\*/.test(text) || /^\s*\|.+\|\s*$/m.test(text)
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => cell.trim())
}

function isTableSeparator(line: string): boolean {
  return TABLE_SEP_RE.test(line)
}

export function parseMarkdown(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()

    if (!trimmed) {
      index += 1
      continue
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' })
      index += 1
      continue
    }

    const heading = trimmed.match(HEADING_RE)
    if (heading) {
      const level = Math.min(3, heading[1]?.length ?? 1) as 1 | 2 | 3
      blocks.push({ type: 'heading', level, text: heading[2]?.trim() ?? '' })
      index += 1
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[index] ?? '').trim().replace(/^>\s?/, ''))
        index += 1
      }
      blocks.push({ type: 'quote', text: quoteLines.join(' ') })
      continue
    }

    if (TABLE_ROW_RE.test(trimmed) || (trimmed.includes('|') && isTableSeparator(lines[index + 1] ?? ''))) {
      const tableLines: string[] = []
      while (index < lines.length) {
        const current = (lines[index] ?? '').trim()
        if (!current || (!current.includes('|') && !isTableSeparator(current))) break
        tableLines.push(current)
        index += 1
      }
      const dataLines = tableLines.filter((item) => !isTableSeparator(item))
      if (dataLines.length) {
        const headers = splitTableCells(dataLines[0] ?? '')
        const rows = dataLines.slice(1).map(splitTableCells)
        blocks.push({ type: 'table', headers, rows })
        continue
      }
    }

    const unordered = trimmed.match(UL_RE)
    const ordered = trimmed.match(OL_RE)
    if (unordered || ordered) {
      const isOrdered = Boolean(ordered)
      const items: string[] = []
      while (index < lines.length) {
        const current = (lines[index] ?? '').trim()
        const match = isOrdered ? current.match(OL_RE) : current.match(UL_RE)
        if (!match) break
        items.push(match[1]?.trim() ?? '')
        index += 1
      }
      blocks.push({ type: 'list', ordered: isOrdered, items })
      continue
    }

    const paragraph: string[] = [trimmed]
    index += 1
    while (index < lines.length) {
      const next = (lines[index] ?? '').trim()
      if (
        !next ||
        HEADING_RE.test(next) ||
        UL_RE.test(next) ||
        OL_RE.test(next) ||
        HR_RE.test(next) ||
        next.startsWith('>') ||
        next.includes('|')
      ) {
        break
      }
      paragraph.push(next)
      index += 1
    }
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
  }

  return blocks
}

function sectionKind(title: string): DiagnosisSection['kind'] {
  const text = title.toLowerCase()
  if (/行动|清单|checklist|action|next/.test(text)) return 'actions'
  if (/质量|quality/.test(text)) return 'quality'
  if (/平台|platform/.test(text)) return 'platform'
  if (/sku|商品|品类/.test(text)) return 'sku'
  if (/竞品|competitor/.test(text)) return 'competitor'
  if (/结论|发现|finding|诊断|核心/.test(text)) return 'findings'
  return 'other'
}

export function markdownToDiagnosisSections(markdown: string): DiagnosisSection[] {
  const blocks = parseMarkdown(markdown)
  const sections: DiagnosisSection[] = []
  let current: DiagnosisSection = {
    title: '',
    kind: 'findings',
    items: [],
    paragraphs: [],
    tables: [],
  }

  const flush = () => {
    if (current.title || current.items.length || current.paragraphs.length || current.tables.length) {
      sections.push(current)
    }
  }

  for (const block of blocks) {
    if (block.type === 'heading') {
      if (block.level === 1 && !current.title && !current.items.length && !current.paragraphs.length) {
        current.title = block.text
        current.kind = 'findings'
        continue
      }
      flush()
      current = {
        title: block.text,
        kind: sectionKind(block.text),
        items: [],
        paragraphs: [],
        tables: [],
      }
      continue
    }
    if (block.type === 'list') {
      current.items.push(...block.items)
      continue
    }
    if (block.type === 'paragraph' || block.type === 'quote') {
      current.paragraphs.push(block.text)
      continue
    }
    if (block.type === 'table') {
      current.tables.push({ headers: block.headers, rows: block.rows })
    }
  }
  flush()
  return sections
}

export function inlineMarkdownParts(text: string): Array<{ type: 'text' | 'strong' | 'em' | 'code'; value: string }> {
  const parts: Array<{ type: 'text' | 'strong' | 'em' | 'code'; value: string }> = []
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: text.slice(lastIndex, match.index) })
    }
    const token = match[0]
    if (token.startsWith('**') || token.startsWith('__')) {
      parts.push({ type: 'strong', value: token.slice(2, -2) })
    } else if (token.startsWith('`')) {
      parts.push({ type: 'code', value: token.slice(1, -1) })
    } else {
      parts.push({ type: 'em', value: token.slice(1, -1) })
    }
    lastIndex = match.index + token.length
  }
  if (lastIndex < text.length) parts.push({ type: 'text', value: text.slice(lastIndex) })
  return parts.length ? parts : [{ type: 'text', value: text }]
}
