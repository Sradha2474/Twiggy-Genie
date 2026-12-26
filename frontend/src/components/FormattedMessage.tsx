import type { ReactNode } from 'react'

interface Props {
  text: string
  className?: string
}

/**
 * Safe, zero-dependency inline formatter (no dangerouslySetInnerHTML).
 * Renders **bold**, *italic*, `code`, bullet lists, and clean prose
 * so users NEVER see literal asterisks (`**`) or raw markdown pipes (`|`).
 */
function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = []
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index))
    }
    const raw = match[0]
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-[#202522]">
          {raw.slice(2, -2)}
        </strong>
      )
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="text-[12.5px] bg-[#F2F0E9] px-1.5 py-0.5 rounded font-mono text-[#174D3A]"
        >
          {raw.slice(1, -1)}
        </code>
      )
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic text-[#5A615C]">
          {raw.slice(1, -1)}
        </em>
      )
    }
    lastIndex = match.index + raw.length
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex))
  }
  return tokens
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(line.trim())
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

export function FormattedMessage({ text, className = '' }: Props) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const trimmed = lines[i].trim()

    if (!trimmed) {
      i++
      continue
    }

    // Cleanly render accidental markdown tables as polished editorial UI tables.
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableRow(trimmed)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableRow(lines[i]))
        i++
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto bg-white border border-[#E8E6DF] rounded-xl"
        >
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="bg-[#F2F0E9] text-[#5A615C] border-b border-[#E8E6DF]">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {renderInline(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6DF]">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-[#202522] align-top">
                      {renderInline(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Bullet lists
    if (/^[-•*]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-•*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-•*]\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1.5 my-1 pl-1">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[14px] leading-relaxed">
              <span className="w-1.5 h-1.5 rounded-full bg-[#174D3A] mt-2 shrink-0" />
              <span>{renderInline(item, `li-${i}-${idx}`)}</span>
            </li>
          ))}
        </ul>
      )
      continue
    }

    // Regular paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-[14px] leading-relaxed">
        {renderInline(trimmed, `p-${i}`)}
      </p>
    )
    i++
  }

  return <div className={`space-y-2 ${className}`}>{blocks}</div>
}
