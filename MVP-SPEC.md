# MVP-SPEC.md: Mem notes continuity app

Prepared: Thursday, Dec 24, 2026 (PT), for Forrest A. Rogers
Candidate: Sunset-App Replacement Micro-SaaS #3 (shortlist-2026-12-24.md)
Constraints: `CONSTRAINTS.md` (same folder). Launch drafts: `LAUNCH-OUTREACH-DRAFTS.md`.
Nothing spent, bought, signed up for, or posted.

---

## 1. The trigger (verified)

| Date | What happens | Source |
| --- | --- | --- |
| Nov 16, 2026 | Mem announces shutdown; exports open; billing paused | https://get.mem.ai/blog/mem-is-shutting-down |
| Dec 18, 2026 | Notes become read-only; users can still sign in, read, and export | same |
| **Jan 15, 2027** | **Mem shuts down; no access or export after this date** | same |

Old pricing: Mem Plus $9/mo, Mem Pro $29/mo (read from get.mem.ai/pricing on Nov 9, 2026). https://intelligenttools.co/blog/mem-ai-pricing-2026

**Urgency:** today is Dec 24, 2026, so 22 days remain until Jan 15, 2027. Mem has been read-only for 6 days, so users can no longer write in Mem and are already looking for a place to keep writing. People who export before Jan 15 keep their ZIP afterwards, so the product stays useful after the shutdown, but attention peaks before it.

## 2. Brand name options and positioning

Independent names (none uses "Mem", to avoid trademark trouble and implying affiliation):

1. **Stillnote** (recommended): "Your notes, still here." Short, calm, says continuity.
2. **Keptly**: "Kept, searchable, exportable." Friendly and ownable.
3. **Carryover Notes**: "Carry your notes over, and carry them out again." Describes the job plainly.

Every page carries: "Independent tool. Not affiliated with or endorsed by Mem."

**Positioning:** *Drop in your Mem export ZIP. Get your notes, collections, links, and attachments back in seconds, in a fast, simple web app, and export a clean Markdown ZIP any time.*

Three promises:
- **Continuity:** collections, note links, backlinks, and attachments come across and stay browsable.
- **Instant import:** drop the ZIP, see a preview summary (notes, collections, attachments, anything missing), click Import.
- **Anytime export:** one click gives back a clean ZIP in the same `notes/` + `collections/` + `attachments/` layout, so users are never locked in again.

Not positioned as an AI second brain. No AI chat in v1. It is the fast, clean home for the files.

## 3. What displaced Mem users struggle with (evidence)

| Pain | Evidence | Status |
| --- | --- | --- |
| Links between notes can be lost: "Links between Mem notes can arrive as plain text" in Apple Notes | https://help.mem.ai/migration/apple-notes.md | Verified (Mem's own doc) |
| Collections may not survive: "Don't count on getting a matching Apple Notes folder or clickable tag for every collection" | https://help.mem.ai/migration/apple-notes.md | Verified |
| Mem advises keeping the Markdown download "if collection indexes and links between notes matter to you" (Bear/Evernote) | https://help.mem.ai/migration/bear-evernote.md | Verified |
| Attachment links break when notes are moved without the attachments folder | https://help.mem.ai/migration/check-your-move.md ; https://octarine.app/guides/moving-your-notes-out-of-mem | Verified |
| Collections "are the part most likely to get lost in the next import"; some apps turn index files into pages, some into tags, some ignore them | https://dev.to/affineofficial/mem-is-shutting-down-your-ai-second-brain-exports-notes-not-what-the-ai-knew-17ln | Verified (third-party analysis) |
| "Mem collections do not come across on their own" in Capacities | search excerpt of https://docs.capacities.io/raw/migration/import-from-mem.md (page returned 404 on fetch) | Partly verified (search excerpt only) |
| "Imported Mem notes rarely link to each other" | https://octarine.app/docs/api/markdown/importing/mem.md | Verified as a vendor statement; unclear whether links were absent in Mem or lost in export |
| AI layer (semantic search, chat, related notes) does not export | AFFiNE DEV post above; https://fabric.so/blog/mem-shutting-down-what-to-do | Verified |
| Users want plain files they own and can leave with | AFFiNE DEV post; Octarine guide; PrivOS post https://privos.ai/blog/mem-shutting-down-alternatives | Verified as commentary |
| Formatting loss specifically in Notion | Mem's Notion guide only says to "check a long note, an internal link, and a file attachment" | **Unverified** as a user complaint |
| Direct first-person complaints from Mem users on Reddit/X | Reddit returned 403 to direct fetches; saved r/MemIt and r/Luckynote captures contain the announcement and an alternatives post, not migration complaints | **Unverified**: no first-person complaint thread was retrieved |

