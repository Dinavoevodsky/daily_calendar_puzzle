import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { cn } from "@/lib/utils";
import { type PieceShape } from "@/lib/puzzle";
import { RotateCw, FlipHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRef } from "react";

interface DraggablePieceProps {
  piece: PieceShape;
  cells: [number, number][]; // current variation
  onRotate: () => void;
  onFlip: () => void;
  onDragStart: () => void;
  onDragEnd: (r: number, c: number) => void; 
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
  
  const BASE_CELL_SIZE = 48; // Use the desktop size as base
  const GAP = 4;
  
  const width = (maxC + 1) * (BASE_CELL_SIZE + GAP);
  const height = (maxR + 1) * (BASE_CELL_SIZE + GAP);

  // Store click offset relative to piece origin (in grid units)
  const offsetRef = useRef<{ r: number, c: number }>({ r: 0, c: 0 });
  
  // Motion values for manual position control
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const handlePointerDown = (e: React.PointerEvent) => {
    // Determine which cell was clicked
    const target = e.target as HTMLElement;
    const r = parseInt(target.getAttribute("data-piece-r") || "0");
    const c = parseInt(target.getAttribute("data-piece-c") || "0");
    offsetRef.current = { r, c };
  };

  const handleDragEnd = (_: any, info: any) => {
    const dropX = info.point.x;
    const dropY = info.point.y;
    
    // Use elementsFromPoint to pierce through the dragged element
    const elements = document.elementsFromPoint(dropX, dropY);
    const cell = elements.find(el => el.hasAttribute("data-grid-cell"));
    
    if (cell) {
      const targetR = parseInt(cell.getAttribute("data-r") || "-1");
      const targetC = parseInt(cell.getAttribute("data-c") || "-1");
      
      if (targetR !== -1 && targetC !== -1) {
        // Apply offset so the grabbed part of the piece lands on the target cell
        const finalR = targetR - offsetRef.current.r;
        const finalC = targetC - offsetRef.current.c;
        
        onDragEnd(finalR, finalC);
        // Reset position after successful drop (state update will reposition)
        x.set(0);
        y.set(0);
        return;
      }
    }
    
    // Invalid drop - animate back to origin
    animate(x, 0, { type: "spring", stiffness: 500, damping: 30 });
    animate(y, 0, { type: "spring", stiffness: 500, damping: 30 });
    onDragEnd(-1, -1);
  };

  return (
    <div className="relative flex flex-col items-center group">
      {/* Controls - Show on hover/select */}
      <div className={cn(
        "absolute -top-12 left-1/2 -translate-x-1/2 flex gap-1 transition-opacity z-50 bg-background/90 backdrop-blur-md rounded-full p-1 border shadow-lg scale-90",
        isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto"
      )}>
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-8 w-8 rounded-full hover:bg-primary/20 hover:text-primary" 
          onClick={(e) => { e.stopPropagation(); onRotate(); }}
        >
          <RotateCw className="h-4 w-4" />
        </Button>
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-8 w-8 rounded-full hover:bg-primary/20 hover:text-primary" 
          onClick={(e) => { e.stopPropagation(); onFlip(); }}
        >
          <FlipHorizontal className="h-4 w-4" />
        </Button>
      </div>

      <motion.div
        drag
        dragElastic={0.1}
        dragMomentum={false}
        style={{ x, y }}
        whileDrag={{ scale: 1.1, zIndex: 100, cursor: "grabbing" }}
        whileHover={{ cursor: "grab", scale: 1.02 }}
        onDragStart={onDragStart}
        onPointerDown={handlePointerDown}
        onDragEnd={handleDragEnd}
        className={cn("relative touch-none transition-shadow", isSelected && "ring-2 ring-primary ring-offset-2 rounded-sm")}
        initial={{ width: width * scale, height: height * scale }}
        animate={{ width: width * scale, height: height * scale }}
      >
        {cells.map(([r, c], i) => (
          <div
            key={i}
            data-piece-r={r}
            data-piece-c={c}
            className={cn(
              "absolute rounded-sm border border-black/10 shadow-sm",
              piece.color
            )}
            style={{
              top: r * (BASE_CELL_SIZE + GAP) * scale,
              left: c * (BASE_CELL_SIZE + GAP) * scale,
              width: BASE_CELL_SIZE * scale,
              height: BASE_CELL_SIZE * scale,
            }}
          />
        ))}
      </motion.div>
    </div>
  );
}
