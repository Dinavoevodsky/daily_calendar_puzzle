import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { PIECES, type PieceShape } from "@/lib/puzzle";
import { RotateCw, FlipHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DraggablePieceProps {
  piece: PieceShape;
  cells: [number, number][]; // current variation
  onRotate: () => void;
  onFlip: () => void;
  onDragStart: () => void;
  onDragEnd: (r: number, c: number) => void; // Normalized board coordinates if valid drop
  scale?: number;
  isSelected?: boolean;
}

export function DraggablePiece({ 
  piece, 
  cells, 
  onRotate, 
  onFlip, 
  onDragStart, 
  onDragEnd, 
  scale = 1,
  isSelected = false
}: DraggablePieceProps) {
  // Compute bounds to center the piece
  const maxR = Math.max(...cells.map(p => p[0]));
  const maxC = Math.max(...cells.map(p => p[1]));
  
  // Cell size in pixels (should match Board cell size approx)
  const CELL_SIZE = 40; 
  const GAP = 4;
  
  const width = (maxC + 1) * (CELL_SIZE + GAP);
  const height = (maxR + 1) * (CELL_SIZE + GAP);

  return (
    <div className="relative flex flex-col items-center group">
      {/* Controls - Show on hover/select */}
      <div className={cn(
        "absolute -top-10 left-1/2 -translate-x-1/2 flex gap-1 transition-opacity z-50 bg-background/80 backdrop-blur-sm rounded-full p-1 border shadow-sm",
        isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto"
      )}>
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-6 w-6 rounded-full hover:bg-primary/20 hover:text-primary" 
          onClick={(e) => { e.stopPropagation(); onRotate(); }}
        >
          <RotateCw className="h-3 w-3" />
        </Button>
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-6 w-6 rounded-full hover:bg-primary/20 hover:text-primary" 
          onClick={(e) => { e.stopPropagation(); onFlip(); }}
        >
          <FlipHorizontal className="h-3 w-3" />
        </Button>
      </div>

      <motion.div
        drag
        dragSnapToOrigin // Snap back if not dropped validly? No, we want to place it.
        // We will implement manual placement logic via onDragEnd
        whileDrag={{ scale: 1.1, zIndex: 50, cursor: "grabbing" }}
        whileHover={{ cursor: "grab" }}
        onDragStart={onDragStart}
        onDragEnd={(_, info) => {
            // Need to calculate drop target relative to board
            // This is tricky without refs to board. 
            // Alternative: Pass simple callback and let parent calculate based on mouse position?
            // Or use drag constraints.
            // For now, let's just use the info.point to guess.
            // But we need the board's bounding rect.
            // To keep it simple: Just fire drag end, parent handles "drop detection" if we use dnd-kit.
            // With framer-motion, we might need to check collision manually or use document.elementFromPoint
            
            // Hacky but effective for prototypes:
            const dropX = info.point.x;
            const dropY = info.point.y;
            
            // We'll pass raw screen coords to parent to check against board rect
            // But wait, the parent function expects r,c.
            // Let's change the prop to accept MouseEvent or just void and handle logic in parent via ref tracking?
            // Actually, we can use `document.elementFromPoint` here
            
            const el = document.elementFromPoint(dropX, dropY);
            const cell = el?.closest("[data-grid-cell]");
            if (cell) {
                const r = parseInt(cell.getAttribute("data-r") || "-1");
                const c = parseInt(cell.getAttribute("data-c") || "-1");
                if (r !== -1 && c !== -1) {
                    onDragEnd(r, c);
                    return;
                }
            }
            onDragEnd(-1, -1); // Invalid drop
        }}
        className={cn("relative touch-none", isSelected && "ring-2 ring-primary ring-offset-2 rounded-sm")}
        style={{ width, height }}
      >
        {cells.map(([r, c], i) => (
          <div
            key={i}
            className={cn(
              "absolute rounded-sm border border-black/10 shadow-sm",
              piece.color
            )}
            style={{
              top: r * (CELL_SIZE + GAP),
              left: c * (CELL_SIZE + GAP),
              width: CELL_SIZE,
              height: CELL_SIZE,
            }}
          />
        ))}
      </motion.div>
    </div>
  );
}
