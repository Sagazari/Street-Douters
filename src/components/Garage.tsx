import { useSyncExternalStore } from "react";
import { Check, Coins, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CARS, carById } from "../game/cars";
import { buyCar, getServerState, getState, selectCar, subscribe } from "../lib/store";

const pct = (v: number, lo: number, hi: number) => `${Math.round(Math.max(0.08, Math.min(1, (v - lo) / (hi - lo))) * 100)}%`;

function Bar({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-row">
      <span>{label}</span>
      <div className="stat-track"><i style={{ width: value }} /></div>
    </div>
  );
}

export function Garage({ previewId, setPreviewId, onClose }: { previewId: string; setPreviewId: (id: string) => void; onClose: () => void }) {
  const app = useSyncExternalStore(subscribe, getState, getServerState);
  const car = carById(previewId);
  const owned = app.owned.includes(car.id);
  const equipped = app.selected === car.id;
  const missing = car.price - app.wallet;
  const act = () => {
    if (owned) selectCar(car.id);
    else buyCar(car.id);
  };
  return (
    <section className="garage" aria-label="Garagem e loja de carros">
      <div className="garage-top">
        <div>
          <small>LOJA DE CARROS</small>
          <h2>{car.name} <span>{car.model}</span></h2>
        </div>
        <div className="garage-wallet"><Coins />{app.wallet.toLocaleString("pt-BR")}</div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar garagem"><X /></Button>
      </div>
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
            <button key={c.id} role="option" aria-selected={c.id === car.id} className={`garage-card ${c.id === car.id ? "active" : ""}`} onClick={() => setPreviewId(c.id)}>
              <i className="swatch" style={{ background: `linear-gradient(135deg, ${c.light}, ${c.body} 55%, ${c.dark})` }} />
              <b>{c.name}</b>
              <span>{c.model}</span>
              <em>{app.selected === c.id ? <><Check /> EM USO</> : has ? "NA GARAGEM" : <><Lock /> {c.price}</>}</em>
            </button>
          );
        })}
      </div>
      <Button className="start-button garage-action" disabled={equipped || (!owned && missing > 0)} onClick={act}>
        {equipped ? "EQUIPADO" : owned ? "EQUIPAR" : missing > 0 ? `FALTAM ${missing} MOEDAS` : `COMPRAR · ${car.price} MOEDAS`}
      </Button>
    </section>
  );
}
