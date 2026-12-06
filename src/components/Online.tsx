import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Swords, X, Search, DoorOpen, PlusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_SETTINGS, MODE_LABEL, SCENERY_LABEL, type Mode, type Room, type RoomPlayer, type RoomSettings, type Scenery } from "../game/match";
import { createRoom, enterQueue, joinRoom, leaveQueue, leaveRoom, quickJoin, startMatch, tryMatch, updateSettings, watchRoom } from "../lib/rooms";
import { groupLabel, matchGroup, rankOf } from "../game/progress";
import { Lobby } from "./Lobby";
import { getServerState, getState, subscribe } from "../lib/store";

type View = "home" | "create" | "join" | "search" | "lobby";
const errMsg = (e: unknown) => {
  const m = e instanceof Error ? e.message : "";
  if (/permission|permiss/i.test(m)) return "O Firebase recusou o acesso. Publique o firestore.rules novo na aba Regras do Firestore (e confira se entrou com o Google).";
  return m || "Algo deu errado. Tente de novo.";
};

function Toggle({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean | undefined }) {
  return <button type="button" className={`seg ${on ? "on" : ""}`} aria-pressed={on} disabled={disabled} onClick={onClick}>{label}</button>;
}

function Settings({ value, onChange, disabled }: { value: RoomSettings; onChange: (s: RoomSettings) => void; disabled?: boolean | undefined }) {
  const set = (p: Partial<RoomSettings>) => onChange({ ...value, ...p });
  return (
    <div className="room-settings">
      <div className="seg-group" role="group" aria-label="Modo de jogo">
        {(Object.keys(MODE_LABEL) as Mode[]).map((m) => <Toggle key={m} on={value.mode === m} label={MODE_LABEL[m]} disabled={disabled} onClick={() => set({ mode: m })} />)}
      </div>
      <div className="seg-group" role="group" aria-label="Cenário">
        {(Object.keys(SCENERY_LABEL) as Scenery[]).map((c) => <Toggle key={c} on={value.scenery === c} label={SCENERY_LABEL[c]} disabled={disabled} onClick={() => set({ scenery: c })} />)}
      </div>
      <div className="seg-group" role="group" aria-label="Regras">
        <Toggle on={value.jump} label="Vale pular" disabled={disabled} onClick={() => set({ jump: !value.jump })} />
        <Toggle on={value.drift} label="Vale drift" disabled={disabled} onClick={() => set({ drift: !value.drift })} />
        <Toggle on={value.noCoin} label="No Coin" disabled={disabled} onClick={() => set({ noCoin: !value.noCoin })} />
        <Toggle on={value.isPublic} label="Pública" disabled={disabled} onClick={() => set({ isPublic: !value.isPublic })} />
      </div>
    </div>
  );
}

