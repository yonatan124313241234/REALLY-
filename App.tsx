import { useState, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { Settings, Volume2, VolumeX, Maximize2, Minimize2, Sparkles, RotateCcw } from 'lucide-react';
import { BIBI_GIFTS, EISENKOT_GIFTS, findGiftByName } from './data/gifts';
import { ContestantColumn } from './components/ContestantColumn';
import { TugOfWarBar } from './components/TugOfWarBar';
import { LiveAlertBanner } from './components/LiveAlertBanner';
import { VictoryModal } from './components/VictoryModal';
import { OperatorDrawer } from './components/OperatorDrawer';
import { GiftDefinition, FloatingParticle, GiftAlert } from './types';
import { sound } from './utils/audio';

export default function App() {
  // Contestant State
  const [bibiScore, setBibiScore] = useState<number>(0);
  const [gadiScore, setGadiScore] = useState<number>(0);
  const [goal, setGoal] = useState<number>(10000);
  const [bibiImage, setBibiImage] = useState<string>('/contestants/bibi.jpg');
  const [gadiImage, setGadiImage] = useState<string>('/contestants/eisenkot.jpg');
  const [winner, setWinner] = useState<'bibi' | 'gadi' | null>(null);

  // Animation triggers
  const [bibiWiggling, setBibiWiggling] = useState<boolean>(false);
  const [gadiWiggling, setGadiWiggling] = useState<boolean>(false);
  const [particles, setParticles] = useState<FloatingParticle[]>([]);
  const [lastAlert, setLastAlert] = useState<GiftAlert | null>(null);

  // Settings & Stream Mode
  const [cleanMode, setCleanMode] = useState<boolean>(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  // Live / TikFinity Connection
  const [username, setUsername] = useState<string>('israel_live');
  const [wsUrl, setWsUrl] = useState<string>('ws://localhost:21213/');
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Floating comic bubble particle spawner
  const spawnParticle = (gift: GiftDefinition, totalPoints: number) => {
    const isBibi = gift.target === 'bibi';
    const id = 'p_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    const sign = totalPoints >= 0 ? '+' : '';
    const pointsText = `${sign}${totalPoints.toLocaleString()}`;

    // Target columns: Bibi is on the right, Gadi is on the left
    const baseX = isBibi ? 68 + (Math.random() * 12 - 6) : 32 + (Math.random() * 12 - 6);
    const baseY = 45 + (Math.random() * 10 - 5);

    const newParticle: FloatingParticle = {
      id,
      target: gift.target,
      pointsText,
      image: gift.image,
      xPercent: baseX,
      yPercent: baseY,
      effect: gift.effect,
    };

    setParticles((prev) => [...prev.slice(-12), newParticle]);

    setTimeout(() => {
      setParticles((prev) => prev.filter((p) => p.id !== id));
    }, 1400);
  };

  // Gift Application Logic
  const handleGiftEvent = useCallback(
    (gift: GiftDefinition, count: number = 1, sender: string = 'צופה בלייב') => {
      if (winner) return;

      const totalPoints = gift.points * count;
      const target = gift.target;

      if (target === 'bibi') {
        setBibiScore((prev) => prev + totalPoints);
        setBibiWiggling(true);
        setTimeout(() => setBibiWiggling(false), 450);
      } else {
        setGadiScore((prev) => prev + totalPoints);
        setGadiWiggling(true);
        setTimeout(() => setGadiWiggling(false), 450);
      }

      // Audio & VFX
      if (gift.effect === 'mega') {
        sound.playMega();
        confetti({
          particleCount: 75,
          spread: 80,
          origin: { x: target === 'bibi' ? 0.75 : 0.25, y: 0.5 },
        });
      } else if (gift.effect === 'confetti') {
        sound.playCoin(700);
        confetti({
          particleCount: 45,
          spread: 60,
          origin: { x: target === 'bibi' ? 0.75 : 0.25, y: 0.5 },
        });
      } else if (gift.effect === 'shake') {
        sound.playCoin(500);
      } else {
        sound.playPop(target === 'bibi' ? 440 : 520);
      }

      spawnParticle(gift, totalPoints);

      setLastAlert({
        id: 'alert_' + Date.now(),
        sender,
        giftName: gift.name,
        count,
        target,
        points: totalPoints,
        icon: gift.image,
      });
    },
    [winner]
  );

  // Check victory condition
  useEffect(() => {
    if (winner) return;

    if (bibiScore >= goal) {
      setWinner('bibi');
    } else if (gadiScore >= goal) {
      setWinner('gadi');
    }
  }, [bibiScore, gadiScore, goal, winner]);

  // TikFinity WebSocket connector
  const connectWebSocket = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
    }

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onclose = () => {
        setWsConnected(false);
      };

      ws.onerror = () => {
        setWsConnected(false);
      };

      ws.onmessage = (event) => {
        try {
          const packet = JSON.parse(event.data);
          const eventType = packet.event || packet.type;
          const payload = packet.data || packet;

          // Follow event: +2 to Bibi as specified
          if (eventType === 'follow' || eventType === 'user_follow') {
            const followGift = BIBI_GIFTS.find((g) => g.id === 'follow');
            if (followGift) {
              const sender = payload.nickname || payload.uniqueId || 'עוקב חדש';
              handleGiftEvent(followGift, 1, sender);
            }
          }

          // Gift event
          if (eventType === 'gift') {
            if (payload.giftType === 1 && payload.repeatEnd === false) {
              return; // Wait for repeat streak to complete
            }

            const giftName = payload.giftName || payload.name || '';
            const repeatCount = Number(payload.repeatCount || payload.count || 1);
            const sender = payload.nickname || payload.uniqueId || 'צופה בלייב';

            const matchedGift = findGiftByName(giftName);
            if (matchedGift) {
              handleGiftEvent(matchedGift, repeatCount, sender);
            } else {
              // Unmapped gift: show alert
              setLastAlert({
                id: 'unmapped_' + Date.now(),
                sender,
                giftName,
                count: repeatCount,
                target: 'bibi',
                points: 0,
                icon: '/gifts/rose.webp',
              });
            }
          }
        } catch {}
      };
    } catch {}
  }, [wsUrl, handleGiftEvent]);

  useEffect(() => {
    connectWebSocket();
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }
    };
  }, [connectWebSocket]);

  // Sound toggle handler
  const handleToggleSound = () => {
    sound.enabled = !soundEnabled;
    setSoundEnabled(!soundEnabled);
  };

  // Reset battle scores
  const handleReset = () => {
    setBibiScore(0);
    setGadiScore(0);
    setWinner(null);
    setLastAlert(null);
    setParticles([]);
  };

  // Adjust score manually
  const handleAdjustScore = (target: 'bibi' | 'gadi', delta: number) => {
    if (target === 'bibi') {
      setBibiScore((prev) => Math.max(0, prev + delta));
    } else {
      setGadiScore((prev) => Math.max(0, prev + delta));
    }
  };

  // Trigger random wave of gifts for testing
  const handleTriggerWave = () => {
    if (winner) return;
    const allGifts = [...BIBI_GIFTS, ...EISENKOT_GIFTS];
    const demoUsers = ['דניאל_VIP', 'נועה_TLV', 'אורן_100', 'עדן_כהן', 'שגיא_גיימר', 'מיכל_ישראל'];

    let delay = 0;
    for (let i = 0; i < 7; i++) {
      const randomGift = allGifts[Math.floor(Math.random() * allGifts.length)];
      const randomUser = demoUsers[Math.floor(Math.random() * demoUsers.length)];
      setTimeout(() => {
        handleGiftEvent(randomGift, 1, randomUser);
      }, delay);
      delay += 160;
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between p-2 sm:p-4 md:p-5 relative overflow-x-hidden bg-gradient-to-b from-[#38bdf8] via-[#bae6fd] to-[#fef08a] select-none">
      {/* Background Halftone Comic Dots Pattern */}
      <div className="fixed inset-0 halftone-dots pointer-events-none z-0" />

      {/* Floating Animated Particles Layer */}
      <div className="fixed inset-0 pointer-events-none z-40 overflow-hidden">
        {particles.map((p) => {
          const isBibi = p.target === 'bibi';
          return (
            <div
              key={p.id}
              className={`comic-float absolute flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border-3 border-[#1e1b18] shadow-[0_4px_0_#1e1b18] font-secular text-xl sm:text-2xl text-white comic-text-stroke ${
                isBibi ? 'bg-sky-500' : 'bg-orange-500'
              }`}
              style={{
                left: `${p.xPercent}%`,
                top: `${p.yPercent}%`,
              }}
            >
              <img src={p.image} alt="" className="w-8 h-8 object-contain drop-shadow" />
              <span>{p.pointsText}</span>
              {p.effect === 'mega' && <span className="text-yellow-300">💥 BOOM!</span>}
            </div>
          );
        })}
      </div>

      {/* TOP STREAM CONTROLS BAR (Collapsible in Clean OBS Mode) */}
      {!cleanMode && (
        <header className="relative z-30 w-full max-w-7xl mx-auto flex items-center justify-between mb-2 px-1 text-xs sm:text-sm font-black">
          {/* Live Status Tag */}
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 bg-rose-500 text-white px-3 py-1 rounded-full border-2 border-[#1e1b18] shadow-[0_2.5px_0_#1e1b18]">
              <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping" />
              <span>LIVE בשידור</span>
            </span>
            <span
              className="bg-white/95 text-ink px-3 py-1 rounded-full border-2 border-[#1e1b18] shadow-[0_2.5px_0_#1e1b18] font-mono text-xs"
              dir="ltr"
            >
              @{username}
            </span>
            <span
              className={`hidden sm:inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-black ${
                wsConnected
                  ? 'bg-emerald-300 text-emerald-950 border-[#1e1b18]'
                  : 'bg-amber-200 text-amber-950 border-[#1e1b18]'
              }`}
            >
              {wsConnected ? 'TikFinity פעיל ✅' : 'מצב סימולציה / TikFinity'}
            </span>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTriggerWave}
              title="הפעל גל מתנות לבדיקה"
              className="comic-btn px-3 py-1.5 rounded-xl bg-yellow-300 text-ink flex items-center gap-1.5 cursor-pointer font-black text-xs"
            >
              <Sparkles size={14} />
              <span className="hidden sm:inline">גל מתנות</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              title={soundEnabled ? 'השתק צלילים' : 'הפעל צלילים'}
              className="comic-btn w-8 h-8 rounded-xl bg-white text-ink flex items-center justify-center cursor-pointer"
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} className="text-rose-500" />}
            </button>

            <button
              type="button"
              onClick={() => setCleanMode(true)}
              title="מצב שידור נקי (ללא כפתורים עליונים)"
              className="comic-btn px-2.5 py-1.5 rounded-xl bg-white text-ink flex items-center gap-1 cursor-pointer text-xs"
            >
              <Maximize2 size={14} />
              <span className="hidden sm:inline">מסך נקי לשידור</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              title="פתח פאנל ניהול והגדרות"
              className="comic-btn px-3 py-1.5 rounded-xl bg-sky-200 text-ink flex items-center gap-1.5 cursor-pointer font-black text-xs"
            >
              <Settings size={15} />
              <span>הגדרות</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              title="איפוס ניקוד ל-0"
              className="comic-btn w-8 h-8 rounded-xl bg-rose-200 hover:bg-rose-300 text-ink flex items-center justify-center cursor-pointer"
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </header>
      )}

      {/* When in Clean Mode: Minimal floating un-hide button in corner */}
      {cleanMode && (
        <button
          type="button"
          onClick={() => setCleanMode(false)}
          title="צא ממצב שידור נקי"
          className="fixed top-2 left-2 z-50 comic-btn bg-white/90 text-ink px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 opacity-40 hover:opacity-100 transition-opacity cursor-pointer"
        >
          <Minimize2 size={14} />
          <span>החזר כפתורים</span>
        </button>
      )}

      {/* TOP HEADER: GOAL BANNER & TUG OF WAR METER (NO "מי ינצח") */}
      <section className="relative z-20 w-full max-w-6xl mx-auto mb-2 sm:mb-3">
        <TugOfWarBar bibiScore={bibiScore} gadiScore={gadiScore} goal={goal} />
      </section>

      {/* LIVE DONATION SPEECH BUBBLE ALERT */}
      <section className="relative z-20 w-full max-w-2xl mx-auto mb-2">
        <LiveAlertBanner lastAlert={lastAlert} />
      </section>

      {/* ================================================================= */}
      {/* MAIN BATTLE ARENA: FULL SCREEN SPREAD (BIBI VS EISENKOT)          */}
      {/* ================================================================= */}
      <main className="relative z-10 w-full max-w-[1700px] mx-auto flex-1 flex flex-col lg:flex-row items-stretch justify-center gap-4 sm:gap-6 my-auto">
        {/* CENTER VS EMBLEM (Floating between the two columns) */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-25 pointer-events-none hidden lg:block">
          <div className="w-18 h-18 rounded-3xl bg-yellow-300 comic-box-gold flex items-center justify-center animate-bounce-gentle">
            <span className="font-secular text-4xl text-rose-500 comic-text-stroke tracking-tighter">
              VS
            </span>
          </div>
        </div>

        {/* RIGHT COLUMN (In RTL): BIBI (ביבי) */}
        <ContestantColumn
          name="ביבי"
          keyName="bibi"
          image={bibiImage}
          score={bibiScore}
          goal={goal}
          isLeader={bibiScore > gadiScore}
          gifts={BIBI_GIFTS}
          onTriggerGift={(gift) => handleGiftEvent(gift, 1, 'בדיקה')}
          isWiggling={bibiWiggling}
          onImageChange={setBibiImage}
        />

        {/* MOBILE CENTER VS DIVIDER */}
        <div className="lg:hidden flex items-center justify-center my-[-4px] z-20">
          <div className="w-12 h-12 rounded-2xl bg-yellow-300 comic-box flex items-center justify-center animate-bounce-gentle">
            <span className="font-secular text-2xl text-rose-500 comic-text-stroke">VS</span>
          </div>
        </div>

        {/* LEFT COLUMN (In RTL): GADI EISENKOT (גדי אייזנקוט) */}
        <ContestantColumn
          name="גדי אייזנקוט"
          keyName="gadi"
          image={gadiImage}
          score={gadiScore}
          goal={goal}
          isLeader={gadiScore > bibiScore}
          gifts={EISENKOT_GIFTS}
          onTriggerGift={(gift) => handleGiftEvent(gift, 1, 'בדיקה')}
          isWiggling={gadiWiggling}
          onImageChange={setGadiImage}
        />
      </main>

      {/* VICTORY OVERLAY MODAL */}
      {winner && (
        <VictoryModal
          winner={winner}
          winnerImage={winner === 'bibi' ? bibiImage : gadiImage}
          winnerScore={winner === 'bibi' ? bibiScore : gadiScore}
          goal={goal}
          onReset={handleReset}
        />
      )}

      {/* OPERATOR SETTINGS DRAWER */}
      <OperatorDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        username={username}
        onUsernameChange={setUsername}
        wsUrl={wsUrl}
        onWsUrlChange={setWsUrl}
        wsConnected={wsConnected}
        onReconnectWs={connectWebSocket}
        goal={goal}
        onGoalChange={setGoal}
        bibiScore={bibiScore}
        gadiScore={gadiScore}
        onAdjustScore={handleAdjustScore}
        onReset={handleReset}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        bibiImage={bibiImage}
        onBibiImageChange={setBibiImage}
        gadiImage={gadiImage}
        onGadiImageChange={setGadiImage}
        bibiGifts={BIBI_GIFTS}
        gadiGifts={EISENKOT_GIFTS}
        onTriggerGift={(gift) => handleGiftEvent(gift, 1, 'פאנל ניהול')}
        onTriggerWave={handleTriggerWave}
      />
    </div>
  );
}
