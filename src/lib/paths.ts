export function normalizePath(input: string): string {
  const cleaned = input.replace(/\\/g, '/').replace(/^\.\/+/, '')
  const parts: string[] = []
  for (const part of cleaned.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      parts.pop()
      continue
    }
    parts.push(part)
  }
  return parts.join('/')
}

export function dirname(path: string): string {
  const normalized = normalizePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? '' : normalized.slice(0, index)
}

export function basename(path: string): string {
  const normalized = normalizePath(path)
  const index = normalized.lastIndexOf('/')
  return index === -1 ? normalized : normalized.slice(index + 1)
}

export function stem(path: string): string {
  const name = basename(path)
  const index = name.lastIndexOf('.')
  return index <= 0 ? name : name.slice(0, index)
}

export function extname(path: string): string {
  const name = basename(path)
  const index = name.lastIndexOf('.')
  return index <= 0 ? '' : name.slice(index).toLowerCase()
}

export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function encodePathForMarkdown(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment).replace(/%2F/gi, '/'))
    .join('/')
}

export function isExternalHref(href: string): boolean {
  return /^(https?:|mailto:|tel:|data:|blob:)/i.test(href.trim())
}

export function isDangerousHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase()
  return (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:') ||
    trimmed.startsWith('data:text/html')
  )
}

export function splitHref(href: string): { path: string; hash: string | null } {
  const trimmed = href.trim()
  const hashIndex = trimmed.indexOf('#')
  if (hashIndex === -1) {
    return { path: trimmed.split('?')[0] ?? trimmed, hash: null }
  }
  return {
    path: trimmed.slice(0, hashIndex).split('?')[0] ?? '',
    hash: trimmed.slice(hashIndex + 1) || null,
  }
}

export function resolveRelative(fromFile: string, href: string): string | null {
  const { path } = splitHref(href)
  if (!path) return normalizePath(fromFile)
  if (isExternalHref(path) || isDangerousHref(path)) return null
  const decoded = safeDecode(path)
  if (decoded.startsWith('/')) return normalizePath(decoded)
  const base = dirname(fromFile)
  return normalizePath(base ? `${base}/${decoded}` : decoded)
}

export function relativeFrom(fromFile: string, toFile: string): string {
  const fromParts = dirname(fromFile).split('/').filter(Boolean)
  const toParts = normalizePath(toFile).split('/').filter(Boolean)
  let i = 0
  while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i]) {
    i += 1
  }
  const up = fromParts.length - i
  const down = toParts.slice(i)
  const segments = [...Array.from({ length: up }, () => '..'), ...down]
  return segments.join('/') || basename(toFile)
}

export function mimeFromName(name: string): string {
  const ext = extname(name)
  switch (ext) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.svg':
      return 'image/svg+xml'
    case '.bmp':
      return 'image/bmp'
    case '.pdf':
      return 'application/pdf'
    case '.mp3':
      return 'audio/mpeg'
    case '.wav':
      return 'audio/wav'
    case '.ogg':
      return 'audio/ogg'
    case '.m4a':
      return 'audio/mp4'
    case '.aac':
      return 'audio/aac'
    case '.flac':
      return 'audio/flac'
    case '.webm':
      return 'audio/webm'
    case '.md':
      return 'text/markdown'
    case '.txt':
      return 'text/plain'
    case '.json':
      return 'application/json'
    case '.html':
    case '.htm':
      return 'text/html'
    default:
      return 'application/octet-stream'
  }
}

export function isImageMime(mime: string, name: string): boolean {
  return mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'].includes(extname(name))
}

export function isAudioMime(mime: string, name: string): boolean {
  return mime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.webm'].includes(extname(name))
}

export function isPdf(mime: string, name: string): boolean {
  return mime === 'application/pdf' || extname(name) === '.pdf'
}

export function looksLikeMarkdown(path: string): boolean {
  return extname(path) === '.md' || extname(path) === '.markdown'
}

export function shouldSkipPath(path: string): boolean {
  const normalized = normalizePath(path)
  if (!normalized) return true
  if (normalized.startsWith('__MACOSX/')) return true
  const name = basename(normalized)
  return name === '.DS_Store' || name === 'Thumbs.db' || name.startsWith('._')
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}
