import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { Users, Play, ArrowLeft, Copy, Check, Grid3X3, Disc3, Flag, Zap, HelpCircle, Brain, Calculator, Palette, CircleDot } from 'lucide-react';
import TicTacToe from '../games/TicTacToe';
import Connect4 from '../games/Connect4';
import ArcadeRace from '../games/ArcadeRace';
import ReflexTap from '../games/ReflexTap';
import Trivia from '../games/Trivia';
import MemoryMatch from '../games/MemoryMatch';
import MathDash from '../games/MathDash';
import ColorStroop from '../games/ColorStroop';
import Billiards from '../games/Billiards';

export default function Room() {
  const { roomId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [room, setRoom] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  const isBot = roomId === 'bot';

  useEffect(() => {
    if (isBot) {
      setRoom({
        id: 'bot',
        hostId: user?.uid,
        status: 'waiting',
        currentGame: 'tic-tac-toe',
        players: {
          [user?.uid || 'user']: { name: user?.displayName || 'Tú', score: 0, isReady: true },
          'bot': { name: 'IA (Bot)', score: 0, isReady: true }
        },
        gameState: {
          board: Array(9).fill(null),
          currentTurn: user?.uid || 'user',
          winner: null
        }
      });
      return;
    }

    if (!roomId) return;

    // Handle cleanup when user closes tab or navigates away
    const handleUnload = () => {
      if (user && room && room.players[user.uid]) {
        if (room.hostId !== user.uid) {
          const newPlayers = { ...room.players };
          delete newPlayers[user.uid];
          // We use a simple setDoc here, though in a real app we might use a beacon or a more robust presence system
          setDoc(doc(db, 'rooms', roomId), { players: newPlayers }, { merge: true });
        }
      }
    };

    window.addEventListener('beforeunload', handleUnload);

    const unsubscribe = onSnapshot(doc(db, 'rooms', roomId), (docSnap) => {
      if (docSnap.exists()) {
        setRoom(docSnap.data());
      } else {
        // Room deleted or doesn't exist
        navigate('/');
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `rooms/${roomId}`);
    });

    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      unsubscribe();
    };
  }, [roomId, user, isBot, navigate, room?.id]);

  const copyCode = () => {
    navigator.clipboard.writeText(roomId || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleReady = async () => {
    if (isBot || !user || !room) return;
    const isReady = !room.players[user.uid].isReady;
    try {
      await setDoc(doc(db, 'rooms', roomId!), {
        players: {
          ...room.players,
          [user.uid]: { ...room.players[user.uid], isReady }
        }
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const changeGame = async (game: string) => {
    if (isBot) {
      setRoom({ ...room, currentGame: game });
      return;
    }
    if (!user || !room || room.hostId !== user.uid) return;
    try {
      await setDoc(doc(db, 'rooms', roomId!), { currentGame: game }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const startGame = async () => {
    if (isBot) {
      setRoom({
        ...room,
        status: 'playing',
        gameState: {
          board: room.currentGame === 'connect4' ? Array(42).fill(null) : 
                 room.currentGame === 'tic-tac-toe' ? Array(9).fill(null) : null,
          currentTurn: user?.uid || 'user',
          winner: null,
          playerOrder: [user?.uid || 'user', 'bot'],
          ...(room.currentGame === 'trivia' ? {
            currentQuestionIndex: 0,
            answers: {},
            scores: Object.keys(room.players).reduce((acc, id) => ({ ...acc, [id]: 0 }), {}),
            showResult: false,
            timeLeft: 15,
            winner: null
          } : {})
        }
      });
      return;
    }
    if (!user || !room || room.hostId !== user.uid) return;

    const playerIds = Object.keys(room.players);
    
    // Select players for the game based on limits
    let activePlayerIds = [...playerIds];
    if (room.currentGame === 'tic-tac-toe') {
      activePlayerIds = playerIds.slice(0, 2);
    } else if (room.currentGame === 'connect4') {
      activePlayerIds = playerIds.slice(0, 4);
    }

    try {
      await setDoc(doc(db, 'rooms', roomId!), {
        status: 'playing',
        gameState: {
          board: room.currentGame === 'connect4' ? Array(42).fill(null) : 
                 room.currentGame === 'tic-tac-toe' ? Array(9).fill(null) : null,
          currentTurn: activePlayerIds[0], // Host starts
          winner: null,
          playerOrder: activePlayerIds,
          ...(room.currentGame === 'billiards' ? {
            balls: [], 
            scores: playerIds.reduce((acc, id) => ({ ...acc, [id]: 0 }), {}),
            isMoving: false,
            lastShot: null,
            currentTurn: activePlayerIds[0]
          } : {}),
          ...(room.currentGame === 'trivia' ? {
            currentQuestionIndex: 0,
            answers: {},
            scores: playerIds.reduce((acc, id) => ({ ...acc, [id]: 0 }), {}),
            showResult: false,
            timeLeft: 15,
            winner: null
          } : {})
        }
      }, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const leaveRoom = async () => {
    if (isBot) {
      navigate('/');
      return;
    }
    if (!user || !room) return;

    try {
      if (room.hostId === user.uid) {
        await deleteDoc(doc(db, 'rooms', roomId!));
      } else {
        const newPlayers = { ...room.players };
        delete newPlayers[user.uid];
        await setDoc(doc(db, 'rooms', roomId!), { players: newPlayers }, { merge: true });
      }
      navigate('/');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  if (!room) return <div className="flex h-full items-center justify-center">Cargando...</div>;

  const isHost = room.hostId === user?.uid;
  const playersList = Object.entries(room.players).map(([id, p]: [string, any]) => ({ id, ...p }));
  const allReady = playersList.filter(p => p.id !== room.hostId).every(p => p.isReady);

  const getGameLimit = () => {
    if (room.currentGame === 'tic-tac-toe') return '2 jugadores';
    if (room.currentGame === 'connect4') return '2-4 jugadores';
    return '2-6 jugadores';
  };

  const canStart = () => {
    if (isBot) return true;
    if (!allReady) return false;
    // For Tic-Tac-Toe and Connect 4, we need at least 2 players. 
    // Extra players will be spectators.
    return playersList.length >= 2;
  };

  if (room.status === 'playing') {
    const isSpectator = room.gameState?.playerOrder && !room.gameState.playerOrder.includes(user?.uid);

    return (
      <div className="flex flex-col h-full">
        <header className="flex items-center justify-between p-4 border-b border-zinc-800">
          <button onClick={() => isBot ? setRoom({...room, status: 'waiting'}) : leaveRoom()} className="p-2 text-zinc-400 hover:text-white">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex flex-col items-center">
            <div className="font-bold">
              {room.currentGame === 'tic-tac-toe' ? 'Tres en Raya' : 
               room.currentGame === 'connect4' ? 'Cuatro en Raya' : 
               room.currentGame === 'race' ? 'Carrera Arcade' : 
               room.currentGame === 'trivia' ? 'Trivia Master' : 
               room.currentGame === 'memory' ? 'Parejas' :
               room.currentGame === 'math' ? 'Cálculo Rápido' :
               room.currentGame === 'stroop' ? 'Colores Locos' :
               room.currentGame === 'billiards' ? 'Billar Pro' : 'Reflejos Rápidos'}
            </div>
            {isSpectator && (
              <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest">Modo Espectador</span>
            )}
          </div>
          <div className="w-9"></div>
        </header>
        <div className="flex-1 overflow-hidden relative">
          {isSpectator && (
            <div className="absolute top-0 left-0 right-0 z-50 bg-amber-500/10 border-b border-amber-500/20 py-1 text-center">
              <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest">Estás observando la partida</span>
            </div>
          )}
          {room.currentGame === 'tic-tac-toe' && <TicTacToe room={room} isBot={isBot} />}
          {room.currentGame === 'connect4' && <Connect4 room={room} isBot={isBot} />}
          {room.currentGame === 'race' && <ArcadeRace room={room} isBot={isBot} />}
          {room.currentGame === 'reflex' && <ReflexTap room={room} isBot={isBot} />}
          {room.currentGame === 'trivia' && <Trivia room={room} isBot={isBot} />}
          {room.currentGame === 'memory' && <MemoryMatch room={room} isBot={isBot} />}
          {room.currentGame === 'math' && <MathDash room={room} isBot={isBot} />}
          {room.currentGame === 'stroop' && <ColorStroop room={room} isBot={isBot} />}
          {room.currentGame === 'billiards' && <Billiards room={room} isBot={isBot} />}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full p-6">
      <header className="flex items-center justify-between mb-6 mt-4">
        <button onClick={leaveRoom} className="p-3 text-zinc-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] rounded-full transition-colors border border-white/5">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="text-center">
          <div className="text-[10px] text-zinc-600 uppercase tracking-[0.2em] font-black mb-1">Código de Sala</div>
          <button onClick={copyCode} className="flex items-center gap-2 bg-white/[0.03] border border-white/10 px-5 py-2 rounded-full hover:bg-white/[0.08] transition-all active:scale-95">
            <span className="font-black text-xl tracking-[0.2em] font-display">{roomId}</span>
            {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-indigo-500" />}
          </button>
        </div>
        <div className="w-11"></div>
      </header>

      <div className="flex-1 overflow-y-auto hide-scrollbar">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2 text-zinc-500">
            <Users className="w-4 h-4 text-indigo-500" />
            JUGADORES ({playersList.length}/6)
          </h2>
        </div>

        <div className="space-y-2 mb-6">
          {playersList.map((p) => (
            <div key={p.id} className="flex items-center justify-between glass-card p-3 rounded-2xl border border-white/5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/10 shadow-lg">
                  {p.photoURL ? (
                    <img src={p.photoURL} alt={p.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white font-black">
                      {p.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="flex flex-col">
                  <span className="font-bold text-sm flex items-center gap-2">
                    {p.name} 
                    {p.id === user?.uid && <span className="text-rose-500 text-[10px] font-black uppercase tracking-widest">(Tú)</span>}
                  </span>
                  {p.id === room.hostId && <span className="text-[10px] uppercase tracking-wider font-black text-indigo-500/80">Host</span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {p.isReady || p.id === room.hostId ? (
                  <span className="text-[10px] font-black uppercase tracking-widest text-green-400 bg-green-400/5 px-3 py-1.5 rounded-lg border border-green-400/10">LISTO</span>
                ) : (
                  <span className="text-[10px] font-black uppercase tracking-widest text-zinc-600 bg-white/[0.02] px-3 py-1.5 rounded-lg border border-white/5">ESPERANDO</span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="glass-card p-5 rounded-[2rem] border border-white/5 shadow-2xl">
          <div className="flex justify-between items-center mb-4">
            <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Selecciona un Juego</label>
            <span className="text-[10px] font-black text-indigo-400 bg-indigo-400/5 px-2 py-1 rounded-md border border-indigo-400/10">
              Límite: {getGameLimit()}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-2">
            {[
              { id: 'tic-tac-toe', name: '3 en Raya', icon: Grid3X3, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
              { id: 'connect4', name: '4 en Raya', icon: Disc3, color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
              { id: 'race', name: 'Carrera', icon: Flag, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
              { id: 'reflex', name: 'Reflejos', icon: Zap, color: 'text-pink-400', bg: 'bg-pink-500/10' },
              { id: 'trivia', name: 'Trivia', icon: HelpCircle, color: 'text-blue-400', bg: 'bg-blue-500/10' },
              { id: 'memory', name: 'Parejas', icon: Brain, color: 'text-purple-400', bg: 'bg-purple-500/10' },
              { id: 'math', name: 'Cálculo', icon: Calculator, color: 'text-orange-400', bg: 'bg-orange-500/10' },
              { id: 'stroop', name: 'Colores', icon: Palette, color: 'text-cyan-400', bg: 'bg-cyan-500/10' },
              { id: 'billiards', name: 'Billar', icon: CircleDot, color: 'text-emerald-400', bg: 'bg-emerald-500/10' }
            ].filter(game => !isBot || game.id !== 'trivia').map(game => {
              const Icon = game.icon;
              return (
                <button
                  key={game.id}
                  onClick={() => changeGame(game.id)}
                  disabled={!isHost && !isBot}
                  className={`relative overflow-hidden rounded-2xl border-2 transition-all duration-300 ${room.currentGame === game.id ? 'border-indigo-500 scale-105 z-10 shadow-2xl shadow-indigo-500/20 bg-white/[0.05]' : 'border-transparent opacity-40 hover:opacity-100 disabled:hover:opacity-40 bg-white/[0.02]'}`}
                >
                  <div className="aspect-square w-full flex flex-col items-center justify-center gap-2 p-2 relative">
                    <div className={`p-3 rounded-xl ${game.bg}`}>
                      <Icon className={`w-6 h-6 ${game.color}`} />
                    </div>
                    <span className="text-[10px] font-black text-white leading-tight uppercase tracking-wider text-center font-display">{game.name}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-auto pt-4 pb-2 flex flex-col gap-3">
        {!isHost && !isBot && (
          <button
            onClick={toggleReady}
            className={`w-full py-5 rounded-2xl font-black uppercase tracking-[0.1em] transition-all active:scale-[0.98] shadow-2xl font-display ${
              room.players[user?.uid || '']?.isReady 
                ? 'bg-white/[0.05] text-white hover:bg-white/[0.1] border border-white/10' 
                : 'bg-indigo-600 text-white hover:bg-indigo-500 border border-indigo-400/30'
            }`}
          >
            {room.players[user?.uid || '']?.isReady ? 'Cancelar' : 'Estoy Listo'}
          </button>
        )}

        {(isHost || isBot) && (
          <button
            onClick={startGame}
            disabled={!canStart()}
            className="w-full py-5 bg-white text-zinc-950 font-black uppercase tracking-[0.1em] rounded-2xl disabled:opacity-30 disabled:bg-white/10 disabled:text-white/30 hover:bg-zinc-100 transition-all active:scale-[0.98] flex items-center justify-center gap-2 shadow-2xl shadow-white/5 font-display"
          >
            <Play className="w-5 h-5 fill-current" />
            Empezar Partida
          </button>
        )}
      </div>
    </div>
  );
}
