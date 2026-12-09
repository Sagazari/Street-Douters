import { useEffect, useState } from "react";
import { Coins, Star, Lock, Sparkles, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RARITY, type Item } from "../game/cosmetics";
import { TIERS, type Reward } from "../game/progress";
import { buyCosmeticChest, dismissPromo, getServerState, getState, openNextChest, subscribe } from "../lib/store";
import { useSyncExternalStore } from "react";
import { RankBadge } from "./RankBadge";

/** Baú desenhado em SVG: a tampa gira para abrir. */
function ChestArt({ tierIdx, open }: { tierIdx: number; open: boolean }) {
  const t = TIERS[tierIdx] ?? TIERS[0]!;
  return (
    <svg className={`chest-art ${open ? "is-open" : ""}`} viewBox="0 0 220 180" aria-hidden="true">
      <defs>
        <linearGradient id="chest-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a5a33" /><stop offset="1" stopColor="#4d2e14" /></linearGradient>
        <linearGradient id="chest-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t.light} /><stop offset="0.55" stopColor={t.main} /><stop offset="1" stopColor={t.dark} /></linearGradient>
      </defs>
      <ellipse cx="110" cy="168" rx="86" ry="9" fill="#000" opacity="0.35" />
      <g className="chest-base">
        <rect x="26" y="80" width="168" height="82" rx="8" fill="url(#chest-wood)" stroke="#2c1708" strokeWidth="4" />
        <rect x="26" y="80" width="168" height="14" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <rect x="26" y="148" width="168" height="14" rx="4" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <rect x="52" y="80" width="14" height="82" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <rect x="154" y="80" width="14" height="82" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <rect x="96" y="92" width="28" height="30" rx="6" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <circle cx="110" cy="105" r="5" fill="#2c1708" /><rect x="108" y="105" width="4" height="12" fill="#2c1708" />
      </g>
      <g className="chest-lid">
        <path d="M26 82 L26 62 Q26 30 110 30 Q194 30 194 62 L194 82 Z" fill="url(#chest-wood)" stroke="#2c1708" strokeWidth="4" />
        <path d="M26 74 L194 74 L194 84 L26 84 Z" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <rect x="52" y="34" width="14" height="48" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <rect x="154" y="34" width="14" height="48" fill="url(#chest-metal)" stroke="#2c1708" strokeWidth="3" />
        <path d="M60 44 Q110 30 160 44" fill="none" stroke="#fff" strokeWidth="3" opacity="0.25" />
      </g>
    </svg>
  );
}

function RewardIcon({ r }: { r: Reward }) {
  if (r.type === "coins") return <Coins className="reward-icon coin" />;
  if (r.type === "xp") return <Star className="reward-icon xp" />;
  return <ItemIcon item={r.item} />;
}
export function ItemIcon({ item }: { item: Item }) {
  if (item.kind === "skin") return <span className="item-swatch" style={{ background: `linear-gradient(135deg, ${item.light}, ${item.body} 55%, ${item.dark})` }} />;
  if (item.kind === "wheels") return <span className="item-wheel" style={{ borderColor: item.hub === "rainbow" ? "#ff4fd8" : item.rim }} />;
  return <span className="item-fx" style={{ background: `radial-gradient(circle, ${item.color}, ${item.color2 ?? item.color}88 60%, transparent 70%)` }} />;
}
const rewardName = (r: Reward) => (r.type === "coins" ? `${r.amount} moedas` : r.type === "xp" ? `${r.amount} EXP` : r.item.name);
const kindName = (r: Reward) => (r.type === "item" ? (r.item.kind === "skin" ? "Pele" : r.item.kind === "wheels" ? "Rodas" : "Efeito") : r.type === "coins" ? "Moedas" : "Experiência");

