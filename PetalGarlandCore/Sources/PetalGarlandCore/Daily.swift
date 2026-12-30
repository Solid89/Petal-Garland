import Foundation

public enum Daily {
    /// Daily Bouquet unlocks after Spring Cottage level 10.
    public static let unlockLevel = 10
    public static func isUnlocked(_ s: SaveData) -> Bool { (s.stars[unlockLevel] ?? 0) > 0 }

    /// Same seed for everyone on a given calendar day.
    public static func seed(for day: String) -> UInt64 {
        var h: UInt64 = 1469598103934665603
        for b in day.utf8 { h = (h ^ UInt64(b)) &* 1099511628211 }
        return h
    }

    public enum Kind: Sendable { case medium, longPattern, secretMessage }
    /// Weekdays medium, Saturday longer pattern, Sunday secret message.
    public static func kind(for day: String, calendar: Calendar = .current) -> Kind {
        guard let d = Day.date(day, calendar: calendar) else { return .medium }
        switch calendar.component(.weekday, from: d) {
        case 7: return .longPattern
        case 1: return .secretMessage
        default: return .medium
        }
    }

    /// Playing today's bouquet extends the streak. A missed day resets it unless a freeze covers it.
    /// A freeze is earned every 7 dailies played. Returns true if a freeze was consumed.
    @discardableResult
    public static func completeDaily(_ s: inout SaveData, today: String) -> Bool {
        if s.streak.lastDay == today { return false }
        var usedFreeze = false
        if let last = s.streak.lastDay, let gap = Day.daysBetween(last, today) {
            if gap == 1 {
                s.streak.current += 1
            } else if gap > 1 {
                let missed = gap - 1
                if s.streak.freezes >= missed { s.streak.freezes -= missed; s.streak.current += 1; usedFreeze = true }
                else { s.streak.current = 1 }
            } else { return false }   // clock went backwards; ignore
        } else {
            s.streak.current = 1
        }
        s.streak.lastDay = today
        s.streak.best = max(s.streak.best, s.streak.current)
        s.streak.dailiesPlayed += 1
        if s.streak.dailiesPlayed % 7 == 0 { s.streak.freezes += 1 }
        return usedFreeze
    }
}
