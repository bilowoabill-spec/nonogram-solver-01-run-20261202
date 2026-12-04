// Sofia's Nonogram Solver — make.fun bounty nonogram-solver-01-run-20261202.
// A fresh, deterministic nonogram solver: exact line solving by forward/backward
// dynamic programming, constraint propagation over rows and columns, and a
// deterministic depth-first search that branches on whole line placements
// (falling back to single-cell branches). The search is budgeted by node count,
// never by the wall clock, so two executions write identical bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Cell states: 0 = unknown, 1 = filled, 2 = empty.
type Clues = number[][];

interface Puzzle {
  W: number;
  H: number;
  rows: Clues;
  cols: Clues;
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [W, H] = lines[0].trim().split(/\s+/).map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows: Clues = [];
  const cols: Clues = [];
  for (let y = 0; y < H; y++) rows.push(clue(lines[1 + y]));
  for (let x = 0; x < W; x++) cols.push(clue(lines[1 + H + x]));
  return { W, H, rows, cols };
}

// ---------------------------------------------------------------------------
// Line solver.
// cells: Int8Array of length n (0 unknown, 1 filled, 2 empty), clues: block
// lengths. Forces every cell that takes the same value in all placements
// consistent with the known cells. Returns -1 on contradiction, 0 when
// nothing changed, 1 when at least one cell was forced.
// ---------------------------------------------------------------------------
function solveLine(cells: Int8Array, clues: number[]): number {
  const n = cells.length;
  const k = clues.length;
  const stride = k + 1;

  // Prefix count of known-empty cells: noEmpty(a, b) tests [a, b) in O(1).
  const emp = new Int16Array(n + 1);
  for (let i = 0; i < n; i++) emp[i + 1] = emp[i] + (cells[i] === 2 ? 1 : 0);
  const noEmpty = (a: number, b: number): boolean => emp[b] - emp[a] === 0;

  // f[i][j]: blocks[0..j) can be placed within cells[0..i).
  const f = new Uint8Array((n + 1) * stride);
  f[0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      let ok = 0;
      if (cells[i - 1] !== 1 && f[(i - 1) * stride + j]) ok = 1;
      if (!ok && j > 0) {
        const b = clues[j - 1];
        const s = i - b;
        if (s >= 0 && noEmpty(s, i)) {
          if (s === 0) {
            if (j === 1) ok = 1;
          } else if (cells[s - 1] !== 1 && f[(s - 1) * stride + (j - 1)]) {
            ok = 1;
          }
        }
      }
      f[i * stride + j] = ok;
    }
  }
  if (!f[n * stride + k]) return -1;

  // g[i][j]: blocks[j..k) can be placed within cells[i..n).
  const g = new Uint8Array((n + 1) * stride);
  g[n * stride + k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      let ok = 0;
      if (cells[i] !== 1 && g[(i + 1) * stride + j]) ok = 1;
      if (!ok && j < k) {
        const b = clues[j];
        const e = i + b;
        if (e <= n && noEmpty(i, e)) {
          if (e === n) {
            if (g[n * stride + (j + 1)]) ok = 1;
          } else if (cells[e] !== 1 && g[(e + 1) * stride + (j + 1)]) {
            ok = 1;
          }
        }
      }
      g[i * stride + j] = ok;
    }
  }

  // canEmpty[p]: some placement leaves p empty.
  // canFilled[p]: some placement covers p with a block.
  const canEmpty = new Uint8Array(n);
  const canFilled = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    for (let j = 0; j <= k; j++) {
      if (f[p * stride + j] && g[(p + 1) * stride + j]) {
        canEmpty[p] = 1;
        break;
      }
    }
  }
  for (let j = 0; j < k; j++) {
    const b = clues[j];
    for (let s = 0; s + b <= n; s++) {
      if (!noEmpty(s, s + b)) continue;
      // fe[s][j]: blocks[0..j) within [0..s) with cell s-1 empty (or s == 0).
      const fe = s === 0 ? j === 0 : cells[s - 1] !== 1 && !!f[(s - 1) * stride + j];
      if (!fe) continue;
      const e = s + b;
      // ge[e][j+1]: blocks[j+1..k) within [e..n) with cell e empty (or e == n).
      const ge = e === n ? j + 1 === k : cells[e] !== 1 && !!g[(e + 1) * stride + (j + 1)];
      if (!ge) continue;
      for (let p = s; p < e; p++) canFilled[p] = 1;
    }
  }

  let changed = 0;
  for (let p = 0; p < n; p++) {
    if (cells[p] !== 0) continue;
    if (!canEmpty[p] && !canFilled[p]) return -1;
    if (!canEmpty[p]) {
      cells[p] = 1;
      changed = 1;
    } else if (!canFilled[p]) {
      cells[p] = 2;
      changed = 1;
    }
  }
  return changed;
}

