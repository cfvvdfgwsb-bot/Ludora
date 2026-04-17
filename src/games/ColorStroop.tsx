import { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

const COLORS = [
  { name: 'ROJO', value: '#ef4444', class: 'text-red-500', bg: 'bg-red-500' },
  { name: 'AZUL', value: '#3b82f6', class: 'text-blue-500', bg: 'bg-blue-500' },
  { name: 'VERDE', value: '#10b981', class: 'text-emerald-500', bg: 'bg-emerald-500' },
  { name: 'AMARILLO', value: '#eab308', class: 'text-yellow-500', bg: 'bg-yellow-500' },
  { name: 'ROSA', value: '#ec4899', class: 'text-pink-500', bg: 'bg-pink-500' },
  { name: 'NARANJA', value: '#f97316', class: 'text-orange-500', bg: 'bg-orange-500' }
];

const WINNING_SCORE = 30;

export default function ColorStroop({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const [localGameState, setLocalGameState] = useState(room.gameState);

  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const gameState = isBot ? localGameState : room.gameState;
  const { currentChallenge = null, scores = {}, winner = null } = gameState;
  const playerIds = Object.keys(room.players);

  const generateChallenge = () => {
    const wordIdx = Math.floor(Math.random() * COLORS.length);
    const colorIdx = Math.floor(Math.random() * COLORS.length);
    return {
      word: COLORS[wordIdx].name,
      color: COLORS[colorIdx].value,
      answer: COLORS[colorIdx].name,
      id: Date.now()
    };
  };

  useEffect(() => {
    if ((isBot || room.hostId === user?.uid) && !currentChallenge && !winner) {
      const initialScores: Record<string, number> = {};
      playerIds.forEach(id => initialScores[id] = 0);
      
      const initialState = {
        currentChallenge: generateChallenge(),
        scores: initialScores,
        winner: null
      };

      if (isBot) setLocalGameState(initialState);
      else setDoc(doc(db, 'rooms', room.id), { gameState: initialState }, { merge: true });
    }
  }, [currentChallenge, winner]);

  // Bot logic
  useEffect(() => {
    if (isBot && currentChallenge && !winner) {
      const delay = 1500 + Math.random() * 2000;
      const timer = setTimeout(() => {
        handleAnswer('bot', currentChallenge.answer);
      }, delay);
      return () => clearTimeout(timer);
    }
  }, [currentChallenge, winner, isBot]);

  const handleAnswer = async (playerId: string, answer: string) => {
    if (winner || !currentChallenge) return;
    
    if (answer !== currentChallenge.answer) {
      if (playerId === user?.uid) soundService.play('click'); // Penalty sound?
      return;
    }

    soundService.play('win');
    const newScores = { ...scores };
    newScores[playerId] = (newScores[playerId] || 0) + 5;

    let newWinner = null;
    if (newScores[playerId] >= WINNING_SCORE) {
      newWinner = playerId;
      confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
    }

    const nextState = {
      scores: newScores,
      currentChallenge: newWinner ? null : generateChallenge(),
      winner: newWinner
    };

    if (isBot) setLocalGameState(nextState);
    else {
      try {
        await setDoc(doc(db, 'rooms', room.id), { gameState: nextState }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
      }
    }
  };

  const resetGame = async () => {
    soundService.play('start');
    const initialScores: Record<string, number> = {};
    playerIds.forEach(id => initialScores[id] = 0);
    const nextState = {
      currentChallenge: generateChallenge(),
      scores: initialScores,
      winner: null
    };
    if (isBot) setLocalGameState(nextState);
    else await setDoc(doc(db, 'rooms', room.id), { gameState: nextState }, { merge: true });
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-6">
      <div className="w-full max-w-md mb-8">
        <div className="grid grid-cols-3 gap-3 mb-8">
          {playerIds.map(id => (
            <div key={id} className="bg-zinc-900/50 p-3 rounded-2xl border border-white/5 flex flex-col items-center">
              <span className="text-[10px] font-black text-zinc-500 uppercase truncate w-full text-center">
                {room.players[id].name} {id === user?.uid && '(Tú)'}
              </span>
              <span className="text-xl font-black text-white">{scores[id] || 0}</span>
            </div>
          ))}
        </div>

        {winner ? (
          <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="text-center">
            <h2 className="text-4xl font-black text-indigo-400 mb-2">¡VICTORIA!</h2>
            <p className="text-zinc-400 mb-8">{room.players[winner]?.name} es el más rápido</p>
            <button onClick={resetGame} className="px-8 py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 transition-all">
              JUGAR DE NUEVO
            </button>
          </motion.div>
        ) : (
          <AnimatePresence mode="wait">
            {currentChallenge && (
              <motion.div
                key={currentChallenge.id}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 1.5, opacity: 0 }}
                className="bg-zinc-900 p-12 rounded-[3rem] border border-white/10 shadow-2xl text-center mb-12"
              >
                <div className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.3em] mb-4">¿De qué color es la palabra?</div>
                <div className="text-6xl font-black font-display" style={{ color: currentChallenge.color }}>
                  {currentChallenge.word}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {!winner && (
        <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
          {COLORS.map(color => (
            <button
              key={color.name}
              onClick={() => handleAnswer(user?.uid || '', color.name)}
              className="py-4 bg-white/[0.03] border border-white/10 rounded-2xl font-black text-sm tracking-widest hover:bg-white/[0.08] active:scale-95 transition-all font-display"
            >
              {color.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
