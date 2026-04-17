import { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import { soundService } from '../services/soundService';
import confetti from 'canvas-confetti';

const SYMBOLS = ['🎮', '🎲', '🎯', '🎨', '🧩', '🎸', '🚀', '💎'];
const GRID_SIZE = 16; // 4x4

export default function MemoryMatch({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const [localGameState, setLocalGameState] = useState(room.gameState);
  const botMemory = useRef<Record<number, string>>({});

  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const gameState = isBot ? localGameState : room.gameState;
  const { cards = [], currentTurn = room.hostId, selectedIndices = [], scores = {}, winner = null } = gameState;

  const isMyTurn = currentTurn === user?.uid;
  const playerIds = Object.keys(room.players);

  // Initialize game
  useEffect(() => {
    if ((isBot || room.hostId === user?.uid) && cards.length === 0) {
      const deck = [...SYMBOLS, ...SYMBOLS]
        .sort(() => Math.random() - 0.5)
        .map((value, id) => ({ id, value, flipped: false, matched: false }));
      
      const initialScores: Record<string, number> = {};
      playerIds.forEach(id => initialScores[id] = 0);

      const initialState = {
        cards: deck,
        currentTurn: room.hostId,
        selectedIndices: [],
        scores: initialScores,
        winner: null
      };

      if (isBot) {
        setLocalGameState(initialState);
      } else {
        setDoc(doc(db, 'rooms', room.id), { gameState: initialState }, { merge: true });
      }
    }
  }, []);

  // Bot Logic
  useEffect(() => {
    if (isBot && currentTurn === 'bot' && !winner && selectedIndices.length < 2) {
      const timer = setTimeout(() => {
        makeBotMove();
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [currentTurn, selectedIndices, winner, isBot]);

  const makeBotMove = () => {
    const availableIndices = cards.map((c: any, i: number) => !c.matched && !selectedIndices.includes(i) ? i : -1).filter((i: number) => i !== -1);
    if (availableIndices.length === 0) return;

    let firstIndex: number;
    let secondIndex: number;

    // Try to find a pair in memory
    const memoryEntries = Object.entries(botMemory.current);
    let foundPair = null;
    for (let i = 0; i < memoryEntries.length; i++) {
      for (let j = i + 1; j < memoryEntries.length; j++) {
        if (memoryEntries[i][1] === memoryEntries[j][1]) {
          const idx1 = parseInt(memoryEntries[i][0]);
          const idx2 = parseInt(memoryEntries[j][0]);
          if (!cards[idx1].matched && !cards[idx2].matched) {
            foundPair = [idx1, idx2];
            break;
          }
        }
      }
      if (foundPair) break;
    }

    if (foundPair && selectedIndices.length === 0) {
      handleCardClick(foundPair[0]);
      setTimeout(() => handleCardClick(foundPair[1]), 800);
    } else if (selectedIndices.length === 1) {
      // Look for match for the first selected card
      const firstVal = cards[selectedIndices[0]].value;
      const matchInMem = Object.entries(botMemory.current).find(([idx, val]) => val === firstVal && parseInt(idx) !== selectedIndices[0] && !cards[parseInt(idx)].matched);
      
      if (matchInMem) {
        handleCardClick(parseInt(matchInMem[0]));
      } else {
        const randomIdx = availableIndices[Math.floor(Math.random() * availableIndices.length)];
        handleCardClick(randomIdx);
      }
    } else {
      const randomIdx = availableIndices[Math.floor(Math.random() * availableIndices.length)];
      handleCardClick(randomIdx);
    }
  };

  const handleCardClick = async (index: number) => {
    if (winner || cards[index].matched || selectedIndices.includes(index) || selectedIndices.length >= 2) return;
    if (!isMyTurn && !isBot) return;

    soundService.play('click');
    
    // Add to bot memory
    if (isBot) {
      botMemory.current[index] = cards[index].value;
    }

    const newSelected = [...selectedIndices, index];
    const newCards = [...cards];
    newCards[index] = { ...newCards[index], flipped: true };

    let nextState: any = {
      ...gameState,
      cards: newCards,
      selectedIndices: newSelected
    };

    if (newSelected.length === 2) {
      const [idx1, idx2] = newSelected;
      if (newCards[idx1].value === newCards[idx2].value) {
        // Match!
        soundService.play('move');
        newCards[idx1].matched = true;
        newCards[idx2].matched = true;
        
        const newScores = { ...scores };
        const currentPlayerId = isBot && currentTurn === 'bot' ? 'bot' : user?.uid;
        newScores[currentPlayerId!] = (newScores[currentPlayerId!] || 0) + 1;
        
        const allMatched = newCards.every(c => c.matched);
        let newWinner = null;
        if (allMatched) {
          newWinner = Object.entries(newScores).reduce((a, b) => (a[1] > b[1] ? a : b))[0];
          soundService.play('win');
          confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
        }

        nextState = {
          ...nextState,
          cards: newCards,
          scores: newScores,
          selectedIndices: [],
          winner: newWinner
        };
      } else {
        // No match
        setTimeout(async () => {
          const resetCards = [...newCards];
          resetCards[idx1].flipped = false;
          resetCards[idx2].flipped = false;
          
          const nextTurnId = playerIds.find(id => id !== currentTurn) || 'bot';
          
          const finalState = {
            ...nextState,
            cards: resetCards,
            selectedIndices: [],
            currentTurn: nextTurnId
          };

          if (isBot) {
            setLocalGameState(finalState);
          } else {
            await setDoc(doc(db, 'rooms', room.id), { gameState: finalState }, { merge: true });
          }
        }, 1500);
        
        // Update state with flipped cards first
        if (isBot) {
          setLocalGameState(nextState);
        } else {
          await setDoc(doc(db, 'rooms', room.id), { gameState: nextState }, { merge: true });
        }
        return;
      }
    }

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

  const resetGame = async () => {
    soundService.play('start');
    const deck = [...SYMBOLS, ...SYMBOLS]
      .sort(() => Math.random() - 0.5)
      .map((value, id) => ({ id, value, flipped: false, matched: false }));
    
    const initialScores: Record<string, number> = {};
    playerIds.forEach(id => initialScores[id] = 0);

    const nextState = {
      cards: deck,
      currentTurn: room.hostId,
      selectedIndices: [],
      scores: initialScores,
      winner: null
    };

    if (isBot) {
      setLocalGameState(nextState);
      botMemory.current = {};
    } else {
      await setDoc(doc(db, 'rooms', room.id), { gameState: nextState }, { merge: true });
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-4">
      <div className="mb-6 w-full max-w-md">
        <div className="grid grid-cols-2 gap-4 mb-4">
          {playerIds.map((id) => (
            <div key={id} className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center
              ${currentTurn === id ? 'border-indigo-500 bg-indigo-500/10 scale-105' : 'border-transparent opacity-50'}
            `}>
              <span className="text-[10px] font-black uppercase text-zinc-400 mb-1">
                {room.players[id].name} {id === user?.uid && '(Tú)'}
              </span>
              <span className="text-2xl font-black text-white">{scores[id] || 0}</span>
            </div>
          ))}
        </div>

        {winner && (
          <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="text-2xl font-black text-center text-indigo-400 mb-4">
            ¡Ganador: {room.players[winner]?.name}!
          </motion.div>
        )}
      </div>

      <div className="grid grid-cols-4 gap-3 w-full max-w-[400px] aspect-square perspective-1000">
        {cards.map((card: any, index: number) => (
          <div
            key={index}
            className="relative w-full h-full"
          >
            <motion.button
              onClick={() => handleCardClick(index)}
              disabled={card.matched || winner || (!isMyTurn && !isBot)}
              initial={false}
              animate={{ rotateY: card.flipped || card.matched ? 180 : 0 }}
              transition={{ duration: 0.4, type: 'spring', stiffness: 260, damping: 20 }}
              className={`w-full h-full rounded-2xl preserve-3d relative
                ${card.matched ? 'opacity-40' : 'hover:scale-105'}
              `}
            >
              <div className={`absolute inset-0 rounded-2xl backface-hidden flex items-center justify-center text-3xl bg-zinc-800 border-2 border-zinc-700 shadow-inner
                ${!isMyTurn && !isBot ? 'cursor-default' : 'cursor-pointer'}
              `}>
                ❓
              </div>
              <div className="absolute inset-0 rounded-2xl backface-hidden rotate-y-180 flex items-center justify-center text-4xl bg-indigo-600 border-2 border-indigo-400 shadow-lg">
                {card.value}
              </div>
            </motion.button>
          </div>
        ))}
      </div>

      {winner && (
        <button onClick={resetGame} className="mt-8 px-8 py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 transition-all">
          JUGAR DE NUEVO
        </button>
      )}
    </div>
  );
}