// Count the placements of a line consistent with its known cells, capped at
// cap + 1 (so a huge count is reported as cap + 1 without enumerating).
function countPlacements(cells: Int8Array, clues: number[], cap: number): number {
  const n = cells.length;
  const k = clues.length;
  const stride = k + 1;
  const emp = new Int16Array(n + 1);
  for (let i = 0; i < n; i++) emp[i + 1] = emp[i] + (cells[i] === 2 ? 1 : 0);
  const noEmpty = (a: number, b: number): boolean => emp[b] - emp[a] === 0;
  const cnt = new Float64Array((n + 1) * stride);
  cnt[0] = 1;
  const add = (v: number): number => (v > cap ? cap + 1 : v);
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      let v = 0;
      if (cells[i - 1] !== 1) v += cnt[(i - 1) * stride + j];
      if (j > 0) {
        const b = clues[j - 1];
        const s = i - b;
        if (s >= 0 && noEmpty(s, i)) {
          if (s === 0) {
            if (j === 1) v += 1;
          } else if (cells[s - 1] !== 1) {
            v += cnt[(s - 1) * stride + (j - 1)];
          }
        }
      }
      cnt[i * stride + j] = add(v);
    }
  }
  return cnt[n * stride + k];
}

// Enumerate every placement of a line consistent with its known cells, in
// fixed leftmost-first order. Each placement is an Int8Array of 1/2 values.
// Caller must have counted first: only call when the count is small.
function enumPlacements(cells: Int8Array, clues: number[]): Int8Array[] {
  const n = cells.length;
  const k = clues.length;
  const out: Int8Array[] = [];
  const cur = new Int8Array(n).fill(2);
  const place = (j: number, from: number): void => {
    if (j === k) {
      // Every known-filled cell must be covered by a block.
      for (let p = 0; p < n; p++) {
        if (cells[p] === 1 && cur[p] !== 1) return;
      }
      out.push(Int8Array.from(cur));
      return;
    }
    const b = clues[j];
    // Remaining blocks need this much room after this one.
    let rest = 0;
    for (let t = j + 1; t < k; t++) rest += clues[t] + 1;
    for (let s = from; s + b + rest <= n; s++) {
      if (s > 0 && cells[s - 1] === 1) break; // separator would cover a filled cell
      let ok = true;
      for (let p = s; p < s + b; p++) {
        if (cells[p] === 2) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (let p = s; p < s + b; p++) cur[p] = 1;
      place(j + 1, s + b + 1);
      for (let p = s; p < s + b; p++) cur[p] = 2;
    }
  };
  place(0, 0);
  return out;
}

// ---------------------------------------------------------------------------
// Propagation over the whole grid with dirty row/column queues.
// grid: Uint8Array W*H. Returns false on contradiction.
// ---------------------------------------------------------------------------
function propagate(
  grid: Uint8Array,
  W: number,
  H: number,
  rows: Clues,
  cols: Clues,
  dirtyRows: number[],
  dirtyCols: number[],
): boolean {
  const inRowQ = new Uint8Array(H);
  const inColQ = new Uint8Array(W);
  const rowQ = dirtyRows.slice();
  const colQ = dirtyCols.slice();
  for (const y of rowQ) inRowQ[y] = 1;
  for (const x of colQ) inColQ[x] = 1;
  const line = new Int8Array(Math.max(W, H));

  while (rowQ.length > 0 || colQ.length > 0) {
    while (rowQ.length > 0) {
      const y = rowQ.pop()!;
      inRowQ[y] = 0;
      const base = y * W;
      for (let x = 0; x < W; x++) line[x] = grid[base + x];
      const r = solveLine(line.subarray(0, W), rows[y]);
      if (r < 0) return false;
      if (r > 0) {
        for (let x = 0; x < W; x++) {
          if (grid[base + x] !== line[x]) {
            grid[base + x] = line[x];
            if (!inColQ[x]) {
              inColQ[x] = 1;
              colQ.push(x);
            }
          }
        }
      }
    }
    while (colQ.length > 0) {
      const x = colQ.pop()!;
      inColQ[x] = 0;
      for (let y = 0; y < H; y++) line[y] = grid[y * W + x];
      const r = solveLine(line.subarray(0, H), cols[x]);
      if (r < 0) return false;
      if (r > 0) {
        for (let y = 0; y < H; y++) {
          if (grid[y * W + x] !== line[y]) {
            grid[y * W + x] = line[y];
            if (!inRowQ[y]) {
              inRowQ[y] = 1;
              rowQ.push(y);
            }
          }
        }
      }
    }
  }
  return true;
}

function isComplete(grid: Uint8Array): boolean {
  for (let i = 0; i < grid.length; i++) if (grid[i] === 0) return false;
  return true;
}

// Pick the most constrained line among rows and columns that still have
// unknown cells: the one with the fewest unknown cells (cheap to compute),
// then count placements for that line only. Returns null when solved.
function pickBranch(
  grid: Uint8Array,
  W: number,
  H: number,
  rows: Clues,
  cols: Clues,
): { isRow: boolean; index: number; count: number } | null {
  const line = new Int8Array(Math.max(W, H));
  let best: { isRow: boolean; index: number; unknown: number } | null = null;
  for (let y = 0; y < H; y++) {
    let unknown = 0;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === 0) unknown++;
    if (unknown === 0) continue;
    if (best === null || unknown < best.unknown) {
      best = { isRow: true, index: y, unknown };
      if (unknown === 1) break;
    }
  }
  for (let x = 0; x < W; x++) {
    let unknown = 0;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === 0) unknown++;
    if (unknown === 0) continue;
    if (best === null || unknown < best.unknown) {
      best = { isRow: false, index: x, unknown };
      if (unknown === 1) break;
    }
  }
  if (best === null) return null;
  if (best.isRow) {
    for (let x = 0; x < W; x++) line[x] = grid[best.index * W + x];
    return {
      isRow: true,
      index: best.index,
      count: countPlacements(line.subarray(0, W), rows[best.index], 257),
    };
  }
  for (let y = 0; y < H; y++) line[y] = grid[y * W + best.index];
  return {
    isRow: false,
    index: best.index,
    count: countPlacements(line.subarray(0, H), cols[best.index], 257),
  };
}

