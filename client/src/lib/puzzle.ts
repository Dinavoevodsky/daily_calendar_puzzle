import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Board Dimensions
export const ROWS = 7;
export const COLS = 7;

// Valid/Invalid cells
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
export type PieceShape = {
  id: string;
  name: string;
  cells: [number, number][]; // [row, col]
  color: string;
};

export const PIECES: PieceShape[] = [
  {
    id: "rect6",
    name: "Rectangle",
    cells: [[0,0], [0,1], [0,2], [1,0], [1,1], [1,2]],
    color: "bg-orange-500"
  },
  {
    id: "L5",
    name: "Long L",
    cells: [[0,0], [1,0], [2,0], [3,0], [3,1]], 
    color: "bg-blue-500"
  },
  {
    id: "U5",
    name: "U-Shape",
    cells: [[0,0], [0,2], [1,0], [1,1], [1,2]],
    color: "bg-green-500"
  },
  {
    id: "Z5",
    name: "Z-Shape",
    cells: [[0,0], [0,1], [1,1], [2,1], [2,2]], 
    color: "bg-red-500"
  },
  {
    id: "P5",
    name: "P-Shape",
    cells: [[0,0], [0,1], [1,0], [1,1], [2,0]],
    color: "bg-purple-500"
  },
  {
    id: "V5",
    name: "V-Shape",
    cells: [[0,0], [1,0], [2,0], [2,1], [2,2]],
    color: "bg-yellow-500"
  },
  {
    id: "T5",
    name: "T-Shape",
    cells: [[0,0], [0,1], [0,2], [1,1], [2,1]],
    color: "bg-teal-500"
  },
  {
    id: "N5",
    name: "N-Shape",
    cells: [[0,1], [1,0], [1,1], [2,0], [3,0]],
    color: "bg-pink-500"
  }
];

// Helper to normalize coordinates (shift to top-left 0,0)
export const normalizeCells = (c: [number, number][]) => {
  if (c.length === 0) return c;
  const minR = Math.min(...c.map(p => p[0]));
  const minC = Math.min(...c.map(p => p[1]));
  return c.map(([r, col]) => [r - minR, col - minC] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};

export const rotateCells = (cells: [number, number][]) => {
  // Rotate 90 deg clockwise: (r, c) -> (c, -r)
  const rotated = cells.map(([r, c]) => [c, -r] as [number, number]);
  return normalizeCells(rotated);
};

export const flipCells = (cells: [number, number][]) => {
  // Flip horizontally: (r, c) -> (r, -c)
  const flipped = cells.map(([r, c]) => [r, -c] as [number, number]);
  return normalizeCells(flipped);
};

// Precompute all variations for Solver
export const getVariations = (cells: [number, number][]) => {
  const variations: [number, number][][] = [];
  const seen = new Set<string>();

  let current = cells;
  for (let i = 0; i < 4; i++) {
    const norm = normalizeCells(current);
    const key = JSON.stringify(norm);
    if (!seen.has(key)) {
      seen.add(key);
      variations.push(norm);
    }

    const flipped = current.map(([r, c]) => [r, -c] as [number, number]);
    const normFlipped = normalizeCells(flipped);
    const keyFlipped = JSON.stringify(normFlipped);
    if (!seen.has(keyFlipped)) {
      seen.add(keyFlipped);
      variations.push(normFlipped);
    }

    current = current.map(([r, c]) => [c, -r] as [number, number]);
  }
  return variations;
};

export const PIECE_VARIATIONS: Record<string, [number, number][][]> = {};
PIECES.forEach(p => {
  PIECE_VARIATIONS[p.id] = getVariations(p.cells);
});

// Solver Types
export type BoardState = (string | null)[][]; 

export function createEmptyBoard(): BoardState {
  const board = Array(ROWS).fill(null).map(() => Array(COLS).fill(null));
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
  onStep?: (board: BoardState) => Promise<boolean> 
): BoardState | null {
  const board = createEmptyBoard();
  let monthFound = false;
  let dayFound = false;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const label = CELL_LABELS[`${r},${c}`];
      if (label === monthLabel) {
        board[r][c] = "target"; 
        monthFound = true;
      }
      if (label === dayLabel) {
        board[r][c] = "target";
        dayFound = true;
      }
    }
  }

  if (!monthFound || !dayFound) return null;

  const pieceIds = PIECES.map(p => p.id);
  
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

  const solve = (b: BoardState, remainingPieces: string[]): BoardState | null => {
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

    if (startR === -1) {
      return remainingPieces.length === 0 ? b : null;
    }

    for (let i = 0; i < remainingPieces.length; i++) {
      const pid = remainingPieces[i];
      const variations = PIECE_VARIATIONS[pid];

      for (const shape of variations) {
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

  const workingBoard = board.map(row => [...row]);
  return solve(workingBoard, pieceIds);
}
