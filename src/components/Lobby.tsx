import { Copy, LogOut, Play, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { carById } from "../game/cars";
import { MAX_PLAYERS, type Room } from "../game/match";
import { rankOf } from "../game/progress";
import { RankBadge } from "./RankBadge";
import { Showcase } from "./Showcase";

/** Lobby estilo "squad": carros lado a lado, jogando de lado (horizontal), com botões nas laterais. */
export function Lobby({ room, uid, busy, children, onStart, onLeave }: { room: Room; uid: string; busy: boolean; children: React.ReactNode; onStart: () => void; onLeave: () => void }) {
  const slots = room.ranked ? 2 : MAX_PLAYERS;
  const players = Object.entries(room.players);
  const isHost = room.hostUid === uid;
  const cars = Array.from({ length: slots }, (_, i) => {
    const e = players[i];
    return e ? { look: { car: e[1].car, skin: e[1].skin, wheels: e[1].wheels, effect: e[1].effect } } : { look: { car: "skyline", skin: null, wheels: null, effect: null }, empty: true };
  });
  const finished = room.status === "finished";
  const winner = finished && room.winner ? room.players[room.winner]?.name : null;
  return (
    <div className="lobby" role="dialog" aria-label="Sala">
      <Showcase cars={cars} cols={slots} className="showcase lobby-canvas" />
      <header className="lobby-top">
        <div className="lobby-code"><small>{room.ranked ? "RANQUEADA 1V1" : "SALA"}</small><strong>{room.code}</strong>
          <Button variant="ghost" size="icon" aria-label="Copiar código" onClick={() => void navigator.clipboard?.writeText(room.code)}><Copy /></Button></div>
        {winner && <div className="lobby-winner">Última partida: <b>{winner}</b> venceu</div>}
        <div className="lobby-count"><Users />{players.length}/{slots}</div>
      </header>
      <div className="lobby-names" style={{ gridTemplateColumns: `repeat(${slots}, 1fr)` }}>
        {Array.from({ length: slots }, (_, i) => {
          const e = players[i];
          if (!e) return <div key={`e${i}`} className="lobby-slot empty"><b>Aguardando…</b></div>;
          const r = rankOf(e[1].xp);
          return (
            <div key={e[0]} className={`lobby-slot ${e[0] === uid ? "me" : ""}`}>
              <RankBadge tierIdx={r.tierIdx} division={r.division} size={44} />
              <b>{e[1].name}{e[0] === room.hostUid ? " ★" : ""}</b>
              <small>{carById(e[1].car).name} {carById(e[1].car).model}</small>
            </div>
          );
        })}
      </div>
      <aside className="lobby-side left">{children}</aside>
      <div className="lobby-side right lobby-actions-top">
        {room.ranked
          ? <p className="lobby-hint">{players.length < 2 ? "Procurando adversário da sua classe…" : "A corrida começa sozinha!"}</p>
          : isHost
            ? <Button className="start-button lobby-start" disabled={busy || players.length < 2} onClick={onStart}><Play fill="currentColor" />{players.length < 2 ? "ESPERANDO…" : finished ? "NOVA PARTIDA" : "INICIAR"}</Button>
            : <p className="lobby-hint">Esperando o dono iniciar…</p>}
        <Button variant="secondary" className="lobby-leave" onClick={onLeave}><LogOut />Sair da sala</Button>
      </div>
    </div>
  );
}
