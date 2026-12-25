import { parse as parseYaml } from 'yaml'
import type { ParsedFrontmatter } from './types.ts'

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  if (!markdown.startsWith('---')) {
    return {
      raw: null,
      body: markdown,
      data: null,
      malformed: false,
      hadDelimiters: false,
    }
  }

  const match = markdown.match(FRONTMATTER_RE)
  if (!match) {
    return {
      raw: null,
      body: markdown,
      data: null,
      malformed: false,
      hadDelimiters: false,
    }
  }

  const raw = match[1] ?? ''
  const body = markdown.slice(match[0].length)
  try {
    const parsed = parseYaml(raw)
    if (parsed === null || parsed === undefined) {
      return { raw, body, data: {}, malformed: false, hadDelimiters: true }
    }
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { raw, body: markdown, data: null, malformed: true, hadDelimiters: true }
    }
    return {
      raw,
      body,
      data: parsed as Record<string, unknown>,
      malformed: false,
      hadDelimiters: true,
    }
  } catch {
    return {
      raw,
      body: markdown,
      data: null,
      malformed: true,
      hadDelimiters: true,
    }
  }
}

export function firstHeading(markdown: string): string | null {
  const { body, malformed } = parseFrontmatter(markdown)
  const source = malformed ? markdown : body
  const match = source.match(/^#{1,6}[ \t]+(.+?)\s*$/m)
  if (!match?.[1]) return null
  return match[1].replace(/#+\s*$/, '').trim() || null
}

export function deriveTitle(markdown: string, filename: string): string {
  const parsed = parseFrontmatter(markdown)
  if (!parsed.malformed && parsed.data) {
    const title = parsed.data.title
    if (typeof title === 'string' && title.trim()) return title.trim()
  }
  const heading = firstHeading(markdown)
  if (heading) return heading
  const base = filename.replace(/\.(md|markdown)$/i, '')
  return base || filename
}

function asStringList(value: unknown): string[] {
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  if (!Array.isArray(value)) return []
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
}

export function frontmatterCollections(markdown: string): string[] {
  const parsed = parseFrontmatter(markdown)
  if (parsed.malformed || !parsed.data) return []
  const collections = asStringList(parsed.data.collections)
  const tags = asStringList(parsed.data.tags)
  return [...new Set([...collections, ...tags])]
}

export function addCollectionsFrontmatter(markdown: string, collections: string[]): string {
  const parsed = parseFrontmatter(markdown)
  if (parsed.hadDelimiters && !parsed.malformed) return markdown
  const unique = [...new Set(collections.map((name) => name.trim()).filter(Boolean))]
  if (unique.length === 0) return markdown
  const lines = ['---', 'collections:']
  for (const name of unique) {
    lines.push(`  - ${JSON.stringify(name)}`)
  }
  lines.push('---', '')
  return `${lines.join('\n')}${markdown}`
}
