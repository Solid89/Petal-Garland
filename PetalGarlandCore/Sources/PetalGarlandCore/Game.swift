import Foundation

/// Playable session: moves, undo, hint, stranded warning, stars. Pure logic, no UI.
public struct Game: Sendable {
    public private(set) var state: BoardState
    public let level: LevelData
    public private(set) var moves = 0
    private var history: [BoardState] = []

    public init(level: LevelData) {
        self.level = level
        self.state = level.makeState()
    }

    public var isWon: Bool { state.isWon }
    public var canUndo: Bool { !history.isEmpty }
    public var stars: Int { isWon ? level.stars(moves: moves) : 0 }

    /// Drag: grab flower `index` on slot `from` (plus everything below) and drop on slot `to`.
    @discardableResult
    public mutating func drag(from: Int, index: Int, to: Int) throws -> [Flower] {
        var next = state
        let done = try next.apply(Move(from: from, index: index, to: to))
        history.append(state)
        state = next
        moves += 1
        return done
    }

    /// Add Spool: caller decides whether to spend a counted item. Throws nothing; returns false if not allowed.
    @discardableResult
    public mutating func addSpool() -> Bool {
        guard state.canAddSpool else { return false }
        history.append(state)
        state.addSpool()
        return true
    }

    /// Undo restores the whole state, including a used extra spool (so the player may use it again).
    @discardableResult
    public mutating func undo() -> Bool {
        guard let prev = history.popLast() else { return false }
        if prev.slots.count == state.slots.count { moves = max(0, moves - 1) }
        state = prev
        return true
    }

    public func hint() -> Action? { Solver.hint(state) }

    /// Warn before the player commits a move that strands the board.
    public func wouldStrand(from: Int, index: Int, to: Int) -> Bool {
        var s = state
        guard (try? s.apply(Move(from: from, index: index, to: to))) != nil else { return false }
        return Solver.isStranded(s)
    }

    public var isStranded: Bool { Solver.isStranded(state) }
}
