import XCTest
@testable import PetalGarlandCore

final class MetaTests: XCTestCase {
    var cal: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }

    func testMergeNeverLosesProgress() {
        var a = SaveData(); a.stars = [1: 3, 2: 1]; a.purchases.starter = true; a.inventory.hints = 9
        var b = SaveData(); b.stars = [2: 3, 3: 2]; b.purchases.permanentSpool = true; b.inventory.hints = 1
        a.badges["first_bouquet"] = "2026-12-30"
        let m = a.merged(with: b), m2 = b.merged(with: a)
        XCTAssertEqual(m.stars, [1: 3, 2: 3, 3: 2])
        XCTAssertEqual(m, m2)                                  // symmetric
        XCTAssertTrue(m.purchases.starter && m.purchases.permanentSpool)
        XCTAssertEqual(m.inventory.hints, 9)
        XCTAssertEqual(m.badges["first_bouquet"], "2026-12-30")
        XCTAssertEqual(m.merged(with: m), m)                   // idempotent
    }

    func testSettingsFollowNewerEdit() {
        var a = SaveData(); a.settings.music = false; a.settings.updatedAt = Date(timeIntervalSince1970: 100)
        var b = SaveData(); b.settings.music = true; b.settings.updatedAt = Date(timeIntervalSince1970: 200)
        XCTAssertTrue(a.merged(with: b).settings.music)
        XCTAssertTrue(b.merged(with: a).settings.music)
    }

    func testSaveRoundTrip() throws {
        var a = SaveData(); a.stars = [1: 3]; a.settings.updatedAt = Date(timeIntervalSince1970: 1_800_000_000)
        XCTAssertEqual(try SaveData.decode(a.encoded()), a)
    }

    func testDailyRefillKeepsSurplusAndSkipsSpoolsForPermanent() {
        var s = SaveData(); s.inventory = Inventory(); s.inventory.undos = 2; s.inventory.hints = 20; s.inventory.spools = 0
        Economy.dailyRefill(&s, today: "2026-12-31")
        XCTAssertEqual(s.inventory.undos, 10); XCTAssertEqual(s.inventory.hints, 20); XCTAssertEqual(s.inventory.spools, 1)
        s.inventory.undos = 0
        Economy.dailyRefill(&s, today: "2026-12-31")           // same day: no second refill
        XCTAssertEqual(s.inventory.undos, 0)
        var p = SaveData(); p.purchases.permanentSpool = true; p.inventory.spools = 0
        Economy.dailyRefill(&p, today: "2026-12-31")
        XCTAssertEqual(p.inventory.spools, 0)
    }

    func testPermanentOwnerNeverNeedsSpoolItems() {
        var s = SaveData(); Economy.apply(.permanentSpool, to: &s)
        XCTAssertTrue(Economy.spend(.spool, &s))
        XCTAssertEqual(s.inventory.spools, 0)
    }

    func testEveryTenLevelsGrantsOneSpool() {
        var s = SaveData(); s.inventory.spools = 0
        for _ in 0..<10 { Economy.levelCompleted(&s) }
        XCTAssertEqual(s.inventory.spools, 1)
        Economy.levelCompleted(&s, counts: false)               // endless never counts
        XCTAssertEqual(s.levelsCompleted, 10)
    }

    func testPurchasesAreReplaySafeAndShopHasAtMostFourButtons() {
        var s = SaveData()
        XCTAssertLessThanOrEqual(Economy.shopButtons(s).count, 4)
        Economy.apply(.starter, to: &s); let hints = s.inventory.hints
        Economy.apply(.starter, to: &s)                         // Restore Purchases replay
        XCTAssertEqual(s.inventory.hints, hints)
        Economy.apply(.permanentSpool, to: &s)
        XCTAssertEqual(s.inventory.spools, 0)
        Economy.apply(.supporterUpgrade, to: &s)
        XCTAssertTrue(s.purchases.supporter)
        XCTAssertTrue(Economy.isUnlocked(.bear, s))
        XCTAssertFalse(Economy.shopButtons(s).contains(.supporter))
    }

    func testBunnyUnlocksAtLevel50() {
        var s = SaveData(); XCTAssertFalse(Economy.isUnlocked(.bunny, s))
        s.stars[50] = 1; XCTAssertTrue(Economy.isUnlocked(.bunny, s))
        XCTAssertTrue(Economy.isUnlocked(.fox, s) && Economy.isUnlocked(.cat, s))
    }

    func testBadgePaysOnce() {
        var s = SaveData(); s.inventory.spools = 0
        let r = LevelResult(level: 1, moves: 3, stars: 3, atPar: true, usedUndo: false, usedExtraSpool: false)
        let p1 = Achievements.record(r, in: &s, today: "2026-12-30")
        XCTAssertTrue(p1.newBadges.contains { $0.id == "first_bouquet" })
        let spools = s.inventory.spools
        let p2 = Achievements.record(r, in: &s, today: "2026-12-30")   // replay
        XCTAssertTrue(p2.newBadges.isEmpty)
        XCTAssertEqual(s.inventory.spools, spools)
        XCTAssertEqual(p2.achievementReports["petalgarland.ach.first_bouquet"], 100)
    }

    func testParStreakAndLeaderboardReports() {
        var s = SaveData()
        for l in 1...3 { _ = Achievements.record(LevelResult(level: l, moves: 3, stars: 3, atPar: true, usedUndo: false, usedExtraSpool: false), in: &s, today: "d") }
        let p = Achievements.record(LevelResult(level: 4, moves: 9, stars: 1, atPar: false, usedUndo: true, usedExtraSpool: true), in: &s, today: "d")
        XCTAssertEqual(s.bestParStreak, 3); XCTAssertEqual(s.parStreak, 0)
        XCTAssertEqual(p.leaderboardReports[GameCenter.Board.totalStars.id], 10)
        XCTAssertEqual(GameCenter.allAchievementIDs.count, Badges.all.count)
    }

    func testStreakGrowsFreezeCoversOneMissedDay() {
        var s = SaveData()
        Daily.completeDaily(&s, today: "2026-12-01"); Daily.completeDaily(&s, today: "2026-12-02")
        XCTAssertEqual(s.streak.current, 2)
        Daily.completeDaily(&s, today: "2026-12-02")             // same day twice
        XCTAssertEqual(s.streak.dailiesPlayed, 2)
        Daily.completeDaily(&s, today: "2026-12-05")             // missed 2 days, no freeze: resets
        XCTAssertEqual(s.streak.current, 1); XCTAssertEqual(s.streak.best, 2)
        s.streak.freezes = 1
        XCTAssertTrue(Daily.completeDaily(&s, today: "2026-12-07"))   // missed 1 day, freeze used
        XCTAssertEqual(s.streak.current, 2); XCTAssertEqual(s.streak.freezes, 0)
    }

    func testFreezeEarnedEverySeventhDaily() {
        var s = SaveData()
        for d in 1...7 { Daily.completeDaily(&s, today: String(format: "2026-12-%02d", d)) }
        XCTAssertEqual(s.streak.freezes, 1)
    }

    func testDailySeedSameForEveryone() {
        XCTAssertEqual(Daily.seed(for: "2026-12-30"), Daily.seed(for: "2026-12-30"))
        XCTAssertNotEqual(Daily.seed(for: "2026-12-30"), Daily.seed(for: "2026-12-31"))
        XCTAssertEqual(Daily.kind(for: "2026-12-26", calendar: cal), .longPattern)  // Saturday
        XCTAssertEqual(Daily.kind(for: "2026-12-27", calendar: cal), .secretMessage) // Sunday
    }

    func testNotificationsOptInQuietHoursAndOnePerDay() {
        let now = cal.date(from: DateComponents(year: 2026, month: 12, day: 30, hour: 12))!
        var s = SaveData(); s.stars[10] = 2; s.streak.current = 3; s.streak.lastDay = "2026-12-29"
        XCTAssertTrue(Notifications.plan(s, lastPlayed: now, now: now, calendar: cal).isEmpty)  // off by default
        s.settings.notifications = true
        let plan = Notifications.plan(s, lastPlayed: now, now: now, calendar: cal)
        XCTAssertFalse(plan.isEmpty); XCTAssertLessThanOrEqual(plan.count, Notifications.maxPending)
        XCTAssertEqual(plan.first?.reminder, .streakSaver)
        for r in plan { let h = cal.component(.hour, from: r.fireAt); XCTAssertTrue(h >= 9 && h < 20) }
        XCTAssertEqual(Set(plan.map { Day.string($0.fireAt, calendar: cal) }).count, plan.count)
    }
}
