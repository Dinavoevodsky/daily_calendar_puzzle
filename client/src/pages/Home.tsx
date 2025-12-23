import { useState, useEffect, useRef } from "react";
import { useSearch } from "wouter";
import { Board } from "@/components/Board";
import { DraggablePiece } from "@/components/DraggablePiece";
import { Button } from "@/components/ui/button";
import { 
  solvePuzzle, 
  CELL_LABELS, 
  PIECES, 
  MONTHS, 
  DAYS,
  type BoardState,
  rotateCells,
  flipCells,
  isValidCell
} from "@/lib/puzzle";
import { cn } from "@/lib/utils";
import { Loader2, Play, RotateCcw, Share2, Undo2, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type PlacedPieceState = {
  id: string;
  r: number;
  c: number;
  cells: [number, number][]; // Current shape (rotated/flipped)
};

export default function Home() {
  const searchString = useSearch();
  const [targetDate, setTargetDate] = useState<{ month: string | null; day: string | null }>({
    month: MONTHS[new Date().getMonth()],
    day: String(new Date().getDate())
  });

  // Mode: "manual" (drag & drop) or "auto" (solver visualization)
  const [mode, setMode] = useState<"manual" | "auto">("manual");

  // Auto-solver state
  const [solvedBoard, setSolvedBoard] = useState<BoardState | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [visibleAutoPieces, setVisibleAutoPieces] = useState<string[]>([]);

  // Manual state
  const [placedPieces, setPlacedPieces] = useState<PlacedPieceState[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [history, setHistory] = useState<PlacedPieceState[][]>([]);
  
  // Responsive Board Sizing
  const [cellSize, setCellSize] = useState(48); // Default desktop w-12 (48px)
  const boardRef = useRef<HTMLDivElement>(null);

  const { toast } = useToast();

  // Load from URL
  useEffect(() => {
    const params = new URLSearchParams(searchString);
    const m = params.get("month");
    const d = params.get("day");
    if (m && d && MONTHS.includes(m) && DAYS.includes(d)) {
      setTargetDate({ month: m, day: d });
    }
  }, []);

  // Sync URL
  useEffect(() => {
    if (targetDate.month && targetDate.day) {
      const url = new URL(window.location.href);
      url.searchParams.set("month", targetDate.month);
      url.searchParams.set("day", targetDate.day);
      window.history.replaceState({}, "", url);
    }
  }, [targetDate]);

  // Measure cell size on resize
  useEffect(() => {
    const updateSize = () => {
        if (boardRef.current) {
            // Find first cell
            const firstCell = boardRef.current.querySelector('[data-grid-cell="true"]');
            if (firstCell) {
                const rect = firstCell.getBoundingClientRect();
                setCellSize(rect.width);
            }
        }
    };

    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []); // Run once on mount and on resize

  const saveHistory = () => {
    setHistory(prev => [...prev.slice(-10), placedPieces]); // Keep last 10
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setPlacedPieces(previous);
    setHistory(prev => prev.slice(0, -1));
  };

  const handleCellClick = (label: string, r: number, c: number) => {
    // If auto mode is active, switch to manual and reset board?
    if (mode === "auto") {
        setMode("manual");
        setSolvedBoard(null);
    }

    if (MONTHS.includes(label)) {
      setTargetDate(prev => ({ ...prev, month: label }));
    } else if (DAYS.includes(label)) {
      setTargetDate(prev => ({ ...prev, day: label }));
    }
  };

  const handleSolve = async () => {
    if (!targetDate.month || !targetDate.day) {
      toast({ title: "Select a date", variant: "destructive" });
      return;
    }

    setMode("auto");
    setIsSolving(true);
    setSolvedBoard(null);
    setVisibleAutoPieces([]);

    setTimeout(() => {
      const start = performance.now();
      const solution = solvePuzzle(targetDate.month!, targetDate.day!);
      const end = performance.now();
      
      setIsSolving(false);
      
      if (solution) {
        setSolvedBoard(solution);
        setVisibleAutoPieces(PIECES.map(p => p.id));
        toast({ title: "Solved!", description: `Found in ${(end - start).toFixed(2)}ms` });
      } else {
        toast({ title: "No solution found", variant: "destructive" });
      }
    }, 100);
  };

  const handleReset = () => {
    setMode("manual");
    setSolvedBoard(null);
    setPlacedPieces([]);
    setHistory([]);
    setSelectedPieceId(null);
  };

  // Drag & Drop Handlers
  const handleDragStart = (id: string) => {
    setSelectedPieceId(id);
  };

  const handlePieceDrop = (id: string, r: number, c: number) => {
    // Validate drop
    const currentPieceState = placedPieces.find(p => p.id === id);
    const pieceDef = PIECES.find(p => p.id === id);
    
    // If it's a new piece from tray, use default cells
    const cells = currentPieceState ? currentPieceState.cells : (pieceDef?.cells || []);

    if (r === -1 || c === -1) {
      // Invalid drop (outside grid)
      // IF it was on the board (currentPieceState exists), we DO NOT remove it.
      // We just return, and Framer Motion's dragSnapToOrigin={true} will bounce it back to its old position.
      // IF it was in the tray (currentPieceState undefined), we also return, and it bounces back to tray.
      return;
    }

    // Check validity
    let isValidPlacement = true;
    for (const [dr, dc] of cells) {
      const nr = r + dr;
      const nc = c + dc;
      
      // Check grid bounds/voids
      if (!isValidCell(nr, nc)) {
        isValidPlacement = false;
        break;
      }
      
      // Check overlap with other pieces
      const isOverlapping = placedPieces.some(p => 
        p.id !== id && p.cells.some(([pdr, pdc]) => (p.r + pdr) === nr && (p.c + pdc) === nc)
      );
      
      if (isOverlapping) {
         isValidPlacement = false;
         break;
      }

      // Check overlap with target date
      const label = CELL_LABELS[`${nr},${nc}`];
      if (label === targetDate.month || label === targetDate.day) {
        isValidPlacement = false;
        break;
      }
    }

    if (isValidPlacement) {
      saveHistory();
      setPlacedPieces(prev => {
        const others = prev.filter(p => p.id !== id);
        return [...others, { id, r, c, cells }];
      });
      // Sound effect here if allowed
    } else {
      // Invalid placement logic:
      // Just return. Framer Motion handles the snap back visually.
      // We don't remove it from the board.
      toast({
        title: "Invalid Placement",
        description: "Pieces cannot overlap or go out of bounds.",
        variant: "destructive",
        duration: 1000 // Short duration
      });
    }
  };

  const handleRotate = (id: string) => {
    const piece = placedPieces.find(p => p.id === id);
    if (!piece) return; 

    const newCells = rotateCells(piece.cells);
    
    // Check if new cells valid at current position
    let isValid = true;
    for (const [dr, dc] of newCells) {
      const nr = piece.r + dr;
      const nc = piece.c + dc;
      if (!isValidCell(nr, nc)) isValid = false;
      const label = CELL_LABELS[`${nr},${nc}`];
      if (label === targetDate.month || label === targetDate.day) isValid = false;
      if (placedPieces.some(p => p.id !== id && p.cells.some(([pdr, pdc]) => (p.r + pdr) === nr && (p.c + pdc) === nc))) isValid = false;
    }

    if (isValid) {
      saveHistory();
      setPlacedPieces(prev => prev.map(p => p.id === id ? { ...p, cells: newCells } : p));
    } else {
        toast({ title: "Cannot rotate here", variant: "destructive", duration: 1000 });
    }
  };

  const handleFlip = (id: string) => {
    const piece = placedPieces.find(p => p.id === id);
    if (!piece) return;
    
    const newCells = flipCells(piece.cells);
    // Check validity
    let isValid = true;
    for (const [dr, dc] of newCells) {
      const nr = piece.r + dr;
      const nc = piece.c + dc;
      if (!isValidCell(nr, nc)) isValid = false;
      const label = CELL_LABELS[`${nr},${nc}`];
      if (label === targetDate.month || label === targetDate.day) isValid = false;
      if (placedPieces.some(p => p.id !== id && p.cells.some(([pdr, pdc]) => (p.r + pdr) === nr && (p.c + pdc) === nc))) isValid = false;
    }

    if (isValid) {
      saveHistory();
      setPlacedPieces(prev => prev.map(p => p.id === id ? { ...p, cells: newCells } : p));
    } else {
        toast({ title: "Cannot flip here", variant: "destructive", duration: 1000 });
    }
  };
  
  const handleRemove = (id: string) => {
    saveHistory();
    setPlacedPieces(prev => prev.filter(p => p.id !== id));
    setSelectedPieceId(null);
  }

  // Determine which pieces are in the "Tray"
  const trayPieces = PIECES.filter(p => !placedPieces.some(pp => pp.id === p.id));

  // Constants for sizing
  const GAP = 4; // gap-1 in Tailwind is 0.25rem = 4px
  // Grid width = 7 * CELL_SIZE + 6 * GAP + 2 * padding(8px)
  const BOARD_PADDING = 8; 
  
  // Wait for initial measurement before showing pieces overlay
  const isReady = cellSize > 0;

  return (
    <div className="min-h-screen bg-background flex flex-col items-center py-6 px-4 font-sans select-none overflow-x-hidden">
      <header className="mb-6 text-center space-y-2">
        <h1 className="text-3xl md:text-4xl font-display font-bold text-primary tracking-tight">
          Calendar Solver
        </h1>
        <p className="text-muted-foreground text-sm max-w-xs mx-auto">
          Drag pieces to solve manually, or use the auto-solver.
        </p>
      </header>

      <main className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-8 items-start">
        {/* Left: Board Area */}
        <section className="flex flex-col items-center space-y-6">
            {/* Top Controls: Date & Reset */}
            <div className="w-full max-w-md flex items-center justify-between px-4 bg-card/50 p-2 rounded-lg border border-border">
                <div className="flex gap-2 text-xl font-display font-bold text-foreground items-center">
                    <span className={targetDate.month ? "text-primary" : "text-muted-foreground/30"}>
                        {targetDate.month || "Month"}
                    </span>
                    <span className="text-muted-foreground/30">/</span>
                    <span className={targetDate.day ? "text-primary" : "text-muted-foreground/30"}>
                        {targetDate.day || "Day"}
                    </span>
                </div>
                <div className="flex gap-2">
                    {mode === "manual" && (
                        <Button variant="ghost" size="icon" onClick={handleUndo} disabled={history.length === 0} title="Undo">
                            <Undo2 className="h-4 w-4" />
                        </Button>
                    )}
                    <Button variant="ghost" size="icon" onClick={handleReset} title="Reset Board">
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            {/* The Board Container */}
            <div className="relative">
                {/* Board Component (Grid + Target Dates) */}
                <Board 
                    ref={boardRef}
                    board={mode === "auto" ? solvedBoard : null}
                    placedPieces={mode === "manual" ? placedPieces : []}
                    targetDate={targetDate} 
                    onCellClick={handleCellClick}
                    className="shadow-2xl z-0"
                />
                
                {/* Overlay Layer for Placed Pieces (Interactive) */}
                {/* Matches the board dimensions exactly using measured cell size */}
                {isReady && mode === "manual" && (
                    <div className="absolute inset-0 z-20 pointer-events-none">
                         {placedPieces.map(p => {
                            const pieceDef = PIECES.find(pd => pd.id === p.id);
                            if (!pieceDef) return null;
                            
                            // Calculate exact pixel position
                            const left = p.c * (cellSize + GAP) + BOARD_PADDING; 
                            const top = p.r * (cellSize + GAP) + BOARD_PADDING; 

                            // Scale piece visual to match board cell size
                            // Base cell size in DraggablePiece is 48. We need to scale it.
                            const scale = cellSize / 48;

                            return (
                                <div 
                                    key={p.id} 
                                    className="absolute transition-all duration-200 ease-out pointer-events-auto"
                                    style={{ left, top }}
                                >
                                    <DraggablePiece 
                                        piece={pieceDef} 
                                        cells={p.cells}
                                        isSelected={selectedPieceId === p.id}
                                        onRotate={() => handleRotate(p.id)}
                                        onFlip={() => handleFlip(p.id)}
                                        onDragStart={() => handleDragStart(p.id)}
                                        onDragEnd={(r, c) => handlePieceDrop(p.id, r, c)}
                                        scale={scale} 
                                    />
                                    {selectedPieceId === p.id && (
                                         <Button 
                                            variant="destructive" 
                                            size="icon" 
                                            className="absolute -bottom-8 left-1/2 -translate-x-1/2 h-6 w-6 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                                            onClick={() => handleRemove(p.id)}
                                         >
                                            <Trash2 className="h-3 w-3" />
                                         </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

          <div className="text-sm text-muted-foreground italic min-h-[1.5rem]">
            {mode === "manual" 
                ? (placedPieces.length === 8 ? "Puzzle Complete!" : "Drag pieces onto the board.") 
                : (visibleAutoPieces.length < 8 ? "Solving..." : "Auto-Solution Found")}
          </div>
        </section>

        {/* Right: Controls & Tray */}
        <section className="flex flex-col space-y-6 bg-card p-6 rounded-xl border border-border shadow-sm h-full max-h-[calc(100vh-2rem)] overflow-y-auto">
          
          <div className="flex flex-col gap-3">
             <Button 
                onClick={handleSolve} 
                disabled={isSolving || !targetDate.month || !targetDate.day}
                className="w-full text-lg h-12"
                size="lg"
            >
                {isSolving ? (
                    <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Solving...
                    </>
                ) : (
                    <>
                    <Play className="mr-2 h-5 w-5" />
                    Auto-Solve
                    </>
                )}
            </Button>
          </div>

          <div className="space-y-4 pt-4 border-t border-border flex-1">
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider flex justify-between items-center">
                <span>Piece Tray</span>
                <span className="text-xs">{trayPieces.length} remaining</span>
            </h3>
            
            <div className="flex flex-wrap gap-4 justify-center p-4 bg-background/50 rounded-lg border border-dashed border-border min-h-[200px] content-start">
              {trayPieces.map(p => (
                <div key={p.id} className="relative cursor-grab active:cursor-grabbing p-2 hover:bg-accent/20 rounded-lg transition-colors">
                   <DraggablePiece 
                        piece={p} 
                        cells={p.cells} // Default shape
                        onRotate={() => {}} 
                        onFlip={() => {}}
                        onDragStart={() => handleDragStart(p.id)}
                        onDragEnd={(r, c) => handlePieceDrop(p.id, r, c)}
                        scale={0.7} // Smaller in tray
                   />
                </div>
              ))}
              {trayPieces.length === 0 && (
                <div className="text-muted-foreground text-sm flex items-center h-full opacity-50 py-8">
                    Empty Tray
                </div>
              )}
            </div>
          </div>
          
           <div className="text-xs text-muted-foreground mt-auto">
             <p><strong>How to play:</strong> Cover every square except the selected Month and Day.</p>
             <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Drag pieces to grid.</li>
                <li>Tap piece to select.</li>
                <li>Use controls to rotate/flip.</li>
             </ul>
           </div>
        </section>
      </main>
    </div>
  );
}
