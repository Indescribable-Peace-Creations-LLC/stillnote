import {
  basename,
  dirname,
  extname,
  isAudioMime,
  isImageMime,
  isPdf,
  looksLikeMarkdown,
  mimeFromName,
  normalizePath,
  resolveRelative,
  stem,
} from './paths.ts'
import { deriveTitle, frontmatterCollections, parseFrontmatter } from './frontmatter.ts'
import {
  buildNoteIndex,
  extractLinks,
  looksLikeNoteHref,
  resolveNoteTarget,
} from './links.ts'
import { bytesText, detectInputKind, unzipArchive } from './zip.ts'
import {
  ImportError,
  type ArchiveEntry,
  type DuplicateFilenameGroup,
  type ImportPreview,
  type MissingAttachment,
  type ParsedBinary,
  type ParsedCollection,
  type ParsedNote,
  type ProgressFn,
  type ResolvedNoteLink,
  type SkippedFile,
} from './types.ts'

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

function decodeText(bytes: Uint8Array): string {
  return bytesText(bytes)
}

function isProbablyText(bytes: Uint8Array): boolean {
  const sample = bytes.slice(0, Math.min(bytes.length, 800))
  let weird = 0
  for (const value of sample) {
    if (value === 0) return false
    if (value < 9 || (value > 13 && value < 32)) weird += 1
  }
  return weird / Math.max(sample.length, 1) < 0.3
}

export function findExportRoot(paths: string[]): { root: string; hasNotesDir: boolean } {
  const normalized = paths.map(normalizePath)
  if (normalized.some((path) => path === 'notes' || path.startsWith('notes/'))) {
    return { root: '', hasNotesDir: true }
  }
  const outer = new Set<string>()
  for (const path of normalized) {
    const parts = path.split('/')
    if (parts.length >= 2 && parts[1] === 'notes') outer.add(parts[0] ?? '')
  }
  if (outer.size === 1) {
    const root = [...outer][0] ?? ''
    return { root, hasNotesDir: true }
  }
  return { root: '', hasNotesDir: false }
}

function stripRoot(path: string, root: string): string {
  if (!root) return path
  if (path === root) return ''
  if (path.startsWith(`${root}/`)) return path.slice(root.length + 1)
  return path
}

function toBinary(path: string, bytes: Uint8Array): ParsedBinary {
  const name = basename(path)
  return {
    path,
    name,
    mime: mimeFromName(name),
    size: bytes.byteLength,
    bytes,
  }
}

function duplicateGroups(notes: ParsedNote[]): DuplicateFilenameGroup[] {
  const groups = new Map<string, string[]>()
  for (const note of notes) {
    const key = basename(note.path).toLowerCase()
    const list = groups.get(key) ?? []
    list.push(note.path)
    groups.set(key, list)
  }
  return [...groups.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([filename, paths]) => ({ filename, paths }))
}

function resolveAttachmentPath(
  fromPath: string,
  href: string,
  attachments: Map<string, ParsedBinary>,
  attachmentsLower: Map<string, ParsedBinary>,
): { found: ParsedBinary | null; resolvedPath: string } {
  const resolved = resolveRelative(fromPath, href)
  if (!resolved) return { found: null, resolvedPath: href }
  const direct = attachments.get(resolved) ?? attachmentsLower.get(resolved.toLowerCase()) ?? null
  if (direct) return { found: direct, resolvedPath: direct.path }

  const file = basename(resolved)
  for (const attachment of attachments.values()) {
    if (basename(attachment.path) === file || basename(attachment.path).toLowerCase() === file.toLowerCase()) {
      return { found: attachment, resolvedPath: attachment.path }
    }
  }
  return { found: null, resolvedPath: resolved }
}

function looksLikeAttachmentHref(href: string): boolean {
  if (/^(https?:|mailto:|tel:|data:|blob:)/i.test(href)) return false
  const path = href.split('#')[0]?.split('?')[0] ?? href
  const ext = extname(path)
  if (!ext || ext === '.md' || ext === '.markdown') return path.includes('attachments/')
  return true
}

