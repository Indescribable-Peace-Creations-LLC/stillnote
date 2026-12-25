import { textBytes, zipArchive } from './zip.ts'
import { chartPng, tinyPdf, tinyPng, tinyWav } from './binaries.ts'

export const SAMPLE_LABEL = 'Synthetic sample Mem export (not real user data)'

export function smallExportFiles(prefix = ''): Record<string, Uint8Array> {
  const p = prefix ? `${prefix.replace(/\/$/, '')}/` : ''
  const files: Record<string, Uint8Array> = {}
  const add = (path: string, bytes: Uint8Array) => {
    files[`${p}${path}`] = bytes
  }

  add(
    'notes/Welcome.md',
    textBytes(`# Welcome to the sample export

This synthetic note links to [Meeting notes](Meeting%20notes.md) and to [[Project Plan]].

Photo: ![desk](../attachments/desk%20photo.png)

Spaced image: ![chart](../attachments/chart image.png)
`),
  )
  add(
    'notes/Meeting notes.md',
    textBytes(`# Meeting notes

Discussed migration. See [Welcome](Welcome.md).

Recording: [standup.wav](../attachments/standup.wav)
`),
  )
  add(
    'notes/Project Plan.md',
    textBytes(`---
title: Project Plan
collections:
  - Work
  - Ideas
---

# Project Plan

Wikilink back to [[Welcome|the welcome note]].
PDF: [brief.pdf](../attachments/brief.pdf)
`),
  )
  add(
    'notes/Broken.md',
    textBytes(`# Broken references

Missing image: ![gone](../attachments/missing-photo.png)

Missing note: [Nowhere](Nowhere.md)

Also [[Does Not Exist]].
`),
  )
  add(
    'notes/Malformed.md',
    textBytes(`---
title: [unterminated
---

This note has malformed frontmatter and should still import.
`),
  )
  add(
    'notes/Café ☕.md',
    textBytes(`# Café ☕

Emoji and accents in the filename.
`),
  )
  add(
    'notes/Only Frontmatter.md',
    textBytes(`---
title: Only Frontmatter
---
`),
  )
  add('notes/No Heading.md', textBytes('Just a body with no heading.\n'))
  add(
    'notes/Code Links.md',
    textBytes(`# Code Links

Inline \`[[Welcome]]\` and a fence:

\`\`\`
[Welcome](Welcome.md)
[[Project Plan]]
\`\`\`
`),
  )
  add(
    'notes/日本語ノート.md',
    textBytes(`# 日本語ノート

CJK filename support.
`),
  )
  add(
    'notes/Ideas/Sketch.md',
    textBytes(`# Sketch

Nested note that also belongs to Ideas.
`),
  )
  add(
    'notes/Shopping list.md',
    textBytes(`# Shopping list

- Tea
- Paper
`),
  )

  add(
    'collections/Work.md',
    textBytes(`# Work

- [Meeting notes](../notes/Meeting%20notes.md)
- [Project Plan](../notes/Project%20Plan.md)
- [Broken](../notes/Broken.md)
`),
  )
  add(
    'collections/Ideas.md',
    textBytes(`# Ideas

- [[Project Plan]]
- [Sketch](../notes/Ideas/Sketch.md)
- [Café ☕](../notes/Caf%C3%A9%20%E2%98%95.md)
`),
  )
  add(
    'collections/Personal.md',
    textBytes(`# Personal

- [Shopping list](../notes/Shopping%20list.md)
- [Welcome](../notes/Welcome.md)
`),
  )

  add('attachments/desk photo.png', tinyPng())
  add('attachments/chart image.png', chartPng())
  add('attachments/brief.pdf', tinyPdf())
  add('attachments/standup.wav', tinyWav())
  add(
    'export-report.md',
    textBytes(`# Export report

Synthetic sample: one audio clip was included. Nothing real was skipped.
`),
  )
  add('metadata.json', textBytes('{"synthetic":true,"source":"stillnote-sample"}\n'))

  return files
}

export function buildSmallZip(prefix = ''): Uint8Array {
  return zipArchive(smallExportFiles(prefix))
}

export function buildOuterFolderZip(): Uint8Array {
  return buildSmallZip('Mem Export 2026-12-20')
}

export function buildLargeZip(noteCount = 1000, collectionCount = 40): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (let i = 0; i < noteCount; i += 1) {
    const n = String(i + 1).padStart(4, '0')
    files[`notes/Note ${n}.md`] = textBytes(`# Note ${n}\n\nBody for note ${n} with keyword stillnote.\n`)
  }
  for (let c = 0; c < collectionCount; c += 1) {
    const name = `Collection ${String(c + 1).padStart(2, '0')}`
    const lines = [`# ${name}`, '']
    for (let i = c; i < noteCount; i += collectionCount) {
      const n = String(i + 1).padStart(4, '0')
      lines.push(`- [Note ${n}](../notes/Note%20${n}.md)`)
    }
    lines.push('')
    files[`collections/${name}.md`] = textBytes(lines.join('\n'))
  }
  files['export-report.md'] = textBytes('# Export report\n\nSynthetic large fixture.\n')
  return zipArchive(files)
}

export function buildDuplicatesZip(): Uint8Array {
  return zipArchive({
    'notes/Note.md': textBytes('# First Note\n\nFolder root.\n'),
    'notes/note.md': textBytes('# Case twin\n\nCase-only difference.\n'),
    'notes/Archive/Note.md': textBytes('# Nested Note\n\nSame filename, different folder.\n'),
    'collections/Inbox.md': textBytes('# Inbox\n\n- [First Note](../notes/Note.md)\n'),
  })
}

export function buildXssZip(): Uint8Array {
  return zipArchive({
    'notes/XSS.md': textBytes(`# XSS check

<script>alert(1)</script>

<img src=x onerror="alert(1)">

[click](javascript:alert(1))
`),
  })
}

export function buildMissingOptionalZip(): Uint8Array {
  return zipArchive({
    'notes/Solo.md': textBytes('# Solo\n\nNo collections or attachments.\n'),
  })
}

export function enexBytes(): Uint8Array {
  return textBytes(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export3.dtd">
<en-export>
  <note><title>Example</title><content>ENEX</content></note>
</en-export>
`)
}

export function corruptZipBytes(): Uint8Array {
  return new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01, 0x02, 0x03])
}

export function renamedPdfBytes(): Uint8Array {
  return tinyPdf()
}

export function unzippedSmallEntries(): Array<{ path: string; bytes: Uint8Array }> {
  return Object.entries(smallExportFiles()).map(([path, bytes]) => ({ path, bytes }))
}
