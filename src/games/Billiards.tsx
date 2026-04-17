import React, { useState, useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import Matter from 'matter-js';
import { soundService } from '../services/soundService';
import { motion } from 'motion/react';

// VERTICAL TABLE CONFIGURATION
const TABLE_WIDTH = 280;
const TABLE_HEIGHT = 500;
const BALL_RADIUS = 8;
const POCKET_RADIUS = 26;

const BALL_COLORS = [
  '#ffffff', // Cue ball (0)
  '#facc15', '#3b82f6', '#ef4444', '#a855f7', '#f97316', '#10b981', '#7c2d12', '#18181b', // 1-8
  '#facc15', '#3b82f6', '#ef4444', '#a855f7', '#f97316', '#10b981', '#7c2d12' // 9-15
];

export default function Billiards({ room, isBot }: { room: any, isBot: boolean }) {
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Matter.Engine | null>(null);
  const ballsRef = useRef<Matter.Body[]>([]);
  const requestRef = useRef<number | null>(null);
  
  const [localGameState, setLocalGameState] = useState(room.gameState);
  const gameStateRef = useRef(room.gameState);
  
  useEffect(() => {
    gameStateRef.current = isBot ? localGameState : room.gameState;
  }, [localGameState, room.gameState, isBot]);

  const [isAiming, setIsAiming] = useState(false);
  const [aimAngle, setAimAngle] = useState(0);
  const [aimPower, setAimPower] = useState(0);
  
  const aimAngleRef = useRef(0);
  const aimPowerRef = useRef(0);

  useEffect(() => {
    aimAngleRef.current = aimAngle;
  }, [aimAngle]);

  useEffect(() => {
    aimPowerRef.current = aimPower;
  }, [aimPower]);

  useEffect(() => {
    if (!isBot) {
      setLocalGameState(room.gameState);
    }
  }, [room.gameState, isBot]);

  const gameState = isBot ? localGameState : room.gameState;
  const playerIds = Object.keys(room.players);
  const { 
    balls = [], 
    currentTurn = room.hostId, 
    isMoving = false, 
    scores = {}, 
    winner = null, 
    lastShot = null,
    playerTypes = {}, // { [uid]: 'solids' | 'stripes' }
    teams = {
      teamA: { members: [playerIds[0]], strikerIndex: 0 },
      teamB: { members: [playerIds[1] || 'bot'], strikerIndex: 0 }
    },
    currentTeamId = 'teamA'
  } = gameState;
  const isMyTurn = currentTurn === user?.uid;
  const isMyTeamTurn = teams[currentTeamId].members.includes(user?.uid || '');

  const myType = playerTypes[user?.uid || ''];
  const opponentId = playerIds.find(id => id !== user?.uid) || 'bot';
  const opponentType = playerTypes[opponentId];

  const getBallsRemaining = (uid: string) => {
    if (!balls || balls.length === 0) return 7;
    const type = playerTypes[uid];
    if (!type) return 7;
    
    return balls.filter((b: any, i: number) => {
      if (i === 0 || i === 8) return false;
      const isPocketed = b.isPocketed;
      if (isPocketed) return false;
      if (type === 'solids') return i < 8;
      return i > 8;
    }).length;
  };

  // Initialize Physics Engine
  useEffect(() => {
    const engine = Matter.Engine.create({ 
      gravity: { x: 0, y: 0 },
      enableSleeping: false,
      positionIterations: 30,
      velocityIterations: 30,
      constraintIterations: 10
    });
    engineRef.current = engine;

    // Prevent tunneling for high speeds
    Matter.Events.on(engine, 'beforeUpdate', () => {
      ballsRef.current.forEach(body => {
        const maxSpeed = 15;
        if (body.speed > maxSpeed) {
          const ratio = maxSpeed / body.speed;
          Matter.Body.setVelocity(body, {
            x: body.velocity.x * ratio,
            y: body.velocity.y * ratio
          });
        }
      });
    });

    // Thick Walls with gaps for pockets
    const wallThickness = 60;
    const wallOptions = { 
      isStatic: true, 
      restitution: 0.85,
      friction: 0.05,
      render: { fillStyle: '#064e3b' }
    };
    
    const gap = POCKET_RADIUS * 1.2;
    const walls = [
      // Top wall
      Matter.Bodies.rectangle(TABLE_WIDTH / 2, -wallThickness / 2, TABLE_WIDTH - gap * 2, wallThickness, wallOptions),
      // Bottom wall
      Matter.Bodies.rectangle(TABLE_WIDTH / 2, TABLE_HEIGHT + wallThickness / 2, TABLE_WIDTH - gap * 2, wallThickness, wallOptions),
      // Left walls
      Matter.Bodies.rectangle(-wallThickness / 2, TABLE_HEIGHT * 0.25, wallThickness, TABLE_HEIGHT / 2 - gap * 2, wallOptions),
      Matter.Bodies.rectangle(-wallThickness / 2, TABLE_HEIGHT * 0.75, wallThickness, TABLE_HEIGHT / 2 - gap * 2, wallOptions),
      // Right walls
      Matter.Bodies.rectangle(TABLE_WIDTH + wallThickness / 2, TABLE_HEIGHT * 0.25, wallThickness, TABLE_HEIGHT / 2 - gap * 2, wallOptions),
      Matter.Bodies.rectangle(TABLE_WIDTH + wallThickness / 2, TABLE_HEIGHT * 0.75, wallThickness, TABLE_HEIGHT / 2 - gap * 2, wallOptions)
    ];
    Matter.World.add(engine.world, walls);

    const runner = Matter.Runner.create();
    Matter.Runner.run(runner, engine);

    // Drawing Loop
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);

      // Safety check: if cue ball is out of bounds, reset it
      if (ballsRef.current[0]) {
        const cb = ballsRef.current[0];
        if (cb.position.x < -20 || cb.position.x > TABLE_WIDTH + 20 || cb.position.y < -20 || cb.position.y > TABLE_HEIGHT + 20) {
          if (!balls[0]?.isPocketed) {
            Matter.Body.setPosition(cb, { x: TABLE_WIDTH / 2, y: TABLE_HEIGHT * 0.75 });
            Matter.Body.setVelocity(cb, { x: 0, y: 0 });
          }
        }
      }

      // Draw Balls
      ballsRef.current.forEach((body, i) => {
        const isPocketed = balls[i]?.isPocketed;
        if (isPocketed) return;

        const { x, y } = body.position;
        const color = BALL_COLORS[i];

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(body.angle);

        // Shadow
        ctx.beginPath();
        ctx.arc(2, 2, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fill();

        if (i === 0) {
          // Cue Ball
          ctx.beginPath();
          ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
          // Shine
          ctx.beginPath();
          ctx.arc(-3, -3, 2, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.fill();
        } else if (i <= 8) {
          // Solid Balls
          ctx.beginPath();
          ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          
          // White circle for number
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.fillStyle = '#000';
          ctx.font = 'bold 6px Inter';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(i.toString(), 0, 0);
        } else {
          // Striped Balls
          ctx.beginPath();
          ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();

          // Stripe
          ctx.beginPath();
          ctx.rect(-BALL_RADIUS, -BALL_RADIUS/2, BALL_RADIUS*2, BALL_RADIUS);
          ctx.fillStyle = color;
          ctx.fill();

          // White circle for number
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.fillStyle = '#000';
          ctx.font = 'bold 6px Inter';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(i.toString(), 0, 0);
        }

        ctx.restore();
      });

      requestRef.current = requestAnimationFrame(draw);
    };

    requestRef.current = requestAnimationFrame(draw);

    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
    };
  }, []);

  // Sync balls with physics engine
  useEffect(() => {
    if (!engineRef.current || balls.length === 0) return;

    // Clear existing balls
    ballsRef.current.forEach(b => Matter.World.remove(engineRef.current!.world, b));
    
    const newBalls = balls.map((b: any, i: number) => {
      const body = Matter.Bodies.circle(b.x, b.y, BALL_RADIUS, {
        restitution: 0.9,
        friction: 0.005,
        frictionAir: 0.02,
        label: `ball-${i}`
      });
      if (b.isPocketed) {
        Matter.Body.setPosition(body, { x: -100, y: -100 });
        Matter.Body.setStatic(body, true);
      }
      return body;
    });

    ballsRef.current = newBalls;
    Matter.World.add(engineRef.current.world, newBalls);
  }, [balls.length]);

  // Position sync when NOT moving
  useEffect(() => {
    if (!isMoving && ballsRef.current.length > 0 && balls.length === ballsRef.current.length) {
      balls.forEach((b: any, i: number) => {
        if (!b.isPocketed) {
          Matter.Body.setPosition(ballsRef.current[i], { x: b.x, y: b.y });
          Matter.Body.setVelocity(ballsRef.current[i], { x: 0, y: 0 });
          Matter.Body.setStatic(ballsRef.current[i], false);
        } else {
          Matter.Body.setPosition(ballsRef.current[i], { x: -100, y: -100 });
          Matter.Body.setStatic(ballsRef.current[i], true);
        }
      });
    }
  }, [isMoving, JSON.stringify(balls)]);

  const initBalls = async () => {
    const initialBalls = [];
    // Cue ball (at the bottom in vertical mode)
    initialBalls.push({ x: TABLE_WIDTH / 2, y: TABLE_HEIGHT * 0.75, isPocketed: false });
    
    // Triangle of balls (at the top in vertical mode)
    const startX = TABLE_WIDTH / 2;
    const startY = TABLE_HEIGHT * 0.25;
    const spacing = 0.5;
    
    // 8-ball must be in the center (ball index 8)
    // We'll shuffle the rest
    const otherBallIndices = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].sort(() => Math.random() - 0.5);
    const triangleIndices = [...otherBallIndices.slice(0, 4), 8, ...otherBallIndices.slice(4)];

    let idx = 0;
    const tempBalls = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        tempBalls.push({
          x: startX - (row * (BALL_RADIUS + spacing)) + (col * (BALL_RADIUS * 2 + spacing)),
          y: startY - row * (BALL_RADIUS * 2 + spacing),
          ballId: triangleIndices[idx++]
        });
      }
    }

    // Reorder to match BALL_COLORS index
    const orderedBalls = Array(16).fill(null);
    orderedBalls[0] = { x: TABLE_WIDTH / 2, y: TABLE_HEIGHT * 0.75, isPocketed: false };
    tempBalls.forEach(tb => {
      orderedBalls[tb.ballId] = { x: tb.x, y: tb.y, isPocketed: false };
    });

    const initialScores: Record<string, number> = {};
    playerIds.forEach(id => initialScores[id] = 0);
    if (isBot) initialScores['bot'] = 0;

    // Team assignment
    const shuffled = [...playerIds].sort(() => Math.random() - 0.5);
    const mid = Math.ceil(shuffled.length / 2);
    const teamAMembers = shuffled.slice(0, mid);
    const teamBMembers = shuffled.slice(mid);
    
    if (isBot && teamBMembers.length === 0) {
      teamBMembers.push('bot');
    } else if (!isBot && teamBMembers.length === 0 && teamAMembers.length > 1) {
      // In multiplayer with only 2+ players, ensure team B has someone
      teamBMembers.push(teamAMembers.pop()!);
    }

    const initialTeams = {
      teamA: { members: teamAMembers, strikerIndex: 0 },
      teamB: { members: teamBMembers, strikerIndex: 0 }
    };

    const initialState = {
      balls: orderedBalls,
      currentTurn: initialTeams.teamA.members[0],
      isMoving: false,
      scores: initialScores,
      winner: null,
      lastShot: null,
      playerTypes: {},
      teams: initialTeams,
      currentTeamId: 'teamA'
    };

    if (isBot) setLocalGameState(initialState);
    else {
      try {
        await setDoc(doc(db, 'rooms', room.id), { gameState: initialState }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `rooms/${room.id}`);
      }
    }
  };

  // Auto-init if host and empty
  useEffect(() => {
    if ((isBot || room.hostId === user?.uid) && balls.length === 0) {
      initBalls();
    }
  }, [balls.length, isBot, room.hostId, user?.uid]);

  // Handle Shot Synchronization
  useEffect(() => {
    if (lastShot && engineRef.current && ballsRef.current.length > 0) {
      const cueBall = ballsRef.current[0];
      Matter.Body.applyForce(cueBall, cueBall.position, { x: lastShot.fx, y: lastShot.fy });
      
      const checkStop = setInterval(() => {
        const allStopped = ballsRef.current.every(b => b.speed < 0.1);
        if (allStopped) {
          clearInterval(checkStop);
          setTimeout(handleBallsStopped, 500);
        }
      }, 300);
      return () => clearInterval(checkStop);
    }
  }, [lastShot?.timestamp]);

  const handleBallsStopped = async () => {
    const currentGameState = gameStateRef.current;
    const { balls: currentBalls, playerTypes: currentPlayerTypes, scores: currentScores, currentTurn: currentTurnId } = currentGameState;
    
    if (!isBot && currentTurnId !== user?.uid) return;
    if (!engineRef.current || ballsRef.current.length === 0) return;

    const pocketedThisTurnIndices: number[] = [];
    const newBalls = ballsRef.current.map((b, i) => {
      const wasAlreadyPocketed = currentBalls[i]?.isPocketed || false;
      if (wasAlreadyPocketed) return { x: -100, y: -100, isPocketed: true };

      let isPocketed = false;
      const pockets = [
        { x: 0, y: 0 }, { x: TABLE_WIDTH, y: 0 },
        { x: 0, y: TABLE_HEIGHT / 2 }, { x: TABLE_WIDTH, y: TABLE_HEIGHT / 2 },
        { x: 0, y: TABLE_HEIGHT }, { x: TABLE_WIDTH, y: TABLE_HEIGHT }
      ];
      
      pockets.some(p => {
        const dist = Math.sqrt((b.position.x - p.x)**2 + (b.position.y - p.y)**2);
        if (dist < POCKET_RADIUS * 1.1) { // Slightly more generous pocket detection
          isPocketed = true;
          return true;
        }
        return false;
      });

      // Out of bounds detection (if ball somehow flies off the table)
      if (!isPocketed) {
        if (b.position.x < -BALL_RADIUS || b.position.x > TABLE_WIDTH + BALL_RADIUS ||
            b.position.y < -BALL_RADIUS || b.position.y > TABLE_HEIGHT + BALL_RADIUS) {
          isPocketed = true;
        }
      }

      if (isPocketed) {
        if (i > 0) pocketedThisTurnIndices.push(i);
        return { x: -100, y: -100, isPocketed: true };
      }

      return { 
        x: b.position.x, 
        y: b.position.y, 
        isPocketed: false 
      };
    });

    const cueBallScratched = ballsRef.current[0].position.x < -10 || 
                           ballsRef.current[0].position.x > TABLE_WIDTH + 10 ||
                           ballsRef.current[0].position.y < -10 ||
                           ballsRef.current[0].position.y > TABLE_HEIGHT + 10 ||
                           newBalls[0].isPocketed;

    const eightBallPocketed = newBalls[8].isPocketed && !currentBalls[8].isPocketed;

    let newPlayerTypes = { ...currentPlayerTypes };
    
    // Assign types if first ball pocketed
    if (Object.keys(newPlayerTypes).length === 0 && pocketedThisTurnIndices.length > 0 && !cueBallScratched) {
      const firstBall = pocketedThisTurnIndices[0];
      if (firstBall !== 8) {
        const type = firstBall < 8 ? 'solids' : 'stripes';
        const otherTeamId = currentTeamId === 'teamA' ? 'teamB' : 'teamA';
        
        // Assign type to all members of current team
        teams[currentTeamId].members.forEach((mid: string) => {
          newPlayerTypes[mid] = type;
        });
        // Assign other type to all members of other team
        teams[otherTeamId].members.forEach((mid: string) => {
          newPlayerTypes[mid] = type === 'solids' ? 'stripes' : 'solids';
        });
      }
    }

    const myTypeNow = newPlayerTypes[currentTurnId!];
    const validPocketed = pocketedThisTurnIndices.filter(idx => {
      if (!myTypeNow) return idx !== 8;
      if (myTypeNow === 'solids') return idx < 8;
      return idx > 8;
    });

    const newScores = { ...currentScores };
    if (validPocketed.length > 0 && !cueBallScratched) {
      newScores[currentTurnId!] = (newScores[currentTurnId!] || 0) + validPocketed.length;
    }

    // Reset cue ball if scratched
    if (cueBallScratched) {
      newBalls[0] = { x: TABLE_WIDTH / 2, y: TABLE_HEIGHT * 0.75, isPocketed: false };
    }

    let newWinner = null;
    if (eightBallPocketed) {
      const myBallsCount = currentBalls.filter((b: any, i: number) => {
        if (i === 0 || i === 8) return false;
        if (myTypeNow === 'solids') return i < 8;
        return i > 8;
      }).filter((b: any) => !b.isPocketed).length;

      if (myBallsCount === 0 && !cueBallScratched) {
        newWinner = currentTurnId;
      } else {
        newWinner = playerIds.find(id => id !== currentTurnId) || 'bot';
      }
      soundService.play('win');
    }

    let nextTurnId = currentTurnId;
    let nextTeamId = currentTeamId;
    const newTeams = { ...teams };

    if (!(validPocketed.length > 0 && !cueBallScratched && !eightBallPocketed)) {
      // Switch team
      nextTeamId = currentTeamId === 'teamA' ? 'teamB' : 'teamA';
      // Rotate striker for the team that just finished
      const team = newTeams[currentTeamId];
      team.strikerIndex = (team.strikerIndex + 1) % team.members.length;
      // Set the next turn to the new team's striker
      const nextTeam = newTeams[nextTeamId];
      nextTurnId = nextTeam.members[nextTeam.strikerIndex];
    }

    const nextState = {
      ...currentGameState,
      balls: newBalls,
      currentTurn: nextTurnId,
      isMoving: false,
      scores: newScores,
      winner: newWinner,
      lastShot: null,
      playerTypes: newPlayerTypes,
      teams: newTeams,
      currentTeamId: nextTeamId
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

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isMyTurn || isMoving || winner || balls.length === 0) return;
    setIsAiming(true);
    updateAim(e);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isAiming) updateAim(e);
  };

  const handleMouseUp = () => {
    if (isAiming) shoot();
  };

  const updateAim = (e: React.MouseEvent) => {
    if (balls.length === 0) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const cueBall = balls[0];
    
    const dx = x - cueBall.x;
    const dy = y - cueBall.y;
    const angle = Math.atan2(dy, dx);
    const dist = Math.min(Math.sqrt(dx*dx + dy*dy), 180);
    
    setAimAngle(angle);
    setAimPower(dist / 180);
  };

  const shoot = async (overridePower?: number, overrideAngle?: number) => {
    setIsAiming(false);
    const power = overridePower !== undefined ? overridePower : aimPowerRef.current;
    const angle = overrideAngle !== undefined ? overrideAngle : aimAngleRef.current;

    if (power < 0.05) return;

    const force = power * 0.07;
    const fx = Math.cos(angle) * force;
    const fy = Math.sin(angle) * force;

    soundService.play('move');

    const currentGameState = gameStateRef.current;
    const nextState = {
      ...currentGameState,
      isMoving: true,
      lastShot: { fx, fy, timestamp: Date.now() }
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

  // Bot Logic
  useEffect(() => {
    if (isBot && currentTurn === 'bot' && !isMoving && !winner && balls && balls.length > 0) {
      const botTimer = setTimeout(() => {
        const cueBall = balls[0];
        if (!cueBall) return;

        // Find a target ball
        const targetBallIdx = balls.findIndex((b: any, i: number) => {
          if (i === 0 || b.isPocketed) return false;
          if (!opponentType) return i !== 8;
          if (opponentType === 'solids') return i < 8;
          return i > 8;
        });

        const targetBall = targetBallIdx !== -1 ? balls[targetBallIdx] : balls[8];

        if (targetBall && !targetBall.isPocketed) {
          const dx = targetBall.x - cueBall.x;
          const dy = targetBall.y - cueBall.y;
          const angle = Math.atan2(dy, dx);
          const power = 0.5 + Math.random() * 0.3;
          
          // Visual feedback for bot aiming
          setAimAngle(angle);
          setAimPower(power);
          setIsAiming(true);
          
          setTimeout(() => {
            shoot(power, angle);
          }, 1000);
        }
      }, 2000);
      return () => clearTimeout(botTimer);
    }
  }, [currentTurn, isMoving, winner, isBot, balls?.length, opponentType]);

  return (
    <div className="flex flex-col items-center justify-center h-full p-1 max-w-full overflow-hidden bg-zinc-950/50">
      <div className="mb-2 w-full max-w-[280px]">
        <div className="grid grid-cols-2 gap-2 mb-1">
          {(['teamA', 'teamB'] as const).map((teamKey) => {
            const team = teams[teamKey];
            const isCurrentTeam = currentTeamId === teamKey;
            const representativeId = team.members[0];
            const type = playerTypes[representativeId];
            
            return (
              <div key={teamKey} className={`p-1.5 rounded-xl border transition-all flex flex-col items-center relative min-h-[60px]
                ${isCurrentTeam ? 'border-indigo-500/50 bg-indigo-500/10 shadow-[0_0_15px_rgba(99,102,241,0.15)]' : 'border-zinc-800 opacity-40'}
              `}>
                <div className="flex items-center gap-1 mb-1">
                  <div className={`w-1.5 h-1.5 rounded-full ${teamKey === 'teamA' ? 'bg-indigo-500' : 'bg-rose-500'}`} />
                  <span className="text-[7px] font-black uppercase text-zinc-400">
                    {teamKey === 'teamA' ? 'Equipo 1' : 'Equipo 2'}
                    {team.members.includes(user?.uid) && (
                      <span className="ml-1 text-indigo-400 normal-case">(Tu equipo)</span>
                    )}
                  </span>
                </div>
                
                <div className="flex flex-col items-center w-full mb-1.5">
                  {team.members.map(mid => (
                    <div key={mid} className="flex items-center gap-1 justify-center w-full">
                      {currentTurn === mid && !isMoving && (
                        <motion.div layoutId="striker" className="w-1 h-1 bg-white rounded-full" />
                      )}
                      <span className={`text-[6px] font-bold truncate max-w-[80%] ${currentTurn === mid ? 'text-white' : 'text-zinc-500'}`}>
                        {room.players[mid]?.name || 'Bot'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 mt-auto">
                  <div className="flex flex-col items-center">
                    <span className="text-[14px] font-black text-white leading-none">
                      {getBallsRemaining(representativeId) === 0 ? '🎱' : getBallsRemaining(representativeId)}
                    </span>
                  </div>
                  {type && (
                    <div className="flex items-center gap-1 bg-black/30 px-1 py-0.5 rounded-md border border-white/5">
                      <div className={`w-3 h-3 rounded-full border border-white/20 relative overflow-hidden ${type === 'stripes' ? 'bg-white' : 'bg-indigo-500'}`}>
                        {type === 'stripes' && (
                          <div className="absolute inset-x-0 top-1/4 bottom-1/4 bg-indigo-500" />
                        )}
                      </div>
                      <span className="text-[5px] font-black uppercase text-zinc-400">
                        {type === 'solids' ? 'Lisas' : 'Rayadas'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative bg-emerald-900 rounded-[1.5rem] border-[8px] border-zinc-800 shadow-[0_10px_30px_rgba(0,0,0,0.5)] cursor-crosshair shrink-0"
           onMouseDown={handleMouseDown}
           onMouseMove={handleMouseMove}
           onMouseUp={handleMouseUp}
           style={{ width: TABLE_WIDTH + 16, height: TABLE_HEIGHT + 16 }}>
        
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-800 to-emerald-950 opacity-50 rounded-[1rem]" />

        <canvas 
          ref={canvasRef} 
          width={TABLE_WIDTH} 
          height={TABLE_HEIGHT} 
          className="absolute inset-0 z-10" 
          style={{ width: TABLE_WIDTH, height: TABLE_HEIGHT }}
        />

        {/* Pockets */}
        <div className="absolute top-0 left-0 w-10 h-10 bg-zinc-950 rounded-full -translate-x-1/2 -translate-y-1/2 z-20 shadow-inner border-2 border-zinc-800" />
        <div className="absolute top-0 right-0 w-10 h-10 bg-zinc-950 rounded-full translate-x-1/2 -translate-y-1/2 z-20 shadow-inner border-2 border-zinc-800" />
        <div className="absolute top-1/2 left-0 w-10 h-10 bg-zinc-950 rounded-full -translate-x-1/2 -translate-y-1/2 z-20 shadow-inner border-2 border-zinc-800" />
        <div className="absolute top-1/2 right-0 w-10 h-10 bg-zinc-950 rounded-full translate-x-1/2 -translate-y-1/2 z-20 shadow-inner border-2 border-zinc-800" />
        <div className="absolute bottom-0 left-0 w-10 h-10 bg-zinc-950 rounded-full -translate-x-1/2 translate-y-1/2 z-20 shadow-inner border-2 border-zinc-800" />
        <div className="absolute bottom-0 right-0 w-10 h-10 bg-zinc-950 rounded-full translate-x-1/2 translate-y-1/2 z-20 shadow-inner border-2 border-zinc-800" />

        {/* Target Line (Under balls) */}
        {isAiming && !isMoving && balls[0] && (
          <div className="absolute pointer-events-none z-0" 
               style={{ 
                 left: balls[0].x, 
                 top: balls[0].y,
                 width: 400,
                 height: 1,
                 borderTop: '2px dashed rgba(255,255,255,0.3)',
                 transformOrigin: 'left center',
                 transform: `rotate(${aimAngle * (180/Math.PI)}deg)`
               }} 
          />
        )}

        {/* Cue (Over everything) */}
        {isAiming && !isMoving && balls[0] && (
          <div className="absolute pointer-events-none z-50" 
               style={{ 
                 left: balls[0].x, 
                 top: balls[0].y,
                 width: 200,
                 height: 5,
                 background: 'linear-gradient(to left, #451a03, #92400e, #f59e0b)',
                 borderRadius: '2px',
                 boxShadow: '0 4px 10px rgba(0,0,0,0.5)',
                 transformOrigin: 'left center',
                 transform: `rotate(${(aimAngle + Math.PI) * (180/Math.PI)}deg) translateX(${12 + aimPower * 60}px)`
               }} 
          />
        )}

        {winner && (
          <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-50 backdrop-blur-sm">
            <motion.div initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
              <h2 className="text-4xl font-black text-white mb-4 text-center">¡VICTORIA!</h2>
              <p className="text-xl text-indigo-400 font-bold mb-8 text-center">{room.players[winner]?.name}</p>
              <button onClick={initBalls} className="w-full px-8 py-4 bg-white text-zinc-950 font-black rounded-2xl hover:bg-zinc-200 transition-all shadow-xl">
                JUGAR DE NUEVO
              </button>
            </motion.div>
          </div>
        )}

        {balls.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center z-50">
            <button onClick={initBalls} className="px-8 py-4 bg-indigo-600 text-white font-black rounded-2xl hover:bg-indigo-500 transition-all">
              INICIALIZAR MESA
            </button>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-col items-center gap-2 w-full max-w-[280px]">
        <div className="text-zinc-400 text-[10px] font-black uppercase tracking-[0.2em] text-center px-4">
          {isMoving ? 'Bolas en movimiento...' : isMyTurn ? (
            myType ? `Equipo ${currentTeamId === 'teamA' ? '1' : '2'} (Tu equipo): Vas a ${myType === 'solids' ? 'LISAS' : 'RAYADAS'}` : `Equipo ${currentTeamId === 'teamA' ? '1' : '2'} (Tu equipo): Mete una para elegir tipo`
          ) : isMyTeamTurn ? (
            `Turno de tu equipo (tira ${room.players[currentTurn]?.name || 'Bot'})`
          ) : `Esperando al Equipo ${currentTeamId === 'teamA' ? '1' : '2'}...`}
        </div>
        
        <div className="w-full bg-white/[0.02] rounded-xl p-2 border border-white/5">
          <div className="text-[7px] font-black text-zinc-600 uppercase tracking-widest mb-2 text-center">Bolas en la mesa</div>
          <div className="flex gap-1.5 flex-wrap justify-center">
            {balls && balls.length > 1 && balls.slice(1).map((b: any, i: number) => {
              const ballNum = i + 1;
              const color = BALL_COLORS[ballNum];
              return (
                <div 
                  key={i} 
                  className={`w-4 h-4 rounded-full border border-white/10 transition-all duration-500 relative overflow-hidden flex items-center justify-center
                    ${b.isPocketed ? 'opacity-10 grayscale scale-75' : 'shadow-[0_2px_4px_rgba(0,0,0,0.5)]'}
                  `}
                  style={{ backgroundColor: ballNum > 8 ? '#fff' : color }}
                >
                  {ballNum > 8 && (
                    <div className="absolute inset-x-0 top-1/4 bottom-1/4" style={{ backgroundColor: color }} />
                  )}
                  {!b.isPocketed && (
                    <span className="relative z-10 text-[5px] font-bold text-black/80">{ballNum}</span>
                  )}
                  {!b.isPocketed && (
                    <div className="absolute top-0.5 left-0.5 w-1 h-1 bg-white/40 rounded-full" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
