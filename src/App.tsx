import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { APP_NAME, APP_VERSION } from './version.ts'
import { requestPersistence, usingMemoryStore } from './lib/db.ts'
import {
  commitPreview,
  createCollection,
  createNote,
  permanentlyDeleteNote,
  readLibrary,
  removeCollection,
  renameCollection,
  restoreNote,
  saveNoteEdit,
  setNoteCollections,
  trashNote,
  wipeLibrary,
  type LibraryState,
} from './lib/library.ts'
import { filesToEntries, fileToBytes, assertImportableName } from './lib/files.ts'
import { previewEntries, previewZip } from './lib/importer.ts'
import { planImport } from './lib/plan.ts'
import { ImportError, type ImportConflict, type ImportPreview, type NoteRecord, type SaveStatus, type SortOrder } from './lib/types.ts'
import { createSearchIndex, searchNotes } from './lib/search.ts'
import { renderMarkdown } from './lib/markdown.ts'
import { buildCollectionIndex, exportFileName, exportLibraryZip, singleNoteFileName, singleNoteMarkdown, zipBlob } from './lib/exporter.ts'
import { downloadBlob } from './lib/zip.ts'
import { basename, dirname } from './lib/paths.ts'
import { computeBacklinks } from './lib/backlinks.ts'
import { buildSmallZip, SAMPLE_LABEL } from './lib/sample.ts'
import { Highlighted } from './ui/highlight.tsx'

const emptyLibrary = (): LibraryState => ({
  notes: [],
  collections: [],
  attachments: [],
  unknownFiles: [],
  meta: { exportReport: null, lastImportAt: null, noteCountAtImport: 0 },
})

function liveNotes(library: LibraryState): NoteRecord[] {
  return library.notes.filter((note) => !note.trashed)
}

function sortNotes(notes: NoteRecord[], order: SortOrder): NoteRecord[] {
  const copy = [...notes]
  if (order === 'title') copy.sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path))
  else if (order === 'imported') copy.sort((a, b) => a.importOrder - b.importOrder)
  else copy.sort((a, b) => b.updatedAt - a.updatedAt)
  return copy
}

function displayTitle(note: NoteRecord, notes: NoteRecord[]): string {
  const twins = notes.filter(
    (item) => item.title === note.title || basename(item.path).toLowerCase() === basename(note.path).toLowerCase(),
  )
  if (twins.length > 1) {
    const folder = dirname(note.path)
    return folder ? `${note.title} (${folder})` : note.title
  }
  return note.title
}

