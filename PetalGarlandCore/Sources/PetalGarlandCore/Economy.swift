import Foundation

/// Individual items only: no coins, no credits, no converting one item into another.
public enum Item: String, Codable, Sendable { case undo, hint, spool }

public enum Economy {
    public static let floorUndos = 10, floorHints = 3, floorSpools = 1

    /// Each morning the basket refills up to the floors; items above the floors are kept.
    /// Permanent-spool owners get undos/hints only, never spool items.
    public static func dailyRefill(_ s: inout SaveData, today: String) {
        guard s.lastRefillDay != today else { return }
        s.inventory.undos = max(s.inventory.undos, floorUndos)
        s.inventory.hints = max(s.inventory.hints, floorHints)
        if !s.purchases.hasPermanent { s.inventory.spools = max(s.inventory.spools, floorSpools) }
        s.lastRefillDay = today
    }

    /// Spend one item. Permanent owners use Add Spool for free (still max one per level, enforced by the board).
    @discardableResult
    public static func spend(_ item: Item, _ s: inout SaveData) -> Bool {
        switch item {
        case .undo: guard s.inventory.undos > 0 else { return false }; s.inventory.undos -= 1
        case .hint: guard s.inventory.hints > 0 else { return false }; s.inventory.hints -= 1
        case .spool:
            if s.purchases.hasPermanent { return true }
            guard s.inventory.spools > 0 else { return false }; s.inventory.spools -= 1
        }
        return true
    }

    /// Every 10 levels completed earns one spool (permanent owners get a hint or an undo instead).
    /// Endless Garland levels do not count; pass `counts: false` for them.
    public static func levelCompleted(_ s: inout SaveData, counts: Bool = true) {
        guard counts else { return }
        s.levelsCompleted += 1
        if s.levelsCompleted % 10 == 0 { grantSpoolOrSubstitute(&s, 1) }
    }

    /// Spool rewards become a hint for permanent owners (they are never given spools again).
    public static func grantSpoolOrSubstitute(_ s: inout SaveData, _ n: Int) {
        if s.purchases.hasPermanent { s.inventory.hints += n } else { s.inventory.spools += n }
    }

    // MARK: Purchases

    public enum Product: String, CaseIterable, Codable, Sendable {
        case spools15, starter, permanentSpool, supporter, supporterUpgrade
        /// StoreKit product IDs. The bundle prefix is a placeholder until the App Store Connect app exists.
        public static var idPrefix = "petalgarland"
        public var id: String { "\(Product.idPrefix).\(rawValue)" }
        public var priceUSD: Decimal {
            switch self {
            case .spools15: 1.99
            case .starter: 2.99
            case .permanentSpool: 5.99
            case .supporter: 7.99
            case .supporterUpgrade: 4.99
            }
        }
    }

    /// Applies a verified purchase. Idempotent for flag products so Restore Purchases is safe to replay.
    public static func apply(_ p: Product, to s: inout SaveData) {
        switch p {
        case .spools15:
            s.purchases.spoolPacks += 1
            grantSpoolOrSubstitute(&s, 15)
        case .starter:
            guard !s.purchases.starter else { return }
            s.purchases.starter = true
            grantSpoolOrSubstitute(&s, 15); s.inventory.hints += 10; s.inventory.undos += 25
        case .permanentSpool:
            guard !s.purchases.permanentSpool else { return }
            s.purchases.permanentSpool = true
            s.inventory.spools = 0      // buying permanent replaces spool items
        case .supporter:
            guard !s.purchases.supporter else { return }
            grantSupporter(&s, hadStarter: s.purchases.starter)
        case .supporterUpgrade:
            guard !s.purchases.supporter, s.purchases.starter else { return }
            grantSupporter(&s, hadStarter: true)
        }
    }

    /// Supporter = Starter + Permanent + totals of 35 hints and 75 undos + golden set + bear.
    private static func grantSupporter(_ s: inout SaveData, hadStarter: Bool) {
        s.purchases.supporter = true
        s.purchases.starter = true
        s.purchases.permanentSpool = true
        s.inventory.spools = 0
        // Starter's 10 hints / 25 undos are included in the 35 / 75 totals.
        s.inventory.hints += hadStarter ? 25 : 35
        s.inventory.undos += hadStarter ? 50 : 75
    }

    /// The shop shows at most 4 buy buttons; owned buttons adapt.
    public static func shopButtons(_ s: SaveData) -> [Product] {
        var out: [Product] = []
        if !s.purchases.hasPermanent { out.append(.spools15) }
        if !s.purchases.starter && !s.purchases.supporter { out.append(.starter) }
        if !s.purchases.hasPermanent { out.append(.permanentSpool) }
        if !s.purchases.supporter { out.append(s.purchases.starter ? .supporterUpgrade : .supporter) }
        return out
    }

    /// Warning count shown before buying Permanent (leftover spools are removed on purchase).
    public static func spoolsLostOnPermanent(_ s: SaveData) -> Int { s.inventory.spools }

    // MARK: Companions

    public static func isUnlocked(_ c: Companion, _ s: SaveData) -> Bool {
        switch c {
        case .fox, .cat: true
        case .bunny: s.clearedLevels >= 50 || (s.stars.keys.max() ?? 0) >= 50
        case .bear: s.purchases.supporter
        }
    }
}