Honest read: the documented pains are real, but the free alternatives (Obsidian opens the export folder directly) are strong. Willingness to pay is the biggest risk, as the shortlist noted. The paid angle has to be convenience: zero setup, works on phone and any computer through the browser, keeps collections and links, and exports cleanly.

## 4. Verified Mem export ZIP importer contract

### 4.1 How users get the export (verified)
Settings → Exports → Start new export → **My Computer** → Next → Start export → Download ZIP. The **Obsidian** destination also gives Markdown files. https://help.mem.ai/migration/save-a-copy.md ; https://help.mem.ai/migration/obsidian.md
The Apple Notes, Bear, and Evernote destinations give an **ENEX** file instead, which is out of scope for v1 (detect and explain). https://help.mem.ai/migration/apple-notes.md ; https://help.mem.ai/migration/bear-evernote.md

### 4.2 ZIP contents

| Path | Contents | Status | Source |
| --- | --- | --- | --- |
| `notes/` | One Markdown (`.md`) file per exported note | **Verified** | https://help.mem.ai/migration/save-a-copy.md |
| `collections/` | An index for each exported collection, with links to its notes; a note in two collections can appear in both indexes | **Verified** | https://help.mem.ai/migration/save-a-copy.md ; https://help.mem.ai/migration/check-your-move.md |
| `attachments/` | Available files referenced by notes (images, PDFs, other files); notes link to them relatively; keep folders together | **Verified** | https://help.mem.ai/migration/save-a-copy.md ; https://octarine.app/docs/api/markdown/importing/mem.md |
| `export-report.md` | Only present if something was skipped; lists items Mem couldn't include | **Verified** | https://help.mem.ai/migration/save-a-copy.md |
| Meeting transcripts | Included by default where available | **Verified** | https://help.mem.ai/migration/save-a-copy.md |
| Audio recordings | Only if the audio option was selected before export; can make the ZIP much larger | **Verified** | https://help.mem.ai/migration/save-a-copy.md |
| Audio location | Third party says recordings land in `attachments/` (or an attachments media subfolder) | **Unverified** (third-party claim) | https://owll.ai/blog/how-to-export-import-mem-ai-data |
| JSON metadata file | Not mentioned by any Mem doc or guide reviewed | **Unverified / not documented.** Do not depend on it; preserve any unknown files and include them in re-export |
| YAML frontmatter in notes | Not documented by Mem. One analysis script says "skip (already has front matter)", which hints some files may have it | **Unverified.** Parse if present, never require it |
| Note-to-note link syntax (relative Markdown links vs `[[wikilinks]]`) | Mem docs confirm "links between notes" exist in the Markdown download but don't state the syntax; one analysis says to extend link checks "if your export uses [[wikilinks]]" | **Unverified.** Support both |
| Bidirectional links | Mem had backlinks in-app; no doc says backlinks are written into the export | **Unverified.** Compute backlinks ourselves from the links found |
| Filenames (title-based vs ID-based), nested subfolders, outer folder name | Not documented | **Unverified.** Key notes by full relative path; accept an outer folder |
| Collection index file extension | Called "index" / "index notes"; extension not stated | **Likely `.md`, unverified.** Accept any text file in `collections/` |
| Created/updated dates | Not documented in export | **Unverified.** Use file dates only as a fallback and label them "file date" |
| Tags separate from collections | Mem collections "grew out of the tags" | **Unverified** whether tags export separately |

