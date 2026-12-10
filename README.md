# AirMark

A rehearsal page for spoken words. Paste a poem or verse, mark how you want to say it, rehearse at your own pace, and print the marked page.

**Run locally:** from this folder, run `python -m http.server 8000`, then open http://localhost:8000. No install or account is required. Run the model tests with `node --test` (Node.js 20+).

Start with the included short example or choose **New piece**. In the score, pick a cue, then select a word. Breath, beat and hold go after that word; stress goes on it. Use the arrow keys to move between words in a line and Enter or Space to change the cue. Rehearse opens the full poem in **Teleprompter** mode. Press **Start scrolling** when you are ready; pause or resume with the same button (or Space when the text area has focus). Adjust **Speed** while reading, or switch to **Manual stanzas** to turn stanzas yourself. With reduced motion enabled, AirMark opens in manual mode and still lets you opt into the teleprompter. The browser's Print dialog can also save a PDF; AirMark supplies print margins for both copies.

Use the arrow beside **Breath** to choose a generic breath (/), inhale ([in]), exhale ([out]), or sigh ([sigh]). Choosing another breath type on the same word replaces that mark, not its note or any pause beside it. **Hold** means a long silence; it is not an instruction to hold your breath. To add a delivery note, choose **Cue note**, then select a word that already has a cue.

Each new piece stays in the **Pieces** index (tap **Library** on a phone). Open a piece to edit, rehearse, or print it. **Library tools → Export all** downloads an editable backup of your whole notebook. **Import or restore** adds an individual piece from a backup, or replaces the full library after confirmation. A piece saved by the first version is carried over automatically.

In **Rehearse → Pacing tools**, you can start, pause or reset an elapsed timer. The visual pulse is independent: set 40–160 BPM and switch it on for a silent four-count. The compact readout stays above the text even when the controls are folded. Neither tool advances the stanza or changes your cues; both stop when you leave rehearsal. Use **Cue key** for a symbol reminder or switch on **Words only** for a clean run without deleting any marks. The **Appearance** selector works in the notebook and rehearsal; System follows the device, and your choice stays in this browser. Print stays on white paper.

AirMark stores pieces in this browser profile. Clearing site data or switching browsers may make them unavailable. The app does not upload words or request a microphone. A shared browser profile is not a private vault.

See [PLAN.md](PLAN.md) for product decisions and the next checks.
