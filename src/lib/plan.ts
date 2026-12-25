import type { ImportConflict, ImportPlan, ImportPreview, NoteRecord, ParsedNote } from './types.ts'

export function planImport(preview: ImportPreview, existing: NoteRecord[]): ImportPlan {
  const byPath = new Map(existing.map((note) => [note.path, note]))
  const newNotes: ParsedNote[] = []
  const unchangedNotes: ParsedNote[] = []
  const incomingUpdates: ParsedNote[] = []
  const conflicts: ImportConflict[] = []

  for (const note of preview.notes) {
    const current = byPath.get(note.path)
    if (!current) {
      newNotes.push(note)
      continue
    }
    if (current.markdown === note.markdown) {
      unchangedNotes.push(note)
      continue
    }
    if (current.userEdited || current.origin === 'created') {
      conflicts.push({
        path: note.path,
        title: current.title,
        currentMarkdown: current.markdown,
        importedMarkdown: note.markdown,
      })
      continue
    }
    incomingUpdates.push(note)
  }

  return { preview, newNotes, unchangedNotes, incomingUpdates, conflicts }
}