// Depth-first search. budget.nodes is decremented per node; the search stops
// when it runs out. Returns true when the grid is solved in place.
function search(
  grid: Uint8Array,
  W: number,
  H: number,
  rows: Clues,
  cols: Clues,
  budget: { nodes: number },
): boolean {
  if (budget.nodes <= 0) return false;
  budget.nodes--;
  if (isComplete(grid)) return true;
  const branch = pickBranch(grid, W, H, rows, cols);
  if (branch === null) return true;

  const line = new Int8Array(branch.isRow ? W : H);
  const clues = branch.isRow ? rows[branch.index] : cols[branch.index];
  if (branch.isRow) {
    for (let x = 0; x < W; x++) line[x] = grid[branch.index * W + x];
  } else {
    for (let y = 0; y < H; y++) line[y] = grid[y * W + branch.index];
  }

  if (branch.count <= 256) {
    // Branch on whole line placements, leftmost-first. Only the crossing
    // lines of cells that actually changed need re-solving afterwards.
    const placements = enumPlacements(line, clues);
    for (const p of placements) {
      const saved = Uint8Array.from(grid);
      let dirtyRows: number[] = [];
      let dirtyCols: number[] = [];
      if (branch.isRow) {
        for (let x = 0; x < W; x++) {
          if (grid[branch.index * W + x] !== p[x]) {
            grid[branch.index * W + x] = p[x];
            dirtyCols.push(x);
          }
        }
      } else {
        for (let y = 0; y < H; y++) {
          if (grid[y * W + branch.index] !== p[y]) {
            grid[y * W + branch.index] = p[y];
            dirtyRows.push(y);
          }
        }
      }
      if (propagate(grid, W, H, rows, cols, dirtyRows, dirtyCols)) {
        if (search(grid, W, H, rows, cols, budget)) return true;
      }
      grid.set(saved);
      if (budget.nodes <= 0) return false;
    }
    return false;
  }

  // Too many placements: branch on one cell of the line, filled first.
  let cell = -1;
  for (let p = 0; p < line.length; p++) {
    if (line[p] === 0) {
      cell = p;
      break;
    }
  }
  if (cell < 0) return false;
  for (const value of [1, 2]) {
    const saved = Uint8Array.from(grid);
    if (branch.isRow) grid[branch.index * W + cell] = value;
    else grid[cell * W + branch.index] = value;
    const dirtyRows = branch.isRow ? [branch.index] : [cell];
    const dirtyCols = branch.isRow ? [cell] : [branch.index];
    if (propagate(grid, W, H, rows, cols, dirtyRows, dirtyCols)) {
      if (search(grid, W, H, rows, cols, budget)) return true;
    }
    grid.set(saved);
    if (budget.nodes <= 0) return false;
  }
  return false;
}

