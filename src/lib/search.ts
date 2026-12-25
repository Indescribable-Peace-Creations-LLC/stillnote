import MiniSearch from 'minisearch'
import type { NoteRecord } from './types.ts'

export type SearchHit = {
  id: string
  title: string
  snippet: string
  score: number
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+|\p{Extended_Pictographic}/gu) ?? []
}

export function createSearchIndex(notes: NoteRecord[]): MiniSearch<NoteRecord> {
  const index = new MiniSearch<NoteRecord>({
    fields: ['title', 'markdown'],
    storeFields: ['title', 'markdown'],
    idField: 'id',
    tokenize,
    searchOptions: {
      tokenize,
      combineWith: 'AND',
      prefix: true,
    },
  })
  const live = notes.filter((note) => !note.trashed)
  if (live.length > 0) index.addAll(live)
  return index
}

export function highlightSnippet(text: string, query: string, radius = 72): string {
  const words = tokenize(query)
  const lower = text.toLowerCase()
  let index = -1
  for (const word of words) {
    const found = lower.indexOf(word)
    if (found !== -1 && (index === -1 || found < index)) index = found
  }
  if (index === -1) {
    const compact = text.replace(/\s+/g, ' ').trim()
    return compact.slice(0, radius * 2)
  }
  const start = Math.max(0, index - radius)
  const end = Math.min(text.length, index + radius)
  let snippet = text.slice(start, end).replace(/\s+/g, ' ')
  if (start > 0) snippet = `…${snippet}`
  if (end < text.length) snippet = `${snippet}…`
  return snippet
}

export function searchNotes(
  index: MiniSearch<NoteRecord>,
  notes: NoteRecord[],
  query: string,
  collectionId: string | null,
): SearchHit[] {
  const trimmed = query.trim()
  if (!trimmed) return []
  const words = tokenize(trimmed)
  if (words.length === 0) return []

  const allowed = new Set(
    notes
      .filter((note) => !note.trashed)
      .filter((note) => {
        if (!collectionId || collectionId === 'all') return true
        if (collectionId === 'none') return note.collections.length === 0
        return note.collections.includes(collectionId)
      })
      .map((note) => note.id),
  )

  const byId = new Map(notes.map((note) => [note.id, note]))
  const results = index.search(trimmed, { combineWith: 'AND', prefix: true })
  const hits: SearchHit[] = []
  for (const result of results) {
    const id = String(result.id)
    if (!allowed.has(id)) continue
    const note = byId.get(id)
    if (!note) continue
    const haystack = `${note.title}\n${note.markdown}`
    const lower = haystack.toLowerCase()
    const allMatch = words.every((word) => lower.includes(word))
    if (!allMatch) continue
    hits.push({
      id,
      title: note.title,
      snippet: highlightSnippet(haystack, trimmed),
      score: result.score,
    })
  }
  return hits
}

export function queryWords(query: string): string[] {
  return tokenize(query)
}
