import { useCallback, useEffect, useRef, useState } from 'react';
import type { PieceSymbol } from 'https://esm.sh/chess.js@1.1.0';
import type { BattleSpeed, GameHudSnapshot, GameMode } from './types/game';
import { soundEngine } from './game/soundEngine';
import { WizardChessSceneManager } from './three/sceneManager';
import { HudOverlay } from './components/HudOverlay';

const INITIAL_HUD: GameHudSnapshot = {
  gameState: 'IDLE',
  turn: 'w',
  inCheck: false,
  checkedKingSquare: null,
  moveCount: 0,
  capturedByWhite: [],
  capturedByBlack: [],
  lastMove: null,
  outcome: null,
  pendingPromotion: null,
  cpuThinking: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<WizardChessSceneManager | null>(null);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [mode, setMode] = useState<GameMode>('1vCPU');
  const [battleSpeed, setBattleSpeed] = useState<BattleSpeed>('cinematic');
  const [muted, setMuted] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const manager = new WizardChessSceneManager(
        mount,
        (snapshot) => setHud(snapshot),
        (err) => setWebglError(err)
      );
      managerRef.current = manager;

      return () => {
        manager.dispose();
        managerRef.current = null;
      };
    } catch {
      setWebglError('3D WebGL rendering is unavailable in this browser environment.');
      return undefined;
    }
  }, []);

  const handleModeChange = useCallback((nextMode: GameMode) => {
    setMode(nextMode);
    managerRef.current?.setMode(nextMode);
  }, []);

  const handleBattleSpeedChange = useCallback((speed: BattleSpeed) => {
    setBattleSpeed(speed);
    managerRef.current?.setBattleSpeed(speed);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleResetCamera = useCallback(() => {
    managerRef.current?.resetCamera();
  }, []);

  const handleNewGame = useCallback(() => {
    managerRef.current?.newGame();
  }, []);

  const handleSelectPromotion = useCallback((piece: PieceSymbol) => {
    managerRef.current?.confirmPromotion(piece);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090a0f]">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="3D Wizard Chess Board"
      />

      {webglError ? (
        <div className="relative z-20 flex h-full w-full items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-white/15 bg-[#12131a] p-6 text-center">
            <h1
              className="text-xl font-semibold text-[#f3efe6]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Wizard Chess
            </h1>
            <p className="mt-2 text-sm text-[#c7c1b5]">{webglError}</p>
          </div>
        </div>
      ) : (
        <HudOverlay
          hud={hud}
          mode={mode}
          battleSpeed={battleSpeed}
          muted={muted}
          onModeChange={handleModeChange}
          onBattleSpeedChange={handleBattleSpeedChange}
          onToggleMute={handleToggleMute}
          onResetCamera={handleResetCamera}
          onNewGame={handleNewGame}
          onSelectPromotion={handleSelectPromotion}
        />
      )}
    </main>
  );
}
