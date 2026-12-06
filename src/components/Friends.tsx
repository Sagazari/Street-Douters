import { useState, useSyncExternalStore } from "react";
import { Search, UserMinus, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rankOf } from "../game/progress";
import type { PublicProfile } from "../lib/firebase";
import { friendAdd, friendRemove, getServerState, getState, searchPlayer, subscribe } from "../lib/store";
import { RankBadge } from "./RankBadge";

type Tab = "friends" | "requests" | "add";
function Row({ p, onOpen, children }: { p: PublicProfile; onOpen: (p: PublicProfile) => void; children?: React.ReactNode }) {
  const r = rankOf(p.xp);
  return (
    <li className="friend-row">
      <button className="friend-main" onClick={() => onOpen(p)} aria-label={`Ver perfil de ${p.username ?? "jogador"}`}>
        <RankBadge tierIdx={r.tierIdx} division={r.division} size={34} label={false} />
        <span><b>{p.username ?? "Jogador"}</b><small>ID {p.publicId} · {r.label} · {p.trophies} troféus</small></span>
      </button>
      <div className="friend-actions">{children}</div>
    </li>
  );
}

export function FriendsPanel({ onClose, onOpenProfile }: { onClose: () => void; onOpenProfile: (p: PublicProfile) => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [tab, setTab] = useState<Tab>("friends");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PublicProfile | null | undefined>(undefined);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const f = app.friends;
  const search = async () => { setBusy(true); setMsg(null); const r = await searchPlayer(query); setFound(r.profile); setMsg(r.error); setBusy(false); };
  return (
    <div className="modal-scrim">
      <section className="result-panel account-panel">
        <Button variant="ghost" size="icon" className="close-help" onClick={onClose} aria-label="Fechar amigos"><X /></Button>
        <div className="eyebrow">SOCIAL</div>
        <h2>AMIGOS</h2>
        {!app.cloud && <p className="account-note">Entre com o Google (botão Conta) para adicionar amigos.</p>}
        {app.cloud && (
          <>
            <div className="seg-group" role="tablist">
              <button className={`seg ${tab === "friends" ? "on" : ""}`} onClick={() => setTab("friends")}>Amigos ({f.friends.length})</button>
              <button className={`seg ${tab === "requests" ? "on" : ""}`} onClick={() => setTab("requests")}>Pedidos ({f.incoming.length})</button>
              <button className={`seg ${tab === "add" ? "on" : ""}`} onClick={() => setTab("add")}>Adicionar</button>
            </div>
            {tab === "friends" && (
              <ul className="friend-list">
                {f.friends.length === 0 && <li className="account-note">Nenhum amigo ainda. Procure pelo ID na aba Adicionar.</li>}
                {f.friends.map((p) => <Row key={p.uid} p={p} onOpen={onOpenProfile}><Button size="icon" variant="ghost" aria-label="Remover amigo" onClick={() => void friendRemove(p.uid)}><UserMinus /></Button></Row>)}
                {f.outgoing.map((p) => <Row key={p.uid} p={p} onOpen={onOpenProfile}><span className="pending">pedido enviado</span><Button size="icon" variant="ghost" aria-label="Cancelar pedido" onClick={() => void friendRemove(p.uid)}><X /></Button></Row>)}
              </ul>
            )}
            {tab === "requests" && (
              <ul className="friend-list">
                {f.incoming.length === 0 && <li className="account-note">Nenhum pedido novo.</li>}
                {f.incoming.map((p) => <Row key={p.uid} p={p} onOpen={onOpenProfile}><Button size="sm" onClick={() => void friendAdd(p.uid).then(setMsg)}><UserPlus /> Aceitar</Button></Row>)}
              </ul>
            )}
            {tab === "add" && (
              <>
                <label className="account-label" htmlFor="fr-id">ID do jogador</label>
                <div className="account-row">
                  <Input id="fr-id" inputMode="numeric" value={query} placeholder="ex.: 48213907" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void search(); }} />
                  <Button variant="secondary" onClick={() => void search()} disabled={busy || query.trim().length < 4} aria-label="Buscar"><Search /></Button>
                </div>
                {found === null && !msg && <p className="account-note">Nenhum jogador com esse ID.</p>}
                {found && <ul className="friend-list"><Row p={found} onOpen={onOpenProfile}>{found.uid !== app.uid && <Button size="sm" onClick={() => void friendAdd(found.uid).then(setMsg)}><UserPlus /> Adicionar</Button>}</Row></ul>}
              </>
            )}
          </>
        )}
        {msg && <p className="account-error">{msg}</p>}
      </section>
    </div>
  );
}
