import { useState, useEffect, useRef, useCallback } from "react";
import { useSearch } from "wouter";
import { Board } from "@/components/Board";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  solvePuzzle, 
  CELL_LABELS, 
  PIECES, 
  MONTHS, 
  DAYS,
  type BoardState,
  type PieceShape,
  rotateCells,
  flipCells,
  isValidCell
} from "@/lib/puzzle";
import { cn } from "@/lib/utils";
import { Loader2, Play, Undo2, Trash2, RotateCw, FlipHorizontal } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type PlacedPieceState = {
  id: string;
  r: number;
  c: number;
  cells: [number, number][];
};

type DragState = {
  pieceId: string;
  cells: [number, number][];
  originType: "tray" | "board";
  originPos?: { r: number; c: number };
  offsetCell: { r: number; c: number };
  currentPos: { x: number; y: number };
} | null;

const BASE_CELL_SIZE = 48;
const PIECE_GAP = 4;

function PieceRenderer({ 
  piece, 
  cells, 
  scale = 1, 
  opacity = 1,
  className = ""
}: { 
  piece: PieceShape; 
  cells: [number, number][]; 
  scale?: number;
  opacity?: number;
  className?: string;
}) {
  const maxR = Math.max(...cells.map(p => p[0]));
  const maxC = Math.max(...cells.map(p => p[1]));
  const width = (maxC + 1) * (BASE_CELL_SIZE + PIECE_GAP);
  const height = (maxR + 1) * (BASE_CELL_SIZE + PIECE_GAP);

  return (
    <div 
      className={cn("relative touch-none", className)}
      style={{ width: width * scale, height: height * scale, opacity }}
    >
      {cells.map(([r, c], i) => (
        <div
          key={i}
          data-piece-r={r}
          data-piece-c={c}
          className={cn("absolute rounded-sm border border-black/10 shadow-sm", piece.color)}
          style={{
            top: r * (BASE_CELL_SIZE + PIECE_GAP) * scale,
            left: c * (BASE_CELL_SIZE + PIECE_GAP) * scale,
            width: BASE_CELL_SIZE * scale,
            height: BASE_CELL_SIZE * scale,
          }}
        />
      ))}
    </div>
  );
}

