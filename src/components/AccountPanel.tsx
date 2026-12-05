import { useState, useSyncExternalStore } from "react";
import { Coins, Copy, LogOut, Search, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RENAME_COST, carById } from "../game/cars";
import type { PublicProfile } from "../lib/firebase";
import { accountAvailable, changeName, getServerState, getState, login, logout, searchPlayer, subscribe } from "../lib/store";

export function AccountPanel({ onClose }: { onClose: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [name, setName] = useState("");
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PublicProfile | null | undefined>(undefined);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firstName = app.username === null;

  const submitName = async () => {
    setBusy(true);
    setNameMsg(await changeName(name));
    setBusy(false);
    setName("");
  };
  const submitSearch = async () => {
    setBusy(true); setSearchMsg(null);
    const r = await searchPlayer(query);
    setFound(r.profile); setSearchMsg(r.error);
    setBusy(false);
  };

  return (
    <div className="modal-scrim">
      <section className="result-panel account-panel">
        <Button variant="ghost" size="icon" className="close-help" onClick={onClose} aria-label="Fechar conta"><X /></Button>
        <div className="eyebrow">CONTA</div>
        <h2>PERFIL</h2>

        {!accountAvailable() && (
          <p className="account-note">O login com Google ainda não foi configurado neste jogo. Veja o arquivo <b>CONFIGURAR-FIREBASE.md</b>. Enquanto isso você joga como convidado e seu progresso fica salvo neste aparelho.</p>
        )}

        {accountAvailable() && !app.loggedIn && (
          <>
            <p className="account-note">Entre com o Google para ter nome de usuário, ID e salvar suas moedas e carros na nuvem.</p>
            <Button className="start-button" onClick={() => void login()} disabled={app.authLoading}><User />{app.authLoading ? "CARREGANDO…" : "ENTRAR COM O GOOGLE"}</Button>
          </>
        )}

        {app.loggedIn && (
          <div className="account-body">
            {app.authLoading && <p className="account-note">Carregando sua conta…</p>}
            {app.publicId && (
              <>
                <div className="account-id">
                  <div><small>NOME DE USUÁRIO</small><strong>{app.username ?? "— escolha abaixo —"}</strong></div>
                  <div><small>SEU ID</small><strong>{app.publicId}</strong></div>
                  <Button variant="ghost" size="icon" aria-label="Copiar ID" onClick={() => void navigator.clipboard?.writeText(app.publicId ?? "")}><Copy /></Button>
                </div>
                <div className="account-wallet"><Coins />{app.wallet.toLocaleString("pt-BR")} moedas · recorde {app.best.toLocaleString("pt-BR")} · {carById(app.selected).name} {carById(app.selected).model}</div>
                <label className="account-label" htmlFor="new-name">{firstName ? "Escolha seu nome (grátis na primeira vez)" : `Trocar nome (custa ${RENAME_COST} moedas)`}</label>
                <div className="account-row">
                  <Input id="new-name" value={name} maxLength={16} placeholder="3 a 16 letras, números _ . -" onChange={(e) => setName(e.target.value)} />
                  <Button onClick={() => void submitName()} disabled={busy || name.trim().length < 3 || (!firstName && app.wallet < RENAME_COST)}>{firstName ? "Salvar" : `Trocar · ${RENAME_COST}`}</Button>
                </div>
                {nameMsg && <p className="account-error">{nameMsg}</p>}
                {!firstName && app.wallet < RENAME_COST && <p className="account-note">Faltam {RENAME_COST - app.wallet} moedas para trocar o nome.</p>}

                <label className="account-label" htmlFor="find-id">Procurar jogador pelo ID</label>
                <div className="account-row">
                  <Input id="find-id" inputMode="numeric" value={query} placeholder="ex.: 48213907" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void submitSearch(); }} />
                  <Button variant="secondary" onClick={() => void submitSearch()} disabled={busy || query.trim().length < 4} aria-label="Buscar"><Search /></Button>
                </div>
                {searchMsg && <p className="account-error">{searchMsg}</p>}
                {found === null && !searchMsg && <p className="account-note">Nenhum jogador com esse ID.</p>}
                {found && (
                  <div className="found-card">
                    <strong>{found.username ?? "Jogador sem nome"}</strong>
                    <span>ID {found.publicId} · {carById(found.selected).name} {carById(found.selected).model} · recorde {found.best.toLocaleString("pt-BR")}</span>
                  </div>
                )}
                <Button variant="ghost" className="logout" onClick={() => void logout()}><LogOut /> Sair da conta</Button>
              </>
            )}
          </div>
        )}
        {app.error && <p className="account-error">{app.error}</p>}
      </section>
    </div>
  );
}
