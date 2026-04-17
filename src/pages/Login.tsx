import React, { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { Navigate } from 'react-router-dom';
import { Gamepad2, UserCircle } from 'lucide-react';
import Logo from '../components/Logo';

export default function Login() {
  const { user, signIn, signInAsGuest } = useAuth();
  const [guestName, setGuestName] = useState('');
  const [showGuestInput, setShowGuestInput] = useState(false);

  if (user) {
    return <Navigate to="/" />;
  }

  const handleGuestSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (guestName.trim()) {
      signInAsGuest(guestName.trim());
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-6 text-center relative overflow-y-auto hide-scrollbar">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10 mix-blend-overlay pointer-events-none"></div>
      
      <div className="relative z-10 mb-8 p-8 bg-white/[0.03] rounded-[2.5rem] border border-white/10 shadow-2xl premium-border">
        <Logo className="w-20 h-20" />
      </div>
      
      <h1 className="relative z-10 text-6xl font-black tracking-tight mb-3 bg-gradient-to-br from-white to-zinc-500 bg-clip-text text-transparent font-display">
        Ludora
      </h1>
      <p className="relative z-10 text-zinc-500 font-medium mb-12 text-lg uppercase tracking-widest text-[10px] font-black">Minijuegos</p>
      
      <div className="relative z-10 w-full max-w-xs flex flex-col gap-4">
        {!showGuestInput ? (
          <>
            <button
              onClick={signIn}
              className="w-full py-5 px-6 bg-white text-black font-medium tracking-wide rounded-2xl hover:bg-zinc-100 transition-all active:scale-[0.98] flex items-center justify-center gap-3 font-display"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Entrar con Google
            </button>
            
            <button
              onClick={() => setShowGuestInput(true)}
              className="w-full py-5 px-6 bg-white/[0.03] text-zinc-400 font-medium tracking-wide rounded-2xl hover:bg-white/[0.08] transition-all active:scale-[0.98] flex items-center justify-center gap-3 border border-white/5 font-display"
            >
              <UserCircle className="w-6 h-6 text-zinc-500" />
              Entrar como invitado
            </button>
          </>
        ) : (
          <form onSubmit={handleGuestSignIn} className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <input
              autoFocus
              type="text"
              placeholder="TU NOMBRE"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="w-full bg-white/[0.03] border border-white/10 rounded-2xl px-6 py-5 text-center text-xl font-black tracking-widest focus:outline-none focus:border-indigo-500/50 focus:bg-white/[0.05] transition-all placeholder:text-zinc-700 font-display"
            />
            <button
              type="submit"
              disabled={!guestName.trim()}
              className="w-full py-5 bg-indigo-600 text-white font-black rounded-2xl disabled:opacity-30 hover:bg-indigo-500 transition-all active:scale-[0.98] font-display"
            >
              CONTINUAR
            </button>
            <button
              type="button"
              onClick={() => setShowGuestInput(false)}
              className="text-zinc-500 text-xs font-black uppercase tracking-widest hover:text-zinc-300 transition-colors"
            >
              Volver
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
