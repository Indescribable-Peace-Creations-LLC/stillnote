import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import { rewriteWikilinks, extractLinks, resolveNoteTarget, buildNoteIndex, maskCode } from './links.ts'
import {
  basename,
  formatBytes,
  isAudioMime,
  isDangerousHref,
  isExternalHref,
  isImageMime,
  isPdf,
  resolveRelative,
} from './paths.ts'
import type { AttachmentRecord, NoteRecord } from './types.ts'

export type RenderContext = {
  note: NoteRecord
  notes: NoteRecord[]
  attachments: AttachmentRecord[]
  blobUrls: Map<string, string>
}

function attachmentLookup(attachments: AttachmentRecord[]): {
  byPath: Map<string, AttachmentRecord>
  byLower: Map<string, AttachmentRecord>
} {
  return {
    byPath: new Map(attachments.map((file) => [file.path, file])),
    byLower: new Map(attachments.map((file) => [file.path.toLowerCase(), file])),
  }
}

function findAttachment(
  fromPath: string,
  href: string,
  lookup: ReturnType<typeof attachmentLookup>,
): AttachmentRecord | null {
  const resolved = resolveRelative(fromPath, href)
  if (!resolved) return null
  const direct = lookup.byPath.get(resolved) ?? lookup.byLower.get(resolved.toLowerCase())
  if (direct) return direct
  const file = basename(resolved)
  for (const attachment of lookup.byPath.values()) {
    if (basename(attachment.path) === file || basename(attachment.path).toLowerCase() === file.toLowerCase()) {
      return attachment
    }
  }
  return null
}

const sessionBlobUrls = new Map<string, { size: number; url: string }>()

function blobUrlFor(attachment: AttachmentRecord, blobUrls: Map<string, string>): string {
  const cached = sessionBlobUrls.get(attachment.path)
  if (cached && cached.size === attachment.size) {
    blobUrls.set(attachment.path, cached.url)
    return cached.url
  }
  if (cached) URL.revokeObjectURL(cached.url)
  const existing = blobUrls.get(attachment.path)
  if (existing) return existing
  const url = URL.createObjectURL(attachment.blob)
  blobUrls.set(attachment.path, url)
  sessionBlobUrls.set(attachment.path, { size: attachment.size, url })
  return url
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function wrapSpacedDestinations(markdown: string): string {
  const masked = maskCode(markdown)
  const wrapped = masked.text.replace(/(!?\[[^\]]*\]\()([^)\n]+)\)/g, (all, start: string, dest: string) => {
    if (dest.includes(' ') && !dest.trim().startsWith('<')) return `${start}<${dest.trim()}>)`
    return all
  })
  return masked.restore(wrapped)
}

