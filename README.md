# AirMark

Mark how you want to say a poem or verse, rehearse it on a teleprompter, and print it. Use it at https://mrjanhorak.github.io/AirMark/.

**Run it:** from this folder, run `python -m http.server 8000` and open http://localhost:8000. Nothing to install and no account. Tests: `node --test` (Node.js 20+). Browser tests: `npm install --no-save playwright && npx playwright install chromium && node --test e2e/smoke.mjs`. Both run on GitHub for every push and pull request. Once it has loaded over http(s), AirMark keeps working offline and can be installed to a phone's home screen.

## Marking

Pick a mark, then tap a word. Pauses and breaths go after the word; stress goes on it. To put a pause or breath before the first word of a line, tap the line number.

| Mark | Means |
| --- | --- |
| ʼ | Breath. Use the arrow beside it for inhale, exhale or sigh. |
| / | Short pause |
| // | Long pause. Silence for the listener, not a held breath. |
| underline | Stress. Use the arrow beside it to stress only some letters (*be*fore). |

**Typing marks:** you can also type them into the words in **Edit words**: `/` and `//` on their own for pauses, a standalone `ʼ`, `'` or `✓` for a breath, and `*word*` or `_word_` for stress (`be*fore*` stresses part of a word). AirMark offers to turn them into marks when you save, and you can say no if your poem uses slashes on purpose.

Arrow keys move along a line and Enter places the mark. **Add note** puts a short delivery note on a word that already has a mark. Edits to the words keep marks on words you didn't change; a line you rewrite loses its marks, and Undo brings them back.

**Deliveries:** **Try another delivery** keeps a second set of marks for the same words, such as a slower reading for a mic, starting blank or from a copy. Switch between them under the title. Editing the words updates every delivery.

**Time limits:** give a piece a limit, such as `3:00`, in **Edit words**. The piece then shows its estimated length against the limit, and the rehearsal timer warns you 15 seconds before the limit and again when you go over.

## Rehearsing

**Rehearse** opens the poem on a dark screen and keeps the screen awake. Press **Start** to scroll; speed is set in words per minute, and the piece shows roughly how long it runs at that pace. A Bluetooth page-turner or foot pedal works: Page Down and Page Up jump a stanza. Scrolling the text yourself pauses it. You can also make the text bigger or smaller, mirror it for teleprompter glass, hide the marks, switch to a light screen, or go one stanza at a time. With reduced motion turned on, rehearsal opens one stanza at a time.

**Memory** helps you learn a piece by heart. It can hide some of the words, show only each word's first letter, or show only the marks. Tap a hidden word to see it.

**Timer and pulse** has an elapsed timer and a silent visual four-count (40–160 BPM). Neither moves the words. When you stop the timer, **Save run** records the time for this piece (and delivery). Saved runs are listed under the title. The piece's usual length, the middle of your last five runs, then replaces the words-a-minute guess, and **Use my pace** sets the scroll speed to the pace your runs show.

**Sets:** under **Sets**, put pieces in order for a performance and see the total time, with an optional time limit for the whole set. Pieces you've timed count at their usual length. **Rehearse** on a set runs every piece back to back, with each title between them. From a set you can also **Print running order** (one page of titles, first lines, times and a running total) or **Share** the whole set as a link.

## Pieces and backups

Pieces stay in this browser. Open one from **Pieces**; the open piece can be moved up or down, and **Edit words → Delete piece** removes it (Undo appears right after). If you've edited for a week without exporting, AirMark suggests a backup. **Backup and import** exports every piece or just the open one, and imports either kind. It also brings in poems from `.txt`, `.md` and Word (`.docx`) files, one piece per file. Underlined or bold words in a Word file come in as typed stress, ready to turn into marks in **Edit words**. Clearing site data or switching browsers loses pieces that haven't been exported. Nothing is uploaded and the microphone is never used.

**Share** makes a link with the piece packed inside it, after the `#`, which browsers never send to a server. Whoever opens it is asked whether to add a copy to their pieces. Later changes you make don't reach their copy. Saved runs are never included in a share link.

## Printing

**Print** offers a marked copy (with a short key) or a clean copy. Choose “Save as PDF” in the print window for a file. Print is always black on white.

Fonts: [Literata](https://github.com/googlefonts/literata) and [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/), both under the SIL Open Font License (see `fonts/`).

See [PLAN.md](PLAN.md) for product decisions and what's next.
