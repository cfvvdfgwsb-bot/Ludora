import React, { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

const WINNING_SCORE = 50;

export default function MathDash({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const [localGameState, setLocalGameState] = useState(room.gameState);
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const gameState = isBot ? localGameState : room.gameState;
  const { currentProblem = null, scores = {}, winner = null } = gameState;
  const playerIds = Object.keys(room.players);

  const generateProblem = () => {
    const ops = ['+', '-', '*'];
    const op = ops[Math.floor(Math.random() * ops.length)];
    let a, b, result;

    if (op === '+') {
      a = Math.floor(Math.random() * 50) + 1;
      b = Math.floor(Math.random() * 50) + 1;
      result = a + b;
    } else if (op === '-') {
      a = Math.floor(Math.random() * 50) + 20;
      b = Math.floor(Math.random() * a);
      result = a - b;
    } else {
      a = Math.floor(Math.random() * 12) + 1;
      b = Math.floor(Math.random() * 12) + 1;
      result = a * b;
    }

    return { question: `${a} ${op} ${b}`, answer: result, id: Date.now() };
  };

  useEffect(() => {
    if ((isBot || room.hostId === user?.uid) && !currentProblem && !winner) {
      const initialScores: Record<string, number> = {};
      playerIds.forEach(id => initialScores[id] = 0);
      
      const initialState = {
        currentProblem: generateProblem(),
        scores: initialScores,
        winner: null
      };

      if (isBot) {
        setLocalGameState(initialState);
      } else {
        setDoc(doc(db, 'rooms', room.id), { gameState: initialState }, { merge: true });
      }
    }
  }, [currentProblem, winner]);

  // Bot logic
  useEffect(() => {
    if (isBot && currentProblem && !winner) {
      const delay = 2000 + Math.random() * 3000;
      const timer = setTimeout(() => {
        handleAnswer('bot', currentProblem.answer);
      }, delay);
      return () => clearTimeout(timer);
    }
  }, [currentProblem, winner, isBot]);

  const handleAnswer = async (playerId: string, answer: number) => {
    if (winner || !currentProblem) return;
    if (answer !== currentProblem.answer) return;

    soundService.play('win');
    const newScores = { ...scores };
    newScores[playerId] = (newScores[playerId] || 0) + 10;

    let newWinner = null;
    if (newScores[playerId] >= WINNING_SCORE) {
      newWinner = playerId;
      confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
    }

    const nextState = {
      scores: newScores,
      currentProblem: newWinner ? null : generateProblem(),
      winner: newWinner
    };

    if (playerId === user?.uid) setInputValue('');

    if (isBot) {
      setLocalGameState(nextState);
    } else {
      try {
        await setDoc(doc(db, 'rooms', room.id), { gameState: nextState }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !currentProblem) return;
    handleAnswer(user.uid, parseInt(inputValue));
  };

  const resetGame = async () => {
    soundService.play('start');
    const initialScores: Record<string, number> = {};
    playerIds.forEach(id => initialScores[id] = 0);
    const nextState = {
      currentProblem: generateProblem(),
      scores: initialScores,
      winner: null
    };
    if (isBot) setLocalGameState(nextState);
    else await setDoc(doc(db, 'rooms', room.id), { gameState: nextState }, { merge: true });
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-6">
      <div className="w-full max-w-md mb-8">
        <div className="grid grid-cols-3 gap-3 mb-6">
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
            <p className="text-zinc-400 mb-8">{room.players[winner]?.name} ha llegado a {WINNING_SCORE}</p>
            <button onClick={resetGame} className="px-8 py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 transition-all">
              JUGAR DE NUEVO
            </button>
          </motion.div>
        ) : (
          <AnimatePresence mode="wait">
            {currentProblem && (
              <motion.div
                key={currentProblem.id}
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -20, opacity: 0 }}
                className="bg-zinc-900 p-10 rounded-[3rem] border border-white/10 shadow-2xl text-center"
              >
                <div className="text-[10px] font-black text-indigo-500 uppercase tracking-[0.3em] mb-4">Resuelve</div>
                <div className="text-7xl font-black text-white font-display">{currentProblem.question}</div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {!winner && (
        <form onSubmit={handleSubmit} className="w-full max-w-xs">
          <input
            autoFocus
            type="number"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="?"
            className="w-full bg-white/[0.03] border-2 border-white/10 rounded-3xl px-6 py-6 text-center text-4xl font-black focus:outline-none focus:border-indigo-500 focus:bg-white/[0.05] transition-all font-display"
          />
        </form>
      )}
    </div>
  );
}
