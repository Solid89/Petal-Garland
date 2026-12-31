import Foundation

/// Serializable level. `cords` are the opening board; `queue` swings in as spools complete.
public struct LevelData: Codable, Hashable, Sendable {
    public var id: Int
    public var name: String
    public var capacity: Int
    public var cords: [Cord]
    public var queue: [Cord]
    /// Fewest moves with no extra spool (solver-verified). Used for stars.
    public var par: Int
    /// True if the solver also verified it is solvable without the extra spool.
    public var solvableWithoutExtra: Bool
    /// Bee pollination rule (Japanese Garden); omitted from the JSON when off.
    public var bee: Bool? = nil

    public init(id: Int, name: String, capacity: Int, cords: [Cord], queue: [Cord] = [],
                par: Int = 0, solvableWithoutExtra: Bool = true) {
        self.id = id; self.name = name; self.capacity = capacity
        self.cords = cords; self.queue = queue
        self.par = par; self.solvableWithoutExtra = solvableWithoutExtra
    }

    public func makeState() -> BoardState {
        let goals = (cords + queue).filter { $0.kind == .colored || $0.kind == .order }.count
        var st = BoardState(slots: cords.map { Optional($0) }, queue: queue,
                            completed: 0, totalColored: goals, extraUsed: false)
        st.bee = bee ?? false
        st.reveal()
        return st
    }

    /// The customer order pattern on this level, if any.
    public var order: [Flower] { (cords + queue).first { $0.kind == .order }?.pattern ?? [] }

    /// 3 stars at par or better, 2 within 1.5x, else 1. A won level is never 0 stars.
    public func stars(moves: Int) -> Int {
        if moves <= par { return 3 }
        if Double(moves) <= Double(par) * 1.5 { return 2 }
        return 1
    }
}

public enum LevelLibrary {
    /// Mechanic preview levels: Summer Market (mystery buds, 31-40) and Winter Greenhouse (frozen flowers, 91-100).
    public static func worldPreviews() throws -> [LevelData] {
        guard let url = Bundle.module.url(forResource: "world-previews", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try JSONDecoder().decode([LevelData].self, from: Data(contentsOf: url))
    }

    /// Spring Cottage, levels 1-30.
    public static func springCottage() throws -> [LevelData] {
        guard let url = Bundle.module.url(forResource: "spring-cottage", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try JSONDecoder().decode([LevelData].self, from: Data(contentsOf: url))
    }
}
