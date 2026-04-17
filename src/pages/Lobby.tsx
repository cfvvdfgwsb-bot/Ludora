import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { LogOut, Plus, Users, Bot } from 'lucide-react';
import Logo from '../components/Logo';

export default function Lobby() {
  const { user, logOut } = useAuth();
  const navigate = useNavigate();
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const createRoom = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    
    // Generate 4 digit code
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    
    try {
      await setDoc(doc(db, 'rooms', code), {
        id: code,
        hostId: user.uid,
        status: 'waiting',
        currentGame: 'tic-tac-toe',
        players: {
          [user.uid]: {
            name: user.displayName || 'Player',
            photoURL: user.photoURL || null,
            score: 0,
            isReady: true
          }
        },
        gameState: {},
        createdAt: new Date().toISOString()
      });
      navigate(`/room/${code}`);
    } catch (err) {
      setError('Error al crear la sala');
      handleFirestoreError(err, OperationType.CREATE, `rooms/${code}`);
    } finally {
      setLoading(false);
    }
  };

  const joinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || joinCode.length !== 4) return;
    setLoading(true);
    setError('');

    try {
      const roomRef = doc(db, 'rooms', joinCode);
      const roomSnap = await getDoc(roomRef);

      if (!roomSnap.exists()) {
        setError('La sala no existe');
        setLoading(false);
        return;
      }

      const roomData = roomSnap.data();
      if (roomData.status !== 'waiting') {
        setError('La partida ya ha empezado');
        setLoading(false);
        return;
      }

      if (Object.keys(roomData.players).length >= 6) {
        setError('La sala está llena');
        setLoading(false);
        return;
      }

      // Add player to room
      await setDoc(roomRef, {
        players: {
          ...roomData.players,
          [user.uid]: {
            name: user.displayName || 'Player',
            photoURL: user.photoURL || null,
            score: 0,
            isReady: false
          }
        }
      }, { merge: true });

      navigate(`/room/${joinCode}`);
    } catch (err) {
      setError('Error al unirse');
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${joinCode}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full p-6 overflow-y-auto hide-scrollbar">
      <header className="flex items-center justify-between mb-8 mt-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            {user?.photoURL ? (
              <img src={user.photoURL} alt="Avatar" className="w-12 h-12 rounded-full border-2 border-indigo-500/50 object-cover" />
            ) : (
              <div className="w-12 h-12 rounded-full border-2 border-indigo-500/50 bg-indigo-600 flex items-center justify-center text-white font-black text-xl">
                {user?.displayName?.charAt(0).toUpperCase() || 'P'}
              </div>
            )}
            <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-zinc-950 rounded-full"></div>
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-zinc-400 font-medium uppercase tracking-wider">Jugador</span>
            <span className="font-bold text-lg leading-none">{user?.displayName?.split(' ')[0]}</span>
          </div>
        </div>
        <button onClick={logOut} className="p-3 text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-full transition-colors">
          <LogOut className="w-5 h-5" />
        </button>
      </header>

      <div className="mb-10">
        <h1 className="text-6xl font-black tracking-tight bg-gradient-to-br from-white to-zinc-500 bg-clip-text text-transparent font-display mb-2">
          Ludora
        </h1>
        <p className="text-zinc-400 font-medium">Minijuegos con amigos.</p>
        <p className="text-[10px] text-zinc-400 font-black uppercase tracking-[0.2em] mt-2 opacity-80">By Alberto Begines Alfaro</p>
      </div>

      <div className="flex-1 flex flex-col gap-6">
        <button
          onClick={createRoom}
          disabled={loading}
          className="relative w-full p-8 rounded-[2.5rem] flex flex-col items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-50 overflow-hidden group premium-border"
        >
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 opacity-90 group-hover:opacity-100 transition-opacity"></div>
          <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-20 mix-blend-overlay"></div>
          
          <div className="relative z-10 bg-white/20 p-4 rounded-2xl backdrop-blur-md shadow-2xl border border-white/20">
            <Plus className="w-8 h-8 text-white" />
          </div>
          <div className="relative z-10 text-center">
            <span className="block font-black text-3xl text-white drop-shadow-lg font-display">Crear Sala</span>
            <span className="text-white/80 font-medium text-sm">Invita hasta 5 amigos</span>
          </div>
        </button>

        <div className="relative py-2">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/5"></div>
          </div>
          <div className="relative flex justify-center text-[10px] font-black uppercase tracking-[0.2em]">
            <span className="px-4 bg-[#020203] text-zinc-600">Unirse a sala</span>
          </div>
        </div>

        <form onSubmit={joinRoom} className="flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <input
              type="text"
              maxLength={4}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ''))}
              placeholder="CÓDIGO"
              className="w-full bg-white/[0.03] border border-white/10 rounded-2xl px-4 py-5 text-center text-4xl font-black tracking-[0.25em] pl-[0.25em] focus:outline-none focus:border-indigo-500/50 focus:bg-white/[0.05] transition-all placeholder:text-zinc-800 placeholder:tracking-normal placeholder:pl-0 font-display"
            />
            <button
              type="submit"
              disabled={joinCode.length !== 4 || loading}
              className="w-full py-5 bg-white text-zinc-950 font-black rounded-2xl disabled:opacity-50 hover:bg-zinc-100 transition-all active:scale-[0.98] shadow-2xl shadow-white/5 flex items-center justify-center gap-2 font-display"
            >
              <Users className="w-6 h-6" />
              UNIRSE A LA PARTIDA
            </button>
          </div>
          {error && <p className="text-red-400 text-xs text-center font-black uppercase tracking-wider bg-red-500/10 py-3 px-4 rounded-xl border border-red-500/20">{error}</p>}
        </form>

        <button
          onClick={() => navigate('/room/bot')}
          className="mt-auto w-full p-5 bg-white/[0.03] border border-white/5 rounded-2xl flex items-center justify-center gap-3 hover:bg-white/[0.06] transition-all active:scale-[0.98] group"
        >
          <Bot className="w-6 h-6 text-indigo-500 group-hover:scale-110 transition-transform" />
          <span className="font-black text-zinc-400 text-sm uppercase tracking-widest">Practicar</span>
        </button>
      </div>
    </div>
  );
}

