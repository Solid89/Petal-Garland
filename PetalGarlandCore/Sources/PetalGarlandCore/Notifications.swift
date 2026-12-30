import Foundation

/// Gentle, local, opt-in reminders. The app schedules at most `maxPending` and never more than one a day.
public enum Reminder: String, CaseIterable, Sendable {
    case dailyBouquet, streakSaver, welcomeBack, newWeek

    public var title: String {
        switch self {
        case .dailyBouquet: "Today's bouquet is ready"
        case .streakSaver: "Your garland is waiting"
        case .welcomeBack: "The garden misses you"
        case .newWeek: "A new weekly garland begins"
        }
    }
    public var body: String {
        switch self {
        case .dailyBouquet: "A customer has a new order. Thread a few flowers whenever you like."
        case .streakSaver: "A quick bouquet keeps your streak blooming."
        case .welcomeBack: "Your fox saved your spot. Come string a few flowers."
        case .newWeek: "Seven fresh bouquets are ready to string into this week's garland."
        }
    }
}

public struct ScheduledReminder: Equatable, Sendable {
    public var reminder: Reminder
    public var fireAt: Date
}

public enum Notifications {
    public static let maxPending = 3
    /// Local quiet hours: nothing before 9:00 or at/after 20:00.
    public static let earliestHour = 9, latestHour = 20

    /// Plans reminders for the next days. Returns nothing unless the player opted in.
    /// - `lastPlayed`: when the app was last open (reminders are always after this, never in the same hour).
    public static func plan(_ s: SaveData, lastPlayed: Date, now: Date, calendar: Calendar = .current) -> [ScheduledReminder] {
        guard s.settings.notifications else { return [] }
        var out: [ScheduledReminder] = []
        func slot(daysAhead: Int, hour: Int) -> Date? {
            var c = calendar.dateComponents([.year, .month, .day], from: now)
            c.hour = hour; c.minute = 30
            guard let base = calendar.date(from: c), let d = calendar.date(byAdding: .day, value: daysAhead, to: base) else { return nil }
            let h = calendar.component(.hour, from: d)
            guard h >= earliestHour, h < latestHour, d > now, d.timeIntervalSince(lastPlayed) > 3600 else { return nil }
            return d
        }
        let today = Day.string(now, calendar: calendar)
        let playedToday = s.streak.lastDay == today
        // Day 1: today's bouquet, or a streak saver if the streak is alive and today's is not done.
        if Daily.isUnlocked(s) {
            if !playedToday, s.streak.current >= 2, let d = slot(daysAhead: 0, hour: 18) { out.append(.init(reminder: .streakSaver, fireAt: d)) }
            else if let d = slot(daysAhead: 1, hour: 10) { out.append(.init(reminder: .dailyBouquet, fireAt: d)) }
        }
        // Welcome back after 3 days, then a final one after 10; then silence.
        if let d = slot(daysAhead: 3, hour: 11) { out.append(.init(reminder: .welcomeBack, fireAt: d)) }
        if let d = slot(daysAhead: 10, hour: 11) { out.append(.init(reminder: .welcomeBack, fireAt: d)) }
        // Never two on the same calendar day.
        var seen = Set<String>()
        out = out.sorted { $0.fireAt < $1.fireAt }.filter { seen.insert(Day.string($0.fireAt, calendar: calendar)).inserted }
        return Array(out.prefix(maxPending))
    }
}
