# AirMark

Mark how you want to say a poem or verse, rehearse it on a teleprompter, and print it.

**Run it:** from this folder, run `python -m http.server 8000` and open http://localhost:8000. Nothing to install and no account. Tests: `node --test` (Node.js 20+). Browser tests: `npm install --no-save playwright && npx playwright install chromium && node --test e2e/smoke.mjs`. Both run on GitHub for every push and pull request. Once it has loaded over http(s), AirMark keeps working offline and can be installed to a phone's home screen.

## Marking

Pick a mark, then tap a word. Pauses and breaths go after the word; stress goes on it.

| Mark | Means |
| --- | --- |
| ʼ | Breath. Use the arrow beside it for inhale, exhale or sigh. |
| / | Short pause |
| // | Long pause. Silence for the listener, not a held breath. |
| underline | Stress |

Arrow keys move along a line and Enter places the mark. **Add note** puts a short delivery note on a word that already has a mark. Edits to the words keep marks on words you didn't change; a line you rewrite loses its marks, and Undo brings them back.

## Rehearsing

**Rehearse** opens the poem on a dark screen and keeps the screen awake. Press **Start** to scroll; speed is set in words per minute, and the piece shows roughly how long it runs at that pace. A Bluetooth page-turner or foot pedal works: Page Down and Page Up jump a stanza. Scrolling the text yourself pauses it. You can also make the text bigger or smaller, mirror it for teleprompter glass, hide the marks, switch to a light screen, or go one stanza at a time. With reduced motion turned on, rehearsal opens one stanza at a time.

**Timer and pulse** has an elapsed timer and a silent visual four-count (40–160 BPM). Neither moves the words.

## Pieces and backups

Pieces stay in this browser. Open one from **Pieces**; the open piece can be moved up or down, and **Edit words → Delete piece** removes it (Undo appears right after). If you've edited for a week without exporting, AirMark suggests a backup. **Backup** exports every piece or just the open one, and imports either kind. Clearing site data or switching browsers loses pieces that haven't been exported. Nothing is uploaded and the microphone is never used.

## Printing

**Print** offers a marked copy (with a short key) or a clean copy. Choose “Save as PDF” in the print window for a file. Print is always black on white.

Fonts: [Literata](https://github.com/googlefonts/literata) and [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/), both under the SIL Open Font License (see `fonts/`).

See [PLAN.md](PLAN.md) for product decisions and what's next.
