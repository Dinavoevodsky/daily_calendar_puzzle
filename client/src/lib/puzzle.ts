import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Board Dimensions
export const ROWS = 7;
export const COLS = 7;

// Valid/Invalid cells
// Returns true if the cell is part of the board shape (even if occupied)
export const isValidCell = (r: number, c: number) => {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
  // Voids
  if (r === 0 && c === 6) return false;
  if (r === 1 && c === 6) return false;
  if (r === 6 && c > 2) return false;
  return true;
};

// Map coordinates to labels
export const CELL_LABELS: Record<string, string> = {
  "0,0": "Jan", "0,1": "Feb", "0,2": "Mar", "0,3": "Apr", "0,4": "May", "0,5": "Jun",
  "1,0": "Jul", "1,1": "Aug", "1,2": "Sep", "1,3": "Oct", "1,4": "Nov", "1,5": "Dec",
  "2,0": "1", "2,1": "2", "2,2": "3", "2,3": "4", "2,4": "5", "2,5": "6", "2,6": "7",
  "3,0": "8", "3,1": "9", "3,2": "10", "3,3": "11", "3,4": "12", "3,5": "13", "3,6": "14",
  "4,0": "15", "4,1": "16", "4,2": "17", "4,3": "18", "4,4": "19", "4,5": "20", "4,6": "21",
  "5,0": "22", "5,1": "23", "5,2": "24", "5,3": "25", "5,4": "26", "5,5": "27", "5,6": "28",
  "6,0": "29", "6,1": "30", "6,2": "31"
};

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));

// Piece Definitions
// Each piece is defined by a list of [r, c] offsets relative to an origin (0,0).
// Colors are Tailwind classes or hex codes.

export type PieceShape = {
  id: string;
  name: string;
  cells: [number, number][]; // [row, col]
  color: string;
};

export const PIECES: PieceShape[] = [
  // 1. Rectangle 2x3 (Hexomino) - 6 cells
  {
    id: "rect6",
    name: "Rectangle",
    cells: [[0,0], [0,1], [0,2], [1,0], [1,1], [1,2]],
    color: "bg-orange-500"
  },
  // 2. L-Pentomino (L5) - 5 cells
  {
    id: "L5",
    name: "Long L",
    cells: [[0,0], [1,0], [2,0], [3,0], [3,1]], 
    color: "bg-blue-500"
  },
  // 3. U-Pentomino - 5 cells
  {
    id: "U5",
    name: "U-Shape",
    cells: [[0,0], [0,2], [1,0], [1,1], [1,2]],
    color: "bg-green-500"
  },
  // 4. Z-Pentomino - 5 cells
  {
    id: "Z5",
    name: "Z-Shape",
    cells: [[0,0], [0,1], [1,1], [2,1], [2,2]], // Modified slightly for standard Z5? Or standard [0,0],[0,1],[1,1],[2,1],[2,2] is like an S/Z
    // Standard Z: (0,0),(0,1),(1,1),(2,1),(2,2) -> looks like a zig-zag.
    color: "bg-red-500"
  },
  // 5. P-Pentomino - 5 cells
  {
    id: "P5",
    name: "P-Shape",
    cells: [[0,0], [0,1], [1,0], [1,1], [2,0]],
    color: "bg-purple-500"
  },
  // 6. V-Pentomino (Angle) - 5 cells
  {
    id: "V5",
    name: "V-Shape",
    cells: [[0,0], [1,0], [2,0], [2,1], [2,2]],
    color: "bg-yellow-500"
  },
  // 7. T-Pentomino - 5 cells
  {
    id: "T5",
    name: "T-Shape",
    cells: [[0,0], [0,1], [0,2], [1,1], [2,1]],
    color: "bg-teal-500"
  },
  // 8. The "Other" Piece. 
  // 41 cells total. We have 6 + 5*6 = 36. Need 5 more.
  // One more pentomino.
  // Common set includes a "Short L" or "N" (Skew).
  // Let's use N-Pentomino.
  {
    id: "N5",
    name: "N-Shape",
    cells: [[0,1], [1,0], [1,1], [2,0], [3,0]],
    color: "bg-pink-500"
  }
];

