import { motion } from "framer-motion";
import { 
  ROWS, COLS, CELL_LABELS, isValidCell, 
  PIECES, type BoardState 
} from "@/lib/puzzle";
import { cn } from "@/lib/utils";

interface BoardProps {
  board: BoardState | null;
  targetDate: { month: string | null; day: string | null };
  onCellClick?: (label: string, r: number, c: number) => void;
  className?: string;
}

export function Board({ board, targetDate, onCellClick, className }: BoardProps) {
  // Helper to get piece color
  const getPieceColor = (pid: string) => {
    const piece = PIECES.find(p => p.id === pid);
    return piece ? piece.color : "bg-gray-400";
  };

  return (
    <div 
      className={cn(
        "grid grid-cols-7 gap-1 p-2 bg-card rounded-xl shadow-inner border border-border select-none w-fit mx-auto", 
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
          
          // Check solution board content
          const cellValue = board ? board[r][c] : null;
          const isPiece = cellValue && cellValue !== "void" && cellValue !== "target" && cellValue !== "blocked";
          const isVoid = !isValid;

          return (
            <div
              key={`${r}-${c}`}
              onClick={() => isValid && label && onCellClick?.(label, r, c)}
              className={cn(
                "w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center text-xs sm:text-sm font-bold rounded-md transition-all duration-200 relative overflow-hidden",
                // Void cells
                isVoid && "invisible",
                // Base Valid Cells
                isValid && !isPiece && "bg-background text-foreground/50 cursor-pointer hover:bg-accent hover:text-accent-foreground",
                // Target Cells (Selected Date) - Only if not covered by a piece (though usually they shouldn't be covered)
                isValid && isTarget && !isPiece && "bg-primary text-primary-foreground scale-105 shadow-md z-10",
                // Piece Cells
                isPiece && getPieceColor(cellValue) + " text-white/90 shadow-sm border border-black/10",
                // Target covered by piece? (Shouldn't happen in valid solution)
              )}
            >
              {/* Piece visualization: Connect borders? For now just simple rounded squares */}
              {isPiece && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute inset-0"
                />
              )}
              
              {/* Label */}
              <span className="z-10 relative">{label}</span>
            </div>
          );
        })
      )}
    </div>
  );
}
