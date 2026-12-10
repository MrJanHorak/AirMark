# AirMark

A rehearsal page for spoken words. Paste a poem or verse, mark how you want to say it, rehearse at your own pace, and print the marked page.

**Run locally:** from this folder, run `python -m http.server 8000`, then open http://localhost:8000. No install or account is required. Run the model tests with `node --test` (Node.js 20+).

Start with the included short example or choose **New piece**. In the score, pick a cue, then select a word. Breath, beat and hold go after that word; stress goes on it. Use the arrow keys to move between words in a line and Enter or Space to change the cue. Rehearsal advances manually so the page follows you, not the other way around. The browser's Print dialog can also save a PDF where supported.

AirMark saves one working piece to this browser profile. Clearing site data or switching browsers may make it unavailable; use **Back up** to download an editable JSON copy and **Restore** to load it again. The app does not upload words or request a microphone. A shared browser profile is not a private vault.

See [PLAN.md](PLAN.md) for product decisions and the next checks.