export function renderMarkdown(markdown: string, context: RenderContext): string {
  const rewritten = rewriteWikilinks(wrapSpacedDestinations(markdown))
  const lookup = attachmentLookup(context.attachments)
  const index = buildNoteIndex(context.notes.filter((note) => !note.trashed))
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false,
  })

  md.validateLink = (url: string) => !isDangerousHref(url)

  const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const href = String(token?.attrGet('href') ?? '')
    if (href.startsWith('wikilink:')) {
      const decoded = decodeURIComponent(href.slice('wikilink:'.length))
      const target = resolveNoteTarget(
        context.note.path,
        { kind: 'wiki', raw: decoded, href: decoded, text: decoded, heading: null, isImage: false },
        index,
      )
      if (target) {
        token?.attrSet('href', `#/note/${encodeURIComponent(target)}`)
        token?.attrSet('data-note-path', target)
        token?.attrSet('class', 'note-link')
      } else {
        token?.attrSet('href', '#')
        token?.attrSet('class', 'missing-link')
        token?.attrSet('data-missing-link', decoded)
        token?.attrSet('title', 'missing link')
        token?.attrSet('aria-disabled', 'true')
      }
    } else if (isDangerousHref(href)) {
      token?.attrSet('href', '#')
      token?.attrSet('class', 'missing-link')
    } else if (isExternalHref(href)) {
      token?.attrSet('rel', 'noopener noreferrer')
      token?.attrSet('target', '_blank')
    } else {
      const asNote = resolveNoteTarget(
        context.note.path,
        { kind: 'markdown', raw: href, href, text: href, heading: null, isImage: false },
        index,
      )
      if (asNote) {
        token?.attrSet('href', `#/note/${encodeURIComponent(asNote)}`)
        token?.attrSet('data-note-path', asNote)
        token?.attrSet('class', 'note-link')
      } else {
        const attachment = findAttachment(context.note.path, href, lookup)
        if (attachment) {
          const url = blobUrlFor(attachment, context.blobUrls)
          if (isAudioMime(attachment.mime, attachment.name)) {
            token?.attrSet('href', url)
            token?.attrSet('data-audio-src', url)
            token?.attrSet('data-audio-name', attachment.name)
            token?.attrSet('class', 'attachment-audio-link')
          } else {
            token?.attrSet('href', url)
            token?.attrSet('download', attachment.name)
            token?.attrSet('class', 'attachment-link')
          }
        } else if (/\.(md|markdown)$/i.test(href.split('#')[0] ?? href) || href.includes('notes/')) {
          token?.attrSet('href', '#')
          token?.attrSet('class', 'missing-link')
          token?.attrSet('data-missing-link', href)
          token?.attrSet('title', 'missing link')
        }
      }
    }
    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  md.renderer.rules.image = (tokens, idx) => {
    const token = tokens[idx]
    const src = String(token?.attrGet('src') ?? '')
    const alt = String(token?.content || token?.attrGet('alt') || '')
    if (isExternalHref(src)) {
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />`
    }
    const attachment = findAttachment(context.note.path, src, lookup)
    if (!attachment) {
      const name = basename(src.split('#')[0] ?? src) || src
      return `<span class="missing-attachment">${escapeHtml(name)} — not found in this export</span>`
    }
    const url = blobUrlFor(attachment, context.blobUrls)
    if (isImageMime(attachment.mime, attachment.name)) {
      return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt || attachment.name)}" />`
    }
    if (isAudioMime(attachment.mime, attachment.name)) {
      return `<audio controls src="${escapeHtml(url)}">Audio: ${escapeHtml(attachment.name)}</audio>`
    }
    const label = isPdf(attachment.mime, attachment.name) ? 'Open PDF' : 'Download'
    return `<a class="attachment-link" href="${escapeHtml(url)}" download="${escapeHtml(attachment.name)}">${escapeHtml(label)}: ${escapeHtml(attachment.name)} (${escapeHtml(formatBytes(attachment.size))})</a>`
  }

  const defaultFence = md.renderer.rules.fence
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const rendered = defaultFence ? defaultFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
    return rendered
  }

  const html = md.render(rewritten)
  const withAudio = html.replace(
    /<a([^>]*data-audio-src="([^"]+)"[^>]*)>([\s\S]*?)<\/a>/g,
    (_match, _attrs, src: string, label: string) =>
      `<audio controls src="${src}"></audio> <span>${label}</span>`,
  )
  const marked = withAudio.replace(
    /<a([^>]*class="missing-link"[^>]*)>([\s\S]*?)<\/a>/g,
    '<a$1>$2 (missing link)</a>',
  )
  const withPlayers = injectStandaloneAttachments(marked, context, lookup)
  return DOMPurify.sanitize(withPlayers, {
    ADD_TAGS: ['audio'],
    ADD_ATTR: ['controls', 'download', 'data-note-path', 'data-missing-link', 'data-audio-src', 'data-audio-name', 'target', 'rel'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|blob):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  })
}

function injectStandaloneAttachments(
  html: string,
  context: RenderContext,
  lookup: ReturnType<typeof attachmentLookup>,
): string {
  const links = extractLinks(context.note.markdown)
  const extras: string[] = []
  for (const link of links) {
    if (link.isImage) continue
    if (isExternalHref(link.href)) continue
    const attachment = findAttachment(context.note.path, link.href, lookup)
    if (!attachment) {
      if (link.href.includes('attachments/') || /\.(png|jpe?g|gif|webp|pdf|mp3|wav|ogg|m4a)$/i.test(link.href)) {
        const name = basename(link.href)
        extras.push(`<p class="missing-attachment">${escapeHtml(name)} — not found in this export</p>`)
      }
      continue
    }
    if (isAudioMime(attachment.mime, attachment.name) && !html.includes('<audio')) {
      const url = blobUrlFor(attachment, context.blobUrls)
      extras.push(
        `<p class="attachment-audio"><audio controls src="${escapeHtml(url)}"></audio> ${escapeHtml(attachment.name)}</p>`,
      )
    } else if (!isImageMime(attachment.mime, attachment.name) && !isAudioMime(attachment.mime, attachment.name) && !html.includes(`download="${attachment.name}"`)) {
      const url = blobUrlFor(attachment, context.blobUrls)
      extras.push(
        `<p><a class="attachment-link" href="${escapeHtml(url)}" download="${escapeHtml(attachment.name)}">${escapeHtml(attachment.name)} (${escapeHtml(formatBytes(attachment.size))})</a></p>`,
      )
    }
  }
  return extras.length ? `${html}${extras.join('')}` : html
}

export function renderMissingLinkLabel(text: string): string {
  return `${text} (missing link)`
}
