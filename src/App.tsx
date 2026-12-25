import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type FormEvent, type MouseEvent } from 'react'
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
import { ImportError, type CollectionRecord, type ImportConflict, type ImportPreview, type NoteRecord, type SaveStatus, type SortOrder } from './lib/types.ts'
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

function skipToMain(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault()
  const main = document.getElementById('main-content')
  main?.focus()
}

async function exportLibraryWithStatus(
  library: LibraryState,
  setStatus: (value: string) => void,
  setBusy: (value: boolean) => void,
) {
  setBusy(true)
  setStatus('Exporting library ZIP')
  try {
    const zip = await exportLibraryZip(library)
    downloadBlob(zipBlob(zip), exportFileName())
    setStatus('Library ZIP downloaded')
  } catch {
    setStatus('The library ZIP could not be exported. Click Export library ZIP and try again.')
  } finally {
    setBusy(false)
  }
}

function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (open && !node.open) node.showModal()
    if (!open && node.open) node.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="app-dialog"
      aria-labelledby={titleId}
      onClose={(event) => {
        const value = event.currentTarget.returnValue
        event.currentTarget.returnValue = ''
        if (value === 'confirm') onConfirm()
        else onCancel()
      }}
    >
      <h1 id={titleId}>{title}</h1>
      <p>{message}</p>
      <form method="dialog" className="actions">
        <button value="cancel" autoFocus>{cancelLabel}</button>
        <button className={danger ? 'danger' : 'primary'} value="confirm">{confirmLabel}</button>
      </form>
    </dialog>
  )
}

