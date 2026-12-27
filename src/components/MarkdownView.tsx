import { inlineMarkdownParts, parseMarkdown } from '../lib/markdown'

function InlineText({ text }: { text: string }) {
  return (
    <>
      {inlineMarkdownParts(text).map((part, index) => {
        if (part.type === 'strong') return <strong key={index}>{part.value}</strong>
        if (part.type === 'em') return <em key={index}>{part.value}</em>
        if (part.type === 'code') {
          return (
            <code key={index} className="rounded bg-[#f4efe6] px-1 py-0.5 text-[0.85em]">
              {part.value}
            </code>
          )
        }
        return <span key={index}>{part.value}</span>
      })}
    </>
  )
}

export function MarkdownView({ markdown }: { markdown: string }) {
  const blocks = parseMarkdown(markdown)
  return (
    <div className="grid gap-3 text-sm leading-6">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          const Tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4'
          return (
            <Tag key={index} className={block.level === 1 ? 'text-lg font-semibold' : 'font-medium'}>
              <InlineText text={block.text} />
            </Tag>
          )
        }
        if (block.type === 'paragraph') {
          return (
            <p key={index}>
              <InlineText text={block.text} />
            </p>
          )
        }
        if (block.type === 'quote') {
          return (
            <blockquote key={index} className="border-l-4 border-gold pl-3 text-muted">
              <InlineText text={block.text} />
            </blockquote>
          )
        }
        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul'
          return (
            <List key={index} className={block.ordered ? 'list-decimal pl-5 grid gap-1' : 'list-disc pl-5 grid gap-1'}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <InlineText text={item} />
                </li>
              ))}
            </List>
          )
        }
        if (block.type === 'table') {
          return (
            <div key={index} className="overflow-auto rounded-xl border border-line">
              <table className="data-table">
                <thead>
                  <tr>
                    {block.headers.map((header) => (
                      <th key={header}>
                        <InlineText text={header} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>
                          <InlineText text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        return <hr key={index} className="border-line" />
      })}
    </div>
  )
}
