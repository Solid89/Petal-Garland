import Foundation
import PetalGarlandCore

// Usage: levelgen <output.json>
// Regenerates Spring Cottage (levels 1-30). Capacity ramps 3 -> 5; first customer order at level 4.
let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "spring-cottage.json"
let palette: [Flower] = [.tulip, .rose, .daisy, .sunflower, .lavender]

func spec(_ n: Int) -> LevelSpec {
    let cap = n <= 12 ? 3 : (n <= 22 ? 4 : 5)
    let k = min(2 + (n - 1) / 6, 5)                 // coloured spools on the board
    let q = n >= 10 ? ((n - 10) / 8 + 1) : 0       // queued spools
    let empty = 2                                   // plain spools; one always starts empty
    let ordered = n >= 4 && n % 3 == 1
    let species = Array(palette.prefix(min(3 + n / 8, 5)))
    return LevelSpec(id: n, name: "Spring Cottage \(n)", capacity: cap, species: species,
                     onBoard: k, queued: min(q, 2), emptySpools: empty, ordered: ordered,
                     minPar: n == 1 ? 2 : 3 + n / 5, maxPar: 60)
}

var levels: [LevelData] = []
for n in 1...30 {
    var s = spec(n)
    var lvl: LevelData?
    for relax in 0..<4 {
        lvl = Generator.generate(s, seed: 20261230, attempts: 60)
        if lvl != nil { break }
        s.minPar = max(2, s.minPar - 2)
        if relax == 2 { s.emptySpools += 1 }
    }
    guard let l = lvl else { FileHandle.standardError.write(Data("level \(n) failed\n".utf8)); exit(1) }
    levels.append(l)
    print("L\(n) cap \(l.capacity) spools \(l.cords.count)+\(l.queue.count) order \(l.order.count) par \(l.par)")
}
let enc = JSONEncoder()
enc.outputFormatting = [.prettyPrinted, .sortedKeys]
try enc.encode(levels).write(to: URL(fileURLWithPath: out))
// Parity data for ports: the Swift solver's solution (moves as [from, index, to]) per level.
if CommandLine.arguments.count > 2 {
    var parity: [[String: [[Int]]]] = []
    for l in levels {
        guard case .solved(let p) = Solver.solve(l.makeState(), allowExtra: false, maxNodes: 300_000) else { continue }
        let moves: [[Int]] = p.compactMap { if case .move(let m) = $0 { return [m.from, m.index, m.to] } else { return nil } }
        parity.append(["\(l.id)": moves])
    }
    let pe = JSONEncoder(); pe.outputFormatting = [.sortedKeys]
    try pe.encode(parity).write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
    print("wrote parity \(CommandLine.arguments[2])")
}
print("wrote \(out)")
