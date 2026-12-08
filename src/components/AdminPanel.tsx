import { useEffect, useState } from "react";
import { Ban, Coins, Search, ShieldCheck, ShieldPlus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminFindPlayer, adminSetBan, adminSetCoins, adminSetRole, checkAdminAccess, type AuthUser } from "../lib/firebase";

type Player = NonNullable<Awaited<ReturnType<typeof adminFindPlayer>>>;
export function AdminPanel({ user, onClose }: { user: AuthUser | null; onClose: () => void }) {
  const [access, setAccess] = useState<{ allowed: boolean; ceo: boolean } | null>(null);
  const [id, setId] = useState(""); const [target, setTarget] = useState<Player | null>(null);
  const [amount, setAmount] = useState("1000"); const [adminUid, setAdminUid] = useState(""); const [adminEmail, setAdminEmail] = useState("");
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  useEffect(() => { if (user) void checkAdminAccess(user.uid, user.email).then(setAccess).catch(() => setAccess({ allowed: false, ceo: false })); }, [user]);
  const run = async (fn: () => Promise<void>, done: string) => { setBusy(true); setMessage(""); try { await fn(); setMessage(done); if (target) setTarget(await adminFindPlayer(target.uid)); } catch (e) { setMessage(e instanceof Error ? e.message : "Ação não autorizada."); } finally { setBusy(false); } };
  const find = async () => { setBusy(true); setMessage(""); try { const p = await adminFindPlayer(id); setTarget(p); if (!p) setMessage("Jogador não encontrado. Use UID ou ID público."); } catch (e) { setMessage(e instanceof Error ? e.message : "Falha ao buscar."); } finally { setBusy(false); } };
  return <div className="modal-scrim"><section className="result-panel admin-panel"><Button variant="ghost" size="icon" className="close-help" onClick={onClose}><X/></Button><div className="eyebrow"><ShieldCheck/> CENTRAL DE CONTROLE</div><h2>ADMIN</h2>
    {!access && <p className="account-note">Verificando permissões…</p>}
    {access && !access.allowed && <p className="account-error">Acesso negado. Somente administradores autorizados podem entrar.</p>}
    {access?.allowed && <>
      <p className="account-note">{access.ceo ? "CEO · Controle total e gestão de administradores" : "Administrador · Moderação de jogadores"}</p>
      <label className="account-label">UID ou ID público do jogador</label><div className="account-row"><Input value={id} onChange={e=>setId(e.target.value)} placeholder="UID ou ID do jogador"/><Button onClick={()=>void find()} disabled={busy||!id.trim()}><Search/></Button></div>
      {target && <div className="admin-player"><div><b>{target.username ?? "Jogador"}</b><small>{target.uid}</small><small>Saldo: {target.wallet.toLocaleString("pt-BR")} · {target.banned ? "BANIDO" : "ATIVO"}</small></div><label className="account-label">Definir saldo de moedas</label><div className="account-row"><Input inputMode="numeric" value={amount} onChange={e=>setAmount(e.target.value)}/><Button disabled={busy||!/^\d+$/.test(amount)} onClick={()=>void run(()=>adminSetCoins(target.uid,Number(amount)),"Saldo atualizado.")}><Coins/> Aplicar</Button></div><div className="admin-actions"><Button variant={target.banned?"secondary":"destructive"} disabled={busy} onClick={()=>void run(()=>adminSetBan(target.uid,!target.banned,"Violação das regras do jogo"),target.banned?"Banimento removido.":"Jogador banido.")}><Ban/>{target.banned?"Desbanir":"Banir"}</Button></div></div>}
      {access.ceo && <div className="admin-player"><h3><ShieldPlus/> Gestão de administradores</h3><label className="account-label">UID da conta</label><Input value={adminUid} onChange={e=>setAdminUid(e.target.value)} placeholder="UID do usuário"/><label className="account-label">E-mail (identificação)</label><Input value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} placeholder="email@gmail.com"/><div className="admin-actions"><Button disabled={busy||!adminUid.trim()} onClick={()=>void run(()=>adminSetRole(adminUid,true,adminEmail),"Administrador autorizado.")}><UserRound/> Autorizar</Button><Button variant="destructive" disabled={busy||!adminUid.trim()} onClick={()=>void run(()=>adminSetRole(adminUid,false),"Permissão removida.")}>Remover acesso</Button></div><small className="account-note">O UID é a chave de segurança. O e-mail serve apenas para identificação.</small></div>}
    </>}
    {message && <p className="account-note">{message}</p>}
  </section></div>;
}
