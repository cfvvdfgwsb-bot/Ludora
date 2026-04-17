import { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

export default function TicTacToe({ room, isBot }: { room: any, isBot: boolean }) {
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

  const p1Id = room.hostId;
  const p2Id = playerOrder?.find((id: string) => id !== room.hostId) || 'bot';
  const mySymbol = user?.uid === p1Id ? 'X' : 'O';
  const isMyTurn = currentTurn === user?.uid;

  const getPlayerName = (id: string) => {
    const name = room.players[id]?.name || 'IA';
    return (
      <span className="flex items-center gap-1.5">
        <span>{name}</span>
        {id === user?.uid && <span className="text-rose-500 font-black">(Tú)</span>}
      </span>
    );
  };

  const checkWinner = (squares: any[]) => {
    const lines = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8],
      [0, 3, 6], [1, 4, 7], [2, 5, 8],
      [0, 4, 8], [2, 4, 6]
    ];
    for (let i = 0; i < lines.length; i++) {
      const [a, b, c] = lines[i];
      if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
        return squares[a];
      }
    }
    if (!squares.includes(null)) return 'draw';
    return null;
  };

  useEffect(() => {
    if (isBot && currentTurn === 'bot' && !winner) {
      const timer = setTimeout(() => {
        makeBotMove();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [currentTurn, winner, isBot, board]);

  const makeBotMove = () => {
    const emptyIndices = board.map((v: any, i: number) => v === null ? i : null).filter((v: any) => v !== null);
    if (emptyIndices.length === 0) return;
    
    const botSymbol = mySymbol === 'X' ? 'O' : 'X';
    const playerSymbol = mySymbol;
    
    // 1. Try to win
    for (const index of emptyIndices) {
      const tempBoard = [...board];
      tempBoard[index] = botSymbol;
      if (checkWinner(tempBoard) === botSymbol) {
        applyMove(index, botSymbol);
        return;
      }
    }
    
    // 2. Block player win
    for (const index of emptyIndices) {
      const tempBoard = [...board];
      tempBoard[index] = playerSymbol;
      if (checkWinner(tempBoard) === playerSymbol) {
        applyMove(index, botSymbol);
        return;
      }
    }
    
    // 3. Take center if available
    if (board[4] === null) {
      applyMove(4, botSymbol);
      return;
    }
    
    // 4. Random move
    const randomIndex = emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
    applyMove(randomIndex, botSymbol);
  };

  const applyMove = (index: number, symbol: string) => {
    const newBoard = [...board];
    newBoard[index] = symbol;
    const newWinner = checkWinner(newBoard);
    
    setLocalGameState({
      ...localGameState,
      board: newBoard,
      currentTurn: user?.uid,
      winner: newWinner
    });
  };

  const handleMove = async (index: number) => {
    if (board[index] || winner || !isMyTurn) return;

    const newBoard = [...board];
    newBoard[index] = mySymbol;

    const newWinner = checkWinner(newBoard);
    const nextTurn = isBot ? 'bot' : [p1Id, p2Id].find(id => id !== currentTurn);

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
      board: Array(9).fill(null),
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
    <div className="flex flex-col items-center justify-center h-full p-6">
      <div className="mb-8 w-full max-w-[300px]">
        <div className="grid grid-cols-2 gap-3 mb-6">
          {[p1Id, p2Id].map((id, idx) => (
            <div 
              key={id} 
              className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-1
                ${currentTurn === id ? 'border-white bg-white/10 scale-105 shadow-lg' : 'border-transparent opacity-50'}
              `}
            >
              <span className={`text-2xl font-black ${idx === 0 ? 'text-indigo-400' : 'text-emerald-400'}`}>
                {idx === 0 ? 'X' : 'O'}
              </span>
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
            className="text-2xl font-black text-center text-indigo-400 flex items-center justify-center gap-2"
          >
            {winner === 'draw' ? (
              '¡Empate!'
            ) : (
              <>
                <span>¡Ganador:</span>
                {winner === 'X' ? getPlayerName(p1Id) : getPlayerName(p2Id)}
                <span>!</span>
              </>
            )}
          </motion.div>
        )}
      </div>

      <div className="grid grid-cols-3 grid-rows-3 gap-3 w-full max-w-[300px] aspect-square">
        {board.map((cell: string | null, index: number) => (
          <button
            key={index}
            onClick={() => handleMove(index)}
            disabled={!!cell || !!winner || (!isMyTurn && !isBot)}
            className={`relative bg-zinc-800/50 border border-zinc-700 rounded-3xl flex items-center justify-center text-5xl font-black transition-all shadow-inner overflow-hidden
              ${!cell && isMyTurn && !winner ? 'hover:bg-zinc-700 active:scale-95 cursor-pointer hover:border-white/20' : 'cursor-default'}
              ${cell === 'X' ? 'text-indigo-400' : 'text-emerald-400'}
            `}
          >
            <div className="absolute inset-0 flex items-center justify-center">
              {cell && (
                <motion.div
                  initial={{ scale: 0, rotate: -45 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                >
                  {cell}
                </motion.div>
              )}
            </div>
          </button>
        ))}
      </div>

      {winner && (
        <motion.button
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          onClick={resetGame}
          className="mt-12 px-8 py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 active:scale-95 transition-all shadow-xl"
        >
          JUGAR DE NUEVO
        </motion.button>
      )}
    </div>
  );
}
