# AirMark: product and build plan

## The job

Help a poet or rapper turn a finished draft into a page they can perform from. The first run should take less time than explaining the notation: load a short piece, mark a breath, a brief beat, a longer hold and a stressed word, rehearse, then print it.

A breath is for the performer. A hold is for the listener. They get different marks even when they land in the same gap. The text is always the author's; cues are a separate layer.

## Position and visual design

[Spokenword](https://skillsofthefuture.org.au/development/spokenword) already offers deep performance annotation and rehearsal analysis on Apple devices. [VoxMark](https://apps.apple.com/us/app/voxmark-voice-lyrics-cues/id6760473103) handles detailed singer markup, and [VoiceBend](https://www.voicebend.com/breath-mark-editor/) offers print-friendly browser breath marking. AirMark starts narrower: a lightweight browser score for spoken delivery with no account, mic, or automatic pacing.

- **Identity:** a small air-stroke symbol, warm paper, near-black plum ink, and one brick-red accent. Serif for spoken text; compact sans/mono for cues and stage controls.
- **Composition:** a document, not a dashboard. A cue rail sits alongside the score on wide screens; on phones it sits above the score. Rehearsal turns the room lights down and makes the text bigger.
- **Print:** black on white, visible notation and a short legend, no chrome. Keep intentional line breaks; allow wrapping on small screens rather than clipping.
- **Accessibility:** visible keyboard focus, arrow-key navigation within a line, readable cue labels in addition to marks, native controls and dialogs, no auto-scroll or animated timers.

## First slice

| Step | Scope | Acceptable when |
| --- | --- | --- |
| Draft | Sample or pasted text and title | Stanza spacing survives load and edit |
| Score | Breath, beat, hold, stress; undo/redo | A gap cue and word emphasis can coexist; controls work without a mouse |
| Rehearse | One stanza at a time; previous/next | The stage never advances by itself and returns to the score |
| Keep it | Local autosave, editable backup, restore | Marks survive reload; a bad file leaves the current draft unchanged |
| Take it | Clean or marked native browser print | Both print modes retain the words; only marked output has the cues |

One working piece for now. Store the original lines separately from cues. Preserve unchanged lines only when their match is unambiguous (or the line structure has not changed); when an edited line's anchors are no longer trustworthy, clear its cues and tell the performer what to re-mark. Never migrate a cue by matching an isolated word.

## Verification and later work

Run model tests for spacing, cue toggling, edits and backup validation. Smoke-test desktop and narrow browser widths, adding cues with keyboard and mouse, reload persistence, backup/restore, stanza navigation and the print variants. Ask Jan to do one real read aloud before tuning feature scope or calling it stage-ready.

Next, only if the workflow earns it: alternative delivery versions of one piece, a little piece library, and a text handoff from Versecraft. Defer recording, audio alignment, shared accounts, beat sync, AI suggestions and native apps. No hosted service or paid dependency is needed for this slice.

## Prototype verification

- Six model tests passed: whitespace and stanza boundaries, cue independence, conservative remapping, and backup validation.
- Headless Chromium check passed at desktop and 390 px: keyboard and pointer marking, undo/redo, persistence across reload, backup and bad-file recovery, editing, rehearsal navigation and narrow-screen layout.
- Generated both print variants with Chromium and checked that both contain the words and only the marked version includes the cue key and marks.
- Still unverified: actual phone Safari, a physical printout, and a real read-through by a performer. Those are follow-up feedback, not requirements to run this prototype.


## Notebook pass

- Replace the dashboard-shaped score header and vertical controls with a ruled manuscript, a small piece index, and a compact cue strip. On narrow screens the library folds away and Print stays with the open poem.
- Keep the static application; no account or cross-device sync. Treat storage as a local copy. Preserve the previous single draft on upgrade, isolate each piece’s markup, export a full library, and validate backup files before changing anything. Opening another piece clears undo history rather than applying an edit to the wrong poem.
- Keep rehearsal navigation manual and stanza-based. An elapsed stopwatch and an optional silent visual pulse are separate aids, off by default. Estimate neither pace nor breath points automatically. Use elapsed time to place beats rather than counting repaint callbacks. No audio, no full-screen flashes.
- Consider a setlist only after people regularly rehearse with more than one poem. For now switching poems is deliberate and happens in the library.

### Verification of the notebook pass

Eleven model tests passed. Desktop and 390 px Chromium runs checked single-piece migration, cue isolation, active-piece reload, cross-tab write protection, library export and restore, both print variants, timer pause and reset-on-exit, silent pulse, manual stanza changes and reduced-motion behavior. No device Safari or physical rehearsal was tested.


## Breath and rehearsal pass

- Keep a single breath-tool position, with generic breath, inhale, exhale and sigh as related choices. Leave old marks generic. At most one breath cue per word gap; a pause can coexist and a short delivery note can survive a breath-type change. A hold is silence, never a breath-hold instruction.
- Use the same short labels in the manuscript, rehearsal, and annotated print. Add a fold-away cue key and a rehearsal-only words view; this is a memory aid, not a change to the project’s marks.
- Offer System, Light and Dark appearance across both views. Persist appearance separately from poem data and print on white paper regardless of the screen theme.
- Next candidates, after a real read-through: a manual text-size control if stage distance calls for it, or a setlist if performers regularly switch between pieces. Keep microphone access and automatic pacing out of this pass.

### Verification of breath and appearance

Seventeen unit tests passed. Desktop and 320 px Chromium checks covered generic-to-specific breath conversion, note persistence, synchronized appearance, the cue key and words-only rehearsal, and both print variants. Tagged notes are omitted from clean copies. Actual at-venue readability and phone Safari are still unverified.


## Print and hands-free pass

- Print both variants on paged media with explicit insets, monochrome typography, and intact poem lines. Respect the selected paper size. A browser or printer can control its own margin settings; retain a small paper padding as a fallback.
- Default to the full-poem teleprompter but wait for an explicit Start. Offer speed, pause, replay, and back-to-start. Keep manual stanzas available and choose that mode initially for reduced motion. Scrolling stops at the end or when rehearsal closes; manually scrolling the text or leaving the tab pauses it. The timer, visual beat, cues, and clean-copy printing remain independent.
- Tune speed and type from a real reading before considering voice-following or a separate setlist mode.

### Verification of print and hands-free mode

Twenty unit tests passed. Desktop and 320 px Chromium checks covered explicit start, pause and manual repositioning, speed changes, stopping at the end, replay, and the reduced-motion manual default. Printed clean and marked PDFs on Letter and A4, including continuation pages from a 140-line piece; checked text bounds and line preservation. A forced zero-page-margin simulation retained an internal inset in Chromium. A physical printer and device Safari/Firefox print dialogs are unverified.


## Blue pencil pass

- **Look:** replace the cream-and-clay editorial styling with an editor's blue pencil on a ruled script. Marks are the one loud element; the score sits on faint blue rules aligned to the line height. Literata for words, Atkinson Hyperlegible for controls, both bundled for offline use. No all-caps labels, zero-padded numbers, slash separators or slogans. Rehearsal is dark by default, with a reading band that fades text away from the current line.
- **Notation:** breath ʼ, short pause /, long pause //, stress underlined in pencil, following reading-aloud and music conventions. Stored data is unchanged; only the drawn glyphs moved (the old generic breath was /, the old beat ·).
- **Library:** the open piece can be moved and deleted. Deleting the last piece leaves a blank one so the stored library is always valid.
- **Edits:** changed lines between exact anchors pair one-to-one when the counts match, and cues follow their words through a case- and punctuation-insensitive word diff. A line keeps nothing unless at least half its words survive.
- **Stage:** Screen Wake Lock while rehearsing; Page Up/Down (foot pedals) jump stanzas in both modes; text size, mirror and light-screen toggles stored per browser; speed in words per minute converted to pixels from the poem's rendered height; a spoken-length estimate on the score.
- **Offline:** web app manifest, icons and a network-first service worker.

### Verification of the blue pencil pass

Thirty unit tests pass, and they run in GitHub Actions. A Chromium check at 1280 px and 390 px covered marking, a word edit that keeps the other marks, adding, reordering and deleting pieces, scrolling, a Page Down jump while scrolling, text size, light screen, manual stanzas, dark theme, service worker registration and the marked print PDF, with no console errors. Still unverified: phone Safari, Wake Lock on a real device, a physical pedal, and a performer's read-through.

Next: split `app.mjs` (editor, library, stage) now that the CSS is in one file, and add a browser smoke test to CI. GitHub Pages would give the offline app a public address.


## Stage tools pass

- **Time limits:** an optional `limit` (seconds) per piece, typed as m:ss or minutes. The estimate is shown against it, and the rehearsal timer turns amber 15 seconds out and red when over, with a polite screen-reader announcement at each.
- **Line-start marks:** `word: -1` for pauses and breaths before a line's first word. The line number is the button that places them. Stress at -1 is refused.
- **Partial stress:** `part: [from, to)` letter offsets on a stress mark, chosen in a letter picker. When an edit changes the word's spelling, the part is dropped and the whole word stays stressed.
- **Typed marks:** standalone `/`, `//`, `ʼ ' ’ ✓`, plus `*word*` and `_word_`, are offered as marks on save, behind a checkbox. Indentation is kept. A typed mark replaces an existing one of the same kind in the same place.
- **Deliveries:** `deliveries: [{name, marks}]` plus `delivery` (open index); `marks` stays the open delivery's marks, so all existing code paths are unchanged. `revise` carries every delivery's marks through an edit.
- **Sets:** `library.sets: [{id, name, pieceIds}]`, composed into one piece for rehearsal with titles keyed by line. Deleting a piece removes it from sets.
- **Share links:** deflate-raw + base64url in `#piece=1.…`; decoded size is capped at 400 kB and the result goes through `parseBackup`.

All new fields are optional and the format stays version 1. An older cached copy of the app would drop the new fields on save, and could fail to read a line-start mark. The network-first service worker makes that unlikely, but it's why `sw.js` moved to `airmark-4`.

Next, only if real use asks for it: a total-time limit for sets, sharing a whole set by link, and recording a rehearsal locally (opt-in, which would change the microphone promise above).


## Practice tools pass

- **Memorization:** four rehearsal levels (all words, about half hidden, first letters, marks only). Which words hide at the half level is fixed by position, so each run asks the same thing. Tap to reveal one word. The level is stored with the other stage preferences.
- **Runs:** `piece.runs: [{at, seconds, delivery?}]`, the last 30, saved only by pressing **Save run** on a stopped timer, so false starts don't count. Usual length is the median of the last five runs of the open delivery. Runs from before a piece had deliveries count toward its first one. Measured pace is words over the usual length minus the marked pauses, and the overall pace is the median across pieces. Planning (the piece line, set totals, the running order) uses the usual length when there is one.
- **Sets:** optional `limit`, a printable running order, and `#set=` share links. A shared set arrives as fresh copies of each piece plus a set pointing at them. Share links strip `runs`.
- **Import:** `.txt`/`.md` as-is (byte-order mark, line endings and blank lines at either end tidied), and `.docx` through a small zip reader plus `DecompressionStream`, with no library. Word paragraphs become lines. Underlined or bold runs become `*typed stress*`, except a paragraph that is entirely bold, which is usually a heading.
- **Type:** Atkinson's font faces leave out the digits, so every figure uses Literata's, which ends the slashed-zero patches.

Not done: runs for whole sets, and recording audio. Both are possible later.
