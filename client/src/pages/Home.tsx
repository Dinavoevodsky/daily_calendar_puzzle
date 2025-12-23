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
import { Loader2, Play, RotateCcw, Share2, Rewind, Undo2, Trash2 } from "lucide-react";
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
    // Check bounds and collision with valid cells is done by isValidCell logic
    // We also need to check collision with other pieces? 
    // We allow placement but show error? Or prevent placement?
    // "Prevent overlaps or out-of-bounds" requested.

    // Get the piece shape
    const currentPieceState = placedPieces.find(p => p.id === id);
    const pieceDef = PIECES.find(p => p.id === id);
    
    // If it's a new piece from tray, use default cells
    const cells = currentPieceState ? currentPieceState.cells : (pieceDef?.cells || []);

    if (r === -1 || c === -1) {
      // Invalid drop (outside grid) -> Remove from board if it was on board
      if (currentPieceState) {
        saveHistory();
        setPlacedPieces(prev => prev.filter(p => p.id !== id));
      }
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

      // Check overlap with target date (optional constraint? usually you can't cover them)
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
      // Sound effect?
    } else {
      toast({
        title: "Invalid Placement",
        description: "Pieces cannot overlap, go out of bounds, or cover the target date.",
        variant: "destructive",
        duration: 2000
      });
    }
  };

  const handleRotate = (id: string) => {
    const piece = placedPieces.find(p => p.id === id);
    if (!piece) return; // Only rotate placed pieces? Or tray pieces too? 
    // Usually rotate selected piece.

    const newCells = rotateCells(piece.cells);
    // Check validity at current pos? Or allow invalid temporarily?
    // Let's try to rotate. If invalid, maybe shake? Or just allow and show red ring?
    // "Enforce real-time validation" -> prevent invalid state.
    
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

  return (
    <div className="min-h-screen bg-background flex flex-col items-center py-6 px-4 font-sans select-none overflow-x-hidden">
      <header className="mb-6 text-center space-y-2">
        <h1 className="text-3xl md:text-4xl font-display font-bold text-primary tracking-tight">
          Calendar Solver
        </h1>
        <p className="text-muted-foreground text-sm max-w-xs mx-auto">
          Drag pieces to solve manualy, or use the auto-solver.
        </p>
      </header>

      <main className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-8 items-start">
        {/* Left: Board Area */}
        <section className="flex flex-col items-center space-y-6 min-h-[500px]">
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

            {/* The Board */}
            <div className="relative">
                <Board 
                    board={mode === "auto" ? solvedBoard : null}
                    placedPieces={mode === "manual" ? placedPieces : []}
                    targetDate={targetDate} 
                    onCellClick={handleCellClick}
                    className="shadow-2xl scale-100 sm:scale-110 origin-top"
                />
                
                {/* Overlay Manual Pieces that are placed */}
                {/* Actually, Board component renders the cells of placed pieces. 
                    But for interaction, we might want the DraggablePiece to be rendered ON TOP of the board at the correct position?
                    The issue is that DraggablePiece is "absolute" relative to a container.
                    If we render them inside the Board grid cells, they are fragmented.
                    So we should render DraggablePieces in an overlay layer on top of the Board.
                */}
            </div>
            
            {/* Overlay Layer for Draggable Placed Pieces (Interactive) */}
            {/* 
                We need a container that matches the board dimensions and position exactly.
                Or, we can simply render them in a relative container and position them absolutely based on row/col index.
                Since Board has fixed cell size logic internally, we must match it.
                Board cell size is ~48px (w-12).
            */}
            {mode === "manual" && placedPieces.map(p => {
                const pieceDef = PIECES.find(pd => pd.id === p.id);
                if (!pieceDef) return null;
                
                // Calculate position relative to the board container
                // This requires the board container to be `relative` and these to be `absolute`.
                // But the Board component is a grid. 
                // Let's wrap Board in a relative div.
                
                // Wait, if we render interactive pieces on top, we don't need Board to render them as "filled cells".
                // Board should only render the grid and target/voids.
                // Placed pieces should be rendered as DraggablePiece components positioned absolutely.
                // Let's modify the usage above.
                
                return (
                   <div key={p.id} className="absolute hidden"></div> 
                   // Actually, doing this positioning without refs is hard.
                   // Let's stick to: Board renders visual state.
                   // AND we render "Controls" for the selected piece nearby?
                   // OR: We render the placed pieces as DraggablePiece components *instead* of using Board to render them?
                   // Yes, that is better for interactivity.
                );
            })}
            
            {/* 
                Refactored approach: 
                We will render the Board *only* for the grid structure and target dates.
                We will render Placed Pieces as absolute DraggablePiece elements on top of the board.
                We need a wrapper.
            */}
             <div className="relative mt-[-26rem] sm:mt-[-30rem] w-fit mx-auto" style={{ width: 'calc(7 * (3rem + 0.25rem))', height: 'calc(7 * (3rem + 0.25rem))', pointerEvents: 'none' }}>
                {/* This overlay container needs to match the grid size.
                    Grid is w-10 (2.5rem) or sm:w-12 (3rem) gap-1 (0.25rem).
                    7 cols. 
                    Mobile: 7 * 40px + 6 * 4px = 280 + 24 = 304px.
                    Desktop: 7 * 48px + 6 * 4px = 336 + 24 = 360px.
                */}
                <div className="absolute inset-0 z-20 pointer-events-auto">
                     {mode === "manual" && placedPieces.map(p => {
                        const pieceDef = PIECES.find(pd => pd.id === p.id);
                        if (!pieceDef) return null;
                        
                        // Convert row/col to pixels.
                        // Assuming desktop size for now - need responsive logic or fixed size board.
                        // Let's enforce a fixed size for simplicity or use a resize observer.
                        // For this prototype, let's fix the board size to sm (w-12) always to avoid complex math.
                        // We will add `sm:w-12` to Board and enforce it.
                        
                        const CELL_SIZE = 48; // w-12
                        const GAP = 4; // gap-1
                        const left = p.c * (CELL_SIZE + GAP) + 8; // +8 for padding (p-2)
                        const top = p.r * (CELL_SIZE + GAP) + 8; 

                        return (
                            <div 
                                key={p.id} 
                                className="absolute transition-all duration-200 ease-out"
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
            </div>
             <div className="h-[26rem] sm:h-[30rem]"></div> {/* Spacer for the absolute overlay */}


          <div className="text-sm text-muted-foreground italic min-h-[1.5rem]">
            {mode === "manual" 
                ? (placedPieces.length === 8 ? "Puzzle Complete?" : "Drag pieces onto the board.") 
                : (visibleAutoPieces.length < 8 ? "Solving..." : "Auto-Solution Found")}
          </div>
        </section>

        {/* Right: Controls & Tray */}
        <section className="flex flex-col space-y-6 bg-card p-6 rounded-xl border border-border shadow-sm h-full">
          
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
            
            <div className="flex flex-wrap gap-6 justify-center p-4 bg-background/50 rounded-lg border border-dashed border-border min-h-[200px] content-start">
              {trayPieces.map(p => (
                <div key={p.id} className="relative cursor-grab active:cursor-grabbing">
                   {/* We render a scaled down version or normal version? 
                       Normal version to make dragging seamless. 
                       But we need to handle "Drag Start" from tray to board.
                   */}
                   <DraggablePiece 
                        piece={p} 
                        cells={p.cells} // Default shape
                        onRotate={() => {}} // Can't rotate in tray? Or maybe yes?
                        onFlip={() => {}}
                        onDragStart={() => handleDragStart(p.id)}
                        onDragEnd={(r, c) => handlePieceDrop(p.id, r, c)}
                        scale={0.8}
                   />
                </div>
              ))}
              {trayPieces.length === 0 && (
                <div className="text-muted-foreground text-sm flex items-center h-full opacity-50">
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
