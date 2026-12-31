import XCTest
@testable import PetalGarlandCore

final class CoreTests: XCTestCase {
    // Helper: build a state from rows (top -> free end).
    func state(_ cords: [Cord], queue: [Cord] = []) -> BoardState {
        let goals = (cords + queue).filter { $0.kind == .colored || $0.kind == .order }.count
        return BoardState(slots: cords.map { Optional($0) }, queue: queue,
                          completed: 0, totalColored: goals, extraUsed: false)
    }
    func plain(_ cap: Int, _ f: [Flower] = []) -> Cord { Cord(kind: .plain, capacity: cap, flowers: f) }
    func colored(_ t: Flower, _ cap: Int, _ f: [Flower] = []) -> Cord { Cord(kind: .colored, target: t, capacity: cap, flowers: f) }

    func testGrabTakesFlowerPlusEverythingBelow_mixedBunch() throws {
        // rose, sunflower, tulip: grabbing the sunflower takes sunflower + tulip.
        var s = state([plain(6, [.rose, .sunflower, .tulip]), plain(6)])
        try s.apply(Move(from: 0, index: 1, to: 1))
        XCTAssertEqual(s.slots[0]!.flowers, [.rose])
        XCTAssertEqual(s.slots[1]!.flowers, [.sunflower, .tulip])   // order preserved
    }

    func testEmptyCordTakesAnyBunch() throws {
        var s = state([colored(.rose, 4, [.daisy, .tulip]), colored(.iris, 4)])
        XCTAssertNil(s.check(Move(from: 0, index: 0, to: 1)))
        try s.apply(Move(from: 0, index: 0, to: 1))
    }

    func testBottomFlowerMustMatchConnectingFlower() {
        let s = state([plain(6, [.rose, .daisy]), plain(6, [.tulip, .rose])])
        // bunch [daisy] on a cord ending in rose: mismatch
        XCTAssertEqual(s.check(Move(from: 0, index: 1, to: 1)), .mismatch)
        // bunch [rose, daisy] connecting flower rose matches free end rose
        XCTAssertNil(s.check(Move(from: 0, index: 0, to: 1)))
    }

    func testWholeBunchMustFit() {
        let s = state([plain(6, [.rose, .rose, .rose]), plain(4, [.rose, .rose])])
        XCTAssertEqual(s.check(Move(from: 0, index: 0, to: 1)), .notEnoughSpace) // 3 into 2 spaces
        XCTAssertNil(s.check(Move(from: 0, index: 1, to: 1)))                    // 2 fits
    }

    func testCompletionRemovesSpoolAndQueuedSpoolSwingsIn() throws {
        let next = colored(.daisy, 3, [.tulip, .daisy, .tulip])
        var s = state([colored(.rose, 3, [.rose, .rose]), plain(3, [.rose])], queue: [next])
        let done = try s.apply(Move(from: 1, index: 0, to: 0))
        XCTAssertEqual(done, [.rose])
        XCTAssertEqual(s.completed, 1)
        XCTAssertEqual(s.slots[0], next)           // swings into the freed slot
        XCTAssertTrue(s.queue.isEmpty)
    }

    func testWinWhenAllColoredSpoolsComplete() throws {
        var s = state([colored(.rose, 3, [.rose, .rose]), plain(3, [.rose])])
        try s.apply(Move(from: 1, index: 0, to: 0))
        XCTAssertTrue(s.isWon)
    }

    func testBonusSpoolHoldsFourAcceptsAnyAndNeverCompletes() throws {
        var s = state([colored(.iris, 6), plain(6, [.rose, .tulip, .daisy]), plain(6, [.lavender])])
        s.addSpool()
        let bonus = s.slots.count - 1
        XCTAssertEqual(s.slots[bonus]!.capacity, 4)
        XCTAssertLessThan(s.slots[bonus]!.capacity, 6)       // visibly shorter than a full cord
        // accepts any connecting flower, even over a mismatch
        try s.apply(Move(from: 1, index: 0, to: bonus))      // rose, tulip, daisy
        XCTAssertNil(s.check(Move(from: 2, index: 0, to: bonus)))   // lavender over daisy: still fine
        try s.apply(Move(from: 2, index: 0, to: bonus))
        XCTAssertEqual(s.slots[bonus]!.flowers, [.rose, .tulip, .daisy, .lavender])
    }

    func testBonusSpoolFullCannotTakeMore_andFourOfAKindDoesNotComplete() throws {
        var s = state([colored(.iris, 6), plain(6, [.rose, .rose, .rose, .rose]), plain(6, [.rose])])
        s.addSpool()
        let b = s.slots.count - 1
        try s.apply(Move(from: 1, index: 0, to: b))      // four roses
        XCTAssertEqual(s.slots[b]!.flowers.count, 4)
        XCTAssertEqual(s.completed, 0)                   // never completes
        XCTAssertEqual(s.check(Move(from: 2, index: 0, to: b)), .notEnoughSpace)
    }

