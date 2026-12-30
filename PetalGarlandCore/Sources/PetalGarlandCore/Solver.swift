import Foundation

public enum SolveResult: Equatable, Sendable {
    case solved([Action])
    case unsolvable
    /// Search budget exhausted before an answer.
    case gaveUp
}

public enum Solver {
    /// Heuristic: unlike neighbours on a cord must be separated, and every spool still to finish needs a move.
    static func estimate(_ s: BoardState) -> Int {
        var h = 0
        for c in s.slots.compactMap({ $0 }) where !c.flowers.isEmpty {
            for i in 1..<max(1, c.flowers.count) where c.flowers[i] != c.flowers[i - 1] { h += 1 }
        }
        return h + (s.totalColored - s.completed)
    }

    private struct Node { var state: BoardState; var parent: Int; var action: Action?; var g: Int }

    /// Weighted A* (weight 2): returns a short solution quickly; with `exact` the weight is 1 for tighter par.
    public static func solve(_ start: BoardState, allowExtra: Bool = false, maxNodes: Int = 400_000,
                             weight: Int = 2) -> SolveResult {
        if start.isWon { return .solved([]) }
        var nodes: [Node] = [Node(state: start, parent: -1, action: nil, g: 0)]
        var best: [[UInt8]: Int] = [start.canonicalKey: 0]
        // Min-heap of (f, index)
        var heap: [(Int, Int)] = [(weight * estimate(start), 0)]
        func push(_ e: (Int, Int)) {
            heap.append(e); var i = heap.count - 1
            while i > 0 { let p = (i - 1) / 2; if heap[p].0 <= heap[i].0 { break }; heap.swapAt(p, i); i = p }
        }
        func pop() -> (Int, Int) {
            let top = heap[0]; let last = heap.removeLast()
            if !heap.isEmpty {
                heap[0] = last; var i = 0
                while true {
                    let l = 2 * i + 1, r = l + 1; var m = i
                    if l < heap.count && heap[l].0 < heap[m].0 { m = l }
                    if r < heap.count && heap[r].0 < heap[m].0 { m = r }
                    if m == i { break }; heap.swapAt(i, m); i = m
                }
            }
            return top
        }
        while !heap.isEmpty {
            let (_, idx) = pop()
            let n = nodes[idx]
            if n.state.isWon {
                var path: [Action] = []; var i = idx
                while nodes[i].parent >= 0 { path.append(nodes[i].action!); i = nodes[i].parent }
                return .solved(path.reversed())
            }
            for a in n.state.actions(allowExtra: allowExtra) {
                var t = n.state
                do { try t.perform(a) } catch { continue }
                let g = n.g + 1
                let key = t.canonicalKey
                if let old = best[key], old <= g { continue }
                best[key] = g
                if nodes.count > maxNodes { return .gaveUp }
                nodes.append(Node(state: t, parent: idx, action: a, g: g))
                push((g + weight * estimate(t), nodes.count - 1))
            }
        }
        return .unsolvable
    }

    /// Dead-end warning: true when no sequence (even with the one allowed extra spool) can win.
    public static func isStranded(_ s: BoardState, maxNodes: Int = 400_000) -> Bool {
        solve(s, allowExtra: true, maxNodes: maxNodes) == .unsolvable
    }

    /// The next action on a fewest-actions path, for the Hint button.
    public static func hint(_ s: BoardState, allowExtra: Bool = false) -> Action? {
        if case .solved(let p) = solve(s, allowExtra: allowExtra), let first = p.first { return first }
        if !allowExtra, case .solved(let p) = solve(s, allowExtra: true), let first = p.first { return first }
        return nil
    }
}
