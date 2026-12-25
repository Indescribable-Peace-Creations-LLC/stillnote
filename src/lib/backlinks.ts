import { extractLinks, resolveNoteTarget, buildNoteIndex } from './links.ts'
import type { CollectionRecord, NoteRecord } from './types.ts'

export type Backlink = {
  kind: 'note' | 'collection'
  id: string
  title: string
  path: string
}

export function computeBacklinks(
  target: NoteRecord,
  notes: NoteRecord[],
  collections: CollectionRecord[],
  collectionMarkdown: Map<string, string>,
): Backlink[] {
  const live = notes.filter((note) => !note.trashed)
  const index = buildNoteIndex(live)
  const links: Backlink[] = []

  for (const note of live) {
    if (note.path === target.path) continue
    for (const link of extractLinks(note.markdown)) {
      if (link.isImage) continue
      const resolved = resolveNoteTarget(note.path, link, index)
      if (resolved === target.path) {
        links.push({ kind: 'note', id: note.id, title: note.title, path: note.path })
        break
      }
    }
  }

  for (const collection of collections) {
    const markdown = collectionMarkdown.get(collection.id) ?? `# ${collection.name}\n`
    const fakePath = collection.path ?? `collections/${collection.name}.md`
    for (const link of extractLinks(markdown)) {
      if (link.isImage) continue
      const resolved = resolveNoteTarget(fakePath, link, index)
      if (resolved === target.path) {
        links.push({
          kind: 'collection',
          id: collection.id,
          title: collection.name,
          path: fakePath,
        })
        break
      }
    }
    if (target.collections.includes(collection.id) && !links.some((item) => item.id === collection.id)) {
      links.push({
        kind: 'collection',
        id: collection.id,
        title: collection.name,
        path: collection.path ?? `collections/${collection.name}.md`,
      })
    }
  }

  return links
}