    func testMaxOneExtraSpoolPerLevel() {
        var s = state([colored(.rose, 3), plain(3)])
        XCTAssertTrue(s.canAddSpool)
        s.addSpool()
        XCTAssertFalse(s.canAddSpool)
    }

    func testOrderRopeAcceptsOnlyPatternAndOthersCompleteInAnyOrder() throws {
        // Order: rose, daisy, rose. Loose flowers sit on a plain cord.
        let pat: [Flower] = [.rose, .daisy, .rose]
        var s = state([Cord.order(pat), plain(6, [.rose, .daisy, .rose])])
        XCTAssertEqual(s.check(Move(from: 1, index: 1, to: 0)), .mismatch)   // daisy first is wrong
        XCTAssertNil(s.check(Move(from: 1, index: 0, to: 0)))                // whole pattern fits as one bunch
        try s.apply(Move(from: 1, index: 0, to: 0))
        XCTAssertTrue(s.isWon)
    }

    func testOrderRopeBuiltInPiecesAndWrongFlowerRejected() throws {
        let pat: [Flower] = [.rose, .daisy, .rose]
        var s = state([Cord.order(pat), plain(6, [.rose, .tulip, .daisy, .rose])])
        try s.apply(Move(from: 1, index: 3, to: 0))                          // rose -> ok
        XCTAssertEqual(s.slots[0]!.flowers, [.rose])
        XCTAssertEqual(s.check(Move(from: 1, index: 1, to: 0)), .mismatch)   // tulip is not next
        try s.apply(Move(from: 1, index: 2, to: 0))                          // daisy
        XCTAssertEqual(s.check(Move(from: 1, index: 1, to: 0)), .mismatch)   // tulip is not the next flower (rose)
        XCTAssertEqual(s.completed, 0)
    }

    func testOtherRopesCompleteInAnyOrder() throws {
        var s = state([colored(.rose, 2, [.rose]), colored(.daisy, 2, [.daisy]), plain(2, [.daisy]), plain(2, [.rose])])
        try s.apply(Move(from: 2, index: 0, to: 1))     // daisy first
        try s.apply(Move(from: 3, index: 0, to: 0))     // then rose
        XCTAssertTrue(s.isWon)
    }

    func testGameUndoAndStars() throws {
        let lvl = LevelData(id: 1, name: "t", capacity: 3,
                            cords: [colored(.rose, 3, [.rose, .rose]), plain(3, [.rose]), plain(3)], par: 1)
        var g = Game(level: lvl)
        try g.drag(from: 1, index: 0, to: 0)
        XCTAssertTrue(g.isWon)
        XCTAssertEqual(g.stars, 3)
        XCTAssertTrue(g.undo())
        XCTAssertFalse(g.isWon)
        XCTAssertEqual(g.moves, 0)
    }

    func testStrandedDetectionAndHint() {
        // Rose spool is full of daisies, the roses sit on a full plain cord, and the extra spool is already used up.
        var stuck = state([colored(.rose, 2, [.daisy, .daisy]), plain(2, [.rose, .rose])])
        stuck.extraUsed = true
        XCTAssertTrue(Solver.isStranded(stuck))
        XCTAssertNil(Solver.hint(stuck))
        // The same board with the extra spool still available is not stranded, and the hint says to add it.
        var rescue = stuck; rescue.extraUsed = false
        XCTAssertFalse(Solver.isStranded(rescue))
        XCTAssertEqual(Solver.hint(rescue), .addSpool)
        // A solvable board gives a legal first move.
        let ok = state([colored(.rose, 2, [.rose]), plain(2, [.rose])])
        if case .move(let m)? = Solver.hint(ok) { XCTAssertNil(ok.check(m)) } else { XCTFail("no hint") }
    }

    func testAllSpringCottageLevelsSolvableWithoutExtraSpool() throws {
        let levels = try LevelLibrary.springCottage()
        XCTAssertEqual(levels.count, 30)
        for l in levels {
            if case .solved(let p) = Solver.solve(l.makeState(), allowExtra: false, maxNodes: 300_000) {
                XCTAssertGreaterThan(p.count, 0, "level \(l.id) is trivially won")
                XCTAssertLessThanOrEqual(p.count, l.par + 6, "level \(l.id) par drifted")
            } else {
                XCTFail("level \(l.id) not solved")
            }
            XCTAssertTrue(l.cords.contains { $0.isEmpty }, "level \(l.id) needs an empty cord")
        }
    }

    func testCapacityRampThreeToFive() throws {
        let caps = try LevelLibrary.springCottage().map(\.capacity)
        XCTAssertEqual(caps.first, 3)
        XCTAssertEqual(caps, caps.sorted())
        XCTAssertGreaterThanOrEqual(caps.last!, 5)
    }
}
