import { addCollectionsFrontmatter } from './frontmatter.ts'
import { encodePathForMarkdown, relativeFrom } from './paths.ts'
import { textBytes, zipArchive } from './zip.ts'
import type {
  AttachmentRecord,
  CollectionRecord,
  LibraryMeta,
  NoteRecord,
  UnknownFileRecord,
} from './types.ts'

export function bytesToBlob(bytes: Uint8Array, mime: string): Blob {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: mime })
}

export function zipBlob(bytes: Uint8Array): Blob {
  return bytesToBlob(bytes, 'application/zip')
}

export function exportFileName(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `stillnote-export-${year}-${month}-${day}.zip`
}

export function noteMarkdownForExport(note: NoteRecord, collectionNames: string[]): string {
  let markdown = note.markdown
  if (
    !note.hadFrontmatter &&
    note.collectionsChangedByUser &&
    collectionNames.length > 0
  ) {
    markdown = addCollectionsFrontmatter(markdown, collectionNames)
  }
  return markdown
}

export function buildCollectionIndex(
  collection: CollectionRecord,
  notes: NoteRecord[],
): string {
  const members = notes
    .filter((note) => !note.trashed && note.collections.includes(collection.id))
    .sort((a, b) => a.title.localeCompare(b.title))
  const lines = [`# ${collection.name}`, '']
  for (const note of members) {
    const href = encodePathForMarkdown(relativeFrom(`collections/${collection.name}.md`, note.path))
    lines.push(`- [${note.title}](${href})`)
  }
  lines.push('')
  return lines.join('\n')
}

export async function exportLibraryZip(input: {
  notes: NoteRecord[]
  collections: CollectionRecord[]
  attachments: AttachmentRecord[]
  unknownFiles: UnknownFileRecord[]
  meta?: LibraryMeta
  exportReport?: string | null
}): Promise<Uint8Array> {
  const exportReport = input.exportReport ?? input.meta?.exportReport ?? null
  const files: Record<string, Uint8Array> = {}
  const liveNotes = input.notes.filter((note) => !note.trashed)
  const collectionNameById = new Map(input.collections.map((collection) => [collection.id, collection.name]))

  for (const note of liveNotes) {
    const names = note.collections
      .map((id) => collectionNameById.get(id))
      .filter((name): name is string => Boolean(name))
    files[note.path] = textBytes(noteMarkdownForExport(note, names))
  }

  for (const collection of input.collections) {
    files[`collections/${collection.name}.md`] = textBytes(buildCollectionIndex(collection, liveNotes))
  }

  for (const attachment of input.attachments) {
    files[attachment.path] = new Uint8Array(await attachment.blob.arrayBuffer())
  }

  for (const file of input.unknownFiles) {
    if (!files[file.path]) {
      files[file.path] = new Uint8Array(await file.blob.arrayBuffer())
    }
  }

  if (exportReport !== null) {
    files['export-report.md'] = textBytes(exportReport)
  }

  return zipArchive(files)
}

export function singleNoteMarkdown(note: NoteRecord): string {
  return note.markdown
}

export function singleNoteFileName(note: NoteRecord): string {
  const base = note.path.split('/').pop() || `${note.title}.md`
  return base.endsWith('.md') ? base : `${base}.md`
}
