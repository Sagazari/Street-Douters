import { useSyncExternalStore } from "react";
import { Coins, Trophy, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { carById } from "../game/cars";
import { itemById } from "../game/cosmetics";
import { rankOf } from "../game/progress";
import type { PublicProfile } from "../lib/firebase";
import { friendAdd, getServerState, getState, subscribe } from "../lib/store";
import { useState } from "react";
import { RankBadge } from "./RankBadge";
import { Showcase } from "./Showcase";

/** Perfil de um jogador (o seu ou de outro): carro ao lado com a pele, rodas e efeito dele. */
export function ProfileModal({ profile, onClose }: { profile: PublicProfile; onClose: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [msg, setMsg] = useState<string | null>(null);
  const r = rankOf(profile.xp);
  const car = carById(profile.selected);
  const mine = profile.uid === app.uid;
  const isFriend = app.friends.friends.some((f) => f.uid === profile.uid);
  const sent = app.friends.outgoing.some((f) => f.uid === profile.uid);
  const look = { car: car.id, skin: profile.equipped.skin, wheels: profile.equipped.wheels, effect: profile.equipped.effect };
  const names = [profile.equipped.skin, profile.equipped.wheels, profile.equipped.effect].map((id) => itemById(id)?.name).filter(Boolean);
  return (
    <div className="modal-scrim">
      <section className="profile-card">
        <Button variant="ghost" size="icon" className="close-help" onClick={onClose} aria-label="Fechar perfil"><X /></Button>
        <div className="profile-car"><Showcase cars={[{ look }]} cols={1} className="showcase profile-canvas" interactive /><small className="drag-hint">Arraste para girar o carro</small></div>
        <div className="profile-info">
          <small>PERFIL</small>
          <h2>{profile.username ?? "Jogador sem nome"}</h2>
          <div className="profile-id">ID {profile.publicId}</div>
          <div className="profile-rank">
            <RankBadge tierIdx={r.tierIdx} division={r.division} size={56} />
            <div><b style={{ color: r.tier.main }}>{r.label}</b><div className="mission-bar"><i style={{ width: `${r.progress * 100}%` }} /></div><small>{r.maxed ? "Rank máximo" : `${r.into}/${r.need} EXP`}</small></div>
          </div>
          <div className="profile-stats">
            <span><Trophy /><b>{profile.trophies}</b> troféus</span>
            <span><Coins /><b>{profile.best.toLocaleString("pt-BR")}</b> recorde</span>
          </div>
          <p className="profile-car-name">{car.name} {car.model}{names.length ? ` · ${names.join(" · ")}` : ""}</p>
          {!mine && app.cloud && !isFriend && <Button className="start-button" disabled={sent} onClick={() => void friendAdd(profile.uid).then(setMsg)}><UserPlus />{sent ? "PEDIDO ENVIADO" : "ADICIONAR AMIGO"}</Button>}
          {isFriend && <p className="account-note">Vocês são amigos.</p>}
          {msg && <p className="account-error">{msg}</p>}
        </div>
      </section>
    </div>
  );
}
