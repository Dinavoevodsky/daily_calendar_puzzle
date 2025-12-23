import { useState, useEffect, useRef } from "react";
import { useSearch } from "wouter";
import { Board } from "@/components/Board";
import { Button } from "@/components/ui/button";
import { 
  solvePuzzle, 
  CELL_LABELS, 
  PIECES, 
  MONTHS, 
  DAYS,
  type BoardState 
} from "@/lib/puzzle";
import { cn } from "@/lib/utils";
import { Loader2, Play, RotateCcw, Share2, Rewind } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";

export default function Home() {
  const searchString = useSearch();
  const [targetDate, setTargetDate] = useState<{ month: string | null; day: string | null }>({
    month: MONTHS[new Date().getMonth()],
    day: String(new Date().getDate())
  });
  const [board, setBoard] = useState<BoardState | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [visiblePieces, setVisiblePieces] = useState<string[]>([]); // For replay animation
  const { toast } = useToast();

  // Load from URL on mount
  useEffect(() => {
    const params = new URLSearchParams(searchString);
    const m = params.get("month");
    const d = params.get("day");
    if (m && d && MONTHS.includes(m) && DAYS.includes(d)) {
      setTargetDate({ month: m, day: d });
    }
  }, []);

  // Update URL when date changes
  useEffect(() => {
    if (targetDate.month && targetDate.day) {
      const url = new URL(window.location.href);
      url.searchParams.set("month", targetDate.month);
      url.searchParams.set("day", targetDate.day);
      window.history.replaceState({}, "", url);
    }
  }, [targetDate]);

  const handleCellClick = (label: string, r: number, c: number) => {
    if (board) {
      setBoard(null);
      setVisiblePieces([]);
    }

    if (MONTHS.includes(label)) {
      setTargetDate(prev => ({ ...prev, month: label }));
    } else if (DAYS.includes(label)) {
      setTargetDate(prev => ({ ...prev, day: label }));
    }
  };

  const handleSolve = async () => {
    if (!targetDate.month || !targetDate.day) {
      toast({
        title: "Select a date",
        description: "Please select both a month and a day to solve.",
        variant: "destructive"
      });
      return;
    }

    setIsSolving(true);
    setBoard(null);
    setVisiblePieces([]);

    setTimeout(() => {
      const start = performance.now();
      const solution = solvePuzzle(targetDate.month!, targetDate.day!);
      const end = performance.now();
      
      setIsSolving(false);
      
      if (solution) {
        setBoard(solution);
        // Show all pieces immediately
        const allPieces = PIECES.map(p => p.id);
        setVisiblePieces(allPieces);
        
        toast({
          title: "Solved!",
          description: `Found a solution in ${(end - start).toFixed(2)}ms`,
        });
      } else {
        toast({
          title: "No solution found",
          description: "This configuration might be impossible.",
          variant: "destructive"
        });
      }
    }, 100);
  };

  const handleReset = () => {
    setBoard(null);
    setVisiblePieces([]);
  };

  const handleReplay = () => {
    if (!board) return;
    setVisiblePieces([]); // Hide all
    
    // Scan board to determine order (Top-Left to Bottom-Right)
    const order: string[] = [];
    const seen = new Set<string>();
    
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[0].length; c++) {
        const pid = board[r][c];
        if (pid && pid !== "void" && pid !== "target" && pid !== "blocked" && !seen.has(pid)) {
          seen.add(pid);
          order.push(pid);
        }
      }
    }

    // Animate
    let i = 0;
    const interval = setInterval(() => {
      if (i >= order.length) {
        clearInterval(interval);
        return;
      }
      setVisiblePieces(prev => [...prev, order[i]]);
      i++;
    }, 400); // 400ms per piece
  };

  const handleShare = () => {
    const url = window.location.href;
    navigator.clipboard.writeText(url);
    toast({
      title: "Link Copied!",
      description: "Share this puzzle with friends.",
    });
  };

  // Filter board for visualization based on visiblePieces
  const displayBoard = board ? board.map(row => 
    row.map(cell => {
      if (!cell || cell === "void" || cell === "target") return cell;
      return visiblePieces.includes(cell) ? cell : null; // Hide if not in visible set
    })
  ) : null;

  return (
    <div className="min-h-screen bg-background flex flex-col items-center py-8 px-4 font-sans">
      <header className="mb-8 text-center space-y-2">
        <h1 className="text-3xl md:text-4xl font-display font-bold text-primary tracking-tight">
          Calendar Solver
        </h1>
        <p className="text-muted-foreground max-w-md mx-auto">
          Select a date and let the algorithm solve the "A Puzzle A Day" challenge for you.
        </p>
      </header>

      <main className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Left: Board */}
        <section className="flex flex-col items-center space-y-4 order-2 lg:order-1">
          <Board 
            board={displayBoard} 
            targetDate={targetDate} 
            onCellClick={handleCellClick}
            className="shadow-xl"
          />
          
          <div className="text-sm text-muted-foreground italic h-5">
            {board 
              ? (visiblePieces.length < 8 ? "Replaying solution..." : "Puzzle Solved!") 
              : "Click a month and day on the board to set the target."}
          </div>
        </section>

        {/* Right: Controls & Info */}
        <section className="flex flex-col space-y-6 order-1 lg:order-2 bg-card p-6 rounded-xl border border-border shadow-sm">
          <div>
            <h2 className="text-lg font-semibold mb-2 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary inline-block"/>
              Target Date
            </h2>
            <div className="flex items-center justify-between">
                <div className="flex gap-2 text-2xl font-display font-bold text-foreground">
                <span className={targetDate.month ? "text-primary" : "text-muted-foreground/30"}>
                    {targetDate.month || "Month"}
                </span>
                <span className="text-muted-foreground/30">/</span>
                <span className={targetDate.day ? "text-primary" : "text-muted-foreground/30"}>
                    {targetDate.day || "Day"}
                </span>
                </div>
                <Button variant="ghost" size="icon" onClick={handleShare} title="Share Link">
                    <Share2 className="h-4 w-4" />
                </Button>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex gap-3">
                <Button 
                onClick={handleSolve} 
                disabled={isSolving || !targetDate.month || !targetDate.day}
                className="flex-1 text-lg h-12"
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
                    Solve Puzzle
                    </>
                )}
                </Button>
                
                <Button 
                variant="outline" 
                onClick={handleReset}
                disabled={isSolving || !board}
                size="icon"
                className="h-12 w-12"
                title="Reset Board"
                >
                <RotateCcw className="h-5 w-5" />
                </Button>
            </div>
            
            {board && (
                <Button 
                    variant="secondary" 
                    onClick={handleReplay}
                    disabled={visiblePieces.length < 8 && visiblePieces.length > 0}
                    className="w-full"
                >
                    <Rewind className="mr-2 h-4 w-4" />
                    Replay Solution Step-by-Step
                </Button>
            )}
          </div>

          <div className="space-y-4 pt-4 border-t border-border">
            <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Pieces</h3>
            <div className="grid grid-cols-4 gap-2">
              {PIECES.map(p => (
                <div 
                    key={p.id} 
                    className={cn(
                        "group relative flex items-center justify-center p-2 rounded-md border transition-all duration-300",
                        visiblePieces.includes(p.id) 
                            ? "bg-background border-primary/50 opacity-100" 
                            : board 
                                ? "bg-muted/50 border-transparent opacity-30 grayscale" // Dim if not yet shown in replay
                                : "bg-background border-border opacity-100" // Normal state
                    )}
                >
                  <div className={`w-3 h-3 rounded-full ${p.color}`} />
                  <span className="ml-2 text-xs font-medium text-foreground">{p.name}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