export default function App() {
  const [library, setLibrary] = useState<LibraryState>(emptyLibrary)
  const [ready, setReady] = useState(false)
  const [offline, setOffline] = useState(!navigator.onLine)
  const [storageMessage, setStorageMessage] = useState<string | null>(null)
  const navigate = useNavigate()
  const location = useLocation()

  const refresh = useCallback(async () => {
    const next = await readLibrary()
    setLibrary(next)
    if (usingMemoryStore()) {
      setStorageMessage('This browser blocked persistent storage (private mode or a storage error). Notes stay readable in memory; export before closing the tab.')
    }
    return next
  }, [])

  useEffect(() => {
    void (async () => {
      await requestPersistence()
      const next = await refresh()
      setReady(true)
      if (liveNotes(next).length > 0 && (location.pathname === '/' || location.pathname === '')) {
        navigate('/library', { replace: true })
      }
    })()
  }, [location.pathname, navigate, refresh])

  useEffect(() => {
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  if (!ready) {
    return (
      <div className="app-shell">
        <p className="empty">Opening Stillnote…</p>
      </div>
    )
  }

  return (
    <div className="app-shell">
      {offline ? <div className="banner">You are offline. Already imported notes stay readable and editable in this browser.</div> : null}
      {storageMessage ? <div className="banner error">{storageMessage}</div> : null}
      <header className="topbar">
        <Link className="brand" to={liveNotes(library).length ? '/library' : '/'}>{APP_NAME}</Link>
        <nav className="menu" aria-label="Primary">
          <Link to="/library" aria-current={location.pathname.startsWith('/library') || location.pathname.startsWith('/note/') || location.pathname === '/trash' ? 'page' : undefined}>Library</Link>
          <Link to="/import" aria-current={location.pathname === '/' || location.pathname === '/import' ? 'page' : undefined}>Import</Link>
          <Link to="/pricing" aria-current={location.pathname === '/pricing' ? 'page' : undefined}>Pricing</Link>
          <Link to="/settings" aria-current={location.pathname === '/settings' || location.pathname === '/report' ? 'page' : undefined}>Settings</Link>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<Landing library={library} onImported={refresh} />} />
        <Route path="/import" element={<Landing library={library} onImported={refresh} />} />
        <Route path="/library" element={<LibraryScreen library={library} onChange={refresh} />} />
        <Route path="/library/:collectionId" element={<LibraryScreen library={library} onChange={refresh} />} />
        <Route path="/note/*" element={<LibraryScreen library={library} onChange={refresh} />} />
        <Route path="/settings" element={<SettingsScreen library={library} onChange={refresh} />} />
        <Route path="/pricing" element={<PricingScreen />} />
        <Route path="/report" element={<ReportScreen report={library.meta.exportReport} />} />
        <Route path="/trash" element={<LibraryScreen library={library} onChange={refresh} trash />} />
      </Routes>
      <footer className="footer">
        Independent tool. Not affiliated with or endorsed by Mem. Version {APP_VERSION}
      </footer>
    </div>
  )
}

function Landing({ library, onImported }: { library: LibraryState; onImported: () => Promise<LibraryState> }) {
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null)
  const [conflicts, setConflicts] = useState<ImportConflict[]>([])
  const [resolutions, setResolutions] = useState<Record<string, 'keep' | 'replace'>>({})
  const [drag, setDrag] = useState(false)
  const zipInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const mdInput = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const parseFiles = async (files: File[]) => {
    setError(null)
    setPreview(null)
    setConflicts([])
    if (files.length === 0) return
    try {
      setProgress({ done: 0, total: 1, label: 'Reading files' })
      if (files.length === 1 && !files[0]?.webkitRelativePath) {
        const file = files[0]!
        assertImportableName(file)
        const bytes = await fileToBytes(file)
        const next = await previewZip(bytes, file.name, (done, total, label) => setProgress({ done, total, label }))
        finishPreview(next)
        return
      }
      const entries = await filesToEntries(files)
      const next = await previewEntries(entries, files[0]?.webkitRelativePath ? 'folder' : 'files', (done, total, label) =>
        setProgress({ done, total, label }),
      )
      finishPreview(next)
    } catch (err) {
      setProgress(null)
      setError(err instanceof ImportError ? err.message : 'Stillnote could not read that input. Expected a Mem Markdown ZIP, an unzipped folder, or .md files.')
    }
  }

  const finishPreview = (next: ImportPreview) => {
    const plan = planImport(next, library.notes)
    setPreview(next)
    setConflicts(plan.conflicts)
    setResolutions(Object.fromEntries(plan.conflicts.map((conflict) => [conflict.path, 'keep'])))
    setProgress(null)
  }

  const commit = async () => {
    if (!preview) return
    try {
      setProgress({ done: 0, total: preview.notes.length, label: 'Saving to this browser' })
      await commitPreview(preview, library, resolutions, (done, total) =>
        setProgress({ done, total, label: 'Saving to this browser' }),
      )
      await onImported()
      setPreview(null)
      setProgress(null)
      navigate('/library')
    } catch (err) {
      setProgress(null)
      const quota = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
      setError(quota
        ? 'This browser is out of storage. Export what you can, free space, then import again. Notes already loaded stay readable.'
        : 'Import could not be saved. Notes already in the library stay readable.')
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDrag(false)
    const files = [...event.dataTransfer.files]
    void parseFiles(files)
  }

  return (
    <main className="landing">
      <section className="hero">
        <h1>Import a Mem export</h1>
        <p className="lede">Drop the ZIP from Mem’s My Computer export. Notes, collections, links, and attachments stay in this browser.</p>
      </section>
      <div
        className={`dropzone${drag ? ' active' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
      >
        <p><strong>Import your Mem export (ZIP)</strong></p>
        <p className="muted">Also accepts an unzipped export folder or loose .md files. Parsing stays in this browser.</p>
        <div className="actions">
          <button className="primary" type="button" onClick={() => zipInput.current?.click()}>Choose ZIP file</button>
          <button type="button" onClick={() => folderInput.current?.click()}>Choose unzipped folder</button>
          <button type="button" onClick={() => mdInput.current?.click()}>Choose Markdown files</button>
          <button type="button" onClick={() => {
            const bytes = buildSmallZip()
            void previewZip(bytes, 'stillnote-sample.zip', (done, total, label) => setProgress({ done, total, label }))
              .then(finishPreview)
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sample import failed'))
          }}>Try sample export</button>
        </div>
        <p className="sample-note">{SAMPLE_LABEL}</p>
        <input ref={zipInput} hidden type="file" accept=".zip,.enex,.md,application/zip" onChange={(event) => void parseFiles([...(event.target.files ?? [])])} />
        <input
          ref={(node) => {
            folderInput.current = node
            if (node) {
              node.setAttribute('webkitdirectory', '')
              node.setAttribute('directory', '')
            }
          }}
          hidden
          type="file"
          multiple
          onChange={(event) => void parseFiles([...(event.target.files ?? [])])}
        />
        <input ref={mdInput} hidden type="file" accept=".md,.markdown,text/markdown" multiple onChange={(event) => void parseFiles([...(event.target.files ?? [])])} />
      </div>
      {progress ? (
        <div className="progress-block">
          <p>{progress.label} ({progress.done}/{progress.total})</p>
          <div className="progress"><span style={{ width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%` }} /></div>
        </div>
      ) : null}
      {error ? <div className="banner error" role="alert">{error}</div> : null}
      {preview ? (
        <PreviewCard
          preview={preview}
          conflicts={conflicts}
          resolutions={resolutions}
          onResolve={(path, choice) => setResolutions((current) => ({ ...current, [path]: choice }))}
          onCancel={() => { setPreview(null); setConflicts([]) }}
          onImport={() => void commit()}
        />
      ) : null}
      <section className="how">
        <h2>What the ZIP contains</h2>
        <p>Mem’s My Computer export holds Markdown notes, collection indexes, and attachments. Stillnote reads that ZIP here and keeps a preview on screen until you click Import.</p>
      </section>
      <section className="trust-block">
        <h2>Where the notes stay</h2>
        <p>Your notes stay in this browser. Export any time. Independent tool. Not affiliated with or endorsed by Mem.</p>
      </section>
      <PricingScreen compact />
    </main>
  )
}

