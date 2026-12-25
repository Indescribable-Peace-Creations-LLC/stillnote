import {
  clearLibrary,
  deleteCollection,
  deleteNote,
  loadAll,
  putAttachment,
  putCollection,
  putNote,
  putNotes,
  putUnknownFile,
  saveMeta,
} from './db.ts'
import { membershipForNote } from './importer.ts'
import { deriveTitle } from './frontmatter.ts'
import { bytesToBlob } from './exporter.ts'
import type {
  AttachmentRecord,
  CollectionRecord,
  ImportPreview,
  LibraryMeta,
  NoteRecord,
  UnknownFileRecord,
} from './types.ts'

export type LibraryState = {
  notes: NoteRecord[]
  collections: CollectionRecord[]
  attachments: AttachmentRecord[]
  unknownFiles: UnknownFileRecord[]
  meta: LibraryMeta
}

export async function readLibrary(): Promise<LibraryState> {
  return loadAll()
}

function collectionIdFor(name: string): string {
  return `col:${name}`
}

function now(): number {
  return Date.now()
}

export async function commitPreview(
  preview: ImportPreview,
  existing: LibraryState,
  resolutions: Record<string, 'keep' | 'replace'>,
  onProgress?: (done: number, total: number) => void,
): Promise<LibraryState> {
  const collections = [...existing.collections]
  const collectionByName = new Map(collections.map((collection) => [collection.name.toLowerCase(), collection]))

  for (const parsed of preview.collections) {
    const key = parsed.name.toLowerCase()
    if (!collectionByName.has(key)) {
      const record: CollectionRecord = {
        id: collectionIdFor(parsed.name),
        name: parsed.name,
        path: parsed.path,
        createdAt: now(),
      }
      collections.push(record)
      collectionByName.set(key, record)
      await putCollection(record)
    }
  }

  const notesByPath = new Map(existing.notes.map((note) => [note.path, note]))
  const writes: NoteRecord[] = []
  const total = preview.notes.length
  let orderBase = existing.notes.reduce((max, note) => Math.max(max, note.importOrder), 0)

  for (let i = 0; i < preview.notes.length; i += 1) {
    const parsed = preview.notes[i]
    if (!parsed) continue
    const memberNames = membershipForNote(preview, parsed.path)
    const memberIds = memberNames
      .map((name) => collectionByName.get(name.toLowerCase())?.id)
      .filter((id): id is string => Boolean(id))
    const current = notesByPath.get(parsed.path)
    if (!current) {
      orderBase += 1
      const created: NoteRecord = {
        id: parsed.path,
        path: parsed.path,
        title: parsed.title,
        markdown: parsed.markdown,
        importedMarkdown: parsed.markdown,
        hadFrontmatter: parsed.hadFrontmatter,
        malformedFrontmatter: parsed.malformedFrontmatter,
        collections: memberIds,
        importedCollections: memberIds,
        collectionsChangedByUser: false,
        createdAt: parsed.fileDate ?? now(),
        updatedAt: parsed.fileDate ?? now(),
        importOrder: orderBase,
        fileDate: parsed.fileDate,
        trashed: false,
        trashedAt: null,
        origin: 'import',
        userEdited: false,
      }
      writes.push(created)
      notesByPath.set(created.path, created)
    } else if (current.markdown === parsed.markdown) {
      const updated: NoteRecord = {
        ...current,
        importedMarkdown: parsed.markdown,
        importedCollections: memberIds,
        collections: current.collectionsChangedByUser ? current.collections : memberIds,
        malformedFrontmatter: parsed.malformedFrontmatter,
        hadFrontmatter: parsed.hadFrontmatter,
        title: current.userEdited ? current.title : parsed.title,
      }
      writes.push(updated)
      notesByPath.set(updated.path, updated)
    } else {
      const choice = resolutions[parsed.path]
      if ((current.userEdited || current.origin === 'created') && choice !== 'replace') {
        continue
      }
      const replaced: NoteRecord = {
        ...current,
        title: parsed.title,
        markdown: parsed.markdown,
        importedMarkdown: parsed.markdown,
        hadFrontmatter: parsed.hadFrontmatter,
        malformedFrontmatter: parsed.malformedFrontmatter,
        collections: memberIds,
        importedCollections: memberIds,
        collectionsChangedByUser: false,
        updatedAt: now(),
        userEdited: false,
        trashed: false,
        trashedAt: null,
      }
      writes.push(replaced)
      notesByPath.set(replaced.path, replaced)
    }
    if (onProgress && (i % 20 === 0 || i === total - 1)) onProgress(i + 1, total)
  }

  await putNotes(writes)

  for (const attachment of preview.attachments) {
    const record: AttachmentRecord = {
      path: attachment.path,
      name: attachment.name,
      mime: attachment.mime,
      size: attachment.size,
      blob: bytesToBlob(attachment.bytes, attachment.mime),
    }
    await putAttachment(record)
  }

  for (const file of preview.unknownFiles) {
    await putUnknownFile({
      path: file.path,
      blob: bytesToBlob(file.bytes, file.mime),
    })
  }

  const meta: LibraryMeta = {
    exportReport: preview.exportReport ?? existing.meta.exportReport,
    lastImportAt: now(),
    noteCountAtImport: preview.notes.length,
  }
  await saveMeta(meta)
  return readLibrary()
}

