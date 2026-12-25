import { describe, expect, it } from 'vitest'
import { previewEntries, previewZip } from '../src/lib/importer.ts'
import { extractLinks, resolveNoteTarget, buildNoteIndex } from '../src/lib/links.ts'
import { deriveTitle, parseFrontmatter } from '../src/lib/frontmatter.ts'
import {
  buildDuplicatesZip,
  buildLargeZip,
  buildMissingOptionalZip,
  buildOuterFolderZip,
  buildSmallZip,
  corruptZipBytes,
  enexBytes,
  renamedPdfBytes,
  unzippedSmallEntries,
} from '../src/lib/sample.ts'
import { ImportError } from '../src/lib/types.ts'
import { largeWav } from '../src/lib/binaries.ts'
import { zipArchive } from '../src/lib/zip.ts'

describe('Mem ZIP importer', () => {
  it('parses the small synthetic export at the ZIP root', async () => {
    const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
    expect(preview.notes).toHaveLength(12)
    expect(preview.collections.map((collection) => collection.name).sort()).toEqual(['Ideas', 'Personal', 'Work'])
    expect(preview.attachments).toHaveLength(4)
    expect(preview.imageCount).toBe(2)
    expect(preview.pdfCount).toBe(1)
    expect(preview.audioCount).toBe(1)
    expect(preview.exportReport).toContain('Export report')
    expect(preview.unresolvedLinks.length).toBeGreaterThan(0)
    expect(preview.missingAttachments.length).toBeGreaterThan(0)
    expect(preview.unknownFiles.some((file) => file.path === 'metadata.json')).toBe(true)
    const welcome = preview.notes.find((note) => note.path === 'notes/Welcome.md')
    expect(welcome?.markdown).toContain('# Welcome to the sample export')
  })

  it('finds notes inside one outer folder', async () => {
    const preview = await previewZip(buildOuterFolderZip(), 'mem-outer-folder.zip')
    expect(preview.outerFolder).toBe('Mem Export 2026-12-20')
    expect(preview.notes).toHaveLength(12)
    expect(preview.notes.every((note) => note.path.startsWith('notes/'))).toBe(true)
  })

  it('imports an unzipped folder listing', async () => {
    const preview = await previewEntries(
      unzippedSmallEntries().map((entry) => ({ ...entry, fileDate: null })),
      'mem-unzipped',
    )
    expect(preview.notes).toHaveLength(12)
  })

  it('treats missing collections, attachments, and export-report as optional', async () => {
    const preview = await previewZip(buildMissingOptionalZip(), 'solo.zip')
    expect(preview.notes).toHaveLength(1)
    expect(preview.collections).toHaveLength(0)
    expect(preview.attachments).toHaveLength(0)
    expect(preview.exportReport).toBeNull()
  })

  it('derives titles from frontmatter, then heading, then filename', async () => {
    const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
    expect(preview.notes.find((note) => note.path === 'notes/Project Plan.md')?.title).toBe('Project Plan')
    expect(preview.notes.find((note) => note.path === 'notes/Welcome.md')?.title).toBe('Welcome to the sample export')
    expect(preview.notes.find((note) => note.path === 'notes/No Heading.md')?.title).toBe('No Heading')
    expect(deriveTitle('---\ntitle: From Yaml\n---\n# Heading\n', 'File.md')).toBe('From Yaml')
  })

  it('keeps malformed frontmatter from aborting import', async () => {
    const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
    const malformed = preview.notes.find((note) => note.path === 'notes/Malformed.md')
    expect(malformed).toBeTruthy()
    expect(malformed?.malformedFrontmatter).toBe(true)
    expect(preview.malformedFrontmatterPaths).toContain('notes/Malformed.md')
    expect(parseFrontmatter(malformed!.markdown).malformed).toBe(true)
  })

  it('records multi-collection membership and uncollected notes', async () => {
    const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
    const plan = preview.collections.find((collection) => collection.name === 'Work')
    const ideas = preview.collections.find((collection) => collection.name === 'Ideas')
    expect(plan?.memberPaths).toContain('notes/Project Plan.md')
    expect(ideas?.memberPaths).toContain('notes/Project Plan.md')
    const collected = new Set(preview.collections.flatMap((collection) => collection.memberPaths))
    expect(preview.notes.some((note) => !collected.has(note.path))).toBe(true)
  })

  it('keeps duplicate and case-only filenames as separate notes', async () => {
    const preview = await previewZip(buildDuplicatesZip(), 'mem-duplicates.zip')
    expect(preview.notes).toHaveLength(3)
    expect(new Set(preview.notes.map((note) => note.path)).size).toBe(3)
    expect(preview.duplicateFilenames.length).toBeGreaterThan(0)
  })

  it('imports a 1,000-note fixture', async () => {
    const preview = await previewZip(buildLargeZip(), 'mem-large.zip')
    expect(preview.notes).toHaveLength(1000)
    expect(preview.collections).toHaveLength(40)
  })

  it('imports a 50 MB ZIP that contains audio', async () => {
    const zip = zipArchive({
      'notes/Recording.md': new TextEncoder().encode('# Recording\n\n[clip.wav](../attachments/clip.wav)\n'),
      'attachments/clip.wav': largeWav(50 * 1024 * 1024),
    })
    expect(zip.byteLength).toBeGreaterThan(40 * 1024 * 1024)
    const preview = await previewZip(zip, 'mem-audio-50mb.zip')
    expect(preview.notes).toHaveLength(1)
    expect(preview.audioCount).toBe(1)
    expect(preview.attachments[0]?.size).toBe(50 * 1024 * 1024)
  })
})

describe('link resolution', () => {
  it('resolves relative Markdown links and wikilinks, ignoring code', async () => {
    const preview = await previewZip(buildSmallZip(), 'mem-small.zip')
    const index = buildNoteIndex(preview.notes)
    const welcome = preview.notes.find((note) => note.path === 'notes/Welcome.md')!
    const links = extractLinks(welcome.markdown)
    const meeting = links.find((link) => link.href.includes('Meeting'))
    const wiki = links.find((link) => link.kind === 'wiki')
    expect(resolveNoteTarget(welcome.path, meeting!, index)).toBe('notes/Meeting notes.md')
    expect(resolveNoteTarget(welcome.path, wiki!, index)).toBe('notes/Project Plan.md')

    const code = preview.notes.find((note) => note.path === 'notes/Code Links.md')!
    expect(extractLinks(code.markdown)).toHaveLength(0)
  })
})

describe('import errors', () => {
  it('rejects corrupt ZIPs with a plain-language error', async () => {
    await expect(previewZip(corruptZipBytes(), 'corrupt.zip')).rejects.toMatchObject({
      code: 'corrupt',
    })
  })

  it('rejects ENEX files and renamed ENEX content', async () => {
    await expect(previewZip(enexBytes(), 'export.enex')).rejects.toBeInstanceOf(ImportError)
    await expect(previewZip(enexBytes(), 'renamed-enex.zip')).rejects.toMatchObject({ code: 'enex' })
  })

  it('rejects a PDF renamed as ZIP and empty files', async () => {
    await expect(previewZip(renamedPdfBytes(), 'notes.zip')).rejects.toMatchObject({ code: 'not-zip' })
    await expect(previewZip(new Uint8Array(), 'empty.zip')).rejects.toMatchObject({ code: 'empty' })
  })
})