export async function buildPreview(
  entries: ArchiveEntry[],
  sourceLabel: string,
  onProgress?: ProgressFn,
): Promise<ImportPreview> {
  if (entries.length === 0) {
    throw new ImportError(
      'no-notes',
      'This archive has no files Stillnote can import. Expected a Mem export with notes/*.md, or loose Markdown files.',
    )
  }

  const { root, hasNotesDir } = findExportRoot(entries.map((entry) => entry.path))
  const skippedFiles: SkippedFile[] = []
  const unclassified: string[] = []
  const notes: ParsedNote[] = []
  const collectionFiles: Array<{ path: string; markdown: string }> = []
  const attachments: ParsedBinary[] = []
  const unknownFiles: ParsedBinary[] = []
  let exportReport: string | null = null

  const total = entries.length
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    if (!entry) continue
    const relative = stripRoot(entry.path, root)
    if (!relative) continue

    if (relative === 'export-report.md' || relative.endsWith('/export-report.md')) {
      exportReport = decodeText(entry.bytes)
      continue
    }

    if (hasNotesDir && (relative === 'notes' || relative.startsWith('notes/'))) {
      if (looksLikeMarkdown(relative)) {
        const markdown = decodeText(entry.bytes)
        const parsed = parseFrontmatter(markdown)
        notes.push({
          path: relative,
          markdown,
          title: deriveTitle(markdown, basename(relative)),
          hadFrontmatter: parsed.hadDelimiters && !parsed.malformed,
          malformedFrontmatter: parsed.malformed,
          frontmatterCollections: frontmatterCollections(markdown),
          fileDate: entry.fileDate,
        })
      } else {
        attachments.push(toBinary(relative, entry.bytes))
      }
    } else if (relative === 'collections' || relative.startsWith('collections/')) {
      if (isProbablyText(entry.bytes)) {
        collectionFiles.push({ path: relative, markdown: decodeText(entry.bytes) })
      } else {
        skippedFiles.push({ path: relative, reason: 'Collection index is not readable text' })
      }
    } else if (relative === 'attachments' || relative.startsWith('attachments/')) {
      attachments.push(toBinary(relative, entry.bytes))
    } else if (!hasNotesDir && looksLikeMarkdown(relative) && !relative.includes('/')) {
      const markdown = decodeText(entry.bytes)
      const parsed = parseFrontmatter(markdown)
      notes.push({
        path: `notes/${basename(relative)}`,
        markdown,
        title: deriveTitle(markdown, basename(relative)),
        hadFrontmatter: parsed.hadDelimiters && !parsed.malformed,
        malformedFrontmatter: parsed.malformed,
        frontmatterCollections: frontmatterCollections(markdown),
        fileDate: entry.fileDate,
      })
      unclassified.push(relative)
    } else if (!hasNotesDir && looksLikeMarkdown(relative)) {
      const markdown = decodeText(entry.bytes)
      const parsed = parseFrontmatter(markdown)
      const notePath = relative.startsWith('notes/') ? relative : `notes/${relative}`
      notes.push({
        path: notePath,
        markdown,
        title: deriveTitle(markdown, basename(relative)),
        hadFrontmatter: parsed.hadDelimiters && !parsed.malformed,
        malformedFrontmatter: parsed.malformed,
        frontmatterCollections: frontmatterCollections(markdown),
        fileDate: entry.fileDate,
      })
    } else if (looksLikeMarkdown(relative)) {
      unclassified.push(relative)
      unknownFiles.push(toBinary(relative, entry.bytes))
    } else {
      unknownFiles.push(toBinary(relative, entry.bytes))
    }

    if (onProgress && (i % 25 === 0 || i === total - 1)) {
      onProgress(i + 1, total, 'Reading files')
      await yieldToUi()
    }
  }

  if (notes.length === 0) {
    throw new ImportError(
      'no-notes',
      'No Markdown notes were found. Stillnote expected notes/*.md from a Mem “My Computer” export, or loose .md files.',
    )
  }

  const index = buildNoteIndex(notes)
  const collections: ParsedCollection[] = collectionFiles.map((file) => {
    const name = stem(file.path)
    const memberPaths: string[] = []
    for (const link of extractLinks(file.markdown)) {
      if (link.isImage) continue
      const target = resolveNoteTarget(file.path, link, index)
      if (target && !memberPaths.includes(target)) memberPaths.push(target)
    }
    return { name, path: file.path, markdown: file.markdown, memberPaths }
  })

  const collectionNames = new Set(collections.map((collection) => collection.name.toLowerCase()))
  for (const note of notes) {
    for (const name of note.frontmatterCollections) {
      if (![...collectionNames].includes(name.toLowerCase())) {
        collections.push({
          name,
          path: `collections/${name}.md`,
          markdown: `# ${name}\n`,
          memberPaths: [],
        })
        collectionNames.add(name.toLowerCase())
      }
      const collection = collections.find((item) => item.name.toLowerCase() === name.toLowerCase())
      if (collection && !collection.memberPaths.includes(note.path)) {
        collection.memberPaths.push(note.path)
      }
    }
  }

  const attachmentMap = new Map(attachments.map((file) => [file.path, file]))
  const attachmentLower = new Map(attachments.map((file) => [file.path.toLowerCase(), file]))
  const unresolvedLinks: ResolvedNoteLink[] = []
  const missingAttachments: MissingAttachment[] = []

  const scanFiles = [
    ...notes.map((note) => ({ path: note.path, markdown: note.markdown })),
    ...collections.map((collection) => ({ path: collection.path, markdown: collection.markdown })),
  ]

  for (const file of scanFiles) {
    for (const link of extractLinks(file.markdown)) {
      if (link.isImage || looksLikeAttachmentHref(link.href)) {
        if (/^(https?:|mailto:|data:|blob:)/i.test(link.href)) continue
        const resolved = resolveAttachmentPath(file.path, link.href, attachmentMap, attachmentLower)
        if (!resolved.found && looksLikeAttachmentHref(link.href) && !looksLikeNoteHref(link.href, link.kind)) {
          missingAttachments.push({
            notePath: file.path,
            href: link.href,
            resolvedPath: resolved.resolvedPath,
          })
        }
        continue
      }
      if (!looksLikeNoteHref(link.href, link.kind) && link.kind !== 'wiki') continue
      const target = resolveNoteTarget(file.path, link, index)
      if (!target) {
        unresolvedLinks.push({
          sourcePath: file.path,
          href: link.href,
          text: link.text,
          targetPath: null,
          unresolved: true,
        })
      }
    }
  }

  const imageCount = attachments.filter((file) => isImageMime(file.mime, file.name)).length
  const pdfCount = attachments.filter((file) => isPdf(file.mime, file.name)).length
  const audioCount = attachments.filter((file) => isAudioMime(file.mime, file.name)).length

  return {
    notes,
    collections,
    attachments,
    unknownFiles,
    exportReport,
    unresolvedLinks,
    missingAttachments,
    duplicateFilenames: duplicateGroups(notes),
    skippedFiles,
    malformedFrontmatterPaths: notes.filter((note) => note.malformedFrontmatter).map((note) => note.path),
    unclassified,
    imageCount,
    pdfCount,
    audioCount,
    outerFolder: root || null,
    sourceLabel,
  }
}

