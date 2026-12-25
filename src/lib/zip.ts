import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { ImportError, type ArchiveEntry } from './types.ts'
import { normalizePath, shouldSkipPath } from './paths.ts'

const ZIP_LOCAL = [0x50, 0x4b, 0x03, 0x04]
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06]
const ZIP_SPANNED = [0x50, 0x4b, 0x07, 0x08]

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false
  return sig.every((value, index) => bytes[index] === value)
}

export function isZipBytes(bytes: Uint8Array): boolean {
  return startsWith(bytes, ZIP_LOCAL) || startsWith(bytes, ZIP_EMPTY) || startsWith(bytes, ZIP_SPANNED)
}

export function looksLikeEnex(bytes: Uint8Array, filename = ''): boolean {
  if (filename.toLowerCase().endsWith('.enex')) return true
  const head = strFromU8(bytes.slice(0, Math.min(bytes.length, 4000)), true).toLowerCase()
  return head.includes('<en-export') || (head.includes('<?xml') && head.includes('<en-note'))
}

export function looksLikePdf(bytes: Uint8Array): boolean {
  return strFromU8(bytes.slice(0, 5), true) === '%PDF-'
}

export function detectInputKind(bytes: Uint8Array, filename: string): 'zip' | 'enex' | 'markdown' | 'unknown' {
  if (looksLikeEnex(bytes, filename)) return 'enex'
  if (isZipBytes(bytes)) return 'zip'
  if (filename.toLowerCase().endsWith('.md') || filename.toLowerCase().endsWith('.markdown')) return 'markdown'
  const text = strFromU8(bytes.slice(0, Math.min(bytes.length, 200)), true)
  if (filename.toLowerCase().endsWith('.txt') && text.trim()) return 'markdown'
  return 'unknown'
}

export function unzipArchive(bytes: Uint8Array): ArchiveEntry[] {
  if (bytes.length === 0) {
    throw new ImportError('empty', 'This file is empty. Stillnote expected a Mem Markdown export ZIP, an unzipped export folder, or .md notes.')
  }
  if (looksLikeEnex(bytes)) {
    throw new ImportError(
      'enex',
      'This file is an ENEX export (Apple Notes, Bear, or Evernote). Stillnote v1 imports the Markdown ZIP from Mem’s “My Computer” export, not ENEX. In Mem, export with Settings → Exports → My Computer, then drop that ZIP here.',
    )
  }
  if (!isZipBytes(bytes)) {
    if (looksLikePdf(bytes)) {
      throw new ImportError(
        'not-zip',
        'This file is a PDF, not a ZIP. Stillnote expected a Mem “My Computer” Markdown export ZIP, an unzipped folder, or .md files.',
      )
    }
    throw new ImportError(
      'not-zip',
      'This file is not a ZIP archive. Stillnote expected a Mem “My Computer” Markdown export ZIP, an unzipped folder, or .md files.',
    )
  }

  let unzipped: Record<string, Uint8Array>
  try {
    unzipped = unzipSync(bytes)
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (message.includes('password') || message.includes('encrypted')) {
      throw new ImportError(
        'password',
        'This ZIP is password-protected. Stillnote cannot open encrypted archives. Export again from Mem without a password and drop the new ZIP here.',
      )
    }
    throw new ImportError(
      'corrupt',
      'This ZIP could not be read. It may be corrupt or incomplete. Download the Mem “My Computer” export again and drop the new ZIP here.',
    )
  }

  const entries: ArchiveEntry[] = []
  for (const [rawPath, data] of Object.entries(unzipped)) {
    const path = normalizePath(rawPath)
    if (!path || path.endsWith('/')) continue
    if (shouldSkipPath(path)) continue
    entries.push({ path, bytes: data, fileDate: null })
  }
  return entries
}

export function zipArchive(files: Record<string, Uint8Array>): Uint8Array {
  return zipSync(files, { level: 6 })
}

export function textBytes(text: string): Uint8Array {
  return strToU8(text)
}

export function bytesText(bytes: Uint8Array): string {
  return strFromU8(bytes)
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
