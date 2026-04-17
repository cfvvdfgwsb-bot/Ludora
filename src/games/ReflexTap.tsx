import { useState, useEffect } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

const WINNING_SCORE = 10;

export default function ReflexTap({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const [localGameState, setLocalGameState] = useState(room.gameState);
  
  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const gameState = isBot ? localGameState : room.gameState;
  const { scores = {}, target = null, winner = null } = gameState;

  useEffect(() => {
    if (winner) {
      soundService.play('win');
      confetti({
        particleCount: 150,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#6366f1', '#a855f7', '#ec4899']
      });
    }
  }, [winner]);
  
  const playerIds = Object.keys(room.players);
  
  // Initialize scores if not present
  useEffect(() => {
    if (isBot && Object.keys(scores).length === 0) {
      const initialScores: Record<string, number> = {};
      playerIds.forEach(id => initialScores[id] = 0);
      setLocalGameState({
        ...gameState,
        scores: initialScores,
        target: generateTarget()
      });
    } else if (!isBot && Object.keys(scores).length === 0 && room.hostId === user?.uid) {
      const initialScores: Record<string, number> = {};
      playerIds.forEach(id => initialScores[id] = 0);
      setDoc(doc(db, 'rooms', room.id), {
        gameState: {
          scores: initialScores,
          target: generateTarget(),
          winner: null
        }
      }, { merge: true });
    }
  }, []);

  // Bot logic
  useEffect(() => {
    if (isBot && target?.active && !winner) {
      // Bot reaction time (Easy: 600ms, Medium: 400ms, Hard: 250ms)
      // For now, just a simple random delay
      const delay = 400 + Math.random() * 400;
      const timer = setTimeout(() => {
        if (target.active) {
          handleTap('bot');
        }
      }, delay);
      return () => clearTimeout(timer);
    }
  }, [target, winner, isBot]);

  const generateTarget = () => {
    return {
      x: 10 + Math.random() * 80, // 10% to 90%
      y: 20 + Math.random() * 60, // 20% to 80%
      active: true,
      id: Date.now()
    };
  };

  const handleTap = async (playerId: string = user?.uid || '') => {
    if (winner || !target?.active) return;

    if (playerId === user?.uid) soundService.play('tap');

    const newScores = { ...scores };
    newScores[playerId] = (newScores[playerId] || 0) + 1;

    let newWinner = null;
    if (newScores[playerId] >= WINNING_SCORE) {
      newWinner = playerId;
    }

    const nextState = {
      scores: newScores,
      target: newWinner ? null : generateTarget(),
      winner: newWinner
    };

    if (isBot) {
      setLocalGameState(nextState);
      return;
    }

    try {
      await setDoc(doc(db, 'rooms', room.id), {
        gameState: nextState
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  const resetGame = async () => {
    soundService.play('start');
    const initialScores: Record<string, number> = {};
    playerIds.forEach(id => initialScores[id] = 0);
    
    const nextState = {
      scores: initialScores,
      target: generateTarget(),
      winner: null
    };

    if (isBot) {
      setLocalGameState(nextState);
      return;
    }

    try {
      await setDoc(doc(db, 'rooms', room.id), {
        gameState: nextState
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
    }
  };

  return (
    <div className="flex flex-col h-full relative overflow-hidden">
      <div className="p-4 bg-zinc-900 border-b border-zinc-800 z-10">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {playerIds.map((id, idx) => (
            <div 
              key={id} 
              className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1
                ${!winner ? 'border-indigo-500 bg-indigo-500/10 scale-105 shadow-lg' : 'border-transparent opacity-50'}
              `}
            >
              <div className={`w-3 h-3 rounded-full bg-rose-500`} />
              <span className="text-[8px] font-black uppercase truncate w-full flex items-center justify-center gap-1">
                <span>{room.players[id].name}</span>
                {id === user?.uid && <span className="text-rose-500">(Tú)</span>}
              </span>
              <span className="text-[10px] font-black text-white">{scores[id] || 0}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 relative" onClick={() => {
        // Penalty for missing? Optional.
      }}>
        {winner ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/80 backdrop-blur-sm z-20">
            <motion.div 
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-4xl font-extrabold text-white mb-2"
            >
              {winner === user?.uid ? '¡HAS GANADO!' : `${room.players[winner]?.name} GANA`}
            </motion.div>
            <p className="text-zinc-400 mb-8">Primero en llegar a {WINNING_SCORE}</p>
            
            {(room.hostId === user?.uid || isBot) && (
              <button
                onClick={resetGame}
                className="px-8 py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-500 active:scale-95 transition-all"
              >
                Jugar de nuevo
              </button>
            )}
          </div>
        ) : (
          target?.active && (
            <motion.button
              key={target.id}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              whileTap={{ scale: 0.9 }}
              onClick={(e) => {
                e.stopPropagation();
                handleTap();
              }}
              className="absolute w-20 h-20 bg-rose-500 rounded-full shadow-[0_0_30px_rgba(244,63,94,0.6)] border-4 border-white/20 flex items-center justify-center"
              style={{ left: `calc(${target.x}% - 40px)`, top: `calc(${target.y}% - 40px)` }}
            >
              <div className="w-10 h-10 bg-rose-400 rounded-full" />
            </motion.button>
          )
        )}
      </div>
    </div>
  );
}
