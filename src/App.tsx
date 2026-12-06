import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_RULES,
  DEFAULT_STATS,
  initial,
  jump,
  score,
  speedOf,
  step,
  type CarStats,
  type Rules,
  type State,
} from './game/engine';
import { CARS, carById, type CarId } from './game/cars';
import { GameAudio } from './game/audio';
import { draw, paletteNames, sceneryPalette, type Palette } from './game/render';
import {
  DEFAULT_SETTINGS,
  MODE_LABEL,
  RACE_DISTANCE,
  SCENERY_LABEL,
  START_RATING,
  WIN_BONUS,
  eloDelta,
  type Mode,
  type Room,
  type RoomPlayer,
  type RoomSettings,
  type Scenery,
} from './game/match';
import {
  EFFECT_CATALOG,
  SKIN_CATALOG,
  TIERS,
  WHEEL_CATALOG,
  getRankInfo,
  rollChestRewards,
  type ChestRewardItem,
  type PendingChest,
} from './game/ranks';
import { MISSIONS, type MissionProgress } from './game/missions';
import {
  NAME_RE,
  addFriendByUid,
  ensureProfile,
  findByPublicId,
  firebaseConfigured,
  getPublicProfileByUid,
  saveProgress,
  setUsername,
  signInGoogle,
  signOutGoogle,
  watchAuth,
  type AuthUser,
  type PublicProfile,
} from './lib/firebase';
import { MatchRunner, type BoardRow } from './lib/matchRunner';
import {
  createRoom,
  enterQueue,
  joinRoom,
  leaveQueue,
  leaveRoom,
  quickJoin,
  resetRoomToLobby,
  startMatch,
  tryMatch,
  updateSettings,
  watchQueue,
  watchRoom,
} from './lib/rooms';
import { ChestModal } from './components/ChestModal';
import {
  IconChest,
  IconCrown,
  IconGarage,
  IconPalette,
  IconTarget,
  IconTrophy,
  IconUsers,
  RankBadge,
} from './components/Icons';

const STORE = {
  best: 'street-detours-best',
  wallet: 'street-detours-wallet',
  trophies: 'street-detours-trophies',
  exp: 'street-detours-exp',
  owned: 'street-detours-owned',
  car: 'street-detours-car',
  ownedSkins: 'street-detours-owned-skins',
  skin: 'street-detours-skin',
  ownedWheels: 'street-detours-owned-wheels',
  wheel: 'street-detours-wheel',
  ownedEffects: 'street-detours-owned-effects',
  effect: 'street-detours-effect',
  missions: 'street-detours-missions',
  claimedMissions: 'street-detours-claimed-missions',
  chests: 'street-detours-chests',
} as const;

const RENAME_COST = 1000;
const MODE_TITLE = {
  solo: 'Livre',
  noCoin: 'Sem Moedas',
  online: 'Online',
  ranked: 'Ranqueada',
} as const;

type GameMode = keyof typeof MODE_TITLE;
type Screen = 'home' | 'garage' | 'customize' | 'missions' | 'social' | 'rank' | 'playing' | 'over';
type OnlineView = null | 'menu' | 'join' | 'lobby' | 'queue';
type Outcome = {
  score: number;
  coins: number;
  drift: number;
  best: boolean;
  noCoin: boolean;
  earnedExp: number;
  earnedTrophies: number;
  online: {
    won: boolean;
    winner: string;
    ranked: boolean;
    delta: number;
    rating: number;
    bonus: number;
    roomCode: string;
    canReturnLobby: boolean;
  } | null;
};

const read = (k: string, d = 0) => Number(localStorage.getItem(k)) || d;
const readList = (k: string, d: string[]) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null');
    return Array.isArray(v) ? v : d;
  } catch {
    return d;
  }
};
const readJson = <T,>(k: string, d: T): T => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null');
    return v && typeof v === 'object' ? (v as T) : d;
  } catch {
    return d;
  }
};

function palette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  return Object.fromEntries(paletteNames.map((n) => [n, css.getPropertyValue(`--${n}`).trim()])) as Palette;
}

const statsOf = (id: CarId): CarStats => {
  const c = carById(id);
  return { maxSpeed: c.maxSpeed, turn: c.turn, drift: c.drift };
};

