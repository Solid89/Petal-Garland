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
    /// Parallel to `flowers` when non-empty: true = unrevealed mystery bud (revealed when it becomes the free end).
    public var hidden: [Bool]
    /// Parallel to `flowers` when non-empty: moves left until that frozen flower thaws (0 = not frozen).
    public var frozen: [Int]
    /// Knotted rope: the first `knot` flowers (nearest the spool) are tied off. They can't be picked up until the rest
    /// of the rope has been cleared away; then the knot comes undone (0 = no knot).
    public var knot: Int

    public init(kind: Kind, target: Flower? = nil, capacity: Int, flowers: [Flower] = [], pattern: [Flower]? = nil,
                hidden: [Bool] = [], frozen: [Int] = [], knot: Int = 0) {
        self.knot = knot
        self.kind = kind
        self.target = target
        self.capacity = capacity
        self.flowers = flowers
        self.pattern = pattern
        self.hidden = hidden
        self.frozen = frozen
    }

    enum CodingKeys: String, CodingKey { case kind, target, capacity, flowers, pattern, hidden, frozen, knot }
    public init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        kind = try c.decode(Kind.self, forKey: .kind)
        target = try c.decodeIfPresent(Flower.self, forKey: .target)
        capacity = try c.decode(Int.self, forKey: .capacity)
        flowers = try c.decodeIfPresent([Flower].self, forKey: .flowers) ?? []
        pattern = try c.decodeIfPresent([Flower].self, forKey: .pattern)
        hidden = try c.decodeIfPresent([Bool].self, forKey: .hidden) ?? []
        frozen = try c.decodeIfPresent([Int].self, forKey: .frozen) ?? []
        knot = try c.decodeIfPresent(Int.self, forKey: .knot) ?? 0
    }

    public func encode(to e: Encoder) throws {
        var c = e.container(keyedBy: CodingKeys.self)
        try c.encode(kind, forKey: .kind)
        try c.encodeIfPresent(target, forKey: .target)
        try c.encode(capacity, forKey: .capacity)
        try c.encode(flowers, forKey: .flowers)
        try c.encodeIfPresent(pattern, forKey: .pattern)
        if !hidden.isEmpty { try c.encode(hidden, forKey: .hidden) }
        if !frozen.isEmpty { try c.encode(frozen, forKey: .frozen) }
        if knot > 0 { try c.encode(knot, forKey: .knot) }
    }

    public func isHidden(_ i: Int) -> Bool { hidden.indices.contains(i) && hidden[i] }
    public func freeze(_ i: Int) -> Int { frozen.indices.contains(i) ? frozen[i] : 0 }
    public var hasFrozen: Bool { frozen.contains { $0 > 0 } }
    /// A vine-locked flower is a frozen flower whose countdown never ticks; completing any order frees it.
    public static let vine = 900

    /// Removes `index...` and returns the flowers with their flags.
    mutating func take(from index: Int) -> (flowers: [Flower], hidden: [Bool], frozen: [Int]) {
        let n = flowers.count - index
        let out = (Array(flowers[index...]),
                   hidden.isEmpty ? Array(repeating: false, count: n) : Array(hidden[index...]),
                   frozen.isEmpty ? Array(repeating: 0, count: n) : Array(frozen[index...]))
        flowers.removeSubrange(index...)
        if !hidden.isEmpty { hidden.removeSubrange(index...) }
        if !frozen.isEmpty { frozen.removeSubrange(index...) }
        if knot > 0 && flowers.count <= knot { knot = 0 }     // the tied-off part is now the whole rope
        return out
    }
    mutating func give(_ t: (flowers: [Flower], hidden: [Bool], frozen: [Int])) {
        let before = flowers.count
        if !hidden.isEmpty || t.hidden.contains(true) {
            if hidden.isEmpty { hidden = Array(repeating: false, count: before) }
            hidden.append(contentsOf: t.hidden)
        }
        if !frozen.isEmpty || t.frozen.contains(where: { $0 > 0 }) {
            if frozen.isEmpty { frozen = Array(repeating: 0, count: before) }
            frozen.append(contentsOf: t.frozen)
        }
        flowers.append(contentsOf: t.flowers)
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
        if hasFrozen { return false }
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
    /// The grabbed flower is an unrevealed bud (uncover it first).
    case hiddenHandle
    /// A frozen flower can't be moved or covered until it thaws.
    case frozen
    /// The flower is tied off behind a knot (clear the rest of the rope first).
    case knot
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
    /// Japanese Garden rule: completing a spool sends a bee that blooms a mystery bud on a neighbouring rope.
    public var bee: Bool = false

    public static let maxExtraSpools = 1

    public var isWon: Bool { completed >= totalColored }

    // MARK: Rules

    /// Checks the segment-drag rules without mutating.
    public func check(_ m: Move) -> MoveError? {
        guard m.from != m.to else { return .sameCord }
        guard slots.indices.contains(m.from), slots.indices.contains(m.to),
              let src = slots[m.from], let dst = slots[m.to] else { return .noSuchCord }
        guard src.flowers.indices.contains(m.index) else { return .emptyHandle }
        if src.frozen.indices.contains(where: { $0 >= m.index && src.frozen[$0] > 0 }) { return .frozen }
        if src.knot > 0 && m.index < src.knot { return .knot }
        if src.isHidden(m.index) { return .hiddenHandle }
        if !dst.flowers.isEmpty, dst.freeze(dst.flowers.count - 1) > 0 { return .frozen }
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
        let bunch = slots[m.from]!.take(from: m.index)
        slots[m.to]!.give(bunch)
        tickFrozen()
        let done = resolve()
        reveal()
        return done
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
                if c.kind == .order { unlockVines() }
                if bee { beeBloom(from: i) }
                completed += 1
                slots[i] = queue.isEmpty ? nil : queue.removeFirst()
                again = true
                break
            }
        }
        return done
    }

    /// The bee flies to the nearest rope (left first) holding an unrevealed, unfrozen bud and blooms the one closest to its free end.
    mutating func beeBloom(from i: Int) {
        for d in 1..<max(2, slots.count) {
            for j in [i - d, i + d] where slots.indices.contains(j) {
                guard var c = slots[j], !c.hidden.isEmpty else { continue }
                guard let k = c.hidden.indices.last(where: { c.hidden[$0] && c.freeze($0) == 0 }) else { continue }
                c.hidden[k] = false
                slots[j] = c
                return
            }
        }
    }

    /// Completing an order frees every vine-locked flower on the board and in the queue; each becomes its flower.
    mutating func unlockVines() {
        func free(_ c: inout Cord) {
            for j in c.frozen.indices where c.frozen[j] >= Cord.vine {
                c.frozen[j] = 0
                if c.hidden.indices.contains(j) { c.hidden[j] = false }
            }
        }
        for i in slots.indices { if var c = slots[i], c.frozen.contains(where: { $0 >= Cord.vine }) { free(&c); slots[i] = c } }
        for i in queue.indices { free(&queue[i]) }
    }

    /// Every successful move melts each frozen flower one step; at zero it thaws (ice shards in the UI).
    mutating func tickFrozen() {
        for i in slots.indices {
            guard var c = slots[i], c.hasFrozen else { continue }
            for j in c.frozen.indices where c.frozen[j] > 0 && c.frozen[j] < Cord.vine {
                c.frozen[j] -= 1
                if c.frozen[j] == 0, c.hidden.indices.contains(j) { c.hidden[j] = false }
            }
            slots[i] = c
        }
    }

    /// A mystery bud that becomes the free end blooms into its flower (stays revealed).
    public mutating func reveal() {
        for i in slots.indices {
            guard var c = slots[i], !c.hidden.isEmpty, c.hidden[c.hidden.count - 1], c.freeze(c.hidden.count - 1) == 0 else { continue }
            c.hidden[c.hidden.count - 1] = false
            slots[i] = c
        }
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
            var out: [UInt8] = []
            switch c.kind {
            case .colored: out.append(1)
            case .plain: out.append(2)
            case .bonus: out.append(3)
            case .order: out.append(4)
            }
            out.append(UInt8(c.target?.rawValue ?? 0))
            out.append(UInt8(c.capacity))
            out.append(UInt8(c.flowers.count))
            for f in c.flowers { out.append(UInt8(f.rawValue)) }
            for f in c.pattern ?? [] { out.append(UInt8(f.rawValue)) }
            if !c.hidden.isEmpty { out.append(200); for h in c.hidden { out.append(h ? 1 : 0) } }
            if !c.frozen.isEmpty { out.append(201); for z in c.frozen { out.append(UInt8(min(z, 250))) } }
            if c.knot > 0 { out.append(202); out.append(UInt8(c.knot)) }
            return out
        }
        let live = slots.compactMap { $0 }.map(enc).sorted { $0.lexicographicallyPrecedes($1) }
        var k: [UInt8] = [UInt8(completed), extraUsed ? 1 : 0, UInt8(live.count)]
        for e in live { k += e }
        for c in queue { k += enc(c) }
        return k
    }
}
