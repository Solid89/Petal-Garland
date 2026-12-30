import Foundation

public enum Theme: String, Codable, CaseIterable, Sendable { case blush, cocoa, sky, pine }
public enum Companion: String, Codable, CaseIterable, Sendable { case fox, cat, bunny, bear }

public struct Settings: Codable, Equatable, Sendable {
    public var sound = true
    public var music = true
    public var vibration = true
    /// Opt-in. Off until the player agrees (the system prompt is also opt-in).
    public var notifications = false
    public var theme: Theme = .blush
    public var companion: Companion = .fox
    /// Last change time, used for last-writer-wins when merging iCloud copies.
    public var updatedAt: Date = .distantPast
    public init() {}
}

public struct Inventory: Codable, Equatable, Sendable {
    public var undos = 10
    public var hints = 3
    public var spools = 1
    public init() {}
}

public struct Purchases: Codable, Equatable, Sendable {
    public var starter = false
    public var permanentSpool = false
    public var supporter = false
    /// Spool packs bought (each is 15 spools); counted so a merge never loses a purchase.
    public var spoolPacks = 0
    public init() {}
    /// Permanent unlock, directly or through Supporter.
    public var hasPermanent: Bool { permanentSpool || supporter }
}

public struct Streak: Codable, Equatable, Sendable {
    public var current = 0
    public var best = 0
    /// Last Daily Bouquet day played, "yyyy-MM-dd".
    public var lastDay: String? = nil
    public var freezes = 0
    public var dailiesPlayed = 0
    public init() {}
}

/// Everything that must follow the player across devices.
public struct SaveData: Codable, Equatable, Sendable {
    public static let currentVersion = 1
    public var version = SaveData.currentVersion
    /// Best stars per level id (1...3).
    public var stars: [Int: Int] = [:]
    /// Fewest moves per level id.
    public var bestMoves: [Int: Int] = [:]
    public var inventory = Inventory()
    public var purchases = Purchases()
    public var settings = Settings()
    public var streak = Streak()
    /// Day of the last daily refill, "yyyy-MM-dd".
    public var lastRefillDay: String? = nil
    /// Levels completed since the last earned spool (every 10 levels grants one).
    public var levelsCompleted = 0
    /// Counters for achievements (monotonic; keys are `Stat` raw values).
    public var stats: [String: Int] = [:]
    /// Earned badge id -> day earned.
    public var badges: [String: String] = [:]
    /// Consecutive levels cleared at par (for the leaderboard); best is kept.
    public var parStreak = 0
    public var bestParStreak = 0

    public init() {}

    public var clearedLevels: Int { stars.count }
    public var totalStars: Int { stars.values.reduce(0, +) }
    public func stat(_ s: Stat) -> Int { stats[s.rawValue] ?? 0 }
    public mutating func bump(_ s: Stat, by n: Int = 1) { stats[s.rawValue, default: 0] += n }

    /// Merge two copies (this device and iCloud) without losing or lowering progress.
    /// Progress takes the best of both, purchases are the union, settings follow the newer edit.
    public func merged(with other: SaveData) -> SaveData {
        var r = self
        r.version = max(version, other.version)
        for (k, v) in other.stars { r.stars[k] = max(r.stars[k] ?? 0, v) }
        for (k, v) in other.bestMoves { r.bestMoves[k] = min(r.bestMoves[k] ?? v, v) }
        r.inventory.undos = max(inventory.undos, other.inventory.undos)
        r.inventory.hints = max(inventory.hints, other.inventory.hints)
        r.inventory.spools = max(inventory.spools, other.inventory.spools)
        r.purchases.starter = purchases.starter || other.purchases.starter
        r.purchases.permanentSpool = purchases.permanentSpool || other.purchases.permanentSpool
        r.purchases.supporter = purchases.supporter || other.purchases.supporter
        r.purchases.spoolPacks = max(purchases.spoolPacks, other.purchases.spoolPacks)
        if other.settings.updatedAt > settings.updatedAt { r.settings = other.settings }
        r.streak.current = max(streak.current, other.streak.current)
        r.streak.best = max(streak.best, other.streak.best)
        r.streak.freezes = max(streak.freezes, other.streak.freezes)
        r.streak.dailiesPlayed = max(streak.dailiesPlayed, other.streak.dailiesPlayed)
        r.streak.lastDay = [streak.lastDay, other.streak.lastDay].compactMap { $0 }.max()
        r.lastRefillDay = [lastRefillDay, other.lastRefillDay].compactMap { $0 }.max()
        r.levelsCompleted = max(levelsCompleted, other.levelsCompleted)
        for (k, v) in other.stats { r.stats[k] = max(r.stats[k] ?? 0, v) }
        for (k, v) in other.badges { if let mine = r.badges[k] { r.badges[k] = min(mine, v) } else { r.badges[k] = v } }
        r.parStreak = max(parStreak, other.parStreak)
        r.bestParStreak = max(bestParStreak, other.bestParStreak)
        // A permanent owner never holds spool items.
        if r.purchases.hasPermanent { r.inventory.spools = 0 }
        return r
    }

    public func encoded() throws -> Data {
        let e = JSONEncoder(); e.dateEncodingStrategy = .iso8601; e.outputFormatting = [.sortedKeys]
        return try e.encode(self)
    }
    public static func decode(_ data: Data) throws -> SaveData {
        let d = JSONDecoder(); d.dateDecodingStrategy = .iso8601
        return try d.decode(SaveData.self, from: data)
    }
}

/// Monotonic counters behind the achievements.
public enum Stat: String, CaseIterable, Sendable {
    case parClears, noUndoClears, noExtraClears
    case budsBloomed, vinesUntied, knotsWorked
    case speciesCollected, customersThanked, secretMessages
    case weeklyGarlands, seedsPlanted, bestBeeCombo
    case worldsRestored, fantasyDone
}

/// Day strings in the player's calendar, used for refill, streak and Daily Bouquet.
public enum Day {
    public static func string(_ date: Date, calendar: Calendar = .current) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    public static func date(_ s: String, calendar: Calendar = .current) -> Date? {
        let p = s.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }
    public static func daysBetween(_ a: String, _ b: String, calendar: Calendar = .current) -> Int? {
        guard let da = date(a, calendar: calendar), let db = date(b, calendar: calendar) else { return nil }
        return calendar.dateComponents([.day], from: da, to: db).day
    }
}
