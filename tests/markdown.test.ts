/** @vitest-environment jsdom */
import { beforeAll, describe, expect, it } from 'vitest'
import { previewZip } from '../src/lib/importer.ts'
import { renderMarkdown } from '../src/lib/markdown.ts'
import { buildSmallZip, buildXssZip } from '../src/lib/sample.ts'
import { bytesToBlob } from '../src/lib/exporter.ts'
import type { AttachmentRecord, NoteRecord } from '../src/lib/types.ts'

function asNote(path: string, markdown: string, title: string): NoteRecord {
  return {
    id: path,
    path,
    title,
    markdown,
    importedMarkdown: markdown,
    hadFrontmatter: false,
    malformedFrontmatter: false,
    collections: [],
    importedCollections: [],
    collectionsChangedByUser: false,
    createdAt: 1,
    updatedAt: 1,
    importOrder: 1,
    fileDate: null,
    trashed: false,
    trashedAt: null,
    origin: 'import',
    userEdited: false,
  }
}

describe('markdown rendering', () => {
  beforeAll(() => {
    URL.createObjectURL = () => 'blob:stillnote-test'
    URL.revokeObjectURL = () => undefined
  })

  it('renders images, audio, PDFs, note links, and missing attachments', async () => {
    const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
    const notes = preview.notes.map((note) => asNote(note.path, note.markdown, note.title))
    const attachments: AttachmentRecord[] = preview.attachments.map((file) => ({
      path: file.path,
      name: file.name,
      mime: file.mime,
      size: file.size,
      blob: bytesToBlob(file.bytes, file.mime),
    }))
    const welcome = notes.find((note) => note.path === 'notes/Welcome.md')!
    const html = renderMarkdown(welcome.markdown, {
      note: welcome,
      notes,
      attachments,
      blobUrls: new Map(),
    })
    expect(html).toContain('<img')
    expect(html).not.toContain('![chart]')
    expect(html).toContain('data-note-path="notes/Meeting notes.md"')
    expect(html).toContain('data-note-path="notes/Project Plan.md"')

    const meeting = notes.find((note) => note.path === 'notes/Meeting notes.md')!
    const meetingHtml = renderMarkdown(meeting.markdown, {
      note: meeting,
      notes,
      attachments,
      blobUrls: new Map(),
    })
    expect(meetingHtml).toContain('<audio')

    const plan = notes.find((note) => note.path === 'notes/Project Plan.md')!
    const planHtml = renderMarkdown(plan.markdown, {
      note: plan,
      notes,
      attachments,
      blobUrls: new Map(),
    })
    expect(planHtml).toContain('brief.pdf')

    const broken = notes.find((note) => note.path === 'notes/Broken.md')!
    const brokenHtml = renderMarkdown(broken.markdown, {
      note: broken,
      notes,
      attachments,
      blobUrls: new Map(),
    })
    expect(brokenHtml).toContain('not found in this export')
    expect(brokenHtml).toContain('missing link')
  })

  it('sanitizes script tags and javascript links', async () => {
    const preview = await previewZip(buildXssZip(), 'xss-note.zip')
    const parsed = preview.notes[0]!
    const note = asNote(parsed.path, parsed.markdown, parsed.title)
    const html = renderMarkdown(note.markdown, {
      note,
      notes: [note],
      attachments: [],
      blobUrls: new Map(),
    })
    expect(html.toLowerCase()).not.toContain('<script')
    expect(html.toLowerCase()).not.toMatch(/href\s*=\s*["']javascript:/)
    expect(html.toLowerCase()).not.toMatch(/<img[^>]*onerror/)
    expect(html.toLowerCase()).not.toMatch(/<[^>]+onerror\s*=/)
  })
})
