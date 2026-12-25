import type { ReactNode } from 'react'
import { queryWords } from '../lib/search.ts'

export function Highlighted({ text, query }: { text: string; query: string }): ReactNode {
  const words = queryWords(query)
  if (words.length === 0) return text
  const pattern = new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'ig')
  const parts = text.split(pattern)
  return parts.map((part, index) =>
    words.includes(part.toLowerCase()) ? <mark key={`${part}-${index}`}>{part}</mark> : <span key={`${part}-${index}`}>{part}</span>,
  )
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
