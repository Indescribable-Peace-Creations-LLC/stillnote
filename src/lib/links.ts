import type { ExtractedLink } from './types.ts'
import { basename, resolveRelative, stem } from './paths.ts'

type CodeMask = {
  text: string
  restore: (value: string) => string
}

export function maskCode(markdown: string): CodeMask {
  const slots: string[] = []
  const stash = (chunk: string): string => {
    const token = `@@STILLNOTE_CODE_${slots.length}@@`
    slots.push(chunk)
    return token
  }

  let text = markdown.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, (chunk) => stash(chunk))
  text = text.replace(/`[^`\n]+`/g, (chunk) => stash(chunk))

  return {
    text,
    restore: (value: string) =>
      value.replace(/@@STILLNOTE_CODE_(\d+)@@/g, (_, index: string) => slots[Number(index)] ?? ''),
  }
}

const WIKI_RE = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g
const MD_LINK_RE = /(!?)\[([^\]]*)\]\((<[^>]+>|[^)]+)\)/g

export function extractLinks(markdown: string): ExtractedLink[] {
  const masked = maskCode(markdown)
  const links: ExtractedLink[] = []

  for (const match of masked.text.matchAll(WIKI_RE)) {
    const target = (match[1] ?? '').trim()
    const heading = match[2]?.trim() || null
    const alias = match[3]?.trim() || null
    if (!target) continue
    links.push({
      kind: 'wiki',
      raw: match[0],
      href: heading ? `${target}#${heading}` : target,
      text: alias || target,
      heading,
      isImage: false,
    })
  }

  for (const match of masked.text.matchAll(MD_LINK_RE)) {
    const isImage = match[1] === '!'
    const text = match[2] ?? ''
    const href = (match[3] ?? '').trim().replace(/^<|>$/g, '')
    if (!href) continue
    links.push({
      kind: isImage ? 'image' : 'markdown',
      raw: match[0],
      href,
      text,
      heading: href.includes('#') ? href.slice(href.indexOf('#') + 1) : null,
      isImage,
    })
  }

  return links
}

export function rewriteWikilinks(markdown: string): string {
  const masked = maskCode(markdown)
  const rewritten = masked.text.replace(WIKI_RE, (_raw, target: string, heading?: string, alias?: string) => {
    const label = (alias || target).trim()
    const dest = heading ? `${target.trim()}#${heading.trim()}` : target.trim()
    return `[${label}](wikilink:${encodeURIComponent(dest)})`
  })
  return masked.restore(rewritten)
}

export type NoteIndex = {
  byPath: Map<string, string>
  byPathLower: Map<string, string>
  byTitle: Map<string, string[]>
  byStem: Map<string, string[]>
  byStemLower: Map<string, string[]>
}

export function buildNoteIndex(
  notes: Array<{ path: string; title: string }>,
): NoteIndex {
  const byPath = new Map<string, string>()
  const byPathLower = new Map<string, string>()
  const byTitle = new Map<string, string[]>()
  const byStem = new Map<string, string[]>()
  const byStemLower = new Map<string, string[]>()

  const push = (map: Map<string, string[]>, key: string, path: string) => {
    const list = map.get(key) ?? []
    list.push(path)
    map.set(key, list)
  }

  for (const note of notes) {
    byPath.set(note.path, note.path)
    byPathLower.set(note.path.toLowerCase(), note.path)
    push(byTitle, note.title, note.path)
    push(byTitle, note.title.toLowerCase(), note.path)
    const fileStem = stem(note.path)
    push(byStem, fileStem, note.path)
    push(byStemLower, fileStem.toLowerCase(), note.path)
    push(byStem, basename(note.path), note.path)
  }

  return { byPath, byPathLower, byTitle, byStem, byStemLower }
}

function firstUnique(paths: string[] | undefined): string | null {
  if (!paths || paths.length === 0) return null
  return paths[0] ?? null
}

export function resolveNoteTarget(
  fromPath: string,
  link: ExtractedLink,
  index: NoteIndex,
): string | null {
  if (link.kind === 'wiki') {
    const target = link.href.split('#')[0]?.trim() ?? ''
    if (!target) return null
    const asPath = target.endsWith('.md') ? target : `${target}.md`
    const resolved = resolveRelative(fromPath, asPath)
    if (resolved && index.byPath.has(resolved)) return resolved
    if (resolved && index.byPathLower.has(resolved.toLowerCase())) {
      return index.byPathLower.get(resolved.toLowerCase()) ?? null
    }
    if (index.byPath.has(target)) return target
    if (index.byPathLower.has(target.toLowerCase())) {
      return index.byPathLower.get(target.toLowerCase()) ?? null
    }
    return (
      firstUnique(index.byTitle.get(target)) ||
      firstUnique(index.byTitle.get(target.toLowerCase())) ||
      firstUnique(index.byStem.get(target)) ||
      firstUnique(index.byStemLower.get(target.toLowerCase())) ||
      firstUnique(index.byStem.get(stem(target))) ||
      firstUnique(index.byStemLower.get(stem(target).toLowerCase()))
    )
  }

  const href = link.href
  if (/^(https?:|mailto:|tel:|data:|blob:)/i.test(href)) return null
  const resolved = resolveRelative(fromPath, href)
  if (!resolved) return null
  if (index.byPath.has(resolved)) return resolved
  const lower = resolved.toLowerCase()
  if (index.byPathLower.has(lower)) return index.byPathLower.get(lower) ?? null
  if (!resolved.toLowerCase().endsWith('.md')) {
    const withMd = `${resolved}.md`
    if (index.byPath.has(withMd)) return withMd
    if (index.byPathLower.has(withMd.toLowerCase())) {
      return index.byPathLower.get(withMd.toLowerCase()) ?? null
    }
  }
  return null
}

export function looksLikeNoteHref(href: string, kind: ExtractedLink['kind']): boolean {
  if (kind === 'wiki') return true
  const path = href.split('#')[0]?.split('?')[0] ?? href
  if (/^(https?:|mailto:|tel:|data:|blob:)/i.test(path)) return false
  return /\.(md|markdown)$/i.test(path) || path.includes('notes/')
}
