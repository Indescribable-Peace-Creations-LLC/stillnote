import { normalizePath, shouldSkipPath } from './paths.ts'
import type { ArchiveEntry } from './types.ts'
import { detectInputKind } from './zip.ts'
import { ImportError } from './types.ts'

export async function fileToBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer())
}

export async function filesToEntries(files: File[]): Promise<ArchiveEntry[]> {
  const entries: ArchiveEntry[] = []
  for (const file of files) {
    const relative = normalizePath(file.webkitRelativePath || file.name)
    if (shouldSkipPath(relative)) continue
    entries.push({
      path: relative,
      bytes: await fileToBytes(file),
      fileDate: file.lastModified || null,
    })
  }
  return entries
}

export function classifyLooseFile(file: File, bytes: Uint8Array): 'zip' | 'enex' | 'markdown' | 'unknown' {
  return detectInputKind(bytes, file.name)
}

export function assertImportableName(file: File): void {
  const name = file.name.toLowerCase()
  if (name.endsWith('.enex')) {
    throw new ImportError(
      'enex',
      'This file is an ENEX export (Apple Notes, Bear, or Evernote). Stillnote v1 imports the Markdown ZIP from Mem’s “My Computer” export, not ENEX. In Mem, export with Settings → Exports → My Computer, then drop that ZIP here.',
    )
  }
}
