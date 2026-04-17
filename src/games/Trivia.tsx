import React, { useState, useEffect, useRef } from 'react';
import { doc, onSnapshot, updateDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { Trophy, Timer, CheckCircle2, XCircle, HelpCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

import { QUESTIONS } from '../data/triviaQuestions';

const CATEGORIES = ["Todas", "Historia", "Geografía", "Ciencia", "Cine", "Filosofía", "Cultura"];

export default function Trivia({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(15);
  const [showResult, setShowResult] = useState(false);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [winner, setWinner] = useState<string | null>(null);

  useEffect(() => {
    if (winner) {
      soundService.play('win');
      confetti({
        particleCount: 200,
        spread: 100,
        origin: { y: 0.6 },
        colors: ['#6366f1', '#a855f7', '#ec4899']
      });
    }
  }, [winner]);

  const [gameQuestions, setGameQuestions] = useState<any[]>([]);
  const [usedQuestions, setUsedQuestions] = useState<number[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const isHost = room.hostId === user?.uid;
  const players = Object.entries(room.players).map(([id, p]: [string, any]) => ({ id, ...p }));

  const shuffleArray = (array: any[]) => {
    const newArray = [...array];
    for (let i = newArray.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
    }
    return newArray;
  };

  useEffect(() => {
    if (isBot) {
      const botScores: Record<string, number> = {};
      players.forEach(p => botScores[p.id] = 0);
      setScores(botScores);
      return;
    }

    const unsubscribe = onSnapshot(doc(db, 'rooms', room.id), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const state = data.gameState;
        if (state) {
          // Reset local selection if question index changed
          if (state.currentQuestionIndex !== currentQuestionIndex) {
            setSelectedOption(null);
          }
          
          setCurrentQuestionIndex(state.currentQuestionIndex || 0);
          setAnswers(state.answers || {});
          setScores(state.scores || {});
          setShowResult(state.showResult || false);
          setTimeLeft(state.timeLeft !== undefined ? state.timeLeft : 15);
          setWinner(state.winner || null);
          setSelectedCategory(state.selectedCategory || null);
          setUsedQuestions(state.usedQuestions || []);
          
          if (state.gameQuestions) {
            setGameQuestions(state.gameQuestions);
          }
        }
      }
    });

    return () => {
      unsubscribe();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [room.id, isBot, currentQuestionIndex]);

  const selectCategory = async (category: string) => {
    if (!isHost && !isBot) return;

    let pool = category === "Todas" 
      ? QUESTIONS 
      : QUESTIONS.filter(q => q.category === category);
    
    // Filter out used questions if possible
    let filtered = pool.filter(q => !usedQuestions.includes(q.id));
    
    // If we ran out of new questions, reset for this category
    if (filtered.length < 5) {
      filtered = pool;
    }

    const shuffled = shuffleArray(filtered).slice(0, 10);
    const newUsedIds = [...usedQuestions, ...shuffled.map(q => q.id)];

    if (isBot) {
      setGameQuestions(shuffled);
      setUsedQuestions(newUsedIds);
      setSelectedCategory(category);
      startTimer();
    } else {
      await updateDoc(doc(db, 'rooms', room.id), {
        'gameState.gameQuestions': shuffled,
        'gameState.usedQuestions': newUsedIds,
        'gameState.selectedCategory': category,
        'gameState.currentQuestionIndex': 0,
        'gameState.timeLeft': 15,
        'gameState.showResult': false
      });
    }
  };

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (isHost || isBot) handleTimeUp();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    if (!showResult && !winner) {
      startTimer();
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentQuestionIndex, showResult, winner]);

  const handleTimeUp = async () => {
    if (isBot) {
      // Bot answers randomly
      const botAnswer = Math.floor(Math.random() * 4);
      const newAnswers = { ...answers, 'bot': botAnswer };
      const newScores = { ...scores };
      if (botAnswer === gameQuestions[currentQuestionIndex].answer) {
        newScores['bot'] = (newScores['bot'] || 0) + 10;
      }
      setAnswers(newAnswers);
      setScores(newScores);
      setShowResult(true);
      setTimeout(() => nextQuestion(newScores), 3000);
      return;
    }

    if (isHost) {
      await updateDoc(doc(db, 'rooms', room.id), {
        'gameState.showResult': true
      });
      setTimeout(() => nextQuestion(scores), 3000);
    }
  };

  const nextQuestion = async (currentScores: Record<string, number>) => {
    const nextIndex = currentQuestionIndex + 1;
    if (nextIndex >= gameQuestions.length) {
      const winnerId = Object.entries(currentScores).reduce((a, b) => (a[1] > b[1] ? a : b))[0];
      if (isBot) {
        setWinner(winnerId);
      } else {
        await updateDoc(doc(db, 'rooms', room.id), {
          'gameState.winner': winnerId,
          'gameState.showResult': false
        });
      }
    } else {
      if (isBot) {
        setCurrentQuestionIndex(nextIndex);
        setShowResult(false);
        setTimeLeft(15);
        setSelectedOption(null);
        setAnswers({});
      } else {
        await updateDoc(doc(db, 'rooms', room.id), {
          'gameState.currentQuestionIndex': nextIndex,
          'gameState.showResult': false,
          'gameState.timeLeft': 15,
          'gameState.answers': {}
        });
        setSelectedOption(null);
      }
    }
  };

  const handleAnswer = async (optionIndex: number) => {
    if (selectedOption !== null || showResult || winner || !user) return;
    soundService.play('click');
    setSelectedOption(optionIndex);

    if (isBot) {
      const newAnswers = { ...answers, [user.uid]: optionIndex };
      const newScores = { ...scores };
      if (optionIndex === gameQuestions[currentQuestionIndex].answer) {
        newScores[user.uid] = (newScores[user.uid] || 0) + 10;
      }
      setAnswers(newAnswers);
      setScores(newScores);
      
      // Check if all answered
      if (Object.keys(newAnswers).length === players.length) {
        setShowResult(true);
        setTimeout(() => nextQuestion(newScores), 3000);
      }
      return;
    }

    const newAnswers = { ...answers, [user.uid]: optionIndex };
    const newScores = { ...scores };
    if (optionIndex === gameQuestions[currentQuestionIndex].answer) {
      newScores[user.uid] = (newScores[user.uid] || 0) + 10;
    }

    const updateData: any = {
      'gameState.answers': newAnswers,
      'gameState.scores': newScores
    };

    // If everyone has answered, show result early
    if (Object.keys(newAnswers).length === players.length) {
      updateData['gameState.showResult'] = true;
      setTimeout(() => nextQuestion(newScores), 3000);
    }

    await updateDoc(doc(db, 'rooms', room.id), updateData);
  };

  const resetGame = async () => {
    soundService.play('start');
    const newState = {
      currentQuestionIndex: 0,
      answers: {},
      scores: players.reduce((acc, p) => ({ ...acc, [p.id]: 0 }), {}),
      showResult: false,
      timeLeft: 15,
      winner: null,
      selectedCategory: null,
      gameQuestions: [],
      usedQuestions: usedQuestions // Keep used questions across sessions
    };
    if (isBot) {
      setCurrentQuestionIndex(0);
      setAnswers({});
      setScores(newState.scores);
      setShowResult(false);
      setTimeLeft(15);
      setWinner(null);
      setSelectedOption(null);
      setSelectedCategory(null);
      setGameQuestions([]);
    } else {
      await updateDoc(doc(db, 'rooms', room.id), { gameState: newState });
    }
  };

  const currentQuestion = gameQuestions[currentQuestionIndex];

  if (!selectedCategory) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center">
        <div className="bg-zinc-900 p-8 rounded-3xl border border-zinc-800 shadow-2xl w-full max-w-md">
          <HelpCircle className="w-16 h-16 text-indigo-400 mx-auto mb-4" />
          <h2 className="text-2xl font-black mb-2">Elige una Temática</h2>
          <p className="text-zinc-500 mb-6">
            {isHost ? "Selecciona la categoría para esta partida" : "Esperando a que el host elija..."}
          </p>
          
          <div className="grid grid-cols-2 gap-3">
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                onClick={() => selectCategory(cat)}
                disabled={!isHost && !isBot}
                className="p-4 bg-white/5 border border-white/10 rounded-2xl font-bold hover:bg-white/10 hover:border-indigo-500/50 transition-all disabled:opacity-50"
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (winner) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="bg-zinc-900 p-8 rounded-3xl border border-zinc-800 shadow-2xl"
        >
          <Trophy className="w-20 h-20 text-yellow-400 mx-auto mb-4" />
          <h2 className="text-3xl font-black mb-2">
            {winner === user?.uid ? '¡HAS GANADO!' : '¡Tenemos un Ganador!'}
          </h2>
          <p className="text-xl text-indigo-400 font-bold mb-6">
            {winner === user?.uid ? '¡Enhorabuena!' : room.players[winner]?.name} con {scores[winner] || 0} puntos
          </p>
          
          <div className="space-y-2 mb-8">
            {players.sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0)).map((p, i) => (
              <div key={p.id} className="flex items-center justify-between bg-white/5 p-3 rounded-xl">
                <span className="font-bold text-zinc-400">#{i + 1} {p.name}</span>
                <span className="font-black text-white">{scores[p.id] || 0} pts</span>
              </div>
            ))}
          </div>

          {isHost && (
            <button
              onClick={resetGame}
              className="w-full py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 transition-all active:scale-95"
            >
              JUGAR DE NUEVO
            </button>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full p-4 overflow-y-auto hide-scrollbar">
      <div className="flex justify-between items-center mb-6 bg-zinc-900 p-4 rounded-2xl border border-zinc-800">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-500/20 p-2 rounded-lg">
            <HelpCircle className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-black">Pregunta</div>
            <div className="font-black text-white">{currentQuestionIndex + 1} / {gameQuestions.length}</div>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${timeLeft < 5 ? 'bg-red-500/20 animate-pulse' : 'bg-zinc-800'}`}>
            <Timer className={`w-5 h-5 ${timeLeft < 5 ? 'text-red-400' : 'text-zinc-400'}`} />
          </div>
          <div className="text-right">
            <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-black">Tiempo</div>
            <div className={`font-black ${timeLeft < 5 ? 'text-red-400' : 'text-white'}`}>{timeLeft}s</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-6">
        {players.map(p => {
          const hasAnswered = answers[p.id] !== undefined;
          return (
            <div 
              key={p.id} 
              className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center gap-1
                ${!hasAnswered && !showResult ? 'border-indigo-500 bg-indigo-500/10 scale-105 shadow-lg' : 'border-transparent opacity-50'}
              `}
            >
              <div className={`w-3 h-3 rounded-full ${hasAnswered ? 'bg-green-500' : 'bg-zinc-600 animate-pulse'}`} />
              <span className="text-[8px] font-black uppercase truncate w-full flex items-center justify-center gap-1">
                <span>{p.name}</span>
                {p.id === user?.uid && <span className="text-rose-500">(Tú)</span>}
              </span>
              <span className="text-[10px] font-black text-white">{scores[p.id] || 0}</span>
            </div>
          );
        })}
      </div>

      <div className="mb-8">
        <span className="inline-block px-3 py-1 bg-indigo-500/10 text-indigo-400 text-[10px] font-black uppercase tracking-widest rounded-full mb-3 border border-indigo-500/20">
          {currentQuestion.category}
        </span>
        <h2 className="text-2xl font-black text-white leading-tight">
          {currentQuestion.question}
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-3 mb-8">
        {currentQuestion.options.map((option, index) => {
          const isCorrect = index === currentQuestion.answer;
          const isSelected = selectedOption === index;
          const showAsCorrect = showResult && isCorrect;
          const showAsWrong = showResult && isSelected && !isCorrect;

          return (
            <button
              key={index}
              onClick={() => handleAnswer(index)}
              disabled={selectedOption !== null || showResult}
              className={`relative p-5 rounded-2xl text-left font-bold transition-all active:scale-[0.98] border-2 flex items-center justify-between group
                ${showAsCorrect ? 'bg-green-500/20 border-green-500 text-green-400' : 
                  showAsWrong ? 'bg-red-500/20 border-red-500 text-red-400' :
                  isSelected ? 'bg-indigo-500/20 border-indigo-500 text-indigo-400' :
                  'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10 hover:border-white/20'}
              `}
            >
              <span>{option}</span>
              {showAsCorrect && <CheckCircle2 className="w-6 h-6" />}
              {showAsWrong && <XCircle className="w-6 h-6" />}
            </button>
          );
        })}
      </div>

      <div className="mt-auto">
        <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-black mb-3">Puntuaciones</div>
        <div className="grid grid-cols-2 gap-2">
          {players.map(p => (
            <div key={p.id} className="flex items-center justify-between bg-zinc-900/50 p-3 rounded-xl border border-white/5">
              <span className="text-xs font-bold text-zinc-400 truncate mr-2">{p.name}</span>
              <span className="text-xs font-black text-white">{scores[p.id] || 0}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
