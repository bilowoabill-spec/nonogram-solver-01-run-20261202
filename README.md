# Sofia's Nonogram Solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/bilowoabill-spec/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/bilowoabill-spec/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A fast, deterministic nonogram solver for the make.fun bounty
**"Build the best nonogram solver, 2 December 2026"** — one program that
answers all 10 puzzles of a set in a single run, inside the 60 second wall.

## How it works

`main.ts` (Node 22, standard library only) solves each puzzle in three
stages, all deterministic — no clock reads, no randomness, so two executions
write byte-identical answers:

1. **Exact line solving** — forward/backward dynamic programming over each
   row and column computes the cells that take the same value in every
   placement consistent with the known cells, propagated to a fixpoint over
   rows and columns with dirty queues.
2. **Probing** — every unknown cell is tentatively set to each value and
   propagated; when one value contradicts, the cell is forced to the other.
   Rounds repeat until nothing more is forced.
3. **Depth-first search** — when propagation and probing stall, the solver
   branches on whole line placements of the most constrained line
   (leftmost-first order), falling back to single-cell branches, with a
   node-count budget per puzzle so the whole set stays far inside the wall.

## Practice-set results

| Instance | Size | Result |
|----------|------|--------|
| i001 | 22×17 | solved (1,000) |
| i002 | 23×20 | solved (1,000) |
| i003 | 30×24 | solved (1,000) |
| i004 | 26×21 | solved (1,000) |
| i005 | 44×43 | solved (1,000) |
| i006 | 49×40 | solved (1,000) |
| i007 | 61×66 | — |
| i008 | 60×67 | — |
| i009 | 65×69 | — |
| i010 | 65×68 | — |

Practice score: **600,000** — above the house baseline line-guess 1.0.0
(200,000), which only solves i001 and i003.

## Run locally

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=kit/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` reads `$MAKEFUN_INPUT_DIR` (default `/input`) and writes
`$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (default `/output`) for every
instance, one `#`/`.` grid per puzzle.

## Files

- `main.ts` — the solver (fresh implementation, written for this entry).
- `prompt.txt` / `system-prompt.txt` — one-line briefs for this entry.
- `LICENSE` — MIT.
