# CONSTRAINTS.md: Mem notes continuity app (working name: Stillnote)

Project: Sunset-App Replacement Micro-SaaS #3, a continuity home for notes exported from Mem
Spec date: Thursday, Dec 24, 2026 (PT)
Status: build-ready spec. Nothing has been built, spent, bought, or posted.
Method: follows constraint-driven-development (plan first, no shortcuts, mandatory runtime verification) and audit-build-live-qa (audit, build, live QA).
Companion spec: `MVP-SPEC.md` in this folder (importer contract, UX, architecture, pricing, Grok Build prompt).

Every code change must trace back to a numbered requirement below. If scope changes, update this file first.

---

## 1. Requirements (one line each)

1. Show a landing/import screen whose main action is "Import your Mem export (ZIP)", with a short note that the app is independent and not affiliated with Mem.
2. Accept a Mem "My Computer"/"Obsidian" Markdown export ZIP by drag-and-drop and by a file picker button.
3. Also accept an unzipped Mem export folder (folder picker) and loose `.md` files, because some users unpack the ZIP first.
4. Parse the ZIP entirely in the browser (no upload to a server in v1) and locate `notes/`, `collections/`, `attachments/`, and `export-report.md` whether they sit at the ZIP root or inside one outer folder.
5. Import every `.md` file under `notes/` as a note, keeping its original relative path and original Markdown text byte-for-byte.
6. Derive each note's title from YAML frontmatter `title` if present, else the first Markdown heading, else the filename without extension.
7. Parse YAML frontmatter when present and keep it unchanged; never fail an import because frontmatter is missing or malformed (treat malformed frontmatter as body text and list it in the import summary).
8. Read every index file under `collections/` as a collection named after the index filename (without extension), and record membership from the links inside it to notes.
9. Support a note belonging to more than one collection, and show a "No collection" group for notes that no index references.
10. Also record collection membership from a frontmatter `collections` or `tags` list if a note has one (some users add this before migrating).
11. Resolve links between notes written as relative Markdown links (`[text](../notes/Some%20Note.md)`) and as `[[wikilinks]]` (with optional `|alias` and `#heading`), and make them clickable in the reader.
12. Compute backlinks for every note (which notes and which collection indexes link to it) and show them under the note.
13. Show unresolved note links as visibly marked "missing link" text instead of a dead click, and count them in the import summary.
14. Store every file under `attachments/` (and any other non-Markdown file in the archive) and render images inline where a note references them by relative path, including URL-encoded paths and paths with spaces.
15. Render PDFs and other attachments as a download/open link with filename and size; play audio files (meeting recordings) with a native audio player when the browser supports the format.
16. Show a missing-attachment placeholder (filename + "not found in this export") where a note references an attachment that is not in the archive, and count these in the import summary.
17. Show an import preview summary BEFORE committing: counts of notes, collections, attachments, audio files, unresolved links, missing attachments, duplicate filenames, skipped files, and whether `export-report.md` is present, with "Import" and "Cancel" buttons.
18. Display the contents of `export-report.md` (if present) in the preview and keep it available afterwards from the library menu.
19. Handle duplicate filenames (same name in different folders, or case-only differences) without overwriting: keep both, keyed by full relative path, and disambiguate titles in lists with the folder path.
20. Commit the import to local browser storage (IndexedDB) and show progress for large archives (hundreds to thousands of notes) without freezing the UI.
21. Support re-importing a newer Mem export: match notes by original relative path, add new notes, and offer "keep my edited version" vs "replace with imported version" for notes changed in both, never silently overwriting user edits.
22. Show a library view: collection sidebar (with note counts) on desktop, note list in the middle, note reader/editor on the right; on mobile, one pane at a time with back navigation.
23. Let the user browse a collection to see only its notes, and switch back to "All notes".
24. Sort the note list by recently edited, title A–Z, and original import order.
25. Provide full-text search across note titles and bodies, case-insensitive, matching all query words, showing a snippet with the match highlighted, and filtering within the selected collection.
26. Show a clear empty state with the query text and a "Clear search" action when search returns no results.
27. Open a note in a rendered Markdown reader with a toggle to edit the Markdown source, and a rendered preview in edit mode on desktop.
28. Autosave edits locally (debounced) and show a "Saved" / "Saving…" / "Not saved" status; edits survive a page reload.
29. Provide quick capture: a "New note" button and keyboard shortcut (Ctrl/Cmd+K or Ctrl/Cmd+N where not reserved) that creates a note and focuses the editor; new notes can be added to collections.
30. Let the user add or remove a note's collections from the note view, and create, rename, and delete collections (deleting a collection never deletes its notes).
31. Let the user delete a note (move to Trash) and restore it from Trash; permanently delete only from Trash with confirmation.
32. Sanitize all rendered Markdown (no raw HTML execution, no `javascript:` links) so imported content cannot run scripts.
33. Export the whole library with one click as a clean ZIP in the same layout Mem uses: `notes/*.md`, `collections/<Collection>.md` index files with relative links to member notes, `attachments/*`, plus the original `export-report.md` if it was imported.
34. In the export, write each note's Markdown unchanged except for adding a `collections:` list to frontmatter only when the note had no frontmatter and belongs to at least one collection changed by the user; never rewrite note bodies.
35. Include notes created in the app, exclude trashed notes, and name the export file `stillnote-export-YYYY-MM-DD.zip`.
36. Offer export of a single note as `.md` from the note view.
37. Offer "Delete all my data from this browser" in settings, with confirmation, and explain that data lives in this browser only.
38. Persist the library across reloads and browser restarts using IndexedDB; on first run show the import screen, on return show the library.
39. Work as a responsive mobile web app at 390x844 and 375x812 and on desktop at 1280x800, with no horizontal scrolling.
40. Show a clear, non-blocking message when the browser is offline or storage is unavailable (private mode / quota exceeded), and keep already-loaded notes readable.
41. Reject non-ZIP/non-Markdown input and corrupt ZIPs with a plain-language error that says what was expected, without crashing.
42. Detect an ENEX file (Mem's Apple Notes/Bear/Evernote export) and explain that v1 imports the Markdown ZIP ("My Computer" export), not ENEX.
43. Show a small version label in the footer so the live build version can be read from the site itself.
44. Include a pricing/FAQ section that states the free local tier and the planned $9/mo hosted tier, with no payment flow in v1 (payments need Forrest's approval first).

## 2. Out of scope (must NOT be built or changed in v1)

- No heavy AI chat, RAG, embeddings, semantic search, or "chat with your notes". Position as fast, clean continuity. No LLM calls at all in v1.
- No native mobile app (iOS/Android). Responsive mobile web only.
- No team collaboration, sharing, shared collections, comments, or multi-user editing.
- No payment processing, Stripe/Paddle/Polar accounts, checkout, or paid gating in v1. Pricing is shown as information only.
- No domain purchase. Use the free hosting subdomain Grok Build provides.
- No server-side storage of user notes in v1 (local-first). Hosted sync is a later, paid feature and needs its own constraints update.
- No ENEX import, no Notion/Apple Notes direct connectors, no Google Drive integration.
- No OCR or transcription of PDFs, images, or audio.
- No version history beyond Trash restore.
- No use of Mem's logo, trademarks in the brand name, or claims of affiliation or endorsement.
- No analytics or third-party scripts that send note content anywhere.

## 3. Edge cases

1. Large ZIP exports with hundreds or thousands of notes (test with a generated 1,000-note fixture) and large attachments (test a 50 MB ZIP with audio).
2. ZIP with an outer folder (for example `Mem Export 2026-12-20/notes/...`) and ZIP with folders at the root.
3. ZIP missing `collections/`, missing `attachments/`, or missing `export-report.md` (all optional).
4. Missing or broken attachment links: relative path not found, URL-encoded (`%20`), spaces, `../attachments/` vs `attachments/`, absolute `https://` image URLs (leave as external, do not fetch during import).
5. Duplicate filenames: same filename in different folders, case-only differences (`Note.md` vs `note.md`), and two notes with the same title.
6. Special characters in filenames and titles: emoji, accents, CJK, `#`, `?`, `&`, `(`, `)`, apostrophes, very long names (>200 chars).
7. Frontmatter: present and valid, present and malformed, absent, containing `---` inside the body, containing lists.
8. Links: relative Markdown links, wikilinks, wikilinks with alias/heading, links to collection indexes, links to notes that do not exist, links inside code blocks (must not be treated as links).
9. Empty notes, notes that are only frontmatter, notes with no heading.
10. Empty library (no import yet), empty collection, empty Trash.
11. Empty search results, search with only spaces, search with regex-special characters (`(`, `*`, `[`), search with emoji.
12. Corrupt ZIP, password-protected ZIP, a `.zip` that is actually an ENEX or PDF renamed, zero-byte file.
13. Re-import of the same ZIP twice (must not duplicate notes) and re-import of a newer export with edits made in the app.
14. Offline / slow network: app shell loads, then network drops; imported data still readable and editable; export still works.
15. Storage quota exceeded or IndexedDB blocked (private browsing): show a clear message and still allow export of what is in memory.
16. Unsaved edit while navigating away or closing the tab: flush the pending save.
17. Mobile 390x844 and 375x812: sidebar becomes a drawer, panes stack, touch targets at least 44px, no horizontal overflow, file picker works.
18. Desktop 1280x800: three-pane layout fits without overlap or clipping.
19. Signed-out state: v1 has no accounts, so every visitor is "signed out"; the app must work fully without sign-in and must not show a login wall. If a sign-in is added later, signed-out visitors keep local import, browse, search, edit, and export.
20. Malicious Markdown: `<script>`, `onerror=` attributes, `javascript:` links, huge single lines.
21. Browser back/forward buttons keep the selected note/collection consistent with the URL.

## 4. Success criteria (checkable pass conditions)

- [ ] SC1 (R1–R4): A Mem-style ZIP dropped or picked on the import screen is parsed in the browser; DevTools Network shows no upload of the file to any server.
- [ ] SC2 (R5–R7): Every `.md` in `notes/` appears in the library; note count equals fixture count; titles follow the frontmatter > heading > filename rule; malformed frontmatter does not abort import.
- [ ] SC3 (R8–R10): Sidebar lists every collection from `collections/` with correct counts; a note in two collections appears in both; uncollected notes appear under "No collection".
- [ ] SC4 (R11–R13): Clicking a relative Markdown link and a wikilink opens the target note; backlinks list is correct; missing links are marked and counted.
- [ ] SC5 (R14–R16): Images render inline (including `%20` and space paths); PDFs show an open/download link; audio plays; missing attachments show the placeholder and are counted.
- [ ] SC6 (R17–R19): Preview summary shows correct counts before commit; Cancel leaves the library unchanged; duplicates are both kept.
- [ ] SC7 (R20–R21): 1,000-note fixture imports with progress shown and UI responsive; re-importing the same ZIP adds 0 duplicates; conflicts ask the user.
- [ ] SC8 (R22–R24): Collection browsing, "All notes", and all three sort orders work on desktop and mobile.
- [ ] SC9 (R25–R26): Search finds notes by title and body words, highlights matches, respects the selected collection, and shows the empty state for no matches.
- [ ] SC10 (R27–R31): Editing autosaves and survives reload; quick capture creates and focuses a new note; collection add/remove, rename, delete work; Trash and restore work.
- [ ] SC11 (R32): A fixture note containing `<script>alert(1)</script>` and a `javascript:` link renders harmlessly and no dialog appears.
- [ ] SC12 (R33–R36): One-click export downloads a ZIP with `notes/`, `collections/`, `attachments/`; re-importing that ZIP into a fresh browser profile reproduces the same note count, collection membership, links, and attachments (round trip).
- [ ] SC13 (R37–R38): Reload keeps the library; "Delete all my data" clears it after confirmation and returns to the import screen.
- [ ] SC14 (R39): At 390x844, 375x812, and 1280x800 there is no horizontal scroll, overlap, clipping, or cut-off text; screenshots saved as evidence.
- [ ] SC15 (R40–R42): Offline reload of the cached app still shows notes; corrupt ZIP, renamed non-ZIP, and ENEX each show their specific plain-language error.
- [ ] SC16 (R43–R44): Footer shows the version; pricing section shows free local tier and planned $9/mo with no checkout.
- [ ] SC17: Zero console errors and zero uncaught exceptions on every route and interaction.
- [ ] SC18: Zero unexpected failed network requests (4xx/5xx/blocked). Expected exceptions must be listed here by URL before they are accepted: none expected in v1.
- [ ] SC19: No shortcuts: grep of the source for `TODO|FIXME|XXX|stub|placeholder|not implemented|\.skip\(|eslint-disable|ts-ignore` returns no unresolved hits (UI copy that says "placeholder" for missing attachments is allowed only if listed in the QA report).
- [ ] SC20: Build and full test suite pass (unit tests for importer, link resolver, search, exporter; round-trip test).

## 5. Test plan

Fixtures (generated for testing, clearly labeled as synthetic, never shipped as user data):
- `fixtures/mem-small.zip`: 12 notes, 3 collections (one note in two collections), 2 images, 1 PDF, 1 audio file, one broken attachment link, one missing note link, one note with frontmatter, one with malformed frontmatter, emoji/space filenames, `export-report.md`.
- `fixtures/mem-outer-folder.zip`: same content inside one outer folder.
- `fixtures/mem-large.zip`: 1,000 notes, 40 collections.
- `fixtures/mem-duplicates.zip`: duplicate and case-only-different filenames.
- `fixtures/corrupt.zip`, `fixtures/renamed-enex.zip` (ENEX content), `fixtures/xss-note.zip`.
- `fixtures/mem-unzipped/`: extracted folder for folder import.

Flows to exercise (desktop 1280x800, mobile 390x844, mobile 375x812):
1. ZIP upload/import: drag-and-drop and picker; preview summary counts; Cancel; Import; progress on large fixture; error cases (corrupt, ENEX, non-ZIP); folder import; re-import same ZIP; re-import newer export with conflict.
2. Collection browsing: click each collection, check counts, "No collection", "All notes", each sort order, sidebar drawer on mobile.
3. Full-text search: title match, body match, multi-word, within a collection, no results + Clear search, special characters, emoji.
4. Note editing/quick capture: open note, toggle edit, type, see Saved status, reload and confirm; quick capture by button and shortcut; add/remove collection; Trash, restore, permanent delete.
5. Attachment rendering: inline image, `%20` path, PDF link, audio playback, missing attachment placeholder.
6. Links: relative Markdown link, wikilink, backlinks, missing link marker.
7. Clean ZIP export: export all, inspect ZIP structure with `unzip -l`, re-import into a fresh profile, compare counts and membership; single-note `.md` export.
8. Settings: delete all data; version label; pricing/FAQ section.
9. Offline: load app, switch DevTools network to Offline, reload, browse/search/edit/export.
10. For every step: record console messages and network requests; save screenshots at each viewport.

Report format (audit-build-live-qa): Phase 1 audit summary, build-check result, Phase 3 pass/fail table (page/element, viewport, console errors, network errors), criteria checklist with evidence, screenshot paths.
