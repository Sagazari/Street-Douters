import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Copy, Swords, Users, X, Search, DoorOpen, PlusCircle, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { carById } from "../game/cars";
import { DEFAULT_SETTINGS, MAX_PLAYERS, MODE_LABEL, SCENERY_LABEL, type Mode, type Room, type RoomPlayer, type RoomSettings, type Scenery } from "../game/match";
import { createRoom, enterQueue, joinRoom, leaveQueue, leaveRoom, quickJoin, startMatch, tryMatch, updateSettings, watchQueue, watchRoom } from "../lib/rooms";
import { getServerState, getState, subscribe } from "../lib/store";

type View = "home" | "create" | "join" | "search" | "lobby";
const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : "Algo deu errado. Tente de novo.");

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

export function Online({ onClose, onStart, onNeedAccount }: { onClose: () => void; onStart: (room: Room) => void; onNeedAccount: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [view, setView] = useState<View>("home");
  const [code, setCode] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_SETTINGS);
  const [joinText, setJoinText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchKind, setSearchKind] = useState<"quick" | "ranked">("quick");
  const starting = useRef(false);
  const ready = app.cloud && app.username !== null && app.uid !== null;
  const uid = app.uid ?? "";
  const me: RoomPlayer = { name: app.username ?? "Jogador", car: app.selected, rating: app.rating };

  // acompanha a sala em que estou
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

  // ranqueada automática: o dono da sala inicia assim que os 2 estão dentro
  useEffect(() => {
    if (!room || !room.ranked || room.hostUid !== uid || room.status !== "lobby" || Object.keys(room.players).length < 2) return;
    const t = setTimeout(() => { void startMatch(room.code).catch(() => undefined); }, 1500);
    return () => clearTimeout(t);
  }, [room, uid]);

  // fila: espera ser encontrado e tenta encontrar alguém a cada 3 s
  useEffect(() => {
    if (view !== "search" || searchKind !== "ranked" || !ready) return;
    let off: (() => void) | null = null, dead = false;
    void watchQueue(uid, (r) => { if (r && !dead) { void leaveQueue(uid).catch(() => undefined); setCode(r); setView("lobby"); } }).then((o) => { if (dead) o(); else off = o; });
    const id = setInterval(() => { void tryMatch(uid, app.rating).catch(() => undefined); }, 3000);
    return () => { dead = true; off?.(); clearInterval(id); };
  }, [view, searchKind, ready]);

  // ao fechar: sai da fila/sala (menos quando a partida começou)
  useEffect(() => () => {
    if (starting.current || !uid) return;
    void leaveQueue(uid).catch(() => undefined);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  };
  const exitRoom = async () => {
    if (code) await leaveRoom(uid, code).catch(() => undefined);
    setCode(null); setRoom(null); setView("home");
  };
  const close = async () => {
    if (!starting.current) { if (code) await leaveRoom(uid, code).catch(() => undefined); await leaveQueue(uid).catch(() => undefined); }
    onClose();
  };

  const players: [string, RoomPlayer][] = room ? Object.entries(room.players) : [];
  const isHost = room?.hostUid === uid;

  return (
    <div className="modal-scrim">
      <section className="result-panel account-panel online-panel">
        <Button variant="ghost" size="icon" className="close-help" onClick={() => void close()} aria-label="Fechar"><X /></Button>
        <div className="eyebrow">ONLINE</div>
        <h2>{view === "lobby" ? (room?.ranked ? "RANQUEADA" : "SALA") : "SALAS"}</h2>

        {!ready && (
          <>
            <p className="account-note">Para jogar online você precisa entrar com o Google e escolher seu nome de usuário.</p>
            <Button className="start-button" onClick={() => { onClose(); onNeedAccount(); }}>ABRIR MINHA CONTA</Button>
          </>
        )}

        {ready && view === "home" && (
          <div className="online-home">
            <Button className="online-big" onClick={() => setView("create")}><PlusCircle />Criar sala<small>até {MAX_PLAYERS} jogadores · código BP-xxxxxx</small></Button>
            <Button className="online-big" variant="secondary" onClick={() => setView("join")}><DoorOpen />Entrar com código<small>digite o código de um amigo</small></Button>
            <Button className="online-big" variant="secondary" disabled={busy} onClick={() => void run(async () => { setSearchKind("quick"); setCode(await quickJoin(uid, me)); setView("lobby"); })}><Search />Encontrar players<small>entra numa sala pública aberta</small></Button>
            <Button className="online-big" variant="secondary" disabled={busy} onClick={() => void run(async () => { setSearchKind("ranked"); await enterQueue(uid, me); setView("search"); })}><Swords />Ranqueada 1v1<small>seus pontos: {app.rating}</small></Button>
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
            <p className="account-note searching"><Swords /> Procurando um adversário com pontuação parecida…</p>
            <Button variant="secondary" className="start-button" onClick={() => void run(async () => { await leaveQueue(uid); setView("home"); })}>CANCELAR BUSCA</Button>
          </>
        )}

        {ready && view === "lobby" && (
          <>
            {!room && <p className="account-note">Entrando na sala…</p>}
            {room && (
              <>
                <div className="room-code">
                  <div><small>CÓDIGO</small><strong>{room.code}</strong></div>
                  <Button variant="ghost" size="icon" aria-label="Copiar código" onClick={() => void navigator.clipboard?.writeText(room.code)}><Copy /></Button>
                </div>
                <ul className="room-players" aria-label="Jogadores">
                  {Array.from({ length: room.ranked ? 2 : MAX_PLAYERS }, (_, i) => {
                    const entry = players[i];
                    return entry
                      ? <li key={entry[0]} className="filled"><b>{entry[1].name}{entry[0] === room.hostUid ? " ★" : ""}</b><span>{carById(entry[1].car).name} {carById(entry[1].car).model}{room.ranked ? ` · ${entry[1].rating} pts` : ""}</span></li>
                      : <li key={`empty-${i}`}><b>—</b><span>aguardando jogador</span></li>;
                  })}
                </ul>
                {!room.ranked && <Settings value={room.settings} disabled={!isHost} onChange={(s) => void updateSettings(room.code, s).catch((e) => setMsg(errMsg(e)))} />}
                {room.ranked && <p className="account-note"><Users /> Partida ranqueada: último a sobreviver ganha. A corrida começa sozinha.</p>}
                {!room.ranked && (isHost
                  ? <Button className="start-button" disabled={busy || players.length < 2} onClick={() => void run(() => startMatch(room.code))}>{players.length < 2 ? "ESPERANDO JOGADORES…" : "INICIAR PARTIDA"}</Button>
                  : <p className="account-note">Esperando o dono da sala iniciar…</p>)}
                <Button variant="ghost" className="logout" onClick={() => void exitRoom()}><LogOut /> Sair da sala</Button>
              </>
            )}
          </>
        )}
        {msg && <p className="account-error">{msg}</p>}
      </section>
    </div>
  );
}
