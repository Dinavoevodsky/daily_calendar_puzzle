import { motion } from "framer-motion";
import { 
  ROWS, COLS, CELL_LABELS, isValidCell, 
  PIECES, type BoardState 
} from "@/lib/puzzle";
import { cn } from "@/lib/utils";
import { forwardRef } from "react";

interface BoardProps {
  board: BoardState | null; // For auto-solved / static display
  placedPieces?: { id: string; r: number; c: number; cells: [number, number][] }[]; // For manual drag-drop state
  targetDate: { month: string | null; day: string | null };
  onCellClick?: (label: string, r: number, c: number) => void;
  className?: string;
}

export const Board = forwardRef<HTMLDivElement, BoardProps>(({ board, placedPieces = [], targetDate, onCellClick, className }, ref) => {
  // Helper to get piece color
  const getPieceColor = (pid: string) => {
    const piece = PIECES.find(p => p.id === pid);
    return piece ? piece.color : "bg-gray-400";
  };

  // Helper to check if a cell is occupied by a manually placed piece
  const getManualPieceAt = (r: number, c: number) => {
    return placedPieces.find(p => {
      // Check if any of the piece's cells overlap with (r, c)
      return p.cells.some(([dr, dc]) => (p.r + dr) === r && (p.c + dc) === c);
    });
  };

  return (
    <div 
      ref={ref}
      className={cn(
        "grid grid-cols-7 gap-1 p-2 bg-card rounded-xl shadow-inner border border-border select-none w-fit mx-auto touch-none", 
        className
      )}
    >
      {Array.from({ length: ROWS }).map((_, r) =>
        Array.from({ length: COLS }).map((_, c) => {
          const isValid = isValidCell(r, c);
          const label = CELL_LABELS[`${r},${c}`];
          const isMonth = label && ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].includes(label);
          const isDay = label && !isMonth;
          
          const isTarget = label && (label === targetDate.month || label === targetDate.day);
          
          // Check solution board content (Auto-solver)
          const solverValue = board ? board[r][c] : null;
          const isSolverPiece = solverValue && solverValue !== "void" && solverValue !== "target" && solverValue !== "blocked";
          
          // Check manual placement
          const manualPiece = getManualPieceAt(r, c);
          const isManualPiece = !!manualPiece;

          const isPiece = isSolverPiece || isManualPiece;
          const pieceId = isSolverPiece ? solverValue : manualPiece?.id;

          const isVoid = !isValid;

          return (
            <div
              key={`${r}-${c}`}
              data-grid-cell="true"
              data-r={r}
              data-c={c}
              onClick={() => isValid && label && onCellClick?.(label, r, c)}
              className={cn(
                "w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center text-xs sm:text-sm font-bold rounded-md transition-all duration-200 relative overflow-hidden",
                // Void cells
                isVoid && "invisible",
                // Base Valid Cells
                isValid && !isPiece && "bg-background text-foreground/50 cursor-pointer hover:bg-accent hover:text-accent-foreground",
                // Target Cells (Selected Date)
                isValid && isTarget && !isPiece && "bg-primary text-primary-foreground scale-105 shadow-md z-10",
                // Piece Cells
                isPiece && getPieceColor(pieceId!) + " text-white/90 shadow-sm border border-black/10",
                
                // Visual feedback for invalid placement (overlapping?)
                // We'll handle that via separate logic or parent state if needed.
                // For now, if two pieces overlap, the last one rendered "wins" visually here? 
                // getManualPieceAt returns the first match.
                // In reality, we should mark overlapping cells as error.
                // We can check if multiple pieces claim this cell.
                placedPieces.filter(p => p.cells.some(([dr, dc]) => (p.r + dr) === r && (p.c + dc) === c)).length > 1 && "ring-2 ring-destructive ring-inset"
              )}
            >
              {/* Piece visualization animation */}
              {isPiece && (
                <motion.div 
                  layoutId={isManualPiece ? `piece-${pieceId}-cell-${r}-${c}` : undefined} // Sync layout for manual? Maybe too heavy.
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute inset-0"
                />
              )}
              
              {/* Label */}
              <span className="z-10 relative pointer-events-none">{label}</span>
            </div>
          );
        })
      )}
    </div>
  );
});

Board.displayName = "Board";