export async function saveNoteEdit(note: NoteRecord, markdown: string): Promise<NoteRecord> {
  const updated: NoteRecord = {
    ...note,
    markdown,
    title: deriveTitle(markdown, note.path.split('/').pop() || note.title),
    updatedAt: now(),
    userEdited: true,
  }
  await putNote(updated)
  return updated
}

export async function createNote(existing: NoteRecord[]): Promise<NoteRecord> {
  const stamp = new Date()
  const base = `notes/New note ${stamp.toISOString().replace(/[:.]/g, '-')}.md`
  let path = base
  let n = 2
  const used = new Set(existing.map((note) => note.path))
  while (used.has(path)) {
    path = `notes/New note ${stamp.toISOString().replace(/[:.]/g, '-')}-${n}.md`
    n += 1
  }
  const markdown = '# New note\n\n'
  const record: NoteRecord = {
    id: path,
    path,
    title: 'New note',
    markdown,
    importedMarkdown: null,
    hadFrontmatter: false,
    malformedFrontmatter: false,
    collections: [],
    importedCollections: [],
    collectionsChangedByUser: false,
    createdAt: now(),
    updatedAt: now(),
    importOrder: existing.reduce((max, note) => Math.max(max, note.importOrder), 0) + 1,
    fileDate: null,
    trashed: false,
    trashedAt: null,
    origin: 'created',
    userEdited: true,
  }
  await putNote(record)
  return record
}

export async function setNoteCollections(note: NoteRecord, collectionIds: string[]): Promise<NoteRecord> {
  const updated: NoteRecord = {
    ...note,
    collections: [...new Set(collectionIds)],
    collectionsChangedByUser: true,
    updatedAt: now(),
  }
  await putNote(updated)
  return updated
}

export async function trashNote(note: NoteRecord): Promise<NoteRecord> {
  const updated = { ...note, trashed: true, trashedAt: now(), updatedAt: now() }
  await putNote(updated)
  return updated
}

export async function restoreNote(note: NoteRecord): Promise<NoteRecord> {
  const updated = { ...note, trashed: false, trashedAt: null, updatedAt: now() }
  await putNote(updated)
  return updated
}

export async function permanentlyDeleteNote(id: string): Promise<void> {
  await deleteNote(id)
}

export async function createCollection(name: string): Promise<CollectionRecord> {
  const record: CollectionRecord = {
    id: collectionIdFor(name),
    name,
    path: `collections/${name}.md`,
    createdAt: now(),
  }
  await putCollection(record)
  return record
}

export async function renameCollection(
  collection: CollectionRecord,
  name: string,
  notes: NoteRecord[],
): Promise<void> {
  const next: CollectionRecord = {
    ...collection,
    id: collectionIdFor(name),
    name,
    path: `collections/${name}.md`,
  }
  await deleteCollection(collection.id)
  await putCollection(next)
  const updated = notes
    .filter((note) => note.collections.includes(collection.id) || note.importedCollections.includes(collection.id))
    .map((note) => ({
      ...note,
      collections: note.collections.map((id) => (id === collection.id ? next.id : id)),
      importedCollections: note.importedCollections.map((id) => (id === collection.id ? next.id : id)),
    }))
  await putNotes(updated)
}

export async function removeCollection(collection: CollectionRecord, notes: NoteRecord[]): Promise<void> {
  await deleteCollection(collection.id)
  const updated = notes
    .filter((note) => note.collections.includes(collection.id) || note.importedCollections.includes(collection.id))
    .map((note) => ({
      ...note,
      collections: note.collections.filter((id) => id !== collection.id),
      importedCollections: note.importedCollections.filter((id) => id !== collection.id),
      collectionsChangedByUser: true,
    }))
  await putNotes(updated)
}

export async function wipeLibrary(): Promise<void> {
  await clearLibrary()
}
