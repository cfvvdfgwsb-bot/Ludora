/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/AuthContext';
import Login from './pages/Login';
import Lobby from './pages/Lobby';
import Room from './pages/Room';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-screen items-center justify-center bg-zinc-950 text-white">Loading...</div>;
  if (!user) return <Navigate to="/login" />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="min-h-screen bg-black text-zinc-50 font-sans selection:bg-indigo-500/30 flex justify-center">
          <div className="w-full max-w-md h-[100dvh] relative overflow-hidden shadow-2xl shadow-indigo-500/10 bg-mesh border-x border-white/5 flex flex-col">
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/" element={<ProtectedRoute><Lobby /></ProtectedRoute>} />
              <Route path="/room/:roomId" element={<ProtectedRoute><Room /></ProtectedRoute>} />
            </Routes>
          </div>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}


