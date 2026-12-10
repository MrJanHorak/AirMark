# AirMark

A rehearsal page for spoken words. Paste a poem or verse, mark how you want to say it, rehearse at your own pace, and print the marked page.

**Run locally:** from this folder, run `python -m http.server 8000`, then open http://localhost:8000. No install or account is required. Run the model tests with `node --test` (Node.js 20+).

Start with the included short example or choose **New piece**. In the score, pick a cue, then select a word. Breath, beat and hold go after that word; stress goes on it. Use the arrow keys to move between words in a line and Enter or Space to change the cue. Rehearsal advances manually so the page follows you, not the other way around. The browser's Print dialog can also save a PDF where supported.

Each new piece stays in the **Pieces** index (tap **Library** on a phone). Open a piece to edit, rehearse, or print it. **Library tools → Export all** downloads an editable backup of your whole notebook. **Import or restore** adds an individual piece from a backup, or replaces the full library after confirmation. A piece saved by the first version is carried over automatically.

In **Rehearse → Pacing tools**, you can start, pause or reset an elapsed timer. The visual pulse is independent: set 40–160 BPM and switch it on for a silent four-count. The compact readout stays above the text even when the controls are folded. Neither tool advances the stanza or changes your cues; both stop when you leave rehearsal.

AirMark stores pieces in this browser profile. Clearing site data or switching browsers may make them unavailable. The app does not upload words or request a microphone. A shared browser profile is not a private vault.

See [PLAN.md](PLAN.md) for product decisions and the next checks.