export function Online({ onClose, onStart, onNeedAccount, initialCode, startRanked }: { onClose: () => void; onStart: (room: Room) => void; onNeedAccount: () => void; initialCode?: string | null; startRanked?: boolean }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [view, setView] = useState<View>(initialCode ? "lobby" : "home");
  const [code, setCode] = useState<string | null>(initialCode ?? null);
  const [room, setRoom] = useState<Room | null>(null);
  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_SETTINGS);
  const [joinText, setJoinText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const starting = useRef(false);
  const ready = app.cloud && app.username !== null && app.uid !== null;
  const uid = app.uid ?? "";
  const me: RoomPlayer = { name: app.username ?? "Jogador", car: app.selected, xp: app.xp, skin: app.equipped.skin, wheels: app.equipped.wheels, effect: app.equipped.effect };
  const myRank = rankOf(app.xp);
  const meRef = useRef(me);
  meRef.current = me;

  // acompanha a sala em que estou (continua valendo depois da partida: a sala não fecha)
  useEffect(() => {
    if (!code) return;
    let off: (() => void) | null = null, dead = false;
    void watchRoom(code, (r) => {
      if (dead) return;
      if (!r) { setRoom(null); setCode(null); setView("home"); setMsg("A sala foi encerrada."); return; }
      setRoom(r);
      if (r.status === "playing" && !starting.current) { starting.current = true; onStart(r); }
    }).then((o) => { if (dead) o(); else off = o; });
    return () => { dead = true; off?.(); };
  }, [code]);

  // ranqueada: o dono inicia sozinho quando os 2 entram; depois sai da fila
  useEffect(() => {
    if (!room || !room.ranked || Object.keys(room.players).length < 2) return;
    void leaveQueue(uid).catch(() => undefined);
    if (room.hostUid !== uid || room.status === "playing") return;
    const t = setTimeout(() => { void startMatch(room.code).catch(() => undefined); }, room.status === "finished" ? 4000 : 1500);
    return () => clearTimeout(t);
  }, [room, uid]);

  // fila ranqueada: tenta achar alguém da mesma classe a cada 3 s
  useEffect(() => {
    if (view !== "search" || !ready) return;
    let dead = false;
    const tick = async () => {
      try {
        const c = await tryMatch(uid, meRef.current);
        if (c && !dead) { setCode(c); setView("lobby"); }
      } catch (e) { if (!dead) setMsg(errMsg(e)); }
    };
    void tick();
    const id = setInterval(() => void tick(), 3000);
    return () => { dead = true; clearInterval(id); };
  }, [view, ready]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  };
  const searchRanked = () => run(async () => { await enterQueue(uid, me); setView("search"); });
  useEffect(() => { if (startRanked && ready && view === "home") void searchRanked(); }, [startRanked, ready]);

  // ao desmontar sem começar partida: sai da fila
  useEffect(() => () => { if (!starting.current && uid) void leaveQueue(uid).catch(() => undefined); }, []);

  const leave = async () => {
    if (code) await leaveRoom(uid, code).catch(() => undefined);
    await leaveQueue(uid).catch(() => undefined);
    setCode(null); setRoom(null);
    if (initialCode) onClose(); else setView("home");
  };
  const close = async () => {
    if (!starting.current) { if (code) await leaveRoom(uid, code).catch(() => undefined); await leaveQueue(uid).catch(() => undefined); }
    onClose();
  };

  if (ready && view === "lobby" && room) {
    return (
      <Lobby room={room} uid={uid} busy={busy} onStart={() => void run(() => startMatch(room.code))} onLeave={() => void leave()}>
        {!room.ranked && <Settings value={room.settings} disabled={room.hostUid !== uid} onChange={(s) => void updateSettings(room.code, s).catch((e) => setMsg(errMsg(e)))} />}
        {room.ranked && <p className="lobby-hint">Ranqueada: último a sobreviver ganha. Ganhar dá troféus e EXP!</p>}
        {msg && <p className="account-error">{msg}</p>}
      </Lobby>
    );
  }

  return (
    <div className="modal-scrim">
      <section className="result-panel account-panel online-panel">
        <Button variant="ghost" size="icon" className="close-help" onClick={() => void close()} aria-label="Fechar"><X /></Button>
        <div className="eyebrow">ONLINE</div>
        <h2>{view === "search" ? "RANQUEADA" : "SALAS"}</h2>

        {!ready && (
          <>
            <p className="account-note">Para jogar online você precisa entrar com o Google e escolher seu nome de usuário.</p>
            <Button className="start-button" onClick={() => { onClose(); onNeedAccount(); }}>ABRIR MINHA CONTA</Button>
          </>
        )}

        {ready && view === "home" && (
          <div className="online-home">
            <Button className="online-big" onClick={() => setView("create")}><PlusCircle />Criar sala<small>até 4 jogadores · código BP-xxxxxx</small></Button>
            <Button className="online-big" variant="secondary" onClick={() => setView("join")}><DoorOpen />Entrar com código<small>digite o código de um amigo</small></Button>
            <Button className="online-big" variant="secondary" disabled={busy} onClick={() => void run(async () => { setCode(await quickJoin(uid, me)); setView("lobby"); })}><Search />Encontrar players<small>entra numa sala pública aberta</small></Button>
            <Button className="online-big" variant="secondary" disabled={busy} onClick={() => void searchRanked()}><Swords />Ranqueada 1v1<small>sua classe: {myRank.label} · joga contra {groupLabel(matchGroup(app.xp))}</small></Button>
          </div>
        )}

        {ready && view === "create" && (
          <>
            <Settings value={settings} onChange={setSettings} />
            <Button className="start-button" disabled={busy} onClick={() => void run(async () => { setCode(await createRoom(uid, me, settings)); setView("lobby"); })}>CRIAR SALA</Button>
            <Button variant="ghost" onClick={() => setView("home")}>Voltar</Button>
          </>
        )}

        {ready && view === "join" && (
          <>
            <label className="account-label" htmlFor="join-code">Código da sala</label>
            <div className="account-row">
              <Input id="join-code" value={joinText} placeholder="BP-565798" maxLength={10} onChange={(e) => setJoinText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void run(async () => { setCode(await joinRoom(uid, me, joinText)); setView("lobby"); }); }} />
              <Button disabled={busy || joinText.trim().length < 6} onClick={() => void run(async () => { setCode(await joinRoom(uid, me, joinText)); setView("lobby"); })}>Entrar</Button>
            </div>
            <Button variant="ghost" onClick={() => setView("home")}>Voltar</Button>
          </>
        )}

        {ready && view === "search" && (
          <>
            <p className="account-note searching"><Swords /> Procurando alguém da classe {groupLabel(matchGroup(app.xp))}…</p>
            <Button variant="secondary" className="start-button" onClick={() => void run(async () => { await leaveQueue(uid); setView("home"); })}>CANCELAR BUSCA</Button>
          </>
        )}
        {ready && view === "lobby" && !room && <p className="account-note">Entrando na sala…</p>}
        {msg && <p className="account-error">{msg}</p>}
      </section>
    </div>
  );
}