export default function Home() {
  const searchString = useSearch();
  const [targetDate, setTargetDate] = useState<{ month: string | null; day: string | null }>({
    month: MONTHS[new Date().getMonth()],
    day: String(new Date().getDate())
  });

  const [mode, setMode] = useState<"manual" | "auto">("manual");
  const [solvedBoard, setSolvedBoard] = useState<BoardState | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [placedPieces, setPlacedPieces] = useState<PlacedPieceState[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [history, setHistory] = useState<PlacedPieceState[][]>([]);
  const [trayRotations, setTrayRotations] = useState<Record<string, [number, number][]>>({});
  
  const [cellSize, setCellSize] = useState(48);
  const boardRef = useRef<HTMLDivElement>(null);
  
  const [dragState, setDragState] = useState<DragState>(null);

  const { toast } = useToast();

  useEffect(() => {
    const params = new URLSearchParams(searchString);
    const m = params.get("month");
    const d = params.get("day");
    if (m && d && MONTHS.includes(m) && DAYS.includes(d)) {
      setTargetDate({ month: m, day: d });
    }
  }, []);

  useEffect(() => {
    if (targetDate.month && targetDate.day) {
      const url = new URL(window.location.href);
      url.searchParams.set("month", targetDate.month);
      url.searchParams.set("day", targetDate.day);
      window.history.replaceState({}, "", url);
    }
  }, [targetDate]);

  useEffect(() => {
    const updateSize = () => {
      if (boardRef.current) {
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
  }, []);

  const saveHistory = useCallback(() => {
    setHistory(prev => [...prev.slice(-10), placedPieces]);
  }, [placedPieces]);

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setPlacedPieces(previous);
    setHistory(prev => prev.slice(0, -1));
  };

  const handleMonthChange = (month: string) => {
    if (mode === "auto") {
      setMode("manual");
      setSolvedBoard(null);
    }
    setTargetDate(prev => ({ ...prev, month }));
  };

  const handleDayChange = (day: string) => {
    if (mode === "auto") {
      setMode("manual");
      setSolvedBoard(null);
    }
    setTargetDate(prev => ({ ...prev, day }));
  };

  const handleSolve = async () => {
    if (!targetDate.month || !targetDate.day) {
      toast({ title: "Select a date", variant: "destructive" });
      return;
    }
    setMode("auto");
    setIsSolving(true);
    setSolvedBoard(null);

    setTimeout(() => {
      const start = performance.now();
      const solution = solvePuzzle(targetDate.month!, targetDate.day!);
      const end = performance.now();
      setIsSolving(false);
      if (solution) {
        setSolvedBoard(solution);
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
    setTrayRotations({});
  };

  const checkValidPlacement = (cells: [number, number][], r: number, c: number, excludeId?: string) => {
    for (const [dr, dc] of cells) {
      const nr = r + dr;
      const nc = c + dc;
      if (!isValidCell(nr, nc)) return false;
      const isOverlapping = placedPieces.some(p => 
        p.id !== excludeId && p.cells.some(([pdr, pdc]) => (p.r + pdr) === nr && (p.c + pdc) === nc)
      );
      if (isOverlapping) return false;
      const label = CELL_LABELS[`${nr},${nc}`];
      if (label === targetDate.month || label === targetDate.day) return false;
    }
    return true;
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    pieceId: string,
    cells: [number, number][],
    originType: "tray" | "board",
    originPos?: { r: number; c: number }
  ) => {
    e.preventDefault();
    const target = e.target as HTMLElement;
    const cellR = parseInt(target.getAttribute("data-piece-r") || "0");
    const cellC = parseInt(target.getAttribute("data-piece-c") || "0");
    
    setSelectedPieceId(pieceId);
    setDragState({
      pieceId,
      cells,
      originType,
      originPos,
      offsetCell: { r: cellR, c: cellC },
      currentPos: { x: e.clientX, y: e.clientY }
    });
  };

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      setDragState(prev => prev ? { ...prev, currentPos: { x: e.clientX, y: e.clientY } } : null);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!dragState) return;
      
      const elements = document.elementsFromPoint(e.clientX, e.clientY);
      const cell = elements.find(el => el.hasAttribute("data-grid-cell"));
      
      if (cell) {
        const targetR = parseInt(cell.getAttribute("data-r") || "-1");
        const targetC = parseInt(cell.getAttribute("data-c") || "-1");
        
        if (targetR !== -1 && targetC !== -1) {
          const finalR = targetR - dragState.offsetCell.r;
          const finalC = targetC - dragState.offsetCell.c;
          
          if (checkValidPlacement(dragState.cells, finalR, finalC, dragState.pieceId)) {
            saveHistory();
            setPlacedPieces(prev => {
              const others = prev.filter(p => p.id !== dragState.pieceId);
              return [...others, { id: dragState.pieceId, r: finalR, c: finalC, cells: dragState.cells }];
            });
            if (dragState.originType === "tray") {
              setTrayRotations(prev => {
                const copy = { ...prev };
                delete copy[dragState.pieceId];
                return copy;
              });
              setSelectedTrayPiece(null);
            }
            setDragState(null);
            return;
          }
        }
      }
      
      toast({
        title: "Invalid Placement",
        description: "Pieces cannot overlap or go out of bounds.",
        variant: "destructive",
        duration: 1000
      });
      setDragState(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dragState, saveHistory, placedPieces, targetDate, toast]);

  const handleRotateTray = (id: string) => {
    const pieceDef = PIECES.find(p => p.id === id);
    if (!pieceDef) return;
    const currentCells = trayRotations[id] || pieceDef.cells;
    const newCells = rotateCells(currentCells);
    setTrayRotations(prev => ({ ...prev, [id]: newCells }));
  };

  const handleFlipTray = (id: string) => {
    const pieceDef = PIECES.find(p => p.id === id);
    if (!pieceDef) return;
    const currentCells = trayRotations[id] || pieceDef.cells;
    const newCells = flipCells(currentCells);
    setTrayRotations(prev => ({ ...prev, [id]: newCells }));
  };

  const handleRotateBoard = (id: string) => {
    const piece = placedPieces.find(p => p.id === id);
    if (!piece) return;
    const newCells = rotateCells(piece.cells);
    if (checkValidPlacement(newCells, piece.r, piece.c, id)) {
      saveHistory();
      setPlacedPieces(prev => prev.map(p => p.id === id ? { ...p, cells: newCells } : p));
    } else {
      toast({ title: "Cannot rotate here", variant: "destructive", duration: 1000 });
    }
  };

  const handleFlipBoard = (id: string) => {
    const piece = placedPieces.find(p => p.id === id);
    if (!piece) return;
    const newCells = flipCells(piece.cells);
    if (checkValidPlacement(newCells, piece.r, piece.c, id)) {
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
  };

  const [selectedTrayPiece, setSelectedTrayPiece] = useState<string | null>(null);
  
  const trayPieces = PIECES.filter(p => !placedPieces.some(pp => pp.id === p.id));
  const GAP = 4;
  const BOARD_PADDING = 8;
  const isReady = cellSize > 0;
  const boardScale = cellSize / 48;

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
        <section className="flex flex-col items-center space-y-6">
          <div className="w-full max-w-md flex items-center justify-between gap-4 px-4 bg-card/50 p-3 rounded-lg border border-border">
            <div className="flex gap-2 items-center">
              <Select value={targetDate.month || undefined} onValueChange={handleMonthChange}>
                <SelectTrigger className="w-[100px] font-bold" data-testid="select-month">
                  <SelectValue placeholder="Month" />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map(m => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-muted-foreground font-bold">/</span>
              <Select value={targetDate.day || undefined} onValueChange={handleDayChange}>
                <SelectTrigger className="w-[80px] font-bold" data-testid="select-day">
                  <SelectValue placeholder="Day" />
                </SelectTrigger>
                <SelectContent>
                  {DAYS.map(d => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              {mode === "manual" && (
                <Button variant="ghost" size="icon" onClick={handleUndo} disabled={history.length === 0} title="Undo" data-testid="button-undo">
                  <Undo2 className="h-4 w-4" />
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={handleReset} title="Reset Board" data-testid="button-reset">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="relative">
            <Board 
              ref={boardRef}
              board={mode === "auto" ? solvedBoard : null}
              placedPieces={mode === "manual" ? placedPieces : []}
              targetDate={targetDate} 
              className="shadow-2xl z-0"
            />
            
            {isReady && mode === "manual" && (
              <div className="absolute inset-0 z-20 pointer-events-none">
                {placedPieces.map(p => {
                  const pieceDef = PIECES.find(pd => pd.id === p.id);
                  if (!pieceDef) return null;
                  if (dragState?.pieceId === p.id) return null;
                  
                  const left = p.c * (cellSize + GAP) + BOARD_PADDING;
                  const top = p.r * (cellSize + GAP) + BOARD_PADDING;

                  return (
                    <div 
                      key={p.id} 
                      className="absolute pointer-events-auto group"
                      style={{ left, top }}
                    >
                      <div className={cn(
                        "absolute -top-12 left-1/2 -translate-x-1/2 flex gap-1 z-50 bg-background/90 backdrop-blur-md rounded-full p-1 border shadow-lg scale-90",
                        selectedPieceId === p.id ? "opacity-100" : "opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto"
                      )}>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={() => handleRotateBoard(p.id)}>
                          <RotateCw className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={() => handleFlipBoard(p.id)}>
                          <FlipHorizontal className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full text-destructive" onClick={() => handleRemove(p.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div
                        onPointerDown={(e) => handlePointerDown(e, p.id, p.cells, "board", { r: p.r, c: p.c })}
                        className={cn("cursor-grab active:cursor-grabbing", selectedPieceId === p.id && "ring-2 ring-primary ring-offset-2 rounded-sm")}
                      >
                        <PieceRenderer piece={pieceDef} cells={p.cells} scale={boardScale} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="text-sm text-muted-foreground italic min-h-[1.5rem]">
            {mode === "manual" 
              ? (placedPieces.length === 8 ? "Puzzle Complete!" : "Drag pieces onto the board.") 
              : (isSolving ? "Solving..." : "Auto-Solution Found")}
          </div>
        </section>

        <section className="flex flex-col space-y-6 bg-card p-6 rounded-xl border border-border shadow-sm h-full max-h-[calc(100vh-2rem)] overflow-y-auto">
          <div className="flex flex-col gap-3">
            <Button 
              onClick={handleSolve} 
              disabled={isSolving || !targetDate.month || !targetDate.day}
              className="w-full text-lg h-12"
              size="lg"
              data-testid="button-solve"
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
              {trayPieces.map(p => {
                const cells = trayRotations[p.id] || p.cells;
                const isBeingDragged = dragState?.pieceId === p.id;
                const isSelected = selectedTrayPiece === p.id;
                
                return (
                  <div 
                    key={p.id} 
                    className={cn(
                      "relative p-2 rounded-lg transition-colors",
                      isSelected ? "bg-accent/30 ring-2 ring-primary" : "hover:bg-accent/20"
                    )}
                    onClick={() => setSelectedTrayPiece(isSelected ? null : p.id)}
                  >
                    <div className={cn(
                      "absolute -top-10 left-1/2 -translate-x-1/2 flex gap-1 z-50 bg-background/90 backdrop-blur-md rounded-full p-1 border shadow-lg scale-90 transition-opacity",
                      isSelected ? "opacity-100" : "opacity-0 pointer-events-none"
                    )}>
                      <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" onClick={(e) => { e.stopPropagation(); handleRotateTray(p.id); }}>
                        <RotateCw className="h-3 w-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" onClick={(e) => { e.stopPropagation(); handleFlipTray(p.id); }}>
                        <FlipHorizontal className="h-3 w-3" />
                      </Button>
                    </div>
                    <div
                      onPointerDown={(e) => { e.stopPropagation(); handlePointerDown(e, p.id, cells, "tray"); }}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <PieceRenderer piece={p} cells={cells} scale={0.7} opacity={isBeingDragged ? 0.3 : 1} />
                    </div>
                  </div>
                );
              })}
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
              <li>Hover piece to rotate/flip.</li>
              <li>Use dropdowns to change date.</li>
            </ul>
          </div>
        </section>
      </main>

      {dragState && (() => {
        const pieceDef = PIECES.find(p => p.id === dragState.pieceId);
        if (!pieceDef) return null;
        const offsetX = dragState.offsetCell.c * (BASE_CELL_SIZE + PIECE_GAP) * 0.8 + BASE_CELL_SIZE * 0.4;
        const offsetY = dragState.offsetCell.r * (BASE_CELL_SIZE + PIECE_GAP) * 0.8 + BASE_CELL_SIZE * 0.4;
        
        return (
          <div
            className="fixed pointer-events-none z-[1000]"
            style={{
              left: dragState.currentPos.x - offsetX,
              top: dragState.currentPos.y - offsetY,
              transform: "scale(1.1)",
              filter: "drop-shadow(0 10px 20px rgba(0,0,0,0.3))"
            }}
          >
            <PieceRenderer piece={pieceDef} cells={dragState.cells} scale={0.8} />
          </div>
        );
      })()}
    </div>
  );
}
