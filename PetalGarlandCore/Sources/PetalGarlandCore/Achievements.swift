import Foundation

public struct Badge: Hashable, Sendable {
    public let id: String
    public let title: String
    public let stat: Stat?          // counter that drives it (nil = event based)
    public let target: Int
    /// Game Center achievement identifier mirrored from this badge.
    public var gameCenterID: String { "\(GameCenter.prefix).ach.\(id)" }
}

/// Badges named in CONCEPT.md. The doc locks 24 badges but only spells out the 11 below;
/// the other 13 (mechanics + art medallions) need Kelly's list before they can be added.
public enum Badges {
    public static let all: [Badge] = [
        Badge(id: "first_bouquet", title: "First Bouquet", stat: nil, target: 1),
        Badge(id: "first_world", title: "First World Restored", stat: .worldsRestored, target: 1),
        Badge(id: "levels_25", title: "25 Levels", stat: nil, target: 25),
        Badge(id: "levels_100", title: "100 Levels", stat: nil, target: 100),
        Badge(id: "levels_225", title: "225 Levels", stat: nil, target: 225),
        Badge(id: "par_10", title: "Par Florist", stat: .parClears, target: 10),
        Badge(id: "par_50", title: "Par Florist Gold", stat: .parClears, target: 50),
        Badge(id: "steady_hands", title: "Steady Hands", stat: .noUndoClears, target: 25),
        Badge(id: "no_extra_room", title: "No Extra Room", stat: .noExtraClears, target: 25),
        Badge(id: "perfect_world", title: "Perfect World", stat: nil, target: 30),
        Badge(id: "master_florist", title: "Master Florist", stat: .fantasyDone, target: 1),
    ]

    public static let worldSize = 30
}

public struct LevelResult: Sendable {
    public var level: Int
    public var moves: Int
    public var stars: Int
    public var atPar: Bool
    public var usedUndo: Bool
    public var usedExtraSpool: Bool
    public init(level: Int, moves: Int, stars: Int, atPar: Bool, usedUndo: Bool, usedExtraSpool: Bool) {
        self.level = level; self.moves = moves; self.stars = stars; self.atPar = atPar
        self.usedUndo = usedUndo; self.usedExtraSpool = usedExtraSpool
    }
}

public struct Progress: Sendable {
    /// Badges newly earned by this clear (show once, pay once).
    public var newBadges: [Badge] = []
    /// Game Center reports to send: achievement id -> percent complete (0...100).
    public var achievementReports: [String: Double] = [:]
    public var leaderboardReports: [String: Int] = [:]
    public var paidSpools = 0
}

public enum Achievements {
    /// Records a finished main-game level, updates stats, pays badges once, and returns Game Center reports.
    public static func record(_ r: LevelResult, in s: inout SaveData, today: String) -> Progress {
        var p = Progress()
        let firstClear = s.stars[r.level] == nil
        s.stars[r.level] = max(s.stars[r.level] ?? 0, r.stars)
        s.bestMoves[r.level] = min(s.bestMoves[r.level] ?? r.moves, r.moves)
        if r.atPar { s.bump(.parClears); s.parStreak += 1; s.bestParStreak = max(s.bestParStreak, s.parStreak) } else { s.parStreak = 0 }
        if !r.usedUndo { s.bump(.noUndoClears) }
        if !r.usedExtraSpool { s.bump(.noExtraClears) }
        if firstClear { Economy.levelCompleted(&s) }
        // World restored: all 30 levels of the world have a clear.
        let world = (r.level - 1) / Badges.worldSize
        let range = (world * Badges.worldSize + 1)...((world + 1) * Badges.worldSize)
        if range.allSatisfy({ s.stars[$0] != nil }) { s.stats["world\(world)"] = 1; s.stats[Stat.worldsRestored.rawValue] = max(s.stat(.worldsRestored), (0..<8).filter { s.stats["world\($0)"] == 1 }.count) }

        let cleared = s.clearedLevels
        let spring = (1...Badges.worldSize).allSatisfy { s.stars[$0] == 3 }
        for b in Badges.all {
            let value: Int
            switch b.id {
            case "first_bouquet", "levels_25", "levels_100", "levels_225": value = cleared
            case "perfect_world": value = spring ? b.target : (1...Badges.worldSize).filter { s.stars[$0] == 3 }.count
            default: value = b.stat.map { s.stat($0) } ?? 0
            }
            let pct = min(100, Double(value) / Double(b.target) * 100)
            p.achievementReports[b.gameCenterID] = pct
            if value >= b.target, s.badges[b.id] == nil {
                s.badges[b.id] = today
                p.newBadges.append(b)
                Economy.grantSpoolOrSubstitute(&s, 1)      // one payout each; becomes a hint for permanent owners
                p.paidSpools += 1
            }
        }
        p.leaderboardReports[GameCenter.Board.totalStars.id] = s.totalStars
        p.leaderboardReports[GameCenter.Board.bestParStreak.id] = s.bestParStreak
        return p
    }
}

public enum GameCenter {
    /// Placeholder until the App Store Connect bundle is chosen; keep in sync with `Economy.Product.idPrefix`.
    public static var prefix = "petalgarland"

    public enum Board: String, CaseIterable, Sendable {
        case totalStars, bestParStreak, endlessBest
        public var id: String { "\(GameCenter.prefix).lb.\(rawValue)" }
        public var title: String {
            switch self {
            case .totalStars: "Total Stars"
            case .bestParStreak: "Best Par Streak"
            case .endlessBest: "Endless Garland Best"
            }
        }
    }

    /// Full ID list for App Store Connect setup (Alfred/Kelvin).
    public static var allAchievementIDs: [String] { Badges.all.map(\.gameCenterID) }
    public static var allLeaderboardIDs: [String] { Board.allCases.map(\.id) }
}