/** Animação do baú: brilha e balança de lado, abre, e os itens aparecem com a raridade em cima. */
export function ChestModal({ onClose }: { onClose: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [phase, setPhase] = useState<"closed" | "shaking" | "open">("closed");
  const [opened, setOpened] = useState<{ tierIdx: number; rewards: Reward[] } | null>(null);
  const [tierIdx, setTierIdx] = useState(app.chests[0] ?? 0);
  useEffect(() => { if (phase === "closed" && app.chests[0] !== undefined) setTierIdx(app.chests[0]); }, [app.chests, phase]);
  const t = TIERS[tierIdx] ?? TIERS[0]!;
  const tap = () => {
    if (phase !== "closed") return;
    setPhase("shaking");
    setTimeout(() => { const r = openNextChest(); setOpened(r); setPhase("open"); }, 1300);
  };
  const next = () => { setOpened(null); setPhase("closed"); if (getState().chests.length === 0) onClose(); };
  return (
    <div className="modal-scrim chest-scrim" role="dialog" aria-label="Baú">
      <section className="chest-stage" style={{ ["--glow" as string]: t.glow }}>
        <div className="chest-title"><small>BAÚ DE {t.name.toUpperCase()}</small>{app.chests.length > 1 && phase === "closed" && <em>+{app.chests.length - 1} para abrir</em>}</div>
        <div className={`chest-wrap ${phase}`}>
          <div className="chest-rays" />
          <button className="chest-btn" onClick={tap} aria-label="Abrir baú" disabled={phase !== "closed"}><ChestArt tierIdx={tierIdx} open={phase === "open"} /></button>
          <div className="chest-burst" />
        </div>
        {phase === "closed" && <Button className="start-button chest-open" onClick={tap}>TOQUE PARA ABRIR</Button>}
        {phase === "open" && opened && (
          <>
            <div className="reward-row">
              {opened.rewards.map((r, i) => (
                <div key={i} className="reward-card" style={{ animationDelay: `${0.25 + i * 0.5}s`, ["--rc" as string]: RARITY[r.rarity].color, ["--rg" as string]: RARITY[r.rarity].glow }}>
                  <b className="reward-rarity">{RARITY[r.rarity].name}</b>
                  <RewardIcon r={r} />
                  <strong>{rewardName(r)}</strong>
                  <small>{r.type === "item" && r.duplicate ? `Repetido → +${r.refund} moedas` : kindName(r)}</small>
                </div>
              ))}
            </div>
            <Button className="start-button chest-open" style={{ animationDelay: `${0.4 + opened.rewards.length * 0.5}s` }} onClick={next}>{getState().chests.length > 0 ? "PRÓXIMO BAÚ" : "CONTINUAR"}</Button>
          </>
        )}
      </section>
    </div>
  );
}

/** Subiu de classe (ex.: Bronze 5 → Prata 1): emblema novo com animação e um baú de presente. */
export function PromoModal({ onClaim }: { onClaim: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const promo = app.promo;
  if (!promo) return null;
  const t = promo.to.tier;
  return (
    <div className="modal-scrim promo-scrim" role="dialog" aria-label="Nova classe">
      <section className="promo-stage" style={{ ["--glow" as string]: t.glow }}>
        <div className="promo-rays" />
        <div className="confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.18}s`, background: i % 3 ? t.main : t.light }} />)}</div>
        <small className="promo-kicker">NOVA CLASSE!</small>
        <div className="promo-badge"><RankBadge tierIdx={promo.to.tierIdx} division={promo.to.division} size={150} /></div>
        <h2>{t.name.toUpperCase()}</h2>
        <p>{promo.from.label} → <b>{promo.to.label}</b></p>
        <Button className="start-button" onClick={() => { dismissPromo(); onClaim(); }}>RECEBER BAÚ</Button>
      </section>
    </div>
  );
}


/** Loja de baús cosméticos; baús de classe são ganhos somente na ranqueada. */
export function ChestShopModal({ onClose, onOpenRanked }: { onClose: () => void; onOpenRanked: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [result, setResult] = useState<{ item: Item; duplicate: boolean; refund: number } | null>(null);
  const [message, setMessage] = useState("");
  const buy = (kind: Item["kind"]) => {
    const r = buyCosmeticChest(kind);
    if (!r) { setMessage("Moedas insuficientes para esse baú."); return; }
    setMessage(""); setResult(r);
  };
  return <div className="modal-scrim chest-shop-scrim" role="dialog" aria-label="Loja de baús">
    <section className="chest-shop">
      <button className="chest-shop-close" onClick={onClose} aria-label="Fechar"><X/></button>
      <div className="eyebrow">GARAGEM · RECOMPENSAS</div><h2>BAÚS</h2>
      <div className="chest-shop-wallet"><Coins/><b>{app.wallet.toLocaleString("pt-BR")}</b><small>MOEDAS</small></div>
      {result ? <div className="chest-shop-result"><div className="chest-shop-item"><ItemIcon item={result.item}/></div><small>{result.duplicate ? "ITEM REPETIDO" : "VOCÊ DESBLOQUEOU"}</small><h3>{result.item.name}</h3><p>{result.duplicate ? `Convertido em ${result.refund} moedas.` : result.item.kind === "skin" ? "Nova pele adicionada à garagem." : result.item.kind === "wheels" ? "Novas rodas adicionadas à garagem." : "Novo efeito adicionado à garagem."}</p><Button className="start-button" onClick={()=>setResult(null)}>CONTINUAR</Button></div> : <>
        <div className="chest-shop-grid">
          <article><div className="shop-chest-art skin-chest"><Sparkles/></div><b>BAÚ DE PELES</b><small>Pinturas e visuais para seu carro</small><Button onClick={()=>buy("skin")}>320 <Coins/></Button></article>
          <article><div className="shop-chest-art wheel-chest">◉</div><b>BAÚ DE RODAS</b><small>Aros e estilos exclusivos</small><Button onClick={()=>buy("wheels")}>280 <Coins/></Button></article>
          <article><div className="shop-chest-art effect-chest">✦</div><b>BAÚ DE EFEITOS</b><small>Fumaça, neon e rastros</small><Button onClick={()=>buy("effect")}>360 <Coins/></Button></article>
          <article className="ranked-chest"><div className="shop-chest-art rank-chest"><Trophy/></div><b>BAÚ RANQUEADO</b><small>Somente ao subir de classe. Não pode comprar.</small><Button variant="secondary" disabled={app.chests.length===0} onClick={onOpenRanked}><Lock/> {app.chests.length ? `ABRIR (${app.chests.length})` : "BLOQUEADO"}</Button></article>
        </div>
        {message && <p className="chest-shop-message">{message}</p>}
      </>}
    </section>
  </div>;
}
