import { useEffect, useState } from "react";
import { Ban, Car, Coins, Flame, Gift, Plane, Search, ShieldCheck, ShieldPlus, Skull, Trophy, UserRound, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminFindPlayer, adminPatchPlayer, adminSetBan, adminSetCoins, adminSetRole, checkAdminAccess, type AuthUser } from "../lib/firebase";
import { adminGrantSelf } from "../lib/store";
import { CARS } from "../game/cars";
import { cheats, setCheats, type Cheats } from "../game/cheats";
import type { PowerType } from "../game/engine";

type Player = NonNullable<Awaited<ReturnType<typeof adminFindPlayer>>>;
type Tab = "player" | "me" | "race";
const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
const POWERS: [PowerType, string][] = [["lift", "Suspensão"], ["boost", "Nitro"], ["oil", "Óleo"], ["magnet", "Ímã"]];

export function AdminPanel({ user, onClose }: { user: AuthUser | null; onClose: () => void }) {
  const [access, setAccess] = useState<{ allowed: boolean; ceo: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>("player");
  const [id, setId] = useState(""); const [target, setTarget] = useState<Player | null>(null);
  const [amount, setAmount] = useState("1000"); const [drift, setDrift] = useState("50000"); const [km, setKm] = useState("5000");
  const [xp, setXp] = useState("500"); const [trophies, setTrophies] = useState("10");
  const [adminUid, setAdminUid] = useState(""); const [adminEmail, setAdminEmail] = useState("");
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const [cfg, setCfg] = useState<Cheats>({ ...cheats });
  useEffect(() => { if (user) void checkAdminAccess(user.uid, user.email).then(setAccess).catch(() => setAccess({ allowed: false, ceo: false })); }, [user]);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true); setMessage("");
    try { await fn(); setMessage(done); if (target) setTarget(await adminFindPlayer(target.uid)); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Não consegui concluir."); }
    finally { setBusy(false); }
  };
  const find = async () => {
    setBusy(true); setMessage("");
    try { const p = await adminFindPlayer(id); setTarget(p); if (!p) setMessage("Jogador não encontrado. Use UID ou ID público."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Falha ao buscar."); }
    finally { setBusy(false); }
  };
  const isMe = !!target && !!user && target.uid === user.uid;
  const patch = (p: Parameters<typeof adminPatchPlayer>[1], cars: string[], done: string) => target && run(() => adminPatchPlayer(target.uid, p, cars), done);
  const me = (g: Parameters<typeof adminGrantSelf>[0], done: string) => { adminGrantSelf(g); setMessage(done); };
  const setC = (p: Partial<Cheats>) => { setCheats(p); setCfg({ ...cheats }); };
  const tabBtn = (t: Tab, label: string) => <Button key={t} size="sm" variant={tab === t ? "default" : "secondary"} onClick={() => { setTab(t); setMessage(""); }}>{label}</Button>;
  const toggle = (label: string, key: "fly" | "god" | "magnet", icon: React.ReactNode) => <Button variant={cfg[key] ? "default" : "secondary"} onClick={() => setC({ [key]: !cfg[key] } as Partial<Cheats>)}>{icon}{label}: {cfg[key] ? "LIGADO" : "desligado"}</Button>;

  return <div className="modal-scrim"><section className="result-panel admin-panel"><Button variant="ghost" size="icon" className="close-help" onClick={onClose}><X/></Button><div className="eyebrow"><ShieldCheck/> CENTRAL DE CONTROLE</div><h2>ADMIN</h2>
    {!access && <p className="account-note">Verificando permissões…</p>}
    {access && !access.allowed && <p className="account-error">Acesso negado. Somente administradores autorizados podem entrar.</p>}
    {access?.allowed && <>
      <p className="account-note">{access.ceo ? "CEO · Controle total e gestão de administradores" : "Administrador · Controle de jogadores e testes"}</p>
      <div className="admin-actions admin-tabs">{tabBtn("player", "Jogador")}{tabBtn("me", "Minha conta")}{tabBtn("race", "Corrida")}</div>

      {tab === "player" && <>
        <label className="account-label">UID ou ID público do jogador</label>
        <div className="account-row"><Input value={id} onChange={e => setId(e.target.value)} placeholder="UID ou ID do jogador"/><Button onClick={() => void find()} disabled={busy || !id.trim()}><Search/></Button></div>
        {target && <div className="admin-player">
          <div><b>{target.username ?? "Jogador"}</b><small>{target.uid}</small><small>Moedas: {target.wallet.toLocaleString("pt-BR")} · Top Drift: {target.topDrift.toLocaleString("pt-BR")} · Top Km: {target.topKm.toLocaleString("pt-BR")}</small><small>XP: {target.xp.toLocaleString("pt-BR")} · Troféus: {target.trophies} · Carros: {target.owned.length}/{CARS.length} · {target.banned ? "BANIDO" : "ATIVO"}</small></div>
          {isMe && <small className="account-note">Essa é a sua conta: use a aba “Minha conta” para o efeito aparecer na hora.</small>}
          <label className="account-label">Moedas</label>
          <div className="account-row"><Input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)}/>
            <Button disabled={busy || isMe || !/^\d+$/.test(amount)} onClick={() => void patch({ wallet: target.wallet + num(amount) }, [], "Moedas entregues.")}><Gift/> Dar</Button>
            <Button variant="secondary" disabled={busy || isMe || !/^\d+$/.test(amount)} onClick={() => void run(() => adminSetCoins(target.uid, num(amount)), "Saldo definido.")}><Coins/> Definir</Button></div>
          <label className="account-label">Top Drift (pontos)</label>
          <div className="account-row"><Input inputMode="numeric" value={drift} onChange={e => setDrift(e.target.value)}/><Button disabled={busy || isMe || !/^\d+$/.test(drift)} onClick={() => void patch({ topDrift: num(drift) }, [], "Top Drift definido.")}><Flame/> Definir</Button></div>
          <label className="account-label">Top Km (metros)</label>
          <div className="account-row"><Input inputMode="numeric" value={km} onChange={e => setKm(e.target.value)}/><Button disabled={busy || isMe || !/^\d+$/.test(km)} onClick={() => void patch({ topKm: num(km), best: num(km) }, [], "Top Km definido.")}><Trophy/> Definir</Button></div>
          <label className="account-label">XP e troféus (somam ao que já tem)</label>
          <div className="account-row"><Input inputMode="numeric" value={xp} onChange={e => setXp(e.target.value)}/><Input inputMode="numeric" value={trophies} onChange={e => setTrophies(e.target.value)}/><Button disabled={busy || isMe} onClick={() => void patch({ xp: target.xp + num(xp), trophies: target.trophies + num(trophies) }, [], "XP e troféus entregues.")}><Gift/> Dar</Button></div>
          <label className="account-label">Dar carro</label>
          <div className="admin-actions">{CARS.map(c => <Button key={c.id} size="sm" variant={target.owned.includes(c.id) ? "secondary" : "default"} disabled={busy || isMe || target.owned.includes(c.id)} onClick={() => void patch({}, [c.id], `${c.name} entregue.`)}><Car/>{c.name}</Button>)}
            <Button size="sm" disabled={busy || isMe} onClick={() => void patch({}, CARS.map(c => c.id), "Todos os carros entregues.")}><Car/> TODOS</Button></div>
          <div className="admin-actions"><Button variant={target.banned ? "secondary" : "destructive"} disabled={busy} onClick={() => void run(() => adminSetBan(target.uid, !target.banned, "Violação das regras do jogo"), target.banned ? "Banimento removido." : "Jogador banido.")}><Ban/>{target.banned ? "Desbanir" : "Banir"}</Button></div>
        </div>}
        {access.ceo && <div className="admin-player"><h3><ShieldPlus/> Gestão de administradores</h3>
          <label className="account-label">UID da conta</label><Input value={adminUid} onChange={e => setAdminUid(e.target.value)} placeholder="UID do usuário"/>
          <label className="account-label">E-mail (identificação)</label><Input value={adminEmail} onChange={e => setAdminEmail(e.target.value)} placeholder="email@gmail.com"/>
          <div className="admin-actions"><Button disabled={busy || !adminUid.trim()} onClick={() => void run(() => adminSetRole(adminUid, true, adminEmail), "Administrador autorizado.")}><UserRound/> Autorizar</Button><Button variant="destructive" disabled={busy || !adminUid.trim()} onClick={() => void run(() => adminSetRole(adminUid, false), "Permissão removida.")}>Remover acesso</Button></div>
          <small className="account-note">O UID é a chave de segurança. O e-mail serve apenas para identificação.</small></div>}
      </>}

      {tab === "me" && <div className="admin-player">
        <h3><Gift/> Minha conta (este aparelho e nuvem)</h3>
        <label className="account-label">Dar moedas</label>
        <div className="account-row"><Input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)}/><Button disabled={!/^\d+$/.test(amount)} onClick={() => me({ coins: num(amount) }, `+${num(amount).toLocaleString("pt-BR")} moedas.`)}><Coins/> Dar</Button></div>
        <label className="account-label">Top Drift (pontos)</label>
        <div className="account-row"><Input inputMode="numeric" value={drift} onChange={e => setDrift(e.target.value)}/><Button disabled={!/^\d+$/.test(drift)} onClick={() => me({ topDrift: num(drift) }, "Top Drift definido.")}><Flame/> Definir</Button></div>
        <label className="account-label">Top Km (metros)</label>
        <div className="account-row"><Input inputMode="numeric" value={km} onChange={e => setKm(e.target.value)}/><Button disabled={!/^\d+$/.test(km)} onClick={() => me({ topKm: num(km) }, "Top Km definido.")}><Trophy/> Definir</Button></div>
        <label className="account-label">XP e troféus (somam)</label>
        <div className="account-row"><Input inputMode="numeric" value={xp} onChange={e => setXp(e.target.value)}/><Input inputMode="numeric" value={trophies} onChange={e => setTrophies(e.target.value)}/><Button onClick={() => me({ xp: num(xp), trophies: num(trophies) }, "XP e troféus entregues.")}><Gift/> Dar</Button></div>
        <label className="account-label">Carros</label>
        <div className="admin-actions">{CARS.map(c => <Button key={c.id} size="sm" onClick={() => me({ cars: [c.id] }, `${c.name} liberado.`)}><Car/>{c.name}</Button>)}<Button size="sm" onClick={() => me({ cars: CARS.map(c => c.id) }, "Todos os carros liberados.")}><Car/> TODOS</Button></div>
      </div>}

      {tab === "race" && <div className="admin-player">
        <h3><Zap/> Cheats de corrida (só solo, nunca online)</h3>
        <label className="account-label">Velocidade máxima: ×{cfg.speed}</label>
        <div className="admin-actions">{[1, 1.5, 2, 3, 5].map(v => <Button key={v} size="sm" variant={cfg.speed === v ? "default" : "secondary"} onClick={() => setC({ speed: v })}>×{v}</Button>)}</div>
        <label className="account-label">Moedas por moeda pega: ×{cfg.coinMul}</label>
        <div className="admin-actions">{[1, 2, 5, 10, 50].map(v => <Button key={v} size="sm" variant={cfg.coinMul === v ? "default" : "secondary"} onClick={() => setC({ coinMul: v })}>×{v}</Button>)}</div>
        <div className="admin-actions">{toggle("Voar", "fly", <Plane/>)}{toggle("Modo deus", "god", <Skull/>)}{toggle("Ímã sempre", "magnet", <Coins/>)}</div>
        <label className="account-label">Poder infinito (volta sozinho depois de usar)</label>
        <div className="admin-actions"><Button size="sm" variant={cfg.infinitePower === null ? "default" : "secondary"} onClick={() => setC({ infinitePower: null })}>Nenhum</Button>{POWERS.map(([t, n]) => <Button key={t} size="sm" variant={cfg.infinitePower === t ? "default" : "secondary"} onClick={() => setC({ infinitePower: t })}>{n}</Button>)}</div>
        <small className="account-note">Vale na próxima corrida solo que você iniciar.</small>
      </div>}
    </>}
    {message && <p className="account-note">{message}</p>}
  </section></div>;
}
