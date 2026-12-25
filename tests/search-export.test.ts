import { describe, expect, it } from 'vitest'
import { previewZip } from '../src/lib/importer.ts'
import { commitPreview, readLibrary, wipeLibrary } from '../src/lib/library.ts'
import { createSearchIndex, searchNotes } from '../src/lib/search.ts'
import { exportLibraryZip, noteMarkdownForExport } from '../src/lib/exporter.ts'
import { unzipArchive, bytesText } from '../src/lib/zip.ts'
import { buildSmallZip } from '../src/lib/sample.ts'
import { planImport } from '../src/lib/plan.ts'
import type { NoteRecord } from '../src/lib/types.ts'

async function importSmall() {
  await wipeLibrary()
  const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
  const empty = await readLibrary()
  return commitPreview(preview, empty, {})
}

describe('search', () => {
  it('finds title and body words, requires every word, and respects collection scope', async () => {
    const library = await importSmall()
    const index = createSearchIndex(library.notes)
    const titleHits = searchNotes(index, library.notes, 'Welcome', 'all')
    expect(titleHits.some((hit) => hit.title.includes('Welcome'))).toBe(true)
    const bodyHits = searchNotes(index, library.notes, 'migration', 'all')
    expect(bodyHits.some((hit) => hit.snippet.toLowerCase().includes('migration'))).toBe(true)
    const multi = searchNotes(index, library.notes, 'Meeting notes', 'all')
    expect(multi.length).toBeGreaterThan(0)
    const work = library.collections.find((collection) => collection.name === 'Work')!
    const scoped = searchNotes(index, library.notes, 'Welcome', work.id)
    expect(scoped.every((hit) => library.notes.find((note) => note.id === hit.id)?.collections.includes(work.id))).toBe(true)
    expect(searchNotes(index, library.notes, 'zzzz-no-match', 'all')).toHaveLength(0)
    expect(searchNotes(index, library.notes, '(*[', 'all')).toHaveLength(0)
    expect(searchNotes(index, library.notes, '☕', 'all').length).toBeGreaterThan(0)
  })
})

describe('editing and re-import planning', () => {
  it('marks an edited note as a conflict when a newer export changes it', async () => {
    const library = await importSmall()
    const welcome = library.notes.find((note) => note.path === 'notes/Welcome.md')!
    const edited = { ...welcome, markdown: `${welcome.markdown}\nEdited in Stillnote.\n`, userEdited: true }
    const newer = await previewZip(buildSmallZip(), 'mem-small.zip')
    newer.notes = newer.notes.map((note) =>
      note.path === 'notes/Welcome.md' ? { ...note, markdown: `${note.markdown}\nChanged in export.\n` } : note,
    )
    const plan = planImport(newer, library.notes.map((note) => (note.path === edited.path ? edited : note)))
    expect(plan.conflicts.some((conflict) => conflict.path === 'notes/Welcome.md')).toBe(true)
  })
})

describe('export round trip', () => {
  it('writes notes, collections, attachments, unknown files, and export-report', async () => {
    const library = await importSmall()
    const zip = await exportLibraryZip(library)
    const entries = unzipArchive(zip)
    const paths = entries.map((entry) => entry.path)
    expect(paths.some((path) => path.startsWith('notes/') && path.endsWith('.md'))).toBe(true)
    expect(paths.some((path) => path.startsWith('collections/'))).toBe(true)
    expect(paths.some((path) => path.startsWith('attachments/'))).toBe(true)
    expect(paths).toContain('export-report.md')
    expect(paths).toContain('metadata.json')
    const welcome = entries.find((entry) => entry.path === 'notes/Welcome.md')
    expect(bytesText(welcome!.bytes)).toContain('# Welcome to the sample export')
  })

  it('re-imports an export with the same note count, membership, and attachments', async () => {
    const library = await importSmall()
    const zip = await exportLibraryZip(library)
    const preview = await previewZip(zip, 'stillnote-export.zip')
    expect(preview.notes).toHaveLength(12)
    expect(preview.attachments).toHaveLength(4)
    const project = preview.collections.filter((collection) => collection.memberPaths.includes('notes/Project Plan.md'))
    expect(project.map((collection) => collection.name).sort()).toEqual(['Ideas', 'Work'])
    const again = await previewZip(buildSmallZip(), 'mem-small.zip')
    const plan = planImport(again, library.notes)
    expect(plan.newNotes).toHaveLength(0)
    expect(plan.conflicts).toHaveLength(0)
  })

  it('adds collections frontmatter only when the note had none and membership changed', () => {
    const note: NoteRecord = {
      id: 'notes/No Heading.md',
      path: 'notes/No Heading.md',
      title: 'No Heading',
      markdown: 'Just a body with no heading.\n',
      importedMarkdown: 'Just a body with no heading.\n',
      hadFrontmatter: false,
      malformedFrontmatter: false,
      collections: ['col:Work'],
      importedCollections: [],
      collectionsChangedByUser: true,
      createdAt: 1,
      updatedAt: 1,
      importOrder: 1,
      fileDate: null,
      trashed: false,
      trashedAt: null,
      origin: 'import',
      userEdited: false,
    }
    const exported = noteMarkdownForExport(note, ['Work'])
    expect(exported.startsWith('---\ncollections:')).toBe(true)
    expect(exported).toContain('Just a body with no heading.')
    const untouched = noteMarkdownForExport({ ...note, collectionsChangedByUser: false }, ['Work'])
    expect(untouched).toBe(note.markdown)
  })
})
