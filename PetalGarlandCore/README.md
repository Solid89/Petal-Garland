# PetalGarlandCore

Platform-neutral Swift package: the Petal Garland rules engine, solver, level generator and Spring Cottage levels.
Foundation only, no UI. Lives outside `ios/` (Alfred wires it into the app target).

## Rules implemented (batch 1)
- **Segment drag:** grabbing flower `i` takes it plus everything below to the free end; mixed bunches allowed.
- **Drop rules:** the whole bunch must fit; an empty cord takes anything; otherwise the cord's free-end flower must equal the bunch's connecting (top) flower. The white bonus spool accepts any bunch.
- **Spools:** `colored` completes when full of its target species; `plain` (grey) only holds; `bonus` (white) holds 4 and never completes.
- **Capacity ramp:** per-level capacity 3 to 6 (Spring Cottage ramps 3 → 5).
- **Extra spool:** at most one per level (`BoardState.maxExtraSpools`).
- **Queue:** when a spool completes, the next queued spool swings into the freed slot.
- **Customer order:** a pattern of species; spools complete strictly left to right (a ready spool waits for its turn). Empty pattern = plain sorting level. *Pending Kelly's ruling: strict order vs any order.*
- **Undo / hint / stranded warning / stars:** `Game` (undo stack), `Solver.hint`, `Solver.isStranded`, `LevelData.stars`.
- **Solver:** weighted A\*; `par` in the level data is the solver's best solution found without the extra spool.

## Layout
- `Sources/PetalGarlandCore`: `Board.swift`, `Level.swift`, `Solver.swift`, `Generator.swift`, `Game.swift`, `Resources/spring-cottage.json` (30 levels).
- `Sources/levelgen`: regenerates the levels (`swift run -c release levelgen Sources/PetalGarlandCore/Resources/spring-cottage.json`).
- `Tests/`: `swift test` (about 30 s; the level test re-solves all 30 levels).

## Batch 2 (meta layer, logic only; Alfred wires the system APIs)
- `Save.swift`: `SaveData` (stars, inventory, purchases, settings, streak, badges) with `merged(with:)` for iCloud KVS: never lowers progress, purchases union, settings last-writer-wins.
- `Economy.swift`: daily refill (10/3/1), spend, every-10-levels spool, StoreKit product IDs + replay-safe `apply` (Restore Purchases), shop buttons (max 4), companion unlocks.
- `Achievements.swift`: badges (11 of 24 named in CONCEPT.md), one payout each, Game Center achievement/leaderboard IDs and report values.
- `Daily.swift`: Daily Bouquet seed/kind, streak with freezes (one per 7 dailies).
- `Notifications.swift`: opt-in local reminder plan (quiet hours, one a day, max 3 pending, then silence).

## Not yet built
Mystery buds, vine-locked, frozen, bees, knots, timers, economy/shop, UI.