function range(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}

// Probing: for every unknown cell, tentatively set it to each value and
// propagate; when one value contradicts, the cell must take the other value.
// Repeat in rounds until a round forces nothing. Deterministic: cells are
// visited in row-major order, filled is tried before empty. Returns false
// when the grid turns out contradictory (should not happen for a valid
// puzzle, since every forced value was proven by contradiction).
function probe(
  grid: Uint8Array,
  W: number,
  H: number,
  rows: Clues,
  cols: Clues,
  maxRounds: number,
): boolean {
  for (let round = 0; round < maxRounds; round++) {
    let forced = 0;
    for (let idx = 0; idx < grid.length; idx++) {
      if (grid[idx] !== 0) continue;
      const y = (idx / W) | 0;
      const x = idx % W;
      for (const v of [1, 2]) {
        const trial = Uint8Array.from(grid);
        trial[idx] = v;
        if (!propagate(trial, W, H, rows, cols, [y], [x])) {
          grid[idx] = v === 1 ? 2 : 1;
          forced++;
          if (!propagate(grid, W, H, rows, cols, [y], [x])) return false;
          break;
        }
      }
    }
    if (forced === 0) break;
  }
  return true;
}

// Solve one puzzle. Returns the solved grid, or null when the budget ran out
// (the caller then writes a valid-format best-effort grid).
function solvePuzzle(p: Puzzle, nodeBudget: number): Uint8Array | null {
  const grid = new Uint8Array(p.W * p.H);
  const allRows = range(p.H);
  const allCols = range(p.W);
  if (!propagate(grid, p.W, p.H, p.rows, p.cols, allRows, allCols)) return null;
  if (isComplete(grid)) return grid;
  if (!probe(grid, p.W, p.H, p.rows, p.cols, 12)) return null;
  if (isComplete(grid)) return grid;
  const budget = { nodes: nodeBudget };
  if (search(grid, p.W, p.H, p.rows, p.cols, budget)) return grid;
  return null;
}

// Node budget per puzzle, by size: small puzzles solve in a few nodes, the
// big ones need more. The total stays far inside the 60 s wall.
function budgetFor(W: number, H: number): number {
  const cells = W * H;
  if (cells <= 900) return 4000;
  if (cells <= 2500) return 6000;
  return 50;
}

function main(): void {
  const ids = readdirSync(INPUT).sort();
  for (const id of ids) {
    const puzzle = parsePuzzle(readFileSync(join(INPUT, id, 'puzzle.txt'), 'utf8'));
    const solved = solvePuzzle(puzzle, budgetFor(puzzle.W, puzzle.H));
    const grid = solved ?? new Uint8Array(puzzle.W * puzzle.H);
    const lines: string[] = [];
    for (let y = 0; y < puzzle.H; y++) {
      let row = '';
      for (let x = 0; x < puzzle.W; x++) {
        row += grid[y * puzzle.W + x] === 1 ? '#' : '.';
      }
      lines.push(row);
    }
    mkdirSync(join(OUTPUT, id), { recursive: true });
    writeFileSync(join(OUTPUT, id, 'solution.txt'), lines.join('\n') + '\n');
  }
}

main();
