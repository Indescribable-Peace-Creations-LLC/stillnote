import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  AttachmentRecord,
  CollectionRecord,
  LibraryMeta,
  NoteRecord,
  UnknownFileRecord,
} from './types.ts'

interface StillnoteDb extends DBSchema {
  notes: { key: string; value: NoteRecord }
  collections: { key: string; value: CollectionRecord }
  attachments: { key: string; value: AttachmentRecord }
  unknownFiles: { key: string; value: UnknownFileRecord }
  meta: { key: string; value: LibraryMeta | string | number | null }
}

const DB_NAME = 'stillnote'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<StillnoteDb>> | null = null
let memoryFallback = false

const memory = {
  notes: new Map<string, NoteRecord>(),
  collections: new Map<string, CollectionRecord>(),
  attachments: new Map<string, AttachmentRecord>(),
  unknownFiles: new Map<string, UnknownFileRecord>(),
  meta: {
    exportReport: null,
    lastImportAt: null,
    noteCountAtImport: 0,
  } as LibraryMeta,
}

export function usingMemoryStore(): boolean {
  return memoryFallback
}

export async function openLibrary(): Promise<void> {
  if (memoryFallback) return
  if (dbPromise) {
    await dbPromise
    return
  }
  dbPromise = openDB<StillnoteDb>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore('notes', { keyPath: 'id' })
      db.createObjectStore('collections', { keyPath: 'id' })
      db.createObjectStore('attachments', { keyPath: 'path' })
      db.createObjectStore('unknownFiles', { keyPath: 'path' })
      db.createObjectStore('meta')
    },
  })
  try {
    await dbPromise
  } catch {
    memoryFallback = true
    dbPromise = null
  }
}

async function db(): Promise<IDBPDatabase<StillnoteDb> | null> {
  await openLibrary()
  if (memoryFallback || !dbPromise) return null
  return dbPromise
}

export async function loadAll(): Promise<{
  notes: NoteRecord[]
  collections: CollectionRecord[]
  attachments: AttachmentRecord[]
  unknownFiles: UnknownFileRecord[]
  meta: LibraryMeta
}> {
  const database = await db()
  if (!database) {
    return {
      notes: [...memory.notes.values()],
      collections: [...memory.collections.values()],
      attachments: [...memory.attachments.values()],
      unknownFiles: [...memory.unknownFiles.values()],
      meta: memory.meta,
    }
  }
  const [notes, collections, attachments, unknownFiles, meta] = await Promise.all([
    database.getAll('notes'),
    database.getAll('collections'),
    database.getAll('attachments'),
    database.getAll('unknownFiles'),
    database.get('meta', 'library'),
  ])
  return {
    notes,
    collections,
    attachments,
    unknownFiles,
    meta: (meta as LibraryMeta | undefined) ?? {
      exportReport: null,
      lastImportAt: null,
      noteCountAtImport: 0,
    },
  }
}

export async function putNote(note: NoteRecord): Promise<void> {
  const database = await db()
  if (!database) {
    memory.notes.set(note.id, note)
    return
  }
  await database.put('notes', note)
}

export async function putNotes(notes: NoteRecord[]): Promise<void> {
  const database = await db()
  if (!database) {
    for (const note of notes) memory.notes.set(note.id, note)
    return
  }
  const tx = database.transaction('notes', 'readwrite')
  for (const note of notes) await tx.store.put(note)
  await tx.done
}

export async function deleteNote(id: string): Promise<void> {
  const database = await db()
  if (!database) {
    memory.notes.delete(id)
    return
  }
  await database.delete('notes', id)
}

export async function putCollection(collection: CollectionRecord): Promise<void> {
  const database = await db()
  if (!database) {
    memory.collections.set(collection.id, collection)
    return
  }
  await database.put('collections', collection)
}

export async function deleteCollection(id: string): Promise<void> {
  const database = await db()
  if (!database) {
    memory.collections.delete(id)
    return
  }
  await database.delete('collections', id)
}

export async function putAttachment(attachment: AttachmentRecord): Promise<void> {
  const database = await db()
  if (!database) {
    memory.attachments.set(attachment.path, attachment)
    return
  }
  await database.put('attachments', attachment)
}

export async function putUnknownFile(file: UnknownFileRecord): Promise<void> {
  const database = await db()
  if (!database) {
    memory.unknownFiles.set(file.path, file)
    return
  }
  await database.put('unknownFiles', file)
}

export async function saveMeta(meta: LibraryMeta): Promise<void> {
  const database = await db()
  if (!database) {
    memory.meta = meta
    return
  }
  await database.put('meta', meta, 'library')
}

export async function clearLibrary(): Promise<void> {
  const database = await db()
  memory.notes.clear()
  memory.collections.clear()
  memory.attachments.clear()
  memory.unknownFiles.clear()
  memory.meta = { exportReport: null, lastImportAt: null, noteCountAtImport: 0 }
  if (!database) return
  const tx = database.transaction(
    ['notes', 'collections', 'attachments', 'unknownFiles', 'meta'],
    'readwrite',
  )
  await Promise.all([
    tx.objectStore('notes').clear(),
    tx.objectStore('collections').clear(),
    tx.objectStore('attachments').clear(),
    tx.objectStore('unknownFiles').clear(),
    tx.objectStore('meta').clear(),
  ])
  await tx.done
}

export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