export function App() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const [screen, setScreen] = useState<Screen>('home');
  const [mode, setMode] = useState<GameMode>('solo');
  const [scenery, setScenery] = useState<Scenery>('day');
  const [best, setBest] = useState(() => read(STORE.best));
  const [wallet, setWallet] = useState(() => read(STORE.wallet));
  const [trophies, setTrophies] = useState(() => read(STORE.trophies));
  const [exp, setExp] = useState(() => read(STORE.exp));

  const [owned, setOwned] = useState<CarId[]>(() => readList(STORE.owned, ['skyline']) as CarId[]);
  const [selected, setSelected] = useState<CarId>(() => {
    const s = localStorage.getItem(STORE.car) as CarId | null;
    return s && CARS.some((c) => c.id === s) ? s : 'skyline';
  });
  const [preview, setPreview] = useState<CarId>(selected);

  const [ownedSkins, setOwnedSkins] = useState<string[]>(() => readList(STORE.ownedSkins, ['default']));
  const [selectedSkin, setSelectedSkin] = useState<string>(() => localStorage.getItem(STORE.skin) || 'default');
  const [ownedWheels, setOwnedWheels] = useState<string[]>(() => readList(STORE.ownedWheels, ['stock']));
  const [selectedWheel, setSelectedWheel] = useState<string>(() => localStorage.getItem(STORE.wheel) || 'stock');
  const [ownedEffects, setOwnedEffects] = useState<string[]>(() => readList(STORE.ownedEffects, ['none']));
  const [selectedEffect, setSelectedEffect] = useState<string>(() => localStorage.getItem(STORE.effect) || 'none');
  const [customTab, setCustomTab] = useState<'skins' | 'wheels' | 'effects'>('skins');

  const [missionProg, setMissionProg] = useState<MissionProgress>(() =>
    readJson<MissionProgress>(STORE.missions, { distance: 0, coins: 0, drift: 0, jumps: 0, wins: 0, games: 0 })
  );
  const [claimedMissions, setClaimedMissions] = useState<string[]>(() => readList(STORE.claimedMissions, []));
  const [chests, setChests] = useState<PendingChest[]>(() => readJson<PendingChest[]>(STORE.chests, []));
  const [activeChest, setActiveChest] = useState<{ chest: PendingChest; rewards: ChestRewardItem[] } | null>(null);

  const [hud, setHud] = useState({ score: 0, coins: 0, drift: 0, kmh: 0, go: 0, board: [] as BoardRow[] });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [muted, setMuted] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [username, setUserName] = useState<string | null>(null);
  const [publicId, setPublicId] = useState('');
  const [rating, setRating] = useState(START_RATING);
  const [friendUids, setFriendUids] = useState<string[]>([]);
  const [friendsList, setFriendsList] = useState<PublicProfile[]>([]);

  const [accountOpen, setAccountOpen] = useState(false);
  const [nameModal, setNameModal] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameErr, setNameErr] = useState('');
  const [searchId, setSearchId] = useState('');
  const [found, setFound] = useState<PublicProfile | null | 'none'>(null);
  const [searchErr, setSearchErr] = useState('');
  const [friendMsg, setFriendMsg] = useState('');

  const [online, setOnline] = useState<OnlineView>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState('');
  const [netErr, setNetErr] = useState('');
  const [netBusy, setNetBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const cloudReady = firebaseConfigured();
  const rankInfo = useMemo(() => getRankInfo(exp), [exp]);

  const ref = useRef({
    state: initial(false, statsOf(selected)),
    keys: new Set<string>(),
    touch: 0,
    driftTouch: false,
    screen: 'home' as Screen,
    mode: 'solo' as GameMode,
    scenery: 'day' as Scenery,
    best,
    wallet,
    trophies,
    exp,
    owned,
    car: selected,
    ownedSkins,
    selectedSkin,
    ownedWheels,
    selectedWheel,
    ownedEffects,
    selectedEffect,
    palette: null as Palette | null,
    audio: null as GameAudio | null,
    runner: null as MatchRunner | null,
    uid: null as string | null,
    name: 'Piloto',
    rating,
    room: null as Room | null,
  });

  ref.current.screen = screen;
  ref.current.mode = mode;
  ref.current.scenery = scenery;
  ref.current.best = best;
  ref.current.wallet = wallet;
  ref.current.trophies = trophies;
  ref.current.exp = exp;
  ref.current.owned = owned;
  ref.current.car = screen === 'garage' ? preview : selected;
  ref.current.ownedSkins = ownedSkins;
  ref.current.selectedSkin = selectedSkin;
  ref.current.ownedWheels = ownedWheels;
  ref.current.selectedWheel = selectedWheel;
  ref.current.ownedEffects = ownedEffects;
  ref.current.selectedEffect = selectedEffect;
  ref.current.uid = user?.uid ?? null;
  ref.current.name = username ?? user?.displayName?.split(' ')[0] ?? 'Piloto';
  ref.current.rating = rating;
  ref.current.room = room;

  useEffect(() => { localStorage.setItem(STORE.missions, JSON.stringify(missionProg)); }, [missionProg]);
  useEffect(() => { localStorage.setItem(STORE.claimedMissions, JSON.stringify(claimedMissions)); }, [claimedMissions]);
  useEffect(() => { localStorage.setItem(STORE.chests, JSON.stringify(chests)); }, [chests]);

  const audio = () => (ref.current.audio ??= new GameAudio());

  const syncCloud = useCallback(
    (patch: {
      wallet?: number;
      trophies?: number;
      exp?: number;
      owned?: CarId[];
      selected?: CarId;
      ownedSkins?: string[];
      selectedSkin?: string;
      ownedWheels?: string[];
      selectedWheel?: string;
      ownedEffects?: string[];
      selectedEffect?: string;
      best?: number;
      rating?: number;
    }) => {
      const uid = ref.current.uid;
      if (!uid) return;
      const w = patch.wallet ?? ref.current.wallet;
      const tr = patch.trophies ?? ref.current.trophies;
      const ex = patch.exp ?? ref.current.exp;
      const o = patch.owned ?? ref.current.owned;
      const s = patch.selected ?? selected;
      const os = patch.ownedSkins ?? ref.current.ownedSkins;
      const ss = patch.selectedSkin ?? ref.current.selectedSkin;
      const ow = patch.ownedWheels ?? ref.current.ownedWheels;
      const sw = patch.selectedWheel ?? ref.current.selectedWheel;
      const oe = patch.ownedEffects ?? ref.current.ownedEffects;
      const se = patch.selectedEffect ?? ref.current.selectedEffect;
      const b = patch.best ?? ref.current.best;
      const r = patch.rating ?? ref.current.rating;
      void saveProgress(uid, {
        wallet: w, trophies: tr, exp: ex, owned: o, selected: s,
        ownedSkins: os, selectedSkin: ss, ownedWheels: ow, selectedWheel: sw,
        ownedEffects: oe, selectedEffect: se, best: b, rating: r,
      }).catch(() => {});
    },
    [selected]
  );

  useEffect(() => {
    if (!friendUids.length) { setFriendsList([]); return; }
    let alive = true;
    void Promise.all(friendUids.map((id) => getPublicProfileByUid(id).catch(() => null))).then((res) => {
      if (!alive) return;
      setFriendsList(res.filter((p): p is PublicProfile => p !== null));
    });
    return () => { alive = false; };
  }, [friendUids]);

  useEffect(() => {
    if (!cloudReady) return;
    let alive = true;
    let unsub: (() => void) | undefined;
    void watchAuth(async (u) => {
      if (!alive) return;
      setUser(u);
      if (!u) { setUserName(null); setPublicId(''); setFriendUids([]); return; }
      try {
        const p = await ensureProfile(u.uid, {
          wallet: ref.current.wallet, trophies: ref.current.trophies, exp: ref.current.exp,
          owned: ref.current.owned, selected, ownedSkins: ref.current.ownedSkins,
          selectedSkin: ref.current.selectedSkin, ownedWheels: ref.current.ownedWheels,
          selectedWheel: ref.current.selectedWheel, ownedEffects: ref.current.ownedEffects,
          selectedEffect: ref.current.selectedEffect, best: ref.current.best, rating: ref.current.rating,
        });
        if (!alive) return;
        const mergedBest = Math.max(ref.current.best, p.best);
        const mergedWallet = Math.max(ref.current.wallet, p.wallet);
        const mergedTrophies = Math.max(ref.current.trophies, p.trophies ?? 0);
        const mergedExp = Math.max(ref.current.exp, p.exp ?? 0);
        const mergedOwned = Array.from(new Set([...ref.current.owned, ...p.owned])) as CarId[];
        const mergedSkins = Array.from(new Set([...ref.current.ownedSkins, ...(p.ownedSkins ?? ['default'])]));
        const mergedWheels = Array.from(new Set([...ref.current.ownedWheels, ...(p.ownedWheels ?? ['stock'])]));
        const mergedEffects = Array.from(new Set([...ref.current.ownedEffects, ...(p.ownedEffects ?? ['none'])]));
        const sel = CARS.some((c) => c.id === p.selected) ? (p.selected as CarId) : selected;

        setUserName(p.username); setPublicId(p.publicId); setFriendUids(p.friends ?? []);
        setBest(mergedBest); setWallet(mergedWallet); setTrophies(mergedTrophies); setExp(mergedExp);
        setOwned(mergedOwned); setSelected(sel); setPreview(sel);
        setOwnedSkins(mergedSkins); setSelectedSkin(p.selectedSkin ?? selectedSkin);
        setOwnedWheels(mergedWheels); setSelectedWheel(p.selectedWheel ?? selectedWheel);
        setOwnedEffects(mergedEffects); setSelectedEffect(p.selectedEffect ?? selectedEffect);
        setRating(p.rating ?? START_RATING);

        localStorage.setItem(STORE.best, String(mergedBest));
        localStorage.setItem(STORE.wallet, String(mergedWallet));
        localStorage.setItem(STORE.trophies, String(mergedTrophies));
        localStorage.setItem(STORE.exp, String(mergedExp));
        localStorage.setItem(STORE.owned, JSON.stringify(mergedOwned));
        localStorage.setItem(STORE.car, sel);
        localStorage.setItem(STORE.ownedSkins, JSON.stringify(mergedSkins));
        localStorage.setItem(STORE.ownedWheels, JSON.stringify(mergedWheels));
        localStorage.setItem(STORE.ownedEffects, JSON.stringify(mergedEffects));

        if (!p.username) { setNameInput(''); setNameErr(''); setNameModal(true); }
        void saveProgress(u.uid, {
          wallet: mergedWallet, trophies: mergedTrophies, exp: mergedExp, owned: mergedOwned, selected: sel,
          ownedSkins: mergedSkins, selectedSkin: p.selectedSkin ?? selectedSkin,
          ownedWheels: mergedWheels, selectedWheel: p.selectedWheel ?? selectedWheel,
          ownedEffects: mergedEffects, selectedEffect: p.selectedEffect ?? selectedEffect,
          best: mergedBest, rating: p.rating ?? START_RATING,
        }).catch(() => {});
      } catch (e) { setNetErr((e as Error).message); }
    }).then((fn) => { if (alive) unsub = fn; else fn(); });
    return () => { alive = false; unsub?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudReady]);

  const grantRewards = useCallback(
    (addExp: number, addCoins: number, addTrophies = 0) => {
      const prevRank = getRankInfo(ref.current.exp);
      const nextExp = Math.max(0, ref.current.exp + addExp);
      const nextRank = getRankInfo(nextExp);
      const nextWallet = Math.max(0, ref.current.wallet + addCoins);
      const nextTrophies = Math.max(0, ref.current.trophies + addTrophies);

      setExp(nextExp); setWallet(nextWallet); setTrophies(nextTrophies);
      localStorage.setItem(STORE.exp, String(nextExp));
      localStorage.setItem(STORE.wallet, String(nextWallet));
      localStorage.setItem(STORE.trophies, String(nextTrophies));

      if (nextRank.tierIndex > prevRank.tierIndex) {
        const newChest: PendingChest = {
          id: `chest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tier: nextRank.tier.id,
          title: `Promoção para ${nextRank.tier.name}!`,
        };
        setChests((prev) => [...prev, newChest]);
      }
      syncCloud({ exp: nextExp, wallet: nextWallet, trophies: nextTrophies });
    },
    [syncCloud]
  );

  const launch = useCallback(
    (next: GameMode, runner: MatchRunner | null, rules: Rules = DEFAULT_RULES, sc: Scenery = ref.current.scenery) => {
      const a = audio(); a.start(); a.reset();
      ref.current.runner?.disconnect(); ref.current.runner = runner;
      ref.current.keys.clear(); ref.current.touch = 0; ref.current.driftTouch = false;
      setMode(next); setScenery(sc); setOnline(null);
      ref.current.state = initial(next === 'noCoin', statsOf(selected), rules);
      setOutcome(null);
      setHud({ score: 0, coins: 0, drift: 0, kmh: 0, go: runner ? 3 : 0, board: [] });
      setScreen('playing');
    },
    [selected]
  );

  const finish = useCallback(
    (s: State, winnerUid: string | null) => {
      const runner = ref.current.runner;
      ref.current.runner = null;
      runner?.disconnect();
      const sc = score(s);
      const dist = Math.floor(s.car.z);
      const driftVal = Math.floor(s.driftPts);
      const isOnline = Boolean(runner);
      const won = Boolean(runner && winnerUid === runner.uid);
      const ranked = Boolean(runner?.room.ranked);

      setMissionProg((prev) => ({
        distance: prev.distance + dist,
        coins: prev.coins + s.coins,
        drift: prev.drift + driftVal,
        jumps: prev.jumps + (s.jumps > 0 ? 1 : 0) + Math.floor(dist / 250),
        wins: prev.wins + (won ? 1 : 0),
        games: prev.games + 1,
      }));

      const baseExp = Math.max(15, Math.floor(sc / 14) + s.coins * 2 + (won ? 95 : isOnline ? 35 : 0));
      const trophyDelta = ranked ? (won ? 28 : -14) : won ? 12 : 0;
      const bonus = won ? WIN_BONUS : 0;
      const totalCoins = s.coins + bonus;
      const isBest = !isOnline && sc > ref.current.best;
      const nextBest = isBest ? sc : ref.current.best;
      if (isBest) { setBest(nextBest); localStorage.setItem(STORE.best, String(nextBest)); }

      let delta = 0;
      let nextRating = ref.current.rating;
      if (ranked && runner) {
        const opp = Object.entries(runner.room.players).find(([id]) => id !== runner.uid)?.[1];
        delta = eloDelta(ref.current.rating, opp?.rating ?? START_RATING, won);
        nextRating = Math.max(100, ref.current.rating + delta);
        setRating(nextRating);
      }

      grantRewards(baseExp, totalCoins, trophyDelta);
      syncCloud({ best: nextBest, rating: nextRating });

      const winnerName = winnerUid ? (runner?.room.players[winnerUid]?.name ?? 'Piloto') : 'Ninguém';
      setOutcome({
        score: sc, coins: s.coins, drift: driftVal, best: isBest, noCoin: s.noCoin,
        earnedExp: baseExp, earnedTrophies: trophyDelta,
        online: runner ? {
          won, winner: winnerName, ranked, delta, rating: nextRating, bonus,
          roomCode: runner.room.code, canReturnLobby: !ranked,
        } : null,
      });
      setScreen('over');
    },
    [grantRewards, syncCloud]
  );

  useEffect(() => {
    if (!roomCode) { setRoom(null); return; }
    let alive = true;
    let unsub: (() => void) | undefined;
    void watchRoom(roomCode, (r) => {
      if (!alive) return;
      setRoom(r);
      if (!r) { setRoomCode(null); setOnline(null); setNetErr('A sala foi fechada.'); return; }
      if (r.status === 'lobby' && ref.current.screen === 'over') {
        setOutcome(null); setOnline('lobby'); setScreen('home'); return;
      }
      if (r.status === 'playing' && ref.current.screen !== 'playing' && ref.current.uid) {
        const uid = ref.current.uid;
        const runner = new MatchRunner(r, uid, (winner) => finish(ref.current.state, winner));
        void runner.connect();
        const rules: Rules = { jump: r.settings.jump, drift: r.settings.drift, spacing: 52 };
        launch(r.ranked ? 'ranked' : 'online', runner, rules, r.settings.scenery);
      }
    }).then((fn) => { if (alive) unsub = fn; else fn(); });
    return () => { alive = false; unsub?.(); };
  }, [roomCode, finish, launch]);

  useEffect(() => {
    if (online !== 'queue' || !user) return;
    let alive = true;
    let unsub: (() => void) | undefined;
    void watchQueue(user.uid, (code) => {
      if (!alive || !code) return;
      void leaveQueue(user.uid).catch(() => {});
      setRoomCode(code);
    }).then((fn) => { if (alive) unsub = fn; else fn(); });
    const timer = window.setInterval(() => void tryMatch(user.uid, ref.current.exp).catch(() => {}), 1400);
    return () => { alive = false; window.clearInterval(timer); unsub?.(); };
  }, [online, user]);

  useEffect(() => {
    const cvs = canvas.current, box = wrap.current;
    if (!cvs || !box) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ref.current.palette = palette(box);
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cvs.width = Math.floor(box.clientWidth * dpr);
      cvs.height = Math.floor(box.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    let last = performance.now(), uiAt = 0, raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const r = ref.current;
      const { keys, screen: sc } = r;
      const s = r.state;
      const kSteer = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
      const steer = Math.max(-1, Math.min(1, kSteer + r.touch));
      const drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('ArrowDown') || keys.has('KeyS') || r.driftTouch;
      const runner = r.runner;
      const go = runner ? runner.countdown(now) : 0;

      if (sc === 'playing' && go === 0) {
        step(s, dt, { steer, drift }, runner?.rng);
        s.events.splice(0).forEach((ev) => r.audio?.handle(ev));
        if (runner) {
          runner.tick(s, r.name, r.car, { skin: r.selectedSkin, wheel: r.selectedWheel, effect: r.selectedEffect }, now);
          if (runner.room.settings.mode === 'race' && s.car.z >= RACE_DISTANCE)
            runner.tick(s, r.name, r.car, { skin: r.selectedSkin, wheel: r.selectedWheel, effect: r.selectedEffect }, now + 1000);
        } else if (s.over) { finish(s, null); }
      } else if (sc === 'playing') {
        s.time += dt;
        runner?.tick(s, r.name, r.car, { skin: r.selectedSkin, wheel: r.selectedWheel, effect: r.selectedEffect }, now);
      } else if (sc !== 'over') { s.time += dt; }

      const max = carById(r.car).maxSpeed;
      r.audio?.update(speedOf(s.car) / max, s.drifting, s.car.air, sc === 'playing' && !s.over && go === 0);

      if (now - uiAt > 75 && sc === 'playing') {
        uiAt = now;
        setHud({
          score: score(s), coins: s.coins, drift: Math.floor(s.driftPts),
          kmh: Math.round(speedOf(s.car) * 3.6), go, board: runner ? runner.board() : [],
        });
      }
      if (r.palette) {
        const pal = sceneryPalette(r.palette, r.scenery);
        const menuLike = sc === 'home' || sc === 'garage' || sc === 'customize' || sc === 'missions' || sc === 'social' || sc === 'rank';
        draw(ctx, s, box.clientWidth, box.clientHeight, pal, menuLike, r.car, sc === 'garage' || sc === 'customize' ? 0.14 : 0,
          runner ? runner.ghosts(now) : [], { skinId: r.selectedSkin, wheelId: r.selectedWheel, effectId: r.selectedEffect });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const prevent = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (prevent.has(e.code)) e.preventDefault();
      if (e.code === 'KeyM') { const a = audio(); a.start(); a.setMuted(!a.muted); setMuted(a.muted); return; }
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (ref.current.screen === 'playing' && !e.repeat && jump(ref.current.state)) ref.current.audio?.handle('jump');
        else if (ref.current.screen === 'home' && !online && !nameModal && !accountOpen) launch(ref.current.mode === 'noCoin' ? 'noCoin' : 'solo', null);
        return;
      }
      ref.current.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.code);
    const clear = () => { ref.current.keys.clear(); ref.current.touch = 0; ref.current.driftTouch = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear);
      ref.current.audio?.stop();
    };
  }, [finish, launch, online, nameModal, accountOpen]);

  const toggleMute = () => { const a = audio(); a.start(); a.setMuted(!a.muted); setMuted(a.muted); };
  const turn = (dir: -1 | 0 | 1) => { ref.current.touch = dir; };
  const doJump = () => { if (ref.current.screen === 'playing' && jump(ref.current.state)) audio().handle('jump'); };

  const selectCar = (id: CarId) => { setSelected(id); setPreview(id); localStorage.setItem(STORE.car, id); syncCloud({ selected: id }); };
  const buy = (id: CarId) => {
    const c = carById(id);
    if (owned.includes(id) || wallet < c.price) return;
    const w = wallet - c.price, o = [...owned, id];
    setWallet(w); setOwned(o);
    localStorage.setItem(STORE.wallet, String(w)); localStorage.setItem(STORE.owned, JSON.stringify(o));
    selectCar(id); syncCloud({ wallet: w, owned: o, selected: id });
  };

  const equipOrBuySkin = (id: string, price: number) => {
    if (ownedSkins.includes(id)) { setSelectedSkin(id); localStorage.setItem(STORE.skin, id); syncCloud({ selectedSkin: id }); return; }
    if (wallet < price) return;
    const w = wallet - price, list = [...ownedSkins, id];
    setWallet(w); setOwnedSkins(list); setSelectedSkin(id);
    localStorage.setItem(STORE.wallet, String(w)); localStorage.setItem(STORE.ownedSkins, JSON.stringify(list)); localStorage.setItem(STORE.skin, id);
    syncCloud({ wallet: w, ownedSkins: list, selectedSkin: id });
  };

  const equipOrBuyWheel = (id: string, price: number) => {
    if (ownedWheels.includes(id)) { setSelectedWheel(id); localStorage.setItem(STORE.wheel, id); syncCloud({ selectedWheel: id }); return; }
    if (wallet < price) return;
    const w = wallet - price, list = [...ownedWheels, id];
    setWallet(w); setOwnedWheels(list); setSelectedWheel(id);
    localStorage.setItem(STORE.wallet, String(w)); localStorage.setItem(STORE.ownedWheels, JSON.stringify(list)); localStorage.setItem(STORE.wheel, id);
    syncCloud({ wallet: w, ownedWheels: list, selectedWheel: id });
  };

  const equipOrBuyEffect = (id: string, price: number) => {
    if (ownedEffects.includes(id)) { setSelectedEffect(id); localStorage.setItem(STORE.effect, id); syncCloud({ selectedEffect: id }); return; }
    if (wallet < price) return;
    const w = wallet - price, list = [...ownedEffects, id];
    setWallet(w); setOwnedEffects(list); setSelectedEffect(id);
    localStorage.setItem(STORE.wallet, String(w)); localStorage.setItem(STORE.ownedEffects, JSON.stringify(list)); localStorage.setItem(STORE.effect, id);
    syncCloud({ wallet: w, ownedEffects: list, selectedEffect: id });
  };

  const claimMission = (id: string, rewardCoins: number, rewardExp: number, givesChest?: boolean) => {
    if (claimedMissions.includes(id)) return;
    setClaimedMissions((prev) => [...prev, id]);
    grantRewards(rewardExp, rewardCoins, 0);
    if (givesChest) {
      setChests((prev) => [...prev, { id: `m_chest_${Date.now()}`, tier: rankInfo.tier.id, title: 'Baú de Missão Concluída!' }]);
    }
  };

  const triggerOpenChest = (chest: PendingChest) => {
    const rewards = rollChestRewards(chest.tier, ownedSkins, ownedWheels, ownedEffects);
    setActiveChest({ chest, rewards });
  };

  const collectChestRewards = () => {
    if (!activeChest) return;
    const { chest, rewards } = activeChest;
    let addCoins = 0, addExp = 0;
    let nextSkins = [...ownedSkins], nextWheels = [...ownedWheels], nextEffects = [...ownedEffects];

    for (const r of rewards) {
      if (r.kind === 'coins') addCoins += r.amount;
      else if (r.kind === 'exp') addExp += r.amount;
      else if (r.kind === 'skin' && !nextSkins.includes(r.id)) nextSkins.push(r.id);
      else if (r.kind === 'wheel' && !nextWheels.includes(r.id)) nextWheels.push(r.id);
      else if (r.kind === 'effect' && !nextEffects.includes(r.id)) nextEffects.push(r.id);
    }

    setOwnedSkins(nextSkins); setOwnedWheels(nextWheels); setOwnedEffects(nextEffects);
    localStorage.setItem(STORE.ownedSkins, JSON.stringify(nextSkins));
    localStorage.setItem(STORE.ownedWheels, JSON.stringify(nextWheels));
    localStorage.setItem(STORE.ownedEffects, JSON.stringify(nextEffects));
    setChests((prev) => prev.filter((c) => c.id !== chest.id));
    setActiveChest(null);
    grantRewards(addExp, addCoins, 0);
    syncCloud({ ownedSkins: nextSkins, ownedWheels: nextWheels, ownedEffects: nextEffects });
  };

  const openNameModal = () => { setNameInput(username ?? ''); setNameErr(''); setNameModal(true); };
  const submitName = async () => {
    if (!user || nameBusy) return;
    const clean = nameInput.trim();
    if (!NAME_RE.test(clean)) { setNameErr('Use de 3 a 16 caracteres: letras, números, _ . ou -'); return; }
    const cost = username ? RENAME_COST : 0;
    if (wallet < cost) { setNameErr(`Você precisa de ${cost.toLocaleString('pt-BR')} moedas.`); return; }
    setNameBusy(true); setNameErr('');
    try {
      const r = await setUsername(user.uid, clean, RENAME_COST);
      setUserName(r.username); setWallet(r.wallet); localStorage.setItem(STORE.wallet, String(r.wallet)); setNameModal(false);
    } catch (e) { setNameErr((e as Error).message); } finally { setNameBusy(false); }
  };

  const doSearch = async () => {
    setSearchErr(''); setFound(null); setFriendMsg('');
    try { const p = await findByPublicId(searchId); setFound(p ?? 'none'); } catch (e) { setSearchErr((e as Error).message); }
  };

  const handleAddFriend = async (friendUid: string) => {
    if (!user) return;
    try {
      await addFriendByUid(user.uid, friendUid);
      setFriendUids((prev) => (prev.includes(friendUid) ? prev : [...prev, friendUid]));
      setFriendMsg('Amigo adicionado à sua lista!');
    } catch (e) { setFriendMsg((e as Error).message); }
  };

  const myPlayer = (): RoomPlayer => ({
    name: ref.current.name, car: selected, rating, exp,
    skin: selectedSkin, wheel: selectedWheel, effect: selectedEffect,
  });

  const requireSignedIn = (then: () => void) => {
    setNetErr('');
    if (!cloudReady) { setNetErr('Modo online indisponível.'); return; }
    if (!user) { setAccountOpen(true); return; }
    if (!username) { openNameModal(); return; }
    then();
  };

  const openOnline = () => requireSignedIn(() => setOnline('menu'));
  const startRanked = () => requireSignedIn(async () => {
    if (!user) return;
    setNetBusy(true); setNetErr('');
    try { await enterQueue(user.uid, myPlayer()); setOnline('queue'); } catch (e) { setNetErr((e as Error).message); } finally { setNetBusy(false); }
  });

  const runNet = async (fn: () => Promise<void>) => {
    setNetBusy(true); setNetErr('');
    try { await fn(); } catch (e) { setNetErr((e as Error).message); } finally { setNetBusy(false); }
  };

  const handleCreateRoom = () => runNet(async () => { if (!user) return; setRoomCode(await createRoom(user.uid, myPlayer(), DEFAULT_SETTINGS)); setOnline('lobby'); });
  const handleQuickJoin = () => runNet(async () => { if (!user) return; setRoomCode(await quickJoin(user.uid, myPlayer())); setOnline('lobby'); });
  const handleJoinRoom = () => runNet(async () => { if (!user) return; setRoomCode(await joinRoom(user.uid, myPlayer(), joinInput)); setOnline('lobby'); });

  const handleLeaveRoom = async () => {
    const code = roomCode; setRoomCode(null); setRoom(null); setOnline('menu');
    if (user && code) void leaveRoom(user.uid, code).catch(() => {});
  };

  const handleCancelQueue = async () => { setOnline(null); if (user) void leaveQueue(user.uid).catch(() => {}); };

  const handleReturnLobbyAfterMatch = async () => {
    if (!roomCode) { setScreen('home'); return; }
    if (room && user && room.hostUid === user.uid) await resetRoomToLobby(roomCode).catch(() => {});
    setOutcome(null); setOnline('lobby'); setScreen('home');
  };

  const setRoomOption = (patch: Partial<RoomSettings>) => {
    if (!room || !user || room.hostUid !== user.uid) return;
    void updateSettings(room.code, { ...room.settings, ...patch }).catch((e) => setNetErr((e as Error).message));
  };

  const copyCode = () => { if (!room) return; void navigator.clipboard?.writeText(room.code); setCopied(true); window.setTimeout(() => setCopied(false), 1600); };

  const shown = carById(preview);
  const canDrive = owned.includes(preview);
  const isHost = Boolean(room && user && room.hostUid === user.uid);
  const players = room ? Object.entries(room.players) : [];
  const unclaimedMissionsCount = MISSIONS.filter((m) => !claimedMissions.includes(m.id) && missionProg[m.stat] >= m.goal).length;

  return (
    <div ref={wrap} className="game">
      <canvas ref={canvas} />

      {screen === 'playing' && (
        <>
          <div className="hud">
            <div><span>PONTOS</span><b>{hud.score.toLocaleString('pt-BR')}</b></div>
            <div className="hud-center"><span>{hud.kmh} km/h</span><small>{MODE_TITLE[mode]} • {SCENERY_LABEL[scenery]}</small></div>
            <div><span>MOEDAS</span><b>{hud.coins}</b></div>
          </div>

          {hud.board.length > 0 && (
            <div className="board" aria-label="Posições">
              {hud.board.map((b, i) => (
                <div key={b.id} className={`board-row${b.me ? ' me' : ''}${b.alive ? '' : ' dead'}`}>
                  <span>#{i + 1}</span><b>{b.name}</b><em>{b.alive ? `${b.z}m` : 'bateu'}</em>
                </div>
              ))}
            </div>
          )}

          {hud.go > 0 && <div className="countdown" aria-live="polite"><span>PREPARE-SE</span><b>{hud.go}</b></div>}
          {hud.drift > 0 && <div className="drift-badge">DRIFT +{hud.drift}</div>}
          <button className="mute" onClick={toggleMute}>{muted ? 'SOM OFF' : 'SOM ON'}</button>

          <div className="pad pad-left">
            <button aria-label="Esquerda" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); turn(-1); }} onPointerUp={() => turn(0)} onPointerCancel={() => turn(0)}>‹</button>
            <button aria-label="Direita" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); turn(1); }} onPointerUp={() => turn(0)} onPointerCancel={() => turn(0)}>›</button>
          </div>
          <div className="pad pad-right">
            <button className="drift-btn" aria-label="Drift" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); ref.current.driftTouch = true; }} onPointerUp={() => { ref.current.driftTouch = false; }} onPointerCancel={() => { ref.current.driftTouch = false; }}>DRIFT</button>
            <button className="jump" aria-label="Pular" onPointerDown={doJump}>PULAR</button>
          </div>
        </>
      )}

      {screen === 'home' && (
        <div className="lobby-shell">
          <header className="lobby-topbar">
            <div className="lobby-profile-group">
              <button className="profile-pill" type="button" onClick={() => (user ? setAccountOpen(true) : void signInGoogle().catch((e) => setNetErr((e as Error).message)))}>
                <RankBadge exp={exp} size={36} />
                <div className="profile-pill-text">
                  <strong>{user ? (username ?? 'Definir Nome') : 'Entrar com Google'}</strong>
                  <small>{rankInfo.label} {publicId ? `• ID ${publicId}` : ''}</small>
                </div>
              </button>

              <button className="rank-progress-pill" type="button" onClick={() => setScreen('rank')}>
                <div className="rp-head">
                  <span style={{ color: rankInfo.tier.primary }}>{rankInfo.label.toUpperCase()}</span>
                  <small>{rankInfo.currentExp}/{rankInfo.nextExp} EXP</small>
                </div>
                <div className="rp-bar"><div className="rp-fill" style={{ width: `${Math.round(rankInfo.progress * 100)}%`, background: rankInfo.tier.primary }} /></div>
              </button>
            </div>

            <div className="lobby-currencies">
              <div className="currency-chip trophy-chip" title="Troféus"><IconTrophy size={15} /><b>{trophies.toLocaleString('pt-BR')}</b></div>
              <div className="currency-chip coin-chip" title="Moedas"><span className="coin-dot">$</span><b>{wallet.toLocaleString('pt-BR')}</b></div>
              {chests.length > 0 && (
                <button className="currency-chip chest-alert-chip" type="button" onClick={() => triggerOpenChest(chests[0]!)}>
                  <IconChest size={16} color="#facc15" /><b>{chests.length}</b>
                </button>
              )}
              <button className="icon-square-btn" type="button" onClick={toggleMute}>{muted ? 'MUTE' : 'SOM'}</button>
            </div>
          </header>

          <div className="lobby-middle">
            <aside className="lobby-left-rail">
              <button className="rail-btn" type="button" onClick={() => { setPreview(selected); setScreen('garage'); }}><IconGarage size={20} /><span>GARAGEM</span></button>
              <button className="rail-btn" type="button" onClick={() => setScreen('customize')}><IconPalette size={20} /><span>ESTILO</span></button>
              <button className="rail-btn" type="button" onClick={() => setScreen('missions')}>
                <IconTarget size={20} /><span>MISSÕES</span>
                {unclaimedMissionsCount > 0 && <em className="rail-badge">{unclaimedMissionsCount}</em>}
              </button>
              <button className="rail-btn" type="button" onClick={() => setScreen('social')}>
                <IconUsers size={20} /><span>AMIGOS</span>
                {friendsList.length > 0 && <em className="rail-badge info">{friendsList.length}</em>}
              </button>
              <button className="rail-btn" type="button" onClick={() => setScreen('rank')}><IconCrown size={20} /><span>LIGAS</span></button>
            </aside>

            <div className="lobby-center-hero">
              <div className="lobby-brand"><span className="eyebrow">JDM ARCADE RACING</span><h1>STREET DETOURS</h1></div>
              {netErr && <p className="err lobby-toast">{netErr}</p>}
              <div className="equipped-banner">
                <span>{carById(selected).name}</span><em>•</em><small>{SKIN_CATALOG.find((s) => s.id === selectedSkin)?.name}</small>
              </div>
            </div>
          </div>

          <footer className="lobby-bottom">
            <div className="mode-cards">
              <button className={`mode-tile${mode === 'solo' ? ' active' : ''}`} type="button" onClick={() => setMode('solo')}><span className="mode-tag">SOLO</span><strong>LIVRE</strong></button>
              <button className={`mode-tile${mode === 'noCoin' ? ' active' : ''}`} type="button" onClick={() => setMode('noCoin')}><span className="mode-tag">DESAFIO</span><strong>SEM MOEDAS</strong></button>
              <button className={`mode-tile${mode === 'online' ? ' active' : ''}`} type="button" onClick={() => setMode('online')}><span className="mode-tag">SALA / AMIGOS</span><strong>ONLINE</strong></button>
              <button className={`mode-tile ranked-tile${mode === 'ranked' ? ' active' : ''}`} type="button" onClick={() => setMode('ranked')}>
                <span className="mode-tag" style={{ color: rankInfo.tier.primary }}>{rankInfo.tier.name.toUpperCase()}</span><strong>RANQUEADA</strong>
              </button>
            </div>

            <button className="play-cta-btn" type="button" onClick={() => {
              if (mode === 'solo') launch('solo', null);
              else if (mode === 'noCoin') launch('noCoin', null);
              else if (mode === 'online') openOnline();
              else startRanked();
            }}>
              <span>{mode === 'online' ? 'ABRIR SALA' : mode === 'ranked' ? 'BUSCAR PARTIDA' : 'CORRER AGORA'}</span>
              <small>{mode === 'ranked' ? `Liga ${rankInfo.label}` : mode === 'online' ? 'Jogue com amigos ou código' : `Recorde: ${best.toLocaleString('pt-BR')} pts`}</small>
            </button>
          </footer>
        </div>
      )}

      {screen === 'garage' && (
        <div className="garage">
          <div className="garage-top">
            <button className="ghost" onClick={() => setScreen('home')}>← VOLTAR</button>
            <div className="wallet"><span>SUAS MOEDAS</span><b>{wallet.toLocaleString('pt-BR')}</b></div>
          </div>
          <div className="garage-card">
            <div className="car-head"><h2>{shown.name}</h2><span>{shown.subtitle}</span></div>
            <div className="stats">
              <div><span>VELOCIDADE</span><div className="bar"><i style={{ width: `${Math.round(((shown.maxSpeed - 38) / 14) * 100)}%` }} /></div></div>
              <div><span>DIREÇÃO</span><div className="bar"><i style={{ width: `${Math.round(((shown.turn - 0.85) / 0.45) * 100)}%` }} /></div></div>
              <div><span>DRIFT</span><div className="bar"><i style={{ width: `${Math.round(((shown.drift - 0.8) / 0.6) * 100)}%` }} /></div></div>
            </div>
            <div className="garage-thumbs">
              {CARS.map((c) => {
                const has = owned.includes(c.id);
                return (
                  <button key={c.id} className={`thumb${preview === c.id ? ' on' : ''}`} onClick={() => setPreview(c.id)}>
                    <i style={{ background: c.body }} />
                    <b>{c.name.replace('Nissan ', '').replace('Toyota ', '').replace('Mazda ', '').replace('Honda ', '')}</b>
                    <span>{has ? (selected === c.id ? 'EM USO' : 'SEU') : `${c.price} $`}</span>
                  </button>
                );
              })}
            </div>
            {canDrive ? (
              <button className="primary big" onClick={() => { selectCar(preview); setScreen('home'); }}>{selected === preview ? 'SELECIONADO ✓' : 'USAR ESTE CARRO'}</button>
            ) : (
              <button className="primary big" disabled={wallet < shown.price} onClick={() => buy(preview)}>
                {wallet >= shown.price ? `COMPRAR POR ${shown.price.toLocaleString('pt-BR')} MOEDAS` : `FALTAM ${(shown.price - wallet).toLocaleString('pt-BR')} MOEDAS`}
              </button>
            )}
          </div>
        </div>
      )}

      {screen === 'customize' && (
        <div className="garage">
          <div className="garage-top">
            <button className="ghost" onClick={() => setScreen('home')}>← VOLTAR</button>
            <div className="wallet"><span>MOEDAS</span><b>{wallet.toLocaleString('pt-BR')}</b></div>
          </div>
          <div className="garage-card">
            <div className="car-head"><h2>Oficina de Estilo</h2><span>Peles, aros e efeitos de escape</span></div>
            <div className="segs" style={{ marginBottom: '0.85rem' }}>
              <button type="button" className={`seg${customTab === 'skins' ? ' on' : ''}`} onClick={() => setCustomTab('skins')}>PELES ({ownedSkins.length}/{SKIN_CATALOG.length})</button>
              <button type="button" className={`seg${customTab === 'wheels' ? ' on' : ''}`} onClick={() => setCustomTab('wheels')}>RODAS ({ownedWheels.length}/{WHEEL_CATALOG.length})</button>
              <button type="button" className={`seg${customTab === 'effects' ? ' on' : ''}`} onClick={() => setCustomTab('effects')}>EFEITOS ({ownedEffects.length}/{EFFECT_CATALOG.length})</button>
            </div>
            <div className="custom-grid">
              {customTab === 'skins' && SKIN_CATALOG.map((sk) => {
                const has = ownedSkins.includes(sk.id), active = selectedSkin === sk.id;
                return (
                  <button key={sk.id} type="button" className={`custom-item${active ? ' on' : ''}`} onClick={() => equipOrBuySkin(sk.id, sk.price)} disabled={!has && wallet < sk.price}>
                    <span className="swatch-dot" style={{ background: sk.body ?? carById(selected).body, boxShadow: sk.neon ? `0 0 10px ${sk.neon}` : 'none' }} />
                    <div className="custom-item-info"><b>{sk.name}</b><small>{has ? (active ? 'EQUIPADA' : 'CLIQUE P/ EQUIPAR') : `${sk.price} moedas`}</small></div>
                  </button>
                );
              })}
              {customTab === 'wheels' && WHEEL_CATALOG.map((wh) => {
                const has = ownedWheels.includes(wh.id), active = selectedWheel === wh.id;
                return (
                  <button key={wh.id} type="button" className={`custom-item${active ? ' on' : ''}`} onClick={() => equipOrBuyWheel(wh.id, wh.price)} disabled={!has && wallet < wh.price}>
                    <span className="swatch-dot" style={{ background: wh.rim ?? carById(selected).rim }} />
                    <div className="custom-item-info"><b>{wh.name}</b><small>{has ? (active ? 'EQUIPADA' : 'CLIQUE P/ EQUIPAR') : `${wh.price} moedas`}</small></div>
                  </button>
                );
              })}
              {customTab === 'effects' && EFFECT_CATALOG.map((ef) => {
                const has = ownedEffects.includes(ef.id), active = selectedEffect === ef.id;
                return (
                  <button key={ef.id} type="button" className={`custom-item${active ? ' on' : ''}`} onClick={() => equipOrBuyEffect(ef.id, ef.price)} disabled={!has && wallet < ef.price}>
                    <span className="swatch-dot" style={{ background: ef.flame }} />
                    <div className="custom-item-info"><b>{ef.name}</b><small>{has ? (active ? 'EQUIPADO' : 'CLIQUE P/ EQUIPAR') : `${ef.price} moedas`}</small></div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {screen === 'missions' && (
        <div className="overlay">
          <div className="panel wide-panel">
            <div className="panel-head"><h2>Missões & Baús</h2><button className="ghost" type="button" onClick={() => setScreen('home')}>FECHAR</button></div>
            {chests.length > 0 && (
              <div className="chests-banner">
                <div><strong>Você tem {chests.length} baú(s) esperando!</strong><small>Abra para ganhar moedas, EXP e cosméticos exclusivos</small></div>
                <button className="primary" type="button" onClick={() => triggerOpenChest(chests[0]!)}>ABRIR BAÚ</button>
              </div>
            )}
            <div className="missions-list">
              {MISSIONS.map((m) => {
                const val = Math.min(m.goal, missionProg[m.stat]), done = val >= m.goal, claimed = claimedMissions.includes(m.id);
                return (
                  <div key={m.id} className={`mission-row${claimed ? ' claimed' : ''}`}>
                    <div className="mission-info">
                      <strong>{m.title}</strong><small>{m.desc}</small>
                      <div className="rp-bar" style={{ marginTop: 6 }}><div className="rp-fill" style={{ width: `${Math.round((val / m.goal) * 100)}%` }} /></div>
                    </div>
                    <div className="mission-action">
                      <span className="mission-reward">+{m.rewardCoins}$ • +{m.rewardExp} EXP {m.givesChest ? '• +1 BAÚ' : ''}</span>
                      {claimed ? <span className="claimed-tag">RESGATADO</span> : (
                        <button className="primary" type="button" disabled={!done} onClick={() => claimMission(m.id, m.rewardCoins, m.rewardExp, m.givesChest)}>
                          {done ? 'RESGATAR' : `${val}/${m.goal}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {screen === 'social' && (
        <div className="overlay">
          <div className="panel wide-panel">
            <div className="panel-head"><h2>Amigos & Jogadores</h2><button className="ghost" type="button" onClick={() => setScreen('home')}>FECHAR</button></div>
            {publicId && (
              <div className="id-box" style={{ marginBottom: '0.85rem' }}>
                <div><span>SEU ID DE AMIGO</span><b>{publicId}</b></div>
                <button className="ghost" type="button" onClick={() => void navigator.clipboard?.writeText(publicId)}>COPIAR ID</button>
              </div>
            )}
            <div className="search-row">
              <input value={searchId} onChange={(e) => setSearchId(e.target.value)} placeholder="Digite o ID numérico do amigo..." inputMode="numeric" />
              <button className="primary" type="button" onClick={() => void doSearch()}>BUSCAR</button>
            </div>
            {searchErr && <p className="err">{searchErr}</p>}
            {friendMsg && <p className="ok-msg">{friendMsg}</p>}
            {found === 'none' && <p className="muted">Nenhum jogador encontrado com esse ID.</p>}
            {found && found !== 'none' && (
              <div className="found">
                <div className="found-row">
                  <RankBadge exp={found.exp ?? 0} size={32} />
                  <div><b>{found.username ?? 'Sem nome'}</b><small>ID {found.publicId} • {getRankInfo(found.exp ?? 0).label}</small></div>
                  {user && found.uid !== user.uid && !friendUids.includes(found.uid) && (
                    <button className="primary" type="button" onClick={() => void handleAddFriend(found.uid)}>+ ADICIONAR</button>
                  )}
                </div>
              </div>
            )}
            <h3 className="subhead">Sua Lista de Amigos ({friendsList.length})</h3>
            {friendsList.length === 0 ? (
              <p className="muted">Adicione amigos pelo ID para acompanhar a liga e correr juntos.</p>
            ) : (
              <div className="friends-grid">
                {friendsList.map((f) => (
                  <div key={f.uid} className="friend-card">
                    <RankBadge exp={f.exp ?? 0} size={32} />
                    <div><b>{f.username ?? 'Piloto'}</b><small>{getRankInfo(f.exp ?? 0).label} • {f.trophies ?? 0} troféus</small></div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {screen === 'rank' && (
        <div className="overlay">
          <div className="panel wide-panel">
            <div className="panel-head"><h2>Ligas Competitivas (1 a 5)</h2><button className="ghost" type="button" onClick={() => setScreen('home')}>FECHAR</button></div>
            <p className="muted" style={{ marginBottom: '0.85rem' }}>
              Cada liga possui 5 divisões (1 a 5). Na Ranqueada, você enfrenta pilotos da mesma liga (Esmeralda e Celeste jogam juntos). Ao subir de liga, você ganha um Baú de Recompensa!
            </p>
            <div className="tiers-grid">
              {TIERS.map((t, idx) => {
                const isCurrent = rankInfo.tier.id === t.id, unlocked = rankInfo.tierIndex >= idx;
                return (
                  <div key={t.id} className={`tier-card${isCurrent ? ' current' : ''}${unlocked ? ' unlocked' : ''}`} style={{ borderColor: isCurrent ? t.primary : undefined }}>
                    <div className="tier-orb" style={{ background: `linear-gradient(135deg, ${t.primary}, ${t.secondary})`, boxShadow: `0 0 14px ${t.glow}` }}>{idx + 1}</div>
                    <strong style={{ color: t.primary }}>{t.name}</strong><small>Divisões 1 → 5</small><span className="tier-req">{t.expPerLevel} EXP / nível</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {screen === 'over' && outcome && (
        <div className="overlay">
          <div className="panel">
            <span className="eyebrow">
              {outcome.online ? (outcome.online.won ? 'VITÓRIA!' : 'FIM DE CORRIDA') : outcome.best ? 'NOVO RECORDE' : 'BATEU'}
            </span>
            <h2>{outcome.score.toLocaleString('pt-BR')} pontos</h2>
            {outcome.online && (
              <p className="winner">
                {outcome.online.won ? 'Você venceu' : `Vencedor: ${outcome.online.winner}`}
                {outcome.online.bonus > 0 ? ` (+${outcome.online.bonus} moedas)` : ''}
              </p>
            )}
            <div className="over-rewards">
              <div className="reward-pill exp"><span>EXP GANHO</span><b>+{outcome.earnedExp} EXP</b></div>
              {outcome.earnedTrophies !== 0 && (
                <div className="reward-pill trophy"><span>TROFÉUS</span><b>{outcome.earnedTrophies > 0 ? `+${outcome.earnedTrophies}` : outcome.earnedTrophies}</b></div>
              )}
              <div className="reward-pill coins"><span>MOEDAS</span><b>+{outcome.coins + (outcome.online?.bonus ?? 0)}</b></div>
            </div>
            {outcome.online?.canReturnLobby ? (
              <>
                <button className="primary big" onClick={() => void handleReturnLobbyAfterMatch()}>VOLTAR PARA A SALA ({outcome.online.roomCode})</button>
                <button className="ghost" onClick={() => { void handleLeaveRoom(); setScreen('home'); }}>SAIR DA SALA</button>
              </>
            ) : (
              <>
                <button className="primary big" onClick={() => { if (outcome.online?.ranked) startRanked(); else launch(outcome.noCoin ? 'noCoin' : 'solo', null); }}>JOGAR DE NOVO</button>
                <button className="ghost" onClick={() => setScreen('home')}>MENU PRINCIPAL</button>
              </>
            )}
          </div>
        </div>
      )}

      {online === 'menu' && (
        <div className="modal-bg" onClick={() => setOnline(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Modo Online</h2>
            <p className="muted">Crie uma sala para amigos ou entre em uma partida rápida.</p>
            {netErr && <p className="err">{netErr}</p>}
            <button className="primary big" disabled={netBusy} onClick={handleQuickJoin}>PARTIDA RÁPIDA</button>
            <button className="primary big" disabled={netBusy} onClick={handleCreateRoom}>CRIAR SALA DE AMIGOS</button>
            <button className="ghost big" disabled={netBusy} onClick={() => { setJoinInput(''); setNetErr(''); setOnline('join'); }}>ENTRAR COM CÓDIGO</button>
            <button className="ghost" onClick={() => setOnline(null)}>FECHAR</button>
          </div>
        </div>
      )}

      {online === 'join' && (
        <div className="modal-bg" onClick={() => setOnline('menu')}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Entrar na Sala</h2>
            <p className="muted">Digite o código compartilhado pelo líder da sala.</p>
            <input value={joinInput} onChange={(e) => setJoinInput(e.target.value)} placeholder="BP-565798" autoFocus maxLength={10} onKeyDown={(e) => { if (e.key === 'Enter') handleJoinRoom(); }} />
            {netErr && <p className="err">{netErr}</p>}
            <button className="primary big" disabled={netBusy} onClick={handleJoinRoom}>{netBusy ? 'ENTRANDO...' : 'ENTRAR'}</button>
            <button className="ghost" onClick={() => setOnline('menu')}>VOLTAR</button>
          </div>
        </div>
      )}

      {online === 'lobby' && room && (
        <div className="modal-bg">
          <div className="modal lobby-room-modal">
            <div className="code-box">
              <div><span>CÓDIGO DA SALA</span><b>{room.code}</b></div>
              <button className="ghost" onClick={copyCode}>{copied ? 'COPIADO ✓' : 'COPIAR'}</button>
            </div>
            <div className="players">
              {players.map(([id, p]) => (
                <div key={id} className="player">
                  <RankBadge exp={p.exp ?? 0} size={28} />
                  <b>{p.name}{id === room.hostUid ? ' ★' : ''}</b>
                  <span>{carById(p.car as CarId).name.replace('Nissan ', '').replace('Toyota ', '')}</span>
                </div>
              ))}
            </div>
            <div className="settings">
              <div className="set-row">
                <span>Modo</span>
                <div className="segs">
                  {(['survivor', 'race'] as Mode[]).map((m) => (
                    <button key={m} type="button" disabled={!isHost} className={`seg${room.settings.mode === m ? ' on' : ''}`} onClick={() => setRoomOption({ mode: m })}>{MODE_LABEL[m]}</button>
                  ))}
                </div>
              </div>
              <div className="set-row">
                <span>Cenário</span>
                <div className="segs">
                  {(['day', 'sunset', 'night', 'snow'] as Scenery[]).map((sc) => (
                    <button key={sc} type="button" disabled={!isHost} className={`seg${room.settings.scenery === sc ? ' on' : ''}`} onClick={() => setRoomOption({ scenery: sc })}>{SCENERY_LABEL[sc]}</button>
                  ))}
                </div>
              </div>
              <div className="toggles">
                <label className="chk"><input type="checkbox" disabled={!isHost} checked={room.settings.jump} onChange={(e) => setRoomOption({ jump: e.target.checked })} />Pulo</label>
                <label className="chk"><input type="checkbox" disabled={!isHost} checked={room.settings.drift} onChange={(e) => setRoomOption({ drift: e.target.checked })} />Drift</label>
                <label className="chk"><input type="checkbox" disabled={!isHost} checked={room.settings.noCoin} onChange={(e) => setRoomOption({ noCoin: e.target.checked })} />Sem moedas</label>
              </div>
            </div>
            {netErr && <p className="err">{netErr}</p>}
            {isHost ? (
              <button className="primary big" disabled={players.length < 2 || netBusy} onClick={() => runNet(() => startMatch(room.code))}>
                {players.length < 2 ? 'AGUARDANDO JOGADORES (MÍN. 2)...' : 'INICIAR CORRIDA'}
              </button>
            ) : (
              <p className="muted">Aguardando o líder iniciar a partida...</p>
            )}
            <button className="ghost" onClick={handleLeaveRoom}>SAIR DA SALA</button>
          </div>
        </div>
      )}

      {online === 'queue' && (
        <div className="modal-bg">
          <div className="modal">
            <span className="eyebrow">RANQUEADA • {rankInfo.label.toUpperCase()}</span>
            <h2>Procurando oponente...</h2>
            <p className="muted">Pareando jogadores da liga {rankInfo.tier.name}.</p>
            <button className="ghost" onClick={handleCancelQueue}>CANCELAR BUSCA</button>
          </div>
        </div>
      )}

      {accountOpen && (
        <div className="modal-bg" onClick={() => setAccountOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Sua Conta</h2>
            {!user ? (
              <>
                <p className="muted">Entre com Google para salvar seu progresso, ligas, cosméticos e amigos na nuvem.</p>
                <button className="primary big" onClick={() => { setAccountOpen(false); void signInGoogle().catch((e) => setNetErr((e as Error).message)); }}>ENTRAR COM GOOGLE</button>
              </>
            ) : (
              <>
                <div className="id-box">
                  <div><span>NOME DE PILOTO</span><b>{username ?? '—'}</b></div>
                  <button className="ghost" onClick={() => { setAccountOpen(false); openNameModal(); }}>{username ? `TROCAR (${RENAME_COST}$)` : 'DEFINIR'}</button>
                </div>
                <div className="id-box">
                  <div><span>SEU ID PÚBLICO</span><b>{publicId || '—'}</b></div>
                  {publicId && <button className="ghost" onClick={() => void navigator.clipboard?.writeText(publicId)}>COPIAR</button>}
                </div>
                <button className="ghost" onClick={() => { setAccountOpen(false); void signOutGoogle(); }}>SAIR DA CONTA</button>
              </>
            )}
            <button className="ghost" onClick={() => setAccountOpen(false)}>FECHAR</button>
          </div>
        </div>
      )}

      {nameModal && user && (
        <div className="modal-bg">
          <div className="modal">
            <h2>{username ? 'Trocar Nome' : 'Escolha seu Nome'}</h2>
            <p className="muted">{username ? `Custa ${RENAME_COST.toLocaleString('pt-BR')} moedas.` : 'Grátis na primeira vez! De 3 a 16 caracteres.'}</p>
            <input value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="seu_nome" autoFocus maxLength={16} onKeyDown={(e) => { if (e.key === 'Enter') void submitName(); }} />
            {nameErr && <p className="err">{nameErr}</p>}
            <button className="primary big" disabled={nameBusy} onClick={() => void submitName()}>{nameBusy ? 'SALVANDO...' : username ? `TROCAR (${RENAME_COST}$)` : 'CONFIRMAR'}</button>
            {username && <button className="ghost" onClick={() => setNameModal(false)}>CANCELAR</button>}
          </div>
        </div>
      )}

      {activeChest && <ChestModal chest={activeChest.chest} rewards={activeChest.rewards} onCollect={collectChestRewards} />}
    </div>
  );
}

export default App;
