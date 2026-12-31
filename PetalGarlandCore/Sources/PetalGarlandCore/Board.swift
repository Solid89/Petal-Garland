import Foundation

/// The 12 flower species in the art set. Raw values are stable (used in saved data and solver keys).
public enum Flower: Int, Codable, CaseIterable, Hashable, Sendable {
    case rose = 1, daisy, sunflower, tulip, lavender, marigold
    case iris, cherry, protea, orchid, peony, trumpet
}

/// A spool + cord. `flowers[0]` is the top (next to the spool); the last element is the free end.
public struct Cord: Hashable, Codable, Sendable {
    public enum Kind: String, Codable, Sendable {
        /// Imprinted spool: completes when full of its `target` species.
        case colored
        /// Grey spool: holds anything, never completes.
        case plain
        /// White bonus spool: holds 4, accepts any bunch, never completes.
        case bonus
        /// Customer order (golden pot): accepts only bunches that continue `pattern`; completes when it equals it.
        case order
    }

    public var kind: Kind
    public var target: Flower?
    public var capacity: Int
    public var flowers: [Flower]
    /// Order rope only: the pattern, top (spool end) to free end. `capacity` equals its length.
    public var pattern: [Flower]?

    public init(kind: Kind, target: Flower? = nil, capacity: Int, flowers: [Flower] = [], pattern: [Flower]? = nil) {
        self.kind = kind
        self.target = target
        self.capacity = capacity
        self.flowers = flowers
        self.pattern = pattern
    }

    public static func order(_ pattern: [Flower], flowers: [Flower] = []) -> Cord {
        Cord(kind: .order, capacity: pattern.count, flowers: flowers, pattern: pattern)
    }

    public static let bonusCapacity = 4

    public var space: Int { capacity - flowers.count }
    public var isEmpty: Bool { flowers.isEmpty }
    public var freeEnd: Flower? { flowers.last }

    /// Full of one species and that species is this spool's target.
    public var isReady: Bool {
        if kind == .order { return flowers == pattern }
        guard kind == .colored, let t = target, flowers.count == capacity else { return false }
        return flowers.allSatisfy { $0 == t }
    }
}

public struct Move: Hashable, Codable, Sendable {
    public var from: Int   // slot index
    public var index: Int  // grabbed flower index; takes index...end
    public var to: Int     // slot index
    public init(from: Int, index: Int, to: Int) { self.from = from; self.index = index; self.to = to }
}

public enum Action: Hashable, Codable, Sendable {
    case move(Move)
    case addSpool
}

public enum MoveError: Error, Equatable, Sendable {
    case noSuchCord, emptyHandle, sameCord
    case notEnoughSpace
    /// Bottom flower must match the connecting flower (the tooltip reason).
    case mismatch
}

/// Complete, value-type game state. Slots are fixed positions; a vacated slot is nil.
public struct BoardState: Hashable, Codable, Sendable {
    public var slots: [Cord?]
    /// Spools waiting to swing in, front first.
    public var queue: [Cord]
    public var completed: Int
    public var totalColored: Int
    public var extraUsed: Bool

    public static let maxExtraSpools = 1

    public var isWon: Bool { completed >= totalColored }

    // MARK: Rules

    /// Checks the segment-drag rules without mutating.
    public func check(_ m: Move) -> MoveError? {
        guard m.from != m.to else { return .sameCord }
        guard slots.indices.contains(m.from), slots.indices.contains(m.to),
              let src = slots[m.from], let dst = slots[m.to] else { return .noSuchCord }
        guard src.flowers.indices.contains(m.index) else { return .emptyHandle }
        let bunch = Array(src.flowers[m.index...])
        guard dst.space >= bunch.count else { return .notEnoughSpace }
        if dst.kind == .order {
            // Only bunches that continue the order pattern fit.
            let pat = dst.pattern ?? []
            for (k, f) in bunch.enumerated() where pat[dst.flowers.count + k] != f { return .mismatch }
            return nil
        }
        if dst.kind == .bonus || dst.isEmpty { return nil }
        return dst.freeEnd == bunch[0] ? nil : .mismatch
    }

    /// Applies a move and resolves completions. Returns the species completed (in order), for the UI.
    @discardableResult
    public mutating func apply(_ m: Move) throws -> [Flower] {
        if let e = check(m) { throw e }
        let bunch = Array(slots[m.from]!.flowers[m.index...])
        slots[m.from]!.flowers.removeSubrange(m.index...)
        slots[m.to]!.flowers.append(contentsOf: bunch)
        return resolve()
    }

    public var canAddSpool: Bool { extraUsed == false && !isWon }

    public mutating func addSpool() {
        precondition(canAddSpool, "max one extra spool per level")
        slots.append(Cord(kind: .bonus, capacity: Cord.bonusCapacity))
        extraUsed = true
    }

    /// Completes every ready spool whose turn it is, refilling slots from the queue.
    @discardableResult
    mutating func resolve() -> [Flower] {
        var done: [Flower] = []
        var again = true
        while again {
            again = false
            for i in slots.indices {
                guard let c = slots[i], c.isReady, let t = c.target ?? c.pattern?.first else { continue }
                done.append(t)
                completed += 1
                slots[i] = queue.isEmpty ? nil : queue.removeFirst()
                again = true
                break
            }
        }
        return done
    }

    // MARK: Enumeration

    public func legalMoves() -> [Move] {
        var out: [Move] = []
        for a in slots.indices {
            guard let src = slots[a] else { continue }
            for i in src.flowers.indices {
                for b in slots.indices where b != a && slots[b] != nil {
                    let m = Move(from: a, index: i, to: b)
                    if check(m) == nil { out.append(m) }
                }
            }
        }
        return out
    }

    public func actions(allowExtra: Bool) -> [Action] {
        var a = legalMoves().map(Action.move)
        if allowExtra && canAddSpool { a.append(.addSpool) }
        return a
    }

    public mutating func perform(_ a: Action) throws {
        switch a {
        case .move(let m): try apply(m)
        case .addSpool: addSpool()
        }
    }

    /// Order-independent key: slots are interchangeable (queue refill ignores slot position).
    var canonicalKey: [UInt8] {
        func enc(_ c: Cord) -> [UInt8] {
            [c.kind == .colored ? 1 : (c.kind == .plain ? 2 : (c.kind == .bonus ? 3 : 4)), UInt8(c.target?.rawValue ?? 0), UInt8(c.capacity), UInt8(c.flowers.count)]
                + c.flowers.map { UInt8($0.rawValue) } + (c.pattern ?? []).map { UInt8($0.rawValue) }
        }
        let live = slots.compactMap { $0 }.map(enc).sorted { $0.lexicographicallyPrecedes($1) }
        var k: [UInt8] = [UInt8(completed), extraUsed ? 1 : 0, UInt8(live.count)]
        for e in live { k += e }
        for c in queue { k += enc(c) }
        return k
    }
}