// Transformations
// 8 symmetries for polyominoes: 4 rotations * 2 flips
export const getVariations = (cells: [number, number][]) => {
  const variations: [number, number][][] = [];
  
  // Helper to normalize coordinates (shift to top-left 0,0)
  const normalize = (c: [number, number][]) => {
    const minR = Math.min(...c.map(p => p[0]));
    const minC = Math.min(...c.map(p => p[1]));
    return c.map(([r, col]) => [r - minR, col - minC] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };

  // Stringify for uniqueness check
  const seen = new Set<string>();

  let current = cells;
  
  // 4 Rotations
  for (let i = 0; i < 4; i++) {
    // Add current
    const norm = normalize(current);
    const key = JSON.stringify(norm);
    if (!seen.has(key)) {
      seen.add(key);
      variations.push(norm);
    }

    // Add flipped version of current rotation
    const flipped = current.map(([r, c]) => [r, -c] as [number, number]);
    const normFlipped = normalize(flipped);
    const keyFlipped = JSON.stringify(normFlipped);
    if (!seen.has(keyFlipped)) {
      seen.add(keyFlipped);
      variations.push(normFlipped);
    }

    // Rotate 90 deg clockwise: (r, c) -> (c, -r)
    current = current.map(([r, c]) => [c, -r] as [number, number]);
  }

  return variations;
};

// Precompute all variations
export const PIECE_VARIATIONS: Record<string, [number, number][][]> = {};
PIECES.forEach(p => {
  PIECE_VARIATIONS[p.id] = getVariations(p.cells);
});

// Solver Types
export type BoardState = (string | null)[][]; // null = empty, string = piece ID, 'blocked' = invalid/date

export function createEmptyBoard(): BoardState {
  const board = Array(ROWS).fill(null).map(() => Array(COLS).fill(null));
  // Mark voids
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!isValidCell(r, c)) {
        board[r][c] = "void";
      }
    }
  }
  return board;
}

// Solver function
export function solvePuzzle(
  monthLabel: string, 
  dayLabel: string,
  onStep?: (board: BoardState) => Promise<boolean> // Optional for visualization
): BoardState | null {
  
  // 1. Init board
  const board = createEmptyBoard();
  
  // 2. Mark target date
  let monthFound = false;
  let dayFound = false;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const label = CELL_LABELS[`${r},${c}`];
      if (label === monthLabel) {
        board[r][c] = "target"; // Target cells are "filled" but special
        monthFound = true;
      }
      if (label === dayLabel) {
        board[r][c] = "target";
        dayFound = true;
      }
    }
  }

  if (!monthFound || !dayFound) return null;

  // 3. Backtracking
  const pieceIds = PIECES.map(p => p.id);
  
  // Helper to place piece
  const canPlace = (b: BoardState, cells: [number, number][], r: number, c: number) => {
    for (const [dr, dc] of cells) {
      const nr = r + dr;
      const nc = c + dc;
      if (!isValidCell(nr, nc)) return false;
      if (b[nr][nc] !== null) return false;
    }
    return true;
  };

  const place = (b: BoardState, cells: [number, number][], r: number, c: number, pid: string) => {
    for (const [dr, dc] of cells) {
      b[r + dr][c + dc] = pid;
    }
  };

  const remove = (b: BoardState, cells: [number, number][], r: number, c: number) => {
    for (const [dr, dc] of cells) {
      b[r + dr][c + dc] = null;
    }
  };

  // Optimization: Find cell with fewest options? 
  // For polyominoes, just filling first empty cell is usually standard DLX strategy.
  // Here we just scan top-left to bottom-right.
  
  const solve = (b: BoardState, remainingPieces: string[]): BoardState | null => {
    // Find first empty
    let startR = -1, startC = -1;
    outer: for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (b[r][c] === null) {
          startR = r;
          startC = c;
          break outer;
        }
      }
    }

    // Base case: No empty cells left
    if (startR === -1) {
      return remainingPieces.length === 0 ? b : null; // Should match
    }

    // Try all pieces
    for (let i = 0; i < remainingPieces.length; i++) {
      const pid = remainingPieces[i];
      const variations = PIECE_VARIATIONS[pid];

      for (const shape of variations) {
        // Optimization: Check if shape covers the start cell (0,0 of shape relative to placement)
        // Actually, we must cover (startR, startC). 
        // We can place the shape such that one of its cells lands on (startR, startC).
        // To avoid redundant checks, we usually force the "first" cell of the shape to match the empty cell?
        // But the shape definitions are normalized. (0,0) is top-left-most.
        // So we only need to try placing the shape at (startR, startC) IF (0,0) of the shape is the first available cell.
        // Since we scan for *first* empty cell, and our shapes are normalized to have (0,0) as top-left,
        // we can just try placing the shape at (startR, startC).
        // Wait, standard backtracking for exact cover usually tries to cover the *first empty slot*.
        // Since our shapes are normalized (minR=0, minC=0), the cell (0,0) of the shape is always its top-left-most.
        // Does placing (0,0) of shape at (startR, startC) guarantee we cover (startR, startC)? Yes.
        // Is it possible to cover (startR, startC) with a different cell of the shape?
        // No, because if we used a cell (1,0) to cover (startR, startC), then the cell (0,0) of the shape would be at (startR-1, startC).
        // But (startR-1, startC) must be filled already because we scanned for the FIRST empty cell.
        // Therefore, we ONLY need to try placing the shape anchored at (startR, startC).
        
        if (canPlace(b, shape, startR, startC)) {
          place(b, shape, startR, startC, pid);
          
          const nextPieces = [...remainingPieces];
          nextPieces.splice(i, 1);
          
          const result = solve(b, nextPieces);
          if (result) return result;

          remove(b, shape, startR, startC);
        }
      }
    }

    return null;
  };

  // Deep copy for solving so we don't mutate input if we want to keep it
  const workingBoard = board.map(row => [...row]);
  return solve(workingBoard, pieceIds);
}
