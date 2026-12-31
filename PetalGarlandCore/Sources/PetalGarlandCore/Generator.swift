import Foundation

/// Small deterministic RNG so a seed always yields the same level.
public struct SplitMix64: RandomNumberGenerator {
    var state: UInt64
    public init(seed: UInt64) { state = seed }
    public mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

public struct LevelSpec: Sendable {
    public var id: Int
    public var name: String
    public var capacity: Int
    public var species: [Flower]      // palette to draw from
    public var onBoard: Int           // coloured spools on the opening board
    public var queued: Int            // coloured spools that swing in later
    public var emptySpools: Int       // plain grey spools (>= 1 keeps empty space)
    public var ordered: Bool          // customer pattern order
    public var minPar: Int
    public var maxPar: Int
    /// Mystery buds hidden on the opening board (never on a free end, so each is uncovered by play).
    public var buds: Int = 0
    /// Frozen flowers on the opening board and their thaw countdowns (moves).
    public var frozen: Int = 0
    public var frozenMoves: ClosedRange<Int> = 5...8
    /// Vine-locked flowers (freed when any order is completed, so the level needs an order).
    public var vines: Int = 0
    /// Knotted ropes (Fynbos) and the bee rule (Japanese Garden, needs buds).
    public var knots: Int = 0
    public var bee: Bool = false
    public init(id: Int, name: String, capacity: Int, species: [Flower], onBoard: Int, queued: Int,
                emptySpools: Int, ordered: Bool, minPar: Int = 0, maxPar: Int = 40,
                buds: Int = 0, frozen: Int = 0, frozenMoves: ClosedRange<Int> = 5...8, vines: Int = 0, knots: Int = 0, bee: Bool = false) {
        self.knots = knots; self.bee = bee; self.vines = vines; self.buds = buds; self.frozen = frozen; self.frozenMoves = frozenMoves
        self.id = id; self.name = name; self.capacity = capacity; self.species = species
        self.onBoard = onBoard; self.queued = queued; self.emptySpools = emptySpools
        self.ordered = ordered; self.minPar = minPar; self.maxPar = maxPar
    }
}

public enum Generator {
    /// Builds a random level, keeps it only if the solver proves it solvable without the extra spool
    /// and par falls in range. Deterministic for a given seed.
    public static func generate(_ spec: LevelSpec, seed: UInt64, attempts: Int = 400) -> LevelData? {
        var rng = SplitMix64(seed: seed &* 1_000_003 &+ UInt64(spec.id))
        for _ in 0..<attempts {
            let total = spec.onBoard + spec.queued
            // Targets: first fill with distinct species, then repeat species (needed for patterns like rose, daisy, rose).
            var targets: [Flower] = []
            var pal = spec.species.shuffled(using: &rng)
            while targets.count < total {
                if pal.isEmpty { pal = spec.species.shuffled(using: &rng) }
                targets.append(pal.removeFirst())
            }
            targets.shuffle(using: &rng)
            let cap = spec.capacity
            // Customer order: one board rope takes a pattern (e.g. rose, daisy, rose), others unordered.
            var orderPattern: [Flower]? = nil
            if spec.ordered {
                let pool2 = Array(spec.species.shuffled(using: &rng).prefix(max(2, min(3, spec.species.count))))
                var pat = (0..<cap).map { _ in pool2.randomElement(using: &rng)! }
                if Set(pat).count < 2 { pat[cap - 1] = pool2.first { $0 != pat[0] }! }
                orderPattern = pat
            }
            let plainTargets = Array(targets.dropFirst(orderPattern == nil ? 0 : 1))   // one target slot becomes the order rope
            let boardTargets = Array(plainTargets[0..<(spec.onBoard - (orderPattern == nil ? 0 : 1))])
            let queueTargets = Array(plainTargets[(spec.onBoard - (orderPattern == nil ? 0 : 1))...])
            var pool: [Flower] = plainTargets.flatMap { Array(repeating: $0, count: cap) } + (orderPattern ?? [])
            pool.shuffle(using: &rng)
            var queue: [Cord] = []
            for t in queueTargets {
                let fl = Array(pool.prefix(cap)); pool.removeFirst(cap)
                queue.append(Cord(kind: .colored, target: t, capacity: cap, flowers: fl))
            }
            var board: [Cord] = boardTargets.map { Cord(kind: .colored, target: $0, capacity: cap) }
            if let pat = orderPattern { board.append(Cord.order(pat)) }
            let plainCount = spec.emptySpools
            let plainFill = max(0, plainCount - 1)   // leave at least one plain spool completely empty
            for _ in 0..<plainFill { board.append(Cord(kind: .plain, capacity: cap)) }
            var targetsIdx = board.indices.filter { board[$0].kind != .order }
            // Deal the remaining flowers onto coloured + plain spools (the order rope starts empty).
            for f in pool {
                targetsIdx = targetsIdx.filter { board[$0].space > 0 }
                guard let i = targetsIdx.randomElement(using: &rng) else { break }
                board[i].flowers.append(f)
            }
            if !pool.isEmpty && board.allSatisfy({ $0.space == 0 }) && pool.count > 0 {
                // couldn't place everything without using the empty spool
                if board.map({ $0.flowers.count }).reduce(0, +) < pool.count { continue }
            }
            board.append(Cord(kind: .plain, capacity: cap))  // the guaranteed empty spool
            board.shuffle(using: &rng)
            // Skip boards that start already complete or with a ready spool.
            if board.contains(where: { $0.isReady }) { continue }
            // Mystery buds (never on a free end) and frozen flowers (anywhere on a non-order rope).
            if spec.buds > 0 {
                var spots: [(Int, Int)] = []
                for (ci, c) in board.enumerated() where c.kind != .order { for fi in 0..<max(0, c.flowers.count - 1) { spots.append((ci, fi)) } }
                spots.shuffle(using: &rng)
                for (ci, fi) in spots.prefix(spec.buds) {
                    if board[ci].hidden.isEmpty { board[ci].hidden = Array(repeating: false, count: board[ci].flowers.count) }
                    board[ci].hidden[fi] = true
                }
            }
            if spec.frozen > 0 {
                var spots: [(Int, Int)] = []
                for (ci, c) in board.enumerated() where c.kind != .order { for fi in 0..<c.flowers.count { spots.append((ci, fi)) } }
                spots.shuffle(using: &rng)
                for (ci, fi) in spots.prefix(spec.frozen) {
                    if board[ci].frozen.isEmpty { board[ci].frozen = Array(repeating: 0, count: board[ci].flowers.count) }
                    if board[ci].hidden.isEmpty { board[ci].hidden = Array(repeating: false, count: board[ci].flowers.count) }
                    board[ci].frozen[fi] = Int.random(in: spec.frozenMoves, using: &rng)
                    board[ci].hidden[fi] = true
                }
            }
            if spec.vines > 0 {
                guard board.contains(where: { $0.kind == .order }) else { continue }
                var spots: [(Int, Int)] = []
                for (ci, c) in board.enumerated() where c.kind != .order { for fi in 0..<max(0, c.flowers.count - 1) where !c.isHidden(fi) && c.freeze(fi) == 0 { spots.append((ci, fi)) } }
                spots.shuffle(using: &rng)
                for (ci, fi) in spots.prefix(spec.vines) {
                    if board[ci].frozen.isEmpty { board[ci].frozen = Array(repeating: 0, count: board[ci].flowers.count) }
                    if board[ci].hidden.isEmpty { board[ci].hidden = Array(repeating: false, count: board[ci].flowers.count) }
                    board[ci].frozen[fi] = Cord.vine
                    board[ci].hidden[fi] = true
                }
            }
            if spec.knots > 0 {
                var picks = board.indices.filter { board[$0].kind != .order && board[$0].flowers.count >= 3 }
                picks.shuffle(using: &rng)
                for ci in picks.prefix(spec.knots) { board[ci].knot = Int.random(in: 1...(board[ci].flowers.count - 1), using: &rng) }
            }
            var level = LevelData(id: spec.id, name: spec.name, capacity: cap, cords: board, queue: queue)
            if spec.bee { level.bee = true }
            if level.makeState().resolveProbe() { continue }
            switch Solver.solve(level.makeState(), allowExtra: false, maxNodes: 40_000) {
            case .solved(let p):
                let par = p.count
                guard par >= spec.minPar, par <= spec.maxPar else { continue }
                level.par = par
                return level
            default: continue
            }
        }
        return nil
    }
}

extension BoardState {
    /// True if resolving the opening board would instantly complete something (we avoid these).
    func resolveProbe() -> Bool {
        var s = self
        return !s.resolve().isEmpty
    }
}
