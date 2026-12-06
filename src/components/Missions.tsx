import { useSyncExternalStore } from "react";
import { Check, Coins, Gift, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { missionById, missionDone } from "../game/progress";
import { claimMission, getServerState, getState, subscribe } from "../lib/store";

export function MissionsPanel({ onClose }: { onClose: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const m = app.missions;
  const left = (() => { const n = new Date(); const end = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); const ms = end.getTime() - n.getTime(); return `${Math.floor(ms / 3.6e6)}h ${Math.floor((ms % 3.6e6) / 6e4)}min`; })();
  const allClaimed = m.ids.length > 0 && m.ids.every((id) => m.claimed.includes(id));
  return (
    <div className="modal-scrim">
      <section className="result-panel account-panel">
        <Button variant="ghost" size="icon" className="close-help" onClick={onClose} aria-label="Fechar missões"><X /></Button>
        <div className="eyebrow">MISSÕES DO DIA</div>
        <h2>MISSÕES</h2>
        <p className="account-note">Reinicia em {left}. Complete as 4 e ganhe um baú de Prata.</p>
        <ul className="mission-list">
          {m.ids.map((id) => {
            const def = missionById(id);
            if (!def) return null;
            const val = Math.min(def.target, m.progress[id] ?? 0), done = missionDone(m, id), claimed = m.claimed.includes(id);
            return (
              <li key={id} className={claimed ? "claimed" : done ? "ready" : ""}>
                <div className="mission-top"><b>{def.title}</b><span>{val}/{def.target}</span></div>
                <div className="mission-bar"><i style={{ width: `${(val / def.target) * 100}%` }} /></div>
                <div className="mission-bottom">
                  <span className="mission-reward"><Coins />{def.coins}<Star />{def.xp} EXP</span>
                  <Button size="sm" disabled={!done || claimed} onClick={() => claimMission(id)}>{claimed ? <><Check /> Recebido</> : done ? "Receber" : "Em andamento"}</Button>
                </div>
              </li>
            );
          })}
        </ul>
        {allClaimed && <p className="account-note"><Gift /> Todas completas! O baú de Prata já está na sua lista.</p>}
      </section>
    </div>
  );
}