### 4.3 Importer rules
1. Accept ZIP, unzipped folder, or loose `.md`. Find the folder that contains `notes/` (root or one level down).
2. If there is no `notes/` folder but there are `.md` files, import all `.md` files as notes and treat any file whose name matches a collection-style index cautiously (list it in the preview as "unclassified").
3. Notes: store original relative path, original text, derived title, parsed frontmatter (if any).
4. Collections: one per file in `collections/`; name = filename without extension; members = notes resolved from links in the index (relative Markdown links and wikilinks).
5. Links: resolve relative to the linking file's folder, URL-decode, compare case-sensitively first then case-insensitively; also match wikilinks by title or filename stem. Ignore links inside code spans/blocks.
6. Attachments: store all non-Markdown files by relative path; resolve image/file references the same way as links; external `http(s)` URLs stay external.
7. Unknown files (including JSON, if any) are kept and written back out on export.
8. Preview summary before commit; nothing is written until the user clicks Import.
9. Re-import matches by original relative path; never silently overwrite edits made in the app.

### 4.4 Validation gate before launch
No real Mem export sample was available for this spec. Before launch, import at least one real Mem "My Computer" export (Forrest's own, or one a user shares with permission) and record: folder layout, link syntax, frontmatter presence, filename pattern, collection index extension, audio location. Update this contract and CONSTRAINTS.md with what the sample shows.

## 5. Core UX

1. **Drop-in ZIP import with preview summary.** Landing screen with a large drop zone and "Choose ZIP" button, plus "Choose unzipped folder". After parsing, show the preview: notes, collections, attachments (images/PDFs/audio), unresolved links, missing attachments, duplicates kept, skipped files, export-report present (expandable). Buttons: Import / Cancel. Progress bar for large ZIPs.
2. **Fast search + collection sidebar.** Left sidebar: All notes, each collection with count, No collection, Trash. Middle: note list with sort control. Top: search box (shortcut `/`) with highlighted snippets, scoped to the selected collection. Right: note.
3. **Markdown note editor + quick capture.** Rendered reader, Edit toggle to Markdown source (split preview on desktop). Autosave with status. "New note" button and shortcut. Collection chips on each note to add/remove. Backlinks panel under the note.
4. **One-click clean export.** "Export all" in the library menu downloads `stillnote-export-YYYY-MM-DD.zip` with `notes/`, `collections/` index files linking to member notes, `attachments/`, preserved unknown files, and the original `export-report.md` if imported. Single-note `.md` download from the note view.
5. **Trust cues.** "Your notes stay in this browser. Export any time." Settings: Delete all my data. Footer version label. Independence disclaimer.

Mobile: sidebar becomes a drawer; list and note are separate screens with a back button; quick capture is a floating button.

## 6. Free-tier architecture

- **App:** static single-page web app built with Grok Build (Vite + TypeScript recommended; any stack Grok Build supports is fine as long as it is static).
- **Hosting:** Grok Build's free hosting / free static hosting subdomain. No domain purchase.
- **Parsing:** in-browser ZIP via a client library (for example fflate or JSZip); Markdown rendering via markdown-it or marked + DOMPurify; frontmatter via a small YAML parser.
- **Storage:** IndexedDB (for example via idb/Dexie) for notes, collections, membership, attachments (Blobs), import metadata, and Trash. Request persistent storage (`navigator.storage.persist()`) where available.
- **Offline:** service worker caches the app shell so the library opens offline.
- **Search:** in-browser index (for example MiniSearch) rebuilt from IndexedDB on load; no server.
- **Export:** in-browser ZIP generation and download.
- **Backend:** none in v1. No accounts, no server note storage, no LLM calls. Cost: $0.
- **Later paid tier (not v1):** hosted sync across devices needs a backend and accounts; decide then, and ask Forrest before any paid service.
- **Limits to state honestly:** data lives in one browser on one device; clearing site data deletes it; users should export regularly. Large audio libraries are limited by browser storage quota.

## 7. Pricing

| Tier | Price | What it includes | Notes |
| --- | --- | --- | --- |
| Free (local) | $0 | Import, browse, search, edit, quick capture, export, in one browser | Launch tier; builds trust and word of mouth |
| Continuity | **$9/mo** | Planned: hosted sync across devices, automatic backups, larger storage | **23 users = $207/mo** |
| Archive (optional, one-time) | **$29 once** | Planned: one-time "keep my Mem archive safe" package: hosted backup of the imported library plus clean export, no subscription | Captures urgent pre-Jan-15 demand from people who don't want another subscription |

Math check: 23 × $9 = $207/mo. At $29 one-time, 7 buyers = $203, but one-time revenue does not recur.

Caveats:
- Payments need Forrest's approval, and no payment account exists. v1 ships free with pricing shown as "coming soon".
- Willingness to pay is unproven; Mem billing already stopped and free alternatives exist. Watch free-to-paid interest before building sync.
- Demand after Jan 15 depends on how many users exported and still want a hosted home. Unverified.

## 8. Urgent timeline (launch by early January 2027)

| Date (PT) | Milestone |
| --- | --- |
| Dec 24–26, 2026 | Forrest reviews this spec, picks brand name, approves build |
| Dec 27–30, 2026 | Grok Build implements v1 against CONSTRAINTS.md; unit tests + fixtures |
| Dec 31, 2026 – Jan 2, 2027 | audit-build-live-qa on preview; fix loop; validate with a real Mem export sample |
| **Jan 3–5, 2027** | **Publish on free hosting after clean preview QA; live QA on the live URL** |
| Jan 5–8, 2027 | Forrest reviews launch drafts; posts only if he approves |
| Jan 15, 2027 | Mem shuts down |
| After Jan 15 | Keep helping people who saved their ZIP; decide on paid sync based on usage |

Slip rule: if the build is not clean by Jan 5, launch the import + browse + search + export core and defer editing polish only if every shipped requirement still passes; never ship stubs.

## 9. Three-step divergent brainstorm (summary)

1. **Diverge:** (a) local-first ZIP viewer/editor with clean export; (b) hosted synced Mem replacement with accounts; (c) AI "chat with your Mem notes" clone; (d) done-for-you migration service; (e) Obsidian plugin/converter that writes collections into frontmatter.
2. **Constrain:** 22 days left; $0 budget without approval; no payment accounts; free alternatives are strong; AI adds cost and scope.
3. **Converge:** (a) for v1, because it is buildable in days on free hosting, directly fixes the documented collection/link/attachment pains, and proves the export promise. (b) becomes the $9/mo tier once demand shows. (c) is out of scope. (d) does not scale. (e) helps only Obsidian users.

## 10. Ready-to-use Grok Build implementation prompt

```
Build "Stillnote", a fast, clean continuity web app for notes exported from Mem (which shuts down Jan 15, 2027). Independent product; show "Not affiliated with or endorsed by Mem" in the footer. Work only inside the project for this app.

Follow constraint-driven-development and audit-build-live-qa:
1. First create or open CONSTRAINTS.md at the project root with the exact contents of the provided CONSTRAINTS.md (44 numbered requirements, out of scope, edge cases, success criteria, test plan). Every change must trace to a numbered requirement. If you change scope, update CONSTRAINTS.md first.
2. Phase 1 audit (audit-build-live-qa): if the project already has files, list the structure, read every related file fully, and write a 3-bullet audit summary (files read, how current logic works, where the change belongs) before editing. Do not guess file contents.
3. Implement requirements R1–R44 in CONSTRAINTS.md. Key behavior:
   - Import a Mem "My Computer" Markdown export ZIP (or unzipped folder) entirely in the browser. Find notes/, collections/, attachments/, export-report.md at the root or inside one outer folder.
   - notes/: one Markdown note per .md, original text preserved. Title = frontmatter title, else first heading, else filename. Frontmatter optional; malformed frontmatter must not abort import.
   - collections/: each index file is a collection; membership from links in the index; notes can be in several collections; unreferenced notes go to "No collection"; also read frontmatter collections/tags lists.
   - Resolve relative Markdown links and [[wikilinks]] between notes; compute backlinks; mark and count missing links.
   - Attachments: render images inline (handle %20 and spaces), PDF/other files as open/download links, audio with a player; missing attachments show a placeholder and are counted.
   - Preview summary before commit with counts and Import/Cancel. Progress for large ZIPs (1,000+ notes). Re-import without duplicates; ask before overwriting edited notes.
   - Library: collection sidebar, note list with sorting, full-text search with highlighted snippets and empty state, Markdown reader/editor with autosave and save status, quick capture, collection add/remove/rename/delete, Trash and restore.
   - Sanitize rendered Markdown (DOMPurify or equivalent).
   - One-click export of a clean ZIP: notes/*.md, collections/<Collection>.md indexes with relative links, attachments/*, preserved unknown files, original export-report.md if imported. Filename stillnote-export-YYYY-MM-DD.zip. Single-note .md export.
   - IndexedDB persistence, offline app-shell cache, clear offline/quota/private-mode messages, "Delete all my data".
   - Errors: corrupt ZIP, non-ZIP, and ENEX each get a specific plain-language message.
   - Responsive at 390x844, 375x812, 1280x800. No accounts, no server storage, no AI/LLM features, no payments, no analytics that send note content. Pricing section shows Free (local) and planned $9/mo, no checkout.
   - Footer shows a version label.
4. No shortcuts: no TODO/FIXME, stubs, fake data standing in for logic, skipped or weakened tests, disabled lint/type checks, or swallowed errors. Test fixtures must be synthetic and kept out of the shipped user data.
5. Phase 2: run the build and the full test suite (importer, link resolver, search, exporter, round-trip export→re-import). Zero compile errors, all tests pass.
6. Phase 3 live QA: start the app, open it in a real browser tool, and at 1280x800, 390x844 and 375x812 visit every route and click every button, link, tab, and toggle; run every flow in the CONSTRAINTS.md test plan with the listed fixtures, including invalid inputs. Check console (zero errors, zero uncaught exceptions) and network (zero unexpected failed requests). Check layout for overflow, overlap, clipping. Take screenshots.
7. Auto-fix loop: if anything fails, find the root cause, fix it, and re-run all of Phase 3. Repeat until a full pass is clean.
8. Before reporting done, grep the source for TODO|FIXME|XXX|stub|placeholder|not implemented|\.skip\(|eslint-disable|ts-ignore and resolve each hit.
9. Do not publish, buy a domain, create accounts, add payment, or post anything. Stop at a preview and report.
10. Report: Phase 1 audit summary, build/test results, Phase 3 pass/fail table (page/element, viewport, console errors, network errors), every CONSTRAINTS.md success criterion ticked with evidence, screenshot paths, and anything not verified (especially behavior against a real Mem export, which has not yet been sampled).
```

## 11. Sources

- Mem shutdown announcement: https://get.mem.ai/blog/mem-is-shutting-down
- Founder post on r/MemIt: https://www.reddit.com/r/MemIt/comments/1xy4m3a/mem_is_shutting_down_on_january_15_2027/
- Mem migration hub: https://help.mem.ai/migration
- Save a copy (ZIP layout): https://help.mem.ai/migration/save-a-copy.md
- Obsidian: https://help.mem.ai/migration/obsidian.md
- Check your move: https://help.mem.ai/migration/check-your-move.md
- Apple Notes (links as plain text, collections as tags): https://help.mem.ai/migration/apple-notes.md
- Bear/Evernote (keep Markdown for collections and links): https://help.mem.ai/migration/bear-evernote.md
- Notion: https://help.mem.ai/migration/notion.md
- Recall (collections become tags, links become connections): https://help.mem.ai/migration/recall.md
- Old pricing: https://intelligenttools.co/blog/mem-ai-pricing-2026
- Third-party export analysis: https://dev.to/affineofficial/mem-is-shutting-down-your-ai-second-brain-exports-notes-not-what-the-ai-knew-17ln
- Octarine: https://octarine.app/docs/api/markdown/importing/mem.md ; https://octarine.app/guides/moving-your-notes-out-of-mem
- Fabric: https://fabric.so/blog/mem-shutting-down-what-to-do
- Owll (audio location claim): https://owll.ai/blog/how-to-export-import-mem-ai-data
- Saner: https://www.saner.ai/blogs/mem-ai-is-shutting-down-what-to-do-next
