import { useState, useEffect } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

const WINNING_PROGRESS = 100;
const TAP_AMOUNT = 5; // Progress per tap

export default function ArcadeRace({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const [localGameState, setLocalGameState] = useState(room.gameState);
  
  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const gameState = isBot ? localGameState : room.gameState;
  const { progress = {}, winner = null } = gameState;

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
  
  useEffect(() => {
    if (isBot && Object.keys(progress).length === 0) {
      const initialProgress: Record<string, number> = {};
      playerIds.forEach(id => initialProgress[id] = 0);
      setLocalGameState({
        ...gameState,
        progress: initialProgress,
        winner: null
      });
    } else if (!isBot && Object.keys(progress).length === 0 && room.hostId === user?.uid) {
      const initialProgress: Record<string, number> = {};
      playerIds.forEach(id => initialProgress[id] = 0);
      setDoc(doc(db, 'rooms', room.id), {
        gameState: {
          progress: initialProgress,
          winner: null
        }
      }, { merge: true });
    }
  }, []);

  // Bot logic
  useEffect(() => {
    if (isBot && !winner) {
      const interval = setInterval(() => {
        handleTap('bot', 2 + Math.random() * 4); // Bot taps randomly
      }, 300);
      return () => clearInterval(interval);
    }
  }, [winner, isBot, progress]);

  const handleTap = async (playerId: string = user?.uid || '', amount: number = TAP_AMOUNT) => {
    if (winner) return;

    if (playerId === user?.uid) soundService.play('tap');

    const currentProgress = progress[playerId] || 0;
    if (currentProgress >= WINNING_PROGRESS) return;

    const newProgressValue = Math.min(currentProgress + amount, WINNING_PROGRESS);
    const newProgress = { ...progress, [playerId]: newProgressValue };

    let newWinner = winner;
    if (newProgressValue >= WINNING_PROGRESS && !winner) {
      newWinner = playerId;
    }

    const nextState = {
      progress: newProgress,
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
    const initialProgress: Record<string, number> = {};
    playerIds.forEach(id => initialProgress[id] = 0);
    
    const nextState = {
      progress: initialProgress,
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

  const colors = ['bg-rose-500', 'bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-purple-500', 'bg-cyan-500'];

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 bg-zinc-900 border-b border-zinc-800">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {playerIds.map((id, idx) => (
            <div 
              key={id} 
              className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1
                ${!winner ? 'border-indigo-500 bg-indigo-500/10 scale-105 shadow-lg' : 'border-transparent opacity-50'}
              `}
            >
              <div className={`w-3 h-3 rounded-full ${colors[idx % colors.length]}`} />
              <span className="text-[8px] font-black uppercase truncate w-full flex items-center justify-center gap-1">
                <span>{room.players[id].name}</span>
                {id === user?.uid && <span className="text-rose-500">(Tú)</span>}
              </span>
              <span className="text-[10px] font-black text-white">{Math.round(progress[id] || 0)}%</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 p-4 flex flex-col justify-center gap-4 relative">
        {/* Finish Line */}
        <div className="absolute right-4 top-0 bottom-0 w-2 bg-white/20 border-l border-dashed border-white/50 z-0"></div>
        
        {playerIds.map((id, index) => {
          const p = progress[id] || 0;
          const color = colors[index % colors.length];
          const isMe = id === user?.uid;
          
          return (
            <div key={id} className="relative h-16 bg-zinc-800/50 rounded-xl border border-zinc-700/50 overflow-hidden flex items-center px-2">
              <div className="absolute left-0 top-0 bottom-0 w-12 bg-zinc-900/80 z-10 flex items-center justify-center border-r border-zinc-700">
                <span className="text-xs font-bold truncate px-1 text-center">
                  {id === user?.uid ? <span className="text-rose-500 font-black">TÚ</span> : room.players[id].name.substring(0, 3)}
                </span>
              </div>
              
              <div className="flex-1 ml-12 relative h-full flex items-center">
                <motion.div 
                  className={`absolute h-8 rounded-full ${color} shadow-lg flex items-center justify-end px-2`}
                  initial={{ width: '0%' }}
                  animate={{ width: `${p}%` }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.2 }}
                  style={{ minWidth: '2rem' }}
                >
                  <div className="w-4 h-4 bg-white/30 rounded-full"></div>
                </motion.div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-6 bg-zinc-900 border-t border-zinc-800">
        {winner ? (
          <div className="text-center">
            <h3 className="text-2xl font-bold text-white mb-4">
              {winner === user?.uid ? '¡HAS GANADO!' : `${room.players[winner]?.name} GANA`}
            </h3>
            {(room.hostId === user?.uid || isBot) && (
              <button
                onClick={resetGame}
                className="w-full py-4 bg-white text-zinc-950 font-bold rounded-2xl hover:bg-zinc-200 active:scale-95 transition-all"
              >
                Jugar de nuevo
              </button>
            )}
          </div>
        ) : (
          <button
            onClick={() => handleTap()}
            className="w-full h-32 bg-indigo-600 rounded-3xl border-b-8 border-indigo-800 active:border-b-0 active:translate-y-2 transition-all flex items-center justify-center shadow-[0_0_40px_rgba(79,70,229,0.3)]"
          >
            <span className="text-4xl font-black text-white tracking-widest uppercase">¡CORRER!</span>
          </button>
        )}
      </div>
    </div>
  );
}