function PromptDialog({
  open,
  title,
  label,
  initialValue,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  label: string
  initialValue: string
  confirmLabel: string
  onConfirm: (value: string) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const inputId = useId()
  const [value, setValue] = useState(initialValue)
  const confirmedRef = useRef(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (open && !node.open) node.showModal()
    if (!open && node.open) node.close()
  }, [open])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = value.trim()
    if (!next) return
    confirmedRef.current = true
    onConfirm(next)
  }

  return (
    <dialog
      ref={ref}
      className="app-dialog"
      aria-labelledby={titleId}
      onClose={() => {
        if (!confirmedRef.current) onCancel()
      }}
    >
      <h1 id={titleId}>{title}</h1>
      <form onSubmit={submit}>
        <label htmlFor={inputId}>{label}</label>
        <input
          id={inputId}
          value={value}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="actions">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button className="primary" type="submit">{confirmLabel}</button>
        </div>
      </form>
    </dialog>
  )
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
        <a className="skip-link" href="#main-content" onClick={skipToMain}>Skip to main content</a>
        <main id="main-content" tabIndex={-1}>
          <p className="empty" aria-live="polite">Opening Stillnote…</p>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={skipToMain}>Skip to main content</a>
      {offline ? <div className="banner" role="status">You are offline. Already imported notes stay readable and editable in this browser.</div> : null}
      {storageMessage ? <div className="banner error" role="alert">{storageMessage}</div> : null}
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
  const [importStatus, setImportStatus] = useState('')
  const zipInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const mdInput = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const parseFiles = async (files: File[]) => {
    setError(null)
    setPreview(null)
    setConflicts([])
    setImportStatus('')
    if (files.length === 0) return
    try {
      setProgress({ done: 0, total: 1, label: 'Reading files' })
      setImportStatus('Reading files')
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
      setImportStatus('')
      setError(err instanceof ImportError ? err.message : 'Stillnote could not read that input. Choose a Mem Markdown ZIP, an unzipped folder, or .md files, then try again.')
    }
  }

  const finishPreview = (next: ImportPreview) => {
    const plan = planImport(next, library.notes)
    setPreview(next)
    setConflicts(plan.conflicts)
    setResolutions(Object.fromEntries(plan.conflicts.map((conflict) => [conflict.path, 'keep'])))
    setProgress(null)
    setImportStatus('Import preview ready. Nothing is saved until you click Import.')
  }

  const commit = async () => {
    if (!preview) return
    try {
      setProgress({ done: 0, total: preview.notes.length, label: 'Saving to this browser' })
      setImportStatus('Saving to this browser')
      await commitPreview(preview, library, resolutions, (done, total) =>
        setProgress({ done, total, label: 'Saving to this browser' }),
      )
      await onImported()
      setPreview(null)
      setProgress(null)
      setImportStatus('Import saved to this browser')
      navigate('/library')
    } catch (err) {
      setProgress(null)
      setImportStatus('')
      const quota = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
      setError(quota
        ? 'This browser is out of storage. Export what you can, free space, then import again. Notes already loaded stay readable.'
        : 'Import could not be saved. Notes already in the library stay readable. Click Import to try again.')
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDrag(false)
    const files = [...event.dataTransfer.files]
    void parseFiles(files)
  }

  return (
    <main className="landing" id="main-content" tabIndex={-1}>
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
          <button className="primary" type="button" disabled={Boolean(progress)} onClick={() => zipInput.current?.click()}>Choose ZIP file</button>
          <button type="button" disabled={Boolean(progress)} onClick={() => folderInput.current?.click()}>Choose unzipped folder</button>
          <button type="button" disabled={Boolean(progress)} onClick={() => mdInput.current?.click()}>Choose Markdown files</button>
          <button type="button" disabled={Boolean(progress)} onClick={() => {
            setError(null)
            setImportStatus('Reading files')
            const bytes = buildSmallZip()
            void previewZip(bytes, 'stillnote-sample.zip', (done, total, label) => setProgress({ done, total, label }))
              .then(finishPreview)
              .catch((err: unknown) => {
                setProgress(null)
                setImportStatus('')
                setError(err instanceof Error ? err.message : 'The sample export could not be read. Click Try sample export and try again.')
              })
          }}>Try sample export</button>
        </div>
        <p className="sample-note">{SAMPLE_LABEL}</p>
        <input ref={zipInput} className="visually-hidden" tabIndex={-1} type="file" accept=".zip,.enex,.md,application/zip" aria-label="Choose ZIP file" onChange={(event) => void parseFiles([...(event.target.files ?? [])])} />
        <input
          ref={(node) => {
            folderInput.current = node
            if (node) {
              node.setAttribute('webkitdirectory', '')
              node.setAttribute('directory', '')
            }
          }}
          className="visually-hidden"
          tabIndex={-1}
          type="file"
          multiple
          aria-label="Choose unzipped folder"
          onChange={(event) => void parseFiles([...(event.target.files ?? [])])}
        />
        <input ref={mdInput} className="visually-hidden" tabIndex={-1} type="file" accept=".md,.markdown,text/markdown" multiple aria-label="Choose Markdown files" onChange={(event) => void parseFiles([...(event.target.files ?? [])])} />
      </div>
      <div className="progress-block" aria-live="polite">
        {progress ? (
          <>
            <p>{progress.label} ({progress.done}/{progress.total})</p>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} aria-label={progress.label}>
              <span style={{ width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%` }} />
            </div>
          </>
        ) : importStatus ? <p>{importStatus}</p> : null}
      </div>
      {error ? (
        <div className="banner error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)}>Dismiss error</button>
        </div>
      ) : null}
      {preview ? (
        <PreviewCard
          preview={preview}
          conflicts={conflicts}
          resolutions={resolutions}
          onResolve={(path, choice) => setResolutions((current) => ({ ...current, [path]: choice }))}
          onCancel={() => { setPreview(null); setConflicts([]); setImportStatus('') }}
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
  const [creatingCollection, setCreatingCollection] = useState(false)
  const [exportStatus, setExportStatus] = useState('')
  const [exporting, setExporting] = useState(false)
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

  const exportAll = () => {
    void exportLibraryWithStatus(library, setExportStatus, setExporting)
  }

  const paneClass = displayPane === 'collections' ? 'show-collections' : displayPane === 'note' ? 'show-note' : 'show-list'
  const searchSummary = query.trim()
    ? (hits.length === 0 ? `No notes match ${query.trim()}.` : `${hits.length} ${hits.length === 1 ? 'note matches' : 'notes match'} ${query.trim()}.`)
    : ''
  const listedNotes = query.trim()
    ? hits.map((hit) => library.notes.find((note) => note.id === hit.id)).filter((note): note is NoteRecord => Boolean(note))
    : filtered

  return (
    <main id="main-content" tabIndex={-1} className={`library ${paneClass}`}>
      <h1 className="visually-hidden">{trash ? 'Trash' : 'Library'}</h1>
      <aside className="sidebar">
        <div className="pane-header">
          <h2 className="pane-title">Collections</h2>
          <button className="mobile-only" type="button" onClick={() => setShowCollections(false)}>Show notes</button>
        </div>
        <button className={`nav${collectionId === 'all' && !trash ? ' active' : ''}`} type="button" aria-current={collectionId === 'all' && !trash ? 'page' : undefined} onClick={() => { navigate('/library'); setShowCollections(false) }}>All notes (<span className="tabular">{liveNotes(library).length}</span>)</button>
        {library.collections.map((collection) => {
          const count = liveNotes(library).filter((note) => note.collections.includes(collection.id)).length
          const active = collectionId === collection.id
          return (
            <button
              key={collection.id}
              className={`nav${active ? ' active' : ''}`}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => { navigate(`/library/${encodeURIComponent(collection.id)}`); setShowCollections(false) }}
            >
              {collection.name} (<span className="tabular">{count}</span>)
            </button>
          )
        })}
        <button className={`nav${collectionId === 'none' ? ' active' : ''}`} type="button" aria-current={collectionId === 'none' ? 'page' : undefined} onClick={() => { navigate('/library/none'); setShowCollections(false) }}>
          No collection (<span className="tabular">{liveNotes(library).filter((note) => note.collections.length === 0).length}</span>)
        </button>
        <button className={`nav${trash ? ' active' : ''}`} type="button" aria-current={trash ? 'page' : undefined} onClick={() => { navigate('/trash'); setShowCollections(false) }}>
          Trash (<span className="tabular">{library.notes.filter((note) => note.trashed).length}</span>)
        </button>
        <div className="pane-header">
          <button type="button" onClick={() => setCreatingCollection(true)}>New collection</button>
        </div>
      </aside>
      <section className="note-list">
        <div className="toolbar">
          <button className="mobile-only" type="button" onClick={() => setShowCollections(true)}>Show collections</button>
          <search className="search-box">
            <label className="search-label" htmlFor="note-search">Search</label>
            <input
              id="note-search"
              ref={searchRef}
              type="search"
              value={query}
              aria-label="Search notes"
              onChange={(event) => setQuery(event.target.value)}
            />
          </search>
          <div className="sort-box">
            <label className="search-label" htmlFor="note-sort">Sort</label>
            <select id="note-sort" aria-label="Sort notes" value={sort} onChange={(event) => setSort(event.target.value as SortOrder)}>
              <option value="edited">Recently edited</option>
              <option value="title">Title A–Z</option>
              <option value="imported">Import order</option>
            </select>
          </div>
          <div className="capture-box desktop-only">
            <label className="search-label" htmlFor="quick-capture">Quick capture</label>
            <button id="quick-capture" className="primary" type="button" aria-label="New note" onClick={() => {
              void createNote(library.notes).then(async (note) => {
                await onChange()
                navigate(`/note/${encodeURIComponent(note.path)}`)
              })
            }}>New note</button>
          </div>
          <button type="button" disabled={exporting} onClick={exportAll}>Export library ZIP</button>
        </div>
        <p className="visually-hidden" aria-live="polite">{searchSummary}</p>
        <p className="status-line" aria-live="polite">{exportStatus}</p>
        {query.trim() && hits.length === 0 ? (
          <div className="empty">
            <p>No notes match “{query.trim()}”.</p>
            <button type="button" onClick={() => setQuery('')}>Clear search</button>
          </div>
        ) : null}
        {listedNotes.map((note) => (
          <button
            key={note.id}
            className={`note-row${selected?.id === note.id ? ' active' : ''}`}
            type="button"
            aria-current={selected?.id === note.id ? 'page' : undefined}
            onClick={() => { navigate(`/note/${encodeURIComponent(note.path)}`); setShowCollections(false) }}
          >
            <strong>{displayTitle(note, notes)}</strong>
            {query.trim() ? <small><Highlighted text={hits.find((hit) => hit.id === note.id)?.snippet ?? ''} query={query} /></small> : <small>{note.path}</small>}
          </button>
        ))}
        {!query.trim() && filtered.length === 0 ? <p className="empty">{trash ? 'Trash is empty. Restore a note from here after you move it to Trash.' : 'No notes in this view. Create one with New note, or import a Mem export.'}</p> : null}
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
      <PromptDialog
        key={creatingCollection ? 'new-collection-open' : 'new-collection-closed'}
        open={creatingCollection}
        title="New collection"
        label="Collection name"
        initialValue=""
        confirmLabel="Create collection"
        onConfirm={(name) => {
          setCreatingCollection(false)
          void createCollection(name).then(() => onChange())
        }}
        onCancel={() => setCreatingCollection(false)}
      />
    </main>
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
  const [deleteOpen, setDeleteOpen] = useState(false)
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
        <h2 className="note-title">{note.title}</h2>
        <span className="muted" aria-live="polite">{statusLabel}</span>
        {!trash ? <button type="button" onClick={() => { if (editing) void flush(); setEditing((value) => !value) }}>{editing ? 'Read note' : 'Edit note'}</button> : null}
        <button type="button" onClick={() => downloadBlob(new Blob([singleNoteMarkdown(note)], { type: 'text/markdown' }), singleNoteFileName(note))}>Export note file</button>
        {!trash ? <button type="button" onClick={() => { void trashNote(note).then(() => onChange()).then(() => navigate('/library')) }}>Move to Trash</button> : null}
        {trash ? <button type="button" onClick={() => { void restoreNote(note).then(() => onChange()).then(() => navigate('/library')) }}>Restore note</button> : null}
        {trash ? (
          <div className="danger-actions">
            <button className="danger" type="button" onClick={() => setDeleteOpen(true)}>Delete note forever</button>
          </div>
        ) : null}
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
          <div className="editor-field">
            <label className="search-label" htmlFor="markdown-editor">Markdown</label>
            <textarea id="markdown-editor" aria-label="Markdown editor" autoFocus value={draft} onChange={(event) => onDraft(event.target.value)} />
          </div>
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
              <Link to={`/library/${encodeURIComponent(item.id)}`}>{item.title} collection</Link>
            )}
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={deleteOpen}
        title="Delete note forever"
        message="This removes the note from this browser. You cannot undo this."
        confirmLabel="Delete note forever"
        cancelLabel="Keep note"
        danger
        onConfirm={() => {
          setDeleteOpen(false)
          void permanentlyDeleteNote(note.id).then(() => onChange()).then(() => navigate('/trash'))
        }}
        onCancel={() => setDeleteOpen(false)}
      />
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
  const [exportStatus, setExportStatus] = useState('')
  const [exporting, setExporting] = useState(false)
  const [renameTarget, setRenameTarget] = useState<CollectionRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CollectionRecord | null>(null)
  const [wipeOpen, setWipeOpen] = useState(false)
  return (
    <main className="settings" id="main-content" tabIndex={-1}>
      <h1>Settings</h1>
      <section>
        <h2>Storage in this browser</h2>
        <p>Your notes live in this browser only. Clearing site data deletes them. Export regularly.</p>
        <p>Storage engine: {usingMemoryStore() ? 'in-memory fallback' : 'IndexedDB'}.</p>
        {library.meta.exportReport ? <p><Link to="/report">Open export-report.md</Link></p> : <p className="muted">No export-report.md was imported.</p>}
        <div className="actions">
          <button type="button" disabled={exporting} onClick={() => {
            void exportLibraryWithStatus(library, setExportStatus, setExporting)
          }}>Export library ZIP</button>
        </div>
        <p className="status-line" aria-live="polite">{exportStatus}</p>
      </section>
      <section>
        <h2>Collections</h2>
        {library.collections.length === 0 ? <p className="muted">No collections yet. Create one from the library.</p> : (
          <div className="collection-admin">
            {library.collections.map((collection) => (
              <div className="collection-admin-row" key={collection.id}>
                <span>{collection.name}</span>
                <button type="button" onClick={() => setRenameTarget(collection)}>Rename collection</button>
                <button type="button" onClick={() => setDeleteTarget(collection)}>Delete collection</button>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="danger-zone">
        <h2>Delete all my data from this browser</h2>
        <p>This removes notes, collections, attachments, and import metadata from Stillnote in this browser.</p>
        <button className="danger" type="button" onClick={() => setWipeOpen(true)}>Delete all my data</button>
      </section>
      <PromptDialog
        key={renameTarget ? `rename-${renameTarget.id}` : 'rename-closed'}
        open={Boolean(renameTarget)}
        title="Rename collection"
        label="Collection name"
        initialValue={renameTarget?.name ?? ''}
        confirmLabel="Rename collection"
        onConfirm={(name) => {
          const collection = renameTarget
          setRenameTarget(null)
          if (!collection) return
          void renameCollection(collection, name, library.notes).then(() => onChange())
        }}
        onCancel={() => setRenameTarget(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete collection"
        message={deleteTarget ? `Delete collection “${deleteTarget.name}”? Notes stay in the library.` : ''}
        confirmLabel="Delete collection"
        cancelLabel="Keep collection"
        danger
        onConfirm={() => {
          const collection = deleteTarget
          setDeleteTarget(null)
          if (!collection) return
          void removeCollection(collection, library.notes).then(() => onChange())
        }}
        onCancel={() => setDeleteTarget(null)}
      />
      <ConfirmDialog
        open={wipeOpen}
        title="Delete all my data from this browser"
        message="This removes notes, collections, attachments, and import metadata from Stillnote in this browser. You cannot undo this."
        confirmLabel="Delete all my data"
        cancelLabel="Keep my data"
        danger
        onConfirm={() => {
          setWipeOpen(false)
          void wipeLibrary().then(() => onChange()).then(() => navigate('/'))
        }}
        onCancel={() => setWipeOpen(false)}
      />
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
          <h2>Free local tier</h2>
          <p>Import, browse, search, edit, and export in this browser. This is the launch tier. No checkout.</p>
        </div>
      </div>
      <div className="price-later">
        <div>
          <h2>Continuity, $9/mo planned</h2>
          <p>Hosted sync across devices, automatic backups, and larger storage. Coming soon. No checkout in v1.</p>
        </div>
        <div>
          <h2>Archive, $29 once planned</h2>
          <p>Optional one-time hosted backup of an imported library plus a clean export. Coming soon. No payment flow in v1.</p>
        </div>
      </div>
      <div className="faq">
        <h2>FAQ</h2>
        <p>Stillnote is independent and not affiliated with or endorsed by Mem.</p>
        <p>This version stores notes only in this browser. There are no accounts, no AI chat, and no server upload of your export.</p>
      </div>
    </>
  )
  return compact ? <section className="pricing-block">{body}</section> : <main className="pricing" id="main-content" tabIndex={-1}>{body}</main>
}

function ReportScreen({ report }: { report: string | null }) {
  return (
    <main className="report" id="main-content" tabIndex={-1}>
      <h1>Export report</h1>
      {report ? <pre>{report}</pre> : <p>No export-report.md was imported.</p>}
    </main>
  )
}