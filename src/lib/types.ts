export type SortOrder = 'edited' | 'title' | 'imported'

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error'

export type NoteRecord = {
  id: string
  path: string
  title: string
  markdown: string
  importedMarkdown: string | null
  hadFrontmatter: boolean
  malformedFrontmatter: boolean
  collections: string[]
  importedCollections: string[]
  collectionsChangedByUser: boolean
  createdAt: number
  updatedAt: number
  importOrder: number
  fileDate: number | null
  trashed: boolean
  trashedAt: number | null
  origin: 'import' | 'created'
  userEdited: boolean
}

export type CollectionRecord = {
  id: string
  name: string
  path: string | null
  createdAt: number
}

export type AttachmentRecord = {
  path: string
  name: string
  mime: string
  size: number
  blob: Blob
}

export type UnknownFileRecord = {
  path: string
  blob: Blob
}

export type LibraryMeta = {
  exportReport: string | null
  lastImportAt: number | null
  noteCountAtImport: number
}

export type ParsedFrontmatter = {
  raw: string | null
  body: string
  data: Record<string, unknown> | null
  malformed: boolean
  hadDelimiters: boolean
}

export type ExtractedLink = {
  kind: 'markdown' | 'wiki' | 'image' | 'autolink'
  raw: string
  href: string
  text: string
  heading: string | null
  isImage: boolean
}

export type ResolvedNoteLink = {
  sourcePath: string
  href: string
  text: string
  targetPath: string | null
  unresolved: boolean
}

export type MissingAttachment = {
  notePath: string
  href: string
  resolvedPath: string
}

export type DuplicateFilenameGroup = {
  filename: string
  paths: string[]
}

export type SkippedFile = {
  path: string
  reason: string
}

export type ParsedNote = {
  path: string
  markdown: string
  title: string
  hadFrontmatter: boolean
  malformedFrontmatter: boolean
  frontmatterCollections: string[]
  fileDate: number | null
}

export type ParsedCollection = {
  name: string
  path: string
  markdown: string
  memberPaths: string[]
}

export type ParsedBinary = {
  path: string
  name: string
  mime: string
  size: number
  bytes: Uint8Array
}

export type ImportPreview = {
  notes: ParsedNote[]
  collections: ParsedCollection[]
  attachments: ParsedBinary[]
  unknownFiles: ParsedBinary[]
  exportReport: string | null
  unresolvedLinks: ResolvedNoteLink[]
  missingAttachments: MissingAttachment[]
  duplicateFilenames: DuplicateFilenameGroup[]
  skippedFiles: SkippedFile[]
  malformedFrontmatterPaths: string[]
  unclassified: string[]
  imageCount: number
  pdfCount: number
  audioCount: number
  outerFolder: string | null
  sourceLabel: string
}

export type ImportConflict = {
  path: string
  title: string
  currentMarkdown: string
  importedMarkdown: string
}

export type ImportPlan = {
  preview: ImportPreview
  newNotes: ParsedNote[]
  unchangedNotes: ParsedNote[]
  incomingUpdates: ParsedNote[]
  conflicts: ImportConflict[]
}

export type ArchiveEntry = {
  path: string
  bytes: Uint8Array
  fileDate: number | null
}

export type ProgressFn = (done: number, total: number, label: string) => void

export class ImportError extends Error {
  readonly code:
    | 'empty'
    | 'corrupt'
    | 'not-zip'
    | 'enex'
    | 'password'
    | 'unsupported'
    | 'no-notes'

  constructor(
    code: ImportError['code'],
    message: string,
  ) {
    super(message)
    this.name = 'ImportError'
    this.code = code
  }
}
