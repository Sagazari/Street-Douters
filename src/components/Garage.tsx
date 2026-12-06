import { useState, useSyncExternalStore } from "react";
import { Check, Coins, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CARS, carById } from "../game/cars";
import { EFFECTS, RARITY, SKINS, WHEELS, itemById, type Item, type Look } from "../game/cosmetics";
import { buyCar, equip, getServerState, getState, selectCar, subscribe } from "../lib/store";
import { ItemIcon } from "./Rewards";

const pct = (v: number, lo: number, hi: number) => `${Math.round(Math.max(0.08, Math.min(1, (v - lo) / (hi - lo))) * 100)}%`;
function Bar({ label, value }: { label: string; value: string }) {
  return <div className="stat-row"><span>{label}</span><div className="stat-track"><i style={{ width: value }} /></div></div>;
}
type Tab = "cars" | "skin" | "wheels" | "effect";
const TABS: { id: Tab; label: string }[] = [{ id: "cars", label: "Carros" }, { id: "skin", label: "Peles" }, { id: "wheels", label: "Rodas" }, { id: "effect", label: "Efeitos" }];

/** Garagem: compra carros com moedas; peles, rodas e efeitos vêm de baús. O carro de cima mostra a prévia. */
export function Garage({ look, setLook, onClose }: { look: Look; setLook: (l: Look) => void; onClose: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const [tab, setTab] = useState<Tab>("cars");
  const car = carById(look.car);
  const owned = app.owned.includes(car.id);
  const equipped = app.selected === car.id;
  const missing = car.price - app.wallet;
  const items: Item[] = tab === "skin" ? SKINS : tab === "wheels" ? WHEELS : EFFECTS;
  const kind = tab === "skin" ? "skin" : tab === "wheels" ? "wheels" : "effect";
  const previewId = tab === "skin" ? look.skin : tab === "wheels" ? look.wheels : look.effect;
  const previewItem = itemById(previewId);
  const have = previewItem ? app.inventory.includes(previewItem.id) : false;
  const using = previewItem ? (app.equipped[kind as "skin" | "wheels" | "effect"] === previewItem.id) : false;
  const preview = (it: Item | null) => setLook({ ...look, [kind]: it ? it.id : null });
  return (
    <section className="garage" aria-label="Garagem">
      <div className="garage-top">
        <div><small>GARAGEM</small><h2>{car.name} <span>{car.model}</span></h2></div>
        <div className="garage-wallet"><Coins />{app.wallet.toLocaleString("pt-BR")}</div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar garagem"><X /></Button>
      </div>
      <div className="seg-group garage-tabs" role="tablist">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={`seg ${tab === t.id ? "on" : ""}`} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>
      {tab === "cars" && (
        <>
          <p className="garage-blurb">{car.tag} · {car.blurb}</p>
          <div className="garage-stats">
            <Bar label="VELOCIDADE" value={pct(car.stats.maxSpeed, 37, 52)} />
            <Bar label="CURVA" value={pct(car.stats.turn, 0.9, 1.35)} />
            <Bar label="DRIFT" value={pct(car.stats.drift, 0.7, 1.4)} />
          </div>
          <div className="garage-list" role="listbox" aria-label="Carros">
            {CARS.map((c) => {
              const has = app.owned.includes(c.id);
              return (
                <button key={c.id} role="option" aria-selected={c.id === car.id} className={`garage-card ${c.id === car.id ? "active" : ""}`} onClick={() => setLook({ ...look, car: c.id })}>
                  <i className="swatch" style={{ background: `linear-gradient(135deg, ${c.light}, ${c.body} 55%, ${c.dark})` }} />
                  <b>{c.name}</b><span>{c.model}</span>
                  <em>{app.selected === c.id ? <><Check /> EM USO</> : has ? "NA GARAGEM" : <><Lock /> {c.price}</>}</em>
                </button>
              );
            })}
          </div>
          <Button className="start-button garage-action" disabled={equipped || (!owned && missing > 0)} onClick={() => (owned ? selectCar(car.id) : buyCar(car.id))}>
            {equipped ? "EQUIPADO" : owned ? "EQUIPAR" : missing > 0 ? `FALTAM ${missing} MOEDAS` : `COMPRAR · ${car.price} MOEDAS`}
          </Button>
        </>
      )}
      {tab !== "cars" && (
        <>
          <p className="garage-blurb">{previewItem ? `${previewItem.name} · ${RARITY[previewItem.rarity].name}` : "Toque em um item para ver no carro."} Itens vêm de baús: suba de classe e complete missões.</p>
          <div className="garage-list" role="listbox" aria-label="Itens">
            <button className={`garage-card ${previewId === null ? "active" : ""}`} onClick={() => preview(null)}><i className="swatch plain" /><b>Original</b><span>sem item</span><em>PADRÃO</em></button>
            {items.map((it) => {
              const has = app.inventory.includes(it.id);
              return (
                <button key={it.id} role="option" aria-selected={previewId === it.id} className={`garage-card item ${previewId === it.id ? "active" : ""} ${has ? "" : "locked"}`} style={{ ["--rc" as string]: RARITY[it.rarity].color }} onClick={() => preview(it)}>
                  <ItemIcon item={it} /><b>{it.name}</b><span className="rarity">{RARITY[it.rarity].name}</span>
                  <em>{app.equipped[kind as "skin" | "wheels" | "effect"] === it.id ? <><Check /> EM USO</> : has ? "NA BOLSA" : <><Lock /> BLOQUEADO</>}</em>
                </button>
              );
            })}
          </div>
          <Button className="start-button garage-action" disabled={previewItem ? (!have || using) : app.equipped[kind as "skin" | "wheels" | "effect"] === null} onClick={() => equip(kind, previewItem && have ? previewItem.id : null)}>
            {previewItem ? (using ? "EQUIPADO" : have ? "EQUIPAR" : "BLOQUEADO — GANHE EM BAÚS") : "REMOVER ITEM"}
          </Button>
        </>
      )}
    </section>
  );
}
