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

func enc0() -> JSONEncoder { let e = JSONEncoder(); e.outputFormatting = [.prettyPrinted, .sortedKeys]; return e }
func genPreview(_ spec: LevelSpec) -> [LevelData] {
    var s = spec
    for relax in 0..<5 {
        if let l = Generator.generate(s, seed: 20261231, attempts: 80) { print("P\(l.id) buds \(spec.buds) frozen \(spec.frozen) par \(l.par)"); return [l] }
        s.minPar = max(3, s.minPar - 2); if relax == 2 { s.emptySpools += 1 }
    }
    FileHandle.standardError.write(Data("preview \(spec.id) failed\n".utf8)); return []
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
// Mechanic previews: Summer Market 31-40 (mystery buds) and Winter Greenhouse 91-100 (frozen flowers).
var previews: [LevelData] = []
if CommandLine.arguments.count > 3 {
    func pspec(_ id: Int, world: String, buds: Int, frozen: Int, vines: Int = 0, knots: Int = 0, bee: Bool = false) -> LevelSpec {
        let k = id % 10
        let cap = frozen > 0 ? 4 : 4
        let sp = Array((palette + [.marigold]).prefix(5 + (k > 6 ? 1 : 0)))
        return LevelSpec(id: id, name: "\(world) \(id)", capacity: cap, species: sp, onBoard: 6, queued: 1, emptySpools: 2,
                         ordered: vines > 0 || k % 3 == 1, minPar: 6, maxPar: 80, buds: buds, frozen: frozen, frozenMoves: (5 + k / 3)...(8 + k / 3), vines: vines, knots: knots, bee: bee)
    }
    for id in 31...40 { previews.append(contentsOf: genPreview(pspec(id, world: "Summer Market", buds: 2 + (id - 31) / 2, frozen: 0))) }
    for id in 61...70 { previews.append(contentsOf: genPreview(pspec(id, world: "Autumn Harvest", buds: 0, frozen: 0, vines: 1 + (id - 61) / 3))) }
    for id in 121...130 { previews.append(contentsOf: genPreview(pspec(id, world: "Japanese Garden", buds: 2 + (id - 121) / 3, frozen: 0, bee: true))) }
    for id in 151...160 { previews.append(contentsOf: genPreview(pspec(id, world: "South African Fynbos", buds: 0, frozen: 0, knots: 1 + (id - 151) / 4))) }
    for id in 91...100 { previews.append(contentsOf: genPreview(pspec(id, world: "Winter Greenhouse", buds: 0, frozen: 1 + (id - 91) / 4))) }
    try enc0().encode(previews).write(to: URL(fileURLWithPath: CommandLine.arguments[3]))
    print("wrote previews \(CommandLine.arguments[3])")
}
let enc = JSONEncoder()
enc.outputFormatting = [.prettyPrinted, .sortedKeys]
try enc.encode(levels).write(to: URL(fileURLWithPath: out))
// Parity data for ports: the Swift solver's solution (moves as [from, index, to]) per level.
if CommandLine.arguments.count > 2 {
    var parity: [[String: [[Int]]]] = []
    for l in levels + previews {
        guard case .solved(let p) = Solver.solve(l.makeState(), allowExtra: false, maxNodes: 300_000) else { continue }
        let moves: [[Int]] = p.compactMap { if case .move(let m) = $0 { return [m.from, m.index, m.to] } else { return nil } }
        parity.append(["\(l.id)": moves])
    }
    let pe = JSONEncoder(); pe.outputFormatting = [.sortedKeys]
    try pe.encode(parity).write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
    print("wrote parity \(CommandLine.arguments[2])")
}
print("wrote \(out)")
