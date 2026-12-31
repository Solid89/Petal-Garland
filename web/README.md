# Petal Garland: web preview

Playable browser build for testing before the native iOS handover. Plain HTML/CSS/JS, no dependencies.

- `engine.js`: JS port of `PetalGarlandCore` (rules, solver, undo/stars). Keep in step with the Swift core.
- `levels.js`: the 30 Spring Cottage levels, exported from `PetalGarlandCore/.../spring-cottage.json`.
- `parity.json`: the Swift solver's solutions, replayed by `node test.js` to prove both engines agree.
- `petal-garland.html`: single-file build (`python3 build.py`) for sharing.

Run: open `index.html`, or `#L12` in the URL jumps to level 12. Test: `node test.js`.
Preview saves (stars, items) live in `localStorage`; the native app uses `SaveData` + iCloud.