export async function previewZip(
  bytes: Uint8Array,
  filename: string,
  onProgress?: ProgressFn,
): Promise<ImportPreview> {
  onProgress?.(0, 1, 'Opening archive')
  const kind = detectInputKind(bytes, filename)
  if (kind === 'enex') {
    throw new ImportError(
      'enex',
      'This file is an ENEX export (Apple Notes, Bear, or Evernote). Stillnote v1 imports the Markdown ZIP from Mem’s “My Computer” export, not ENEX. In Mem, export with Settings → Exports → My Computer, then drop that ZIP here.',
    )
  }
  if (kind === 'markdown') {
    return buildPreview(
      [{ path: basename(filename) || 'note.md', bytes, fileDate: null }],
      filename,
      onProgress,
    )
  }
  const entries = unzipArchive(bytes)
  const nestedEnex = entries.find((entry) => entry.path.toLowerCase().endsWith('.enex'))
  if (nestedEnex && entries.every((entry) => !looksLikeMarkdown(entry.path))) {
    throw new ImportError(
      'enex',
      'This ZIP contains an ENEX file. Stillnote v1 imports the Markdown ZIP from Mem’s “My Computer” export, not ENEX.',
    )
  }
  return buildPreview(entries, filename, onProgress)
}

export async function previewEntries(
  entries: ArchiveEntry[],
  sourceLabel: string,
  onProgress?: ProgressFn,
): Promise<ImportPreview> {
  return buildPreview(entries, sourceLabel, onProgress)
}

export function membershipForNote(preview: ImportPreview, notePath: string): string[] {
  const names: string[] = []
  for (const collection of preview.collections) {
    if (collection.memberPaths.includes(notePath)) names.push(collection.name)
  }
  const note = preview.notes.find((item) => item.path === notePath)
  if (note) {
    for (const name of note.frontmatterCollections) {
      if (!names.some((existing) => existing.toLowerCase() === name.toLowerCase())) names.push(name)
    }
  }
  return names
}

export function disambiguatedTitle(note: ParsedNote, notes: ParsedNote[]): string {
  const sameTitle = notes.filter((item) => item.title === note.title)
  const sameName = notes.filter((item) => basename(item.path).toLowerCase() === basename(note.path).toLowerCase())
  if (sameTitle.length > 1 || sameName.length > 1) {
    const folder = dirname(note.path)
    return folder ? `${note.title} (${folder})` : note.title
  }
  return note.title
}
