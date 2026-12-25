import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildDuplicatesZip,
  buildLargeZip,
  buildOuterFolderZip,
  buildSmallZip,
  buildXssZip,
  corruptZipBytes,
  enexBytes,
  unzippedSmallEntries,
} from '../src/lib/sample.ts'
import { largeWav } from '../src/lib/binaries.ts'
import { zipArchive } from '../src/lib/zip.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const fixtures = join(root, 'fixtures')
mkdirSync(fixtures, { recursive: true })
mkdirSync(join(fixtures, 'mem-unzipped'), { recursive: true })

writeFileSync(join(fixtures, 'mem-small.zip'), buildSmallZip())
writeFileSync(join(fixtures, 'mem-outer-folder.zip'), buildOuterFolderZip())
writeFileSync(join(fixtures, 'mem-large.zip'), buildLargeZip())
writeFileSync(join(fixtures, 'mem-duplicates.zip'), buildDuplicatesZip())
writeFileSync(join(fixtures, 'corrupt.zip'), corruptZipBytes())
writeFileSync(join(fixtures, 'renamed-enex.zip'), enexBytes())
writeFileSync(join(fixtures, 'xss-note.zip'), buildXssZip())
writeFileSync(
  join(fixtures, 'mem-audio-50mb.zip'),
  zipArchive({
    'notes/Recording.md': new TextEncoder().encode('# Recording\n\n[clip.wav](../attachments/clip.wav)\n'),
    'attachments/clip.wav': largeWav(50 * 1024 * 1024),
  }),
)

for (const entry of unzippedSmallEntries()) {
  const dest = join(fixtures, 'mem-unzipped', entry.path)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, entry.bytes)
}

writeFileSync(
  join(fixtures, 'README.md'),
  '# Synthetic Stillnote fixtures\n\nThese files are generated test data, not real Mem user exports.\n',
)

console.log('Wrote synthetic fixtures to', fixtures)