function PreviewCard({
  preview,
  conflicts,
  resolutions,
  onResolve,
  onCancel,
  onImport,
}: {
  preview: ImportPreview
  conflicts: ImportConflict[]
  resolutions: Record<string, 'keep' | 'replace'>
  onResolve: (path: string, choice: 'keep' | 'replace') => void
  onCancel: () => void
  onImport: () => void
}) {
  return (
    <section className="preview-card">
      <h2>Import preview</h2>
      <p className="muted">Nothing is saved until you click Import. Source: {preview.sourceLabel}{preview.outerFolder ? ` (outer folder ${preview.outerFolder})` : ''}</p>
      <div className="counts">
        <div className="count"><span>Notes</span><strong>{preview.notes.length}</strong></div>
        <div className="count"><span>Collections</span><strong>{preview.collections.length}</strong></div>
        <div className="count"><span>Attachments</span><strong>{preview.attachments.length}</strong></div>
        <div className="count"><span>Images</span><strong>{preview.imageCount}</strong></div>
        <div className="count"><span>PDFs</span><strong>{preview.pdfCount}</strong></div>
        <div className="count"><span>Audio files</span><strong>{preview.audioCount}</strong></div>
        <div className="count"><span>Unresolved links</span><strong>{preview.unresolvedLinks.length}</strong></div>
        <div className="count"><span>Missing attachments</span><strong>{preview.missingAttachments.length}</strong></div>
        <div className="count"><span>Duplicate filenames</span><strong>{preview.duplicateFilenames.length}</strong></div>
        <div className="count"><span>Skipped files</span><strong>{preview.skippedFiles.length}</strong></div>
        <div className="count"><span>export-report.md</span><strong>{preview.exportReport ? 'Yes' : 'No'}</strong></div>
        <div className="count"><span>Malformed frontmatter</span><strong>{preview.malformedFrontmatterPaths.length}</strong></div>
      </div>
      {preview.exportReport ? (
        <details>
          <summary>export-report.md</summary>
          <pre>{preview.exportReport}</pre>
        </details>
      ) : null}
      {conflicts.length > 0 ? (
        <div>
          <h3>Notes edited in Stillnote and changed in this export</h3>
          {conflicts.map((conflict) => (
            <div className="conflict" key={conflict.path}>
              <p><strong>{conflict.title}</strong> <span className="muted">{conflict.path}</span></p>
              <label><input type="radio" name={conflict.path} checked={resolutions[conflict.path] !== 'replace'} onChange={() => onResolve(conflict.path, 'keep')} /> Keep my edited version</label>
              {' '}
              <label><input type="radio" name={conflict.path} checked={resolutions[conflict.path] === 'replace'} onChange={() => onResolve(conflict.path, 'replace')} /> Replace with imported version</label>
            </div>
          ))}
        </div>
      ) : null}
      <div className="actions">
        <button className="primary" type="button" onClick={onImport}>Import</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}

function LibraryScreen({
  library,
  onChange,
  trash = false,
}: {
  library: LibraryState
  onChange: () => Promise<LibraryState>
  trash?: boolean
}) {
  const params = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const collectionId = trash ? 'trash' : (params.collectionId ? decodeURIComponent(params.collectionId) : 'all')
  const notePath = location.pathname.startsWith('/note/') ? decodeURIComponent(location.pathname.slice('/note/'.length)) : null
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortOrder>('edited')
  const [showCollections, setShowCollections] = useState(false)
  const displayPane = notePath ? 'note' : showCollections ? 'collections' : 'list'
  const searchRef = useRef<HTMLInputElement>(null)
  const notes = trash ? library.notes.filter((note) => note.trashed) : liveNotes(library)
  const selected = library.notes.find((note) => note.path === notePath) ?? null
  const viewingTrash = trash || Boolean(selected?.trashed)

  const filtered = useMemo(() => {
    let list = notes
    if (!trash && collectionId === 'none') list = list.filter((note) => note.collections.length === 0)
    else if (!trash && collectionId !== 'all') list = list.filter((note) => note.collections.includes(collectionId))
    return sortNotes(list, sort)
  }, [collectionId, notes, sort, trash])

  const index = useMemo(() => createSearchIndex(library.notes), [library.notes])
  const hits = query.trim() ? searchNotes(index, library.notes, query, trash ? 'all' : collectionId) : []

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey
      if (event.key === '/' && !(event.target instanceof HTMLTextAreaElement) && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (meta && (event.key.toLowerCase() === 'k' || event.key.toLowerCase() === 'n')) {
        event.preventDefault()
        void createNote(library.notes).then(async (note) => {
          await onChange()
          navigate(`/note/${encodeURIComponent(note.path)}`)
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [library.notes, navigate, onChange])

  const exportAll = async () => {
    const zip = await exportLibraryZip(library)
    downloadBlob(zipBlob(zip), exportFileName())
  }

  const paneClass = displayPane === 'collections' ? 'show-collections' : displayPane === 'note' ? 'show-note' : 'show-list'

  return (
    <div className={`library ${paneClass}`}>
      <aside className="sidebar">
        <div className="pane-header">
          <strong>Collections</strong>
          <button className="mobile-only" type="button" onClick={() => setShowCollections(false)}>Show notes</button>
        </div>
        <button className={`nav${collectionId === 'all' && !trash ? ' active' : ''}`} type="button" onClick={() => { navigate('/library'); setShowCollections(false) }}>All notes ({liveNotes(library).length})</button>
        {library.collections.map((collection) => {
          const count = liveNotes(library).filter((note) => note.collections.includes(collection.id)).length
          return (
            <button
              key={collection.id}
              className={`nav${collectionId === collection.id ? ' active' : ''}`}
              type="button"
              onClick={() => { navigate(`/library/${encodeURIComponent(collection.id)}`); setShowCollections(false) }}
            >
              {collection.name} ({count})
            </button>
          )
        })}
        <button className={`nav${collectionId === 'none' ? ' active' : ''}`} type="button" onClick={() => { navigate('/library/none'); setShowCollections(false) }}>
          No collection ({liveNotes(library).filter((note) => note.collections.length === 0).length})
        </button>
        <button className={`nav${trash ? ' active' : ''}`} type="button" onClick={() => { navigate('/trash'); setShowCollections(false) }}>
          Trash ({library.notes.filter((note) => note.trashed).length})
        </button>
        <div className="pane-header">
          <button type="button" onClick={() => {
            const name = window.prompt('New collection name')
            if (!name?.trim()) return
            void createCollection(name.trim()).then(() => onChange())
          }}>New collection</button>
        </div>
      </aside>
      <section className="note-list">
        <div className="toolbar">
          <button className="mobile-only" type="button" onClick={() => setShowCollections(true)}>Show collections</button>
          <div className="search-box">
            <label className="search-label" htmlFor="note-search">Search</label>
            <input
              id="note-search"
              ref={searchRef}
              value={query}
              aria-label="Search notes"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select aria-label="Sort notes" value={sort} onChange={(event) => setSort(event.target.value as SortOrder)}>
            <option value="edited">Recently edited</option>
            <option value="title">Title A–Z</option>
            <option value="imported">Import order</option>
          </select>
          <button className="primary desktop-only" type="button" onClick={() => {
            void createNote(library.notes).then(async (note) => {
              await onChange()
              navigate(`/note/${encodeURIComponent(note.path)}`)
            })
          }}>New note</button>
          <button type="button" onClick={() => void exportAll()}>Export library ZIP</button>
        </div>
        {query.trim() && hits.length === 0 ? (
          <div className="empty">
            <p>No notes match “{query.trim()}”.</p>
            <button type="button" onClick={() => setQuery('')}>Clear search</button>
          </div>
        ) : null}
        {(query.trim() ? hits.map((hit) => library.notes.find((note) => note.id === hit.id)).filter((note): note is NoteRecord => Boolean(note)) : filtered).map((note) => (
          <button
            key={note.id}
            className={`note-row${selected?.id === note.id ? ' active' : ''}`}
            type="button"
            onClick={() => { navigate(`/note/${encodeURIComponent(note.path)}`); setShowCollections(false) }}
          >
            <strong>{displayTitle(note, notes)}</strong>
            {query.trim() ? <small><Highlighted text={hits.find((hit) => hit.id === note.id)?.snippet ?? ''} query={query} /></small> : <small>{note.path}</small>}
          </button>
        ))}
        {!query.trim() && filtered.length === 0 ? <p className="empty">{trash ? 'Trash is empty.' : 'No notes in this view.'}</p> : null}
      </section>
      <section className="note-pane">
        {selected ? (
          <NotePane
            key={selected.id}
            note={selected}
            library={library}
            trash={viewingTrash}
            onBack={() => { setShowCollections(false); navigate(trash ? '/trash' : collectionId === 'all' ? '/library' : `/library/${encodeURIComponent(collectionId)}`) }}
            onChange={onChange}
          />
        ) : (
          <div className="empty">
            <button className="mobile-only" type="button" onClick={() => setShowCollections(false)}>Back to notes</button>
            <p>Select a note, or create one with New note.</p>
          </div>
        )}
      </section>
      <button className="fab" type="button" onClick={() => {
        void createNote(library.notes).then(async (note) => {
          await onChange()
          navigate(`/note/${encodeURIComponent(note.path)}`)
        })
      }}>New note</button>
    </div>
  )
}

function NotePane({
  note,
  library,
  trash,
  onBack,
  onChange,
}: {
  note: NoteRecord
  library: LibraryState
  trash: boolean
  onBack: () => void
  onChange: () => Promise<LibraryState>
}) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(note.markdown)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const saveTimer = useRef<number | null>(null)
  const draftRef = useRef(draft)
  const blobUrls = useMemo(() => new Map<string, string>(), [])

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  const flush = useCallback(async () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    if (draftRef.current === note.markdown) {
      setStatus('saved')
      return
    }
    setStatus('saving')
    try {
      await saveNoteEdit(note, draftRef.current)
      await onChange()
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }, [note, onChange])

  useEffect(() => {
    const onLeave = () => { void flush() }
    window.addEventListener('beforeunload', onLeave)
    return () => {
      window.removeEventListener('beforeunload', onLeave)
      void flush()
    }
  }, [flush])

  const onDraft = (value: string) => {
    setDraft(value)
    setStatus('unsaved')
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => { void flush() }, 400)
  }

  const html = renderMarkdown(editing ? draft : note.markdown, {
    note: { ...note, markdown: editing ? draft : note.markdown },
    notes: library.notes,
    attachments: library.attachments,
    blobUrls,
  })

  const collectionMarkdown = new Map(
    library.collections.map((collection) => [collection.id, buildCollectionIndex(collection, library.notes)]),
  )
  const backlinks = computeBacklinks(note, library.notes, library.collections, collectionMarkdown)

  const statusLabel = status === 'saving' ? 'Saving…' : status === 'unsaved' ? 'Not saved' : status === 'error' ? 'Not saved' : 'Saved'

  return (
    <>
      <div className="toolbar">
        <button className="mobile-only" type="button" onClick={() => { void flush(); onBack() }}>Back to notes</button>
        <strong>{note.title}</strong>
        <span className="muted">{statusLabel}</span>
        {!trash ? <button type="button" onClick={() => { if (editing) void flush(); setEditing((value) => !value) }}>{editing ? 'Read note' : 'Edit note'}</button> : null}
        <button type="button" onClick={() => downloadBlob(new Blob([singleNoteMarkdown(note)], { type: 'text/markdown' }), singleNoteFileName(note))}>Export note file</button>
        {!trash ? <button type="button" onClick={() => { void trashNote(note).then(() => onChange()).then(() => navigate('/library')) }}>Move to Trash</button> : null}
        {trash ? <button type="button" onClick={() => { void restoreNote(note).then(() => onChange()).then(() => navigate('/library')) }}>Restore note</button> : null}
        {trash ? <button className="danger" type="button" onClick={() => {
          if (!window.confirm('Permanently delete this note? This cannot be undone.')) return
          void permanentlyDeleteNote(note.id).then(() => onChange()).then(() => navigate('/trash'))
        }}>Delete note forever</button> : null}
      </div>
      {!trash ? (
        <div className="toolbar">
          <span>Collections</span>
          <div className="chips">
            {library.collections.map((collection) => {
              const active = note.collections.includes(collection.id)
              return (
                <button
                  key={collection.id}
                  className={active ? 'chip active' : 'chip'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const next = active ? note.collections.filter((id) => id !== collection.id) : [...note.collections, collection.id]
                    void setNoteCollections(note, next).then(() => onChange())
                  }}
                >
                  {collection.name}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
      {editing ? (
        <div className="editor-wrap editor-split">
          <textarea aria-label="Markdown editor" autoFocus value={draft} onChange={(event) => onDraft(event.target.value)} />
          <div className="reader preview-pane" dangerouslySetInnerHTML={{ __html: html }} onClick={(event) => onNoteClick(event, navigate)} />
        </div>
      ) : (
        <article className="reader" dangerouslySetInnerHTML={{ __html: html }} onClick={(event) => onNoteClick(event, navigate)} />
      )}
      <div className="backlinks">
        <h3>Backlinks</h3>
        {backlinks.length === 0 ? <p className="muted">No backlinks yet.</p> : backlinks.map((item) => (
          <div key={`${item.kind}-${item.id}`}>
            {item.kind === 'note' ? (
              <Link to={`/note/${encodeURIComponent(item.path)}`}>{item.title}</Link>
            ) : (
              <Link to={`/library/${encodeURIComponent(item.id)}`}>Collection: {item.title}</Link>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

function onNoteClick(event: MouseEvent<HTMLElement>, navigate: ReturnType<typeof useNavigate>) {
  const target = event.target as HTMLElement
  const anchor = target.closest('a')
  if (!anchor) return
  const missing = anchor.getAttribute('data-missing-link')
  if (missing || anchor.classList.contains('missing-link')) {
    event.preventDefault()
    return
  }
  const path = anchor.getAttribute('data-note-path')
  if (path) {
    event.preventDefault()
    navigate(`/note/${encodeURIComponent(path)}`)
  }
}

function SettingsScreen({ library, onChange }: { library: LibraryState; onChange: () => Promise<LibraryState> }) {
  const navigate = useNavigate()
  return (
    <main className="settings">
      <h1>Settings</h1>
      <section>
        <h2>Storage in this browser</h2>
        <p>Your notes live in this browser only. Clearing site data deletes them. Export regularly.</p>
        <p>Storage engine: {usingMemoryStore() ? 'in-memory fallback' : 'IndexedDB'}.</p>
        {library.meta.exportReport ? <p><Link to="/report">Open export-report.md</Link></p> : <p className="muted">No export-report.md was imported.</p>}
        <div className="actions">
          <button type="button" onClick={() => {
            void exportLibraryZip(library).then((zip) => downloadBlob(zipBlob(zip), exportFileName()))
          }}>Export library ZIP</button>
        </div>
      </section>
      <section>
        <h2>Collections</h2>
        {library.collections.length === 0 ? <p className="muted">No collections yet.</p> : (
          <div className="collection-admin">
            {library.collections.map((collection) => (
              <div className="collection-admin-row" key={collection.id}>
                <span>{collection.name}</span>
                <button type="button" onClick={() => {
                  const name = window.prompt('Rename collection', collection.name)
                  if (!name?.trim()) return
                  void renameCollection(collection, name.trim(), library.notes).then(() => onChange())
                }}>Rename collection</button>
                <button type="button" onClick={() => {
                  if (!window.confirm(`Delete collection “${collection.name}”? Notes stay in the library.`)) return
                  void removeCollection(collection, library.notes).then(() => onChange())
                }}>Delete collection</button>
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2>Delete all my data from this browser</h2>
        <p>This removes notes, collections, attachments, and import metadata from Stillnote in this browser.</p>
        <button className="danger" type="button" onClick={() => {
          if (!window.confirm('Delete all Stillnote data from this browser?')) return
          void wipeLibrary().then(() => onChange()).then(() => navigate('/'))
        }}>Delete all my data</button>
      </section>
    </main>
  )
}

function PricingScreen({ compact = false }: { compact?: boolean }) {
  const body = (
    <>
      {!compact ? <h1>Pricing and FAQ</h1> : <h2>Pricing and FAQ</h2>}
      <div className="price-now">
        <p className="price-amount">$0</p>
        <div>
          <h3>Free local tier</h3>
          <p>Import, browse, search, edit, and export in this browser. This is the launch tier. No checkout.</p>
        </div>
      </div>
      <div className="price-later">
        <div>
          <h3>Continuity, $9/mo planned</h3>
          <p>Hosted sync across devices, automatic backups, and larger storage. Coming soon. No checkout in v1.</p>
        </div>
        <div>
          <h3>Archive, $29 once planned</h3>
          <p>Optional one-time hosted backup of an imported library plus a clean export. Coming soon. No payment flow in v1.</p>
        </div>
      </div>
      <div className="faq">
        <h3>FAQ</h3>
        <p>Stillnote is independent and not affiliated with or endorsed by Mem.</p>
        <p>This version stores notes only in this browser. There are no accounts, no AI chat, and no server upload of your export.</p>
      </div>
    </>
  )
  return compact ? <section className="pricing-block">{body}</section> : <main className="pricing">{body}</main>
}

function ReportScreen({ report }: { report: string | null }) {
  return (
    <main className="report">
      <h1>Export report</h1>
      {report ? <pre>{report}</pre> : <p>No export-report.md was imported.</p>}
    </main>
  )
}