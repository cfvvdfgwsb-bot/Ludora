import { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

const ROWS = 6;
const COLS = 7;

export default function Connect4({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  
  const [localGameState, setLocalGameState] = useState(room.gameState);
  
  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const { board, currentTurn, winner, playerOrder } = isBot ? localGameState : room.gameState;
  const prevBoardRef = useRef<string>(JSON.stringify(board));

  useEffect(() => {
    const boardStr = JSON.stringify(board);
    if (boardStr !== prevBoardRef.current) {
      const filledCells = board.filter((c: any) => c !== null).length;
      const prevBoard = JSON.parse(prevBoardRef.current);
      const prevFilledCells = prevBoard.filter((c: any) => c !== null).length;
      
      if (filledCells > prevFilledCells && !winner) {
        soundService.play('move');
      }
      prevBoardRef.current = boardStr;
    }
  }, [board, winner]);

  useEffect(() => {
    if (winner) {
      soundService.play('win');
      if (winner !== 'draw') {
        confetti({
          particleCount: 150,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#6366f1', '#a855f7', '#ec4899']
        });
      }
    }
  }, [winner]);

  const players = Object.entries(room.players).map(([id, p]: [string, any]) => ({ id, ...p }));
  const myIndex = playerOrder.indexOf(user?.uid || '');
  const symbols = ['R', 'Y', 'G', 'B'];
  const mySymbol = symbols[myIndex] || 'R';
  const isMyTurn = currentTurn === user?.uid;

  const getPlayerColor = (symbol: string) => {
    if (symbol === 'R') return 'bg-red-500 shadow-red-700';
    if (symbol === 'Y') return 'bg-yellow-400 shadow-yellow-600';
    if (symbol === 'G') return 'bg-emerald-500 shadow-emerald-700';
    if (symbol === 'B') return 'bg-blue-500 shadow-blue-700';
    return 'bg-zinc-900 shadow-black/50';
  };

  const getPlayerName = (id: string) => {
    const name = room.players[id]?.name || 'IA';
    return (
      <span className="flex items-center gap-1.5">
        <span>{name}</span>
        {id === user?.uid && <span className="text-rose-500 font-black">(Tú)</span>}
      </span>
    );
  };

  useEffect(() => {
    if (isBot && currentTurn === 'bot' && !winner) {
      const timer = setTimeout(() => {
        makeBotMove();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [currentTurn, winner, isBot, board]);

  const checkWinner = (squares: any[]) => {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const player = squares[r * COLS + c];
        if (!player) continue;

        if (c + 3 < COLS &&
            player === squares[r * COLS + c + 1] &&
            player === squares[r * COLS + c + 2] &&
            player === squares[r * COLS + c + 3]) return player;
            
        if (r + 3 < ROWS &&
            player === squares[(r + 1) * COLS + c] &&
            player === squares[(r + 2) * COLS + c] &&
            player === squares[(r + 3) * COLS + c]) return player;
            
        if (r + 3 < ROWS && c + 3 < COLS &&
            player === squares[(r + 1) * COLS + c + 1] &&
            player === squares[(r + 2) * COLS + c + 2] &&
            player === squares[(r + 3) * COLS + c + 3]) return player;
            
        if (r + 3 < ROWS && c - 3 >= 0 &&
            player === squares[(r + 1) * COLS + c - 1] &&
            player === squares[(r + 2) * COLS + c - 2] &&
            player === squares[(r + 3) * COLS + c - 3]) return player;
      }
    }
    if (!squares.includes(null)) return 'draw';
    return null;
  };

  const getAvailableRow = (col: number, currentBoard: any[]) => {
    for (let r = ROWS - 1; r >= 0; r--) {
      if (!currentBoard[r * COLS + col]) return r;
    }
    return -1;
  };

  const makeBotMove = () => {
    const availableCols = [];
    for (let c = 0; c < COLS; c++) {
      if (getAvailableRow(c, board) !== -1) availableCols.push(c);
    }
    if (availableCols.length === 0) return;
    
    const botSymbol = 'Y';
    const playerSymbol = 'R';

    // 1. Try to win
    for (const col of availableCols) {
      const row = getAvailableRow(col, board);
      const tempBoard = [...board];
      tempBoard[row * COLS + col] = botSymbol;
      if (checkWinner(tempBoard) === botSymbol) {
        applyBotMove(col, row, botSymbol);
        return;
      }
    }

    // 2. Block player win
    for (const col of availableCols) {
      const row = getAvailableRow(col, board);
      const tempBoard = [...board];
      tempBoard[row * COLS + col] = playerSymbol;
      if (checkWinner(tempBoard) === playerSymbol) {
        applyBotMove(col, row, botSymbol);
        return;
      }
    }

    // 3. Prefer center columns
    const centerCols = [3, 2, 4, 1, 5, 0, 6];
    for (const col of centerCols) {
      if (availableCols.includes(col)) {
        const row = getAvailableRow(col, board);
        applyBotMove(col, row, botSymbol);
        return;
      }
    }
  };

  const applyBotMove = (col: number, row: number, symbol: string) => {
    const newBoard = [...board];
    newBoard[row * COLS + col] = symbol;
    const newWinner = checkWinner(newBoard);
    
    setLocalGameState({
      ...localGameState,
      board: newBoard,
      currentTurn: user?.uid,
      winner: newWinner
    });
  };

  const handleColumnClick = async (col: number) => {
    if (winner || !isMyTurn) return;
    
    const row = getAvailableRow(col, board);
    if (row === -1) return;

    const newBoard = [...board];
    newBoard[row * COLS + col] = mySymbol;

    const newWinner = checkWinner(newBoard);
    
    const currentIndex = playerOrder.indexOf(currentTurn);
    const nextIndex = (currentIndex + 1) % playerOrder.length;
    const nextTurn = playerOrder[nextIndex];

    if (isBot) {
      setLocalGameState({
        ...localGameState,
        board: newBoard,
        currentTurn: nextTurn,
        winner: newWinner
      });
      return;
    }

    try {
      await setDoc(doc(db, 'rooms', room.id), {
        gameState: {
          ...room.gameState,
          board: newBoard,
          currentTurn: nextTurn,
          winner: newWinner
        }
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const resetGame = async () => {
    soundService.play('start');
    const newState = {
      ...room.gameState,
      board: Array(ROWS * COLS).fill(null),
      currentTurn: room.hostId,
      winner: null
    };
    if (isBot) {
      setLocalGameState(newState);
      return;
    }

    try {
      await setDoc(doc(db, 'rooms', room.id), {
        gameState: newState
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-4">
      <div className="mb-6 w-full max-w-md">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {playerOrder.map((id: string, idx: number) => (
            <div 
              key={id} 
              className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1
                ${currentTurn === id ? 'border-white bg-white/10 scale-105 shadow-lg' : 'border-transparent opacity-50'}
              `}
            >
              <div className={`w-4 h-4 rounded-full ${getPlayerColor(symbols[idx]).split(' ')[0]}`} />
              <span className="text-[10px] font-black uppercase truncate w-full text-center">{getPlayerName(id)}</span>
              {currentTurn === id && !winner && (
                <div className="w-full h-1 bg-white mt-1 rounded-full animate-pulse" />
              )}
            </div>
          ))}
        </div>

        {winner && (
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-2xl font-black text-center text-indigo-400 mb-2 flex items-center justify-center gap-2"
          >
            {winner === 'draw' ? (
              '¡Empate!'
            ) : (
              <>
                <span>¡Ganador:</span>
                {getPlayerName(playerOrder[symbols.indexOf(winner)])}
                <span>!</span>
              </>
            )}
          </motion.div>
        )}
      </div>

      <div className="bg-blue-600 p-3 rounded-3xl shadow-2xl shadow-blue-900/50 border-4 border-blue-500">
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: COLS }).map((_, col) => (
            <div key={`col-${col}`} className="flex flex-col gap-2" onClick={() => handleColumnClick(col)}>
              {Array.from({ length: ROWS }).map((_, row) => {
                const cell = board[row * COLS + col];
                return (
                  <div
                    key={`cell-${row}-${col}`}
                    className={`w-9 h-9 sm:w-12 sm:h-12 rounded-full cursor-pointer transition-colors relative overflow-hidden
                      ${cell ? getPlayerColor(cell) : 'bg-zinc-900 shadow-inner shadow-black/50 hover:bg-zinc-800'}
                    `}
                  >
                    {cell && (
                      <motion.div
                        initial={{ y: -300 }}
                        animate={{ y: 0 }}
                        transition={{ type: 'spring', bounce: 0.3, duration: 0.5 }}
                        className="absolute inset-0 rounded-full shadow-inner shadow-black/30"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {winner && (
        <motion.button
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          onClick={resetGame}
          className="mt-8 px-8 py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 active:scale-95 transition-all shadow-xl"
        >
          JUGAR DE NUEVO
        </motion.button>
      )}
    </div>
  );
}
