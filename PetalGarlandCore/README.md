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

## Not in batch 1
Mystery buds, vine-locked, frozen, bees, knots, timers, economy/shop, UI.
