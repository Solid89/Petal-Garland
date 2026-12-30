import Foundation

/// Serializable level. `cords` are the opening board; `queue` swings in as spools complete.
public struct LevelData: Codable, Hashable, Sendable {
    public var id: Int
    public var name: String
    public var capacity: Int
    public var cords: [Cord]
    public var queue: [Cord]
    /// Customer order species, left to right. Empty = plain sorting level.
    public var order: [Flower]
    /// Fewest moves with no extra spool (solver-verified). Used for stars.
    public var par: Int
    /// True if the solver also verified it is solvable without the extra spool.
    public var solvableWithoutExtra: Bool

    public init(id: Int, name: String, capacity: Int, cords: [Cord], queue: [Cord] = [],
                order: [Flower] = [], par: Int = 0, solvableWithoutExtra: Bool = true) {
        self.id = id; self.name = name; self.capacity = capacity
        self.cords = cords; self.queue = queue; self.order = order
        self.par = par; self.solvableWithoutExtra = solvableWithoutExtra
    }

    public func makeState() -> BoardState {
        let colored = (cords + queue).filter { $0.kind == .colored }.count
        return BoardState(slots: cords.map { Optional($0) }, queue: queue, pattern: order,
                          progress: 0, completed: 0, totalColored: colored, extraUsed: false)
    }

    /// 3 stars at par or better, 2 within 1.5x, else 1. A won level is never 0 stars.
    public func stars(moves: Int) -> Int {
        if moves <= par { return 3 }
        if Double(moves) <= Double(par) * 1.5 { return 2 }
        return 1
    }
}

public enum LevelLibrary {
    /// Spring Cottage, levels 1-30.
    public static func springCottage() throws -> [LevelData] {
        guard let url = Bundle.module.url(forResource: "spring-cottage", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try JSONDecoder().decode([LevelData].self, from: Data(contentsOf: url))
    }
}
