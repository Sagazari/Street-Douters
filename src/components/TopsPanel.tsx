import { useEffect, useState } from "react";
import { Coins, Flag, Gauge, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { carById } from "../game/cars";
import { getTopPlayers } from "../lib/firebase";
import { Showcase } from "./Showcase";

type Metric = "topKm" | "topDrift" | "wallet";
export function TopsPanel({ onClose }: { onClose: () => void }) {
  const [metric,setMetric]=useState<Metric>("topKm"); const [rows,setRows]=useState<Awaited<ReturnType<typeof getTopPlayers>>>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
  useEffect(()=>{let live=true;setLoading(true);setError("");void getTopPlayers(metric,10).then(v=>{if(live)setRows(v);}).catch(()=>{if(live)setError("Não foi possível carregar o ranking. Verifique as regras e os índices do Firestore.");}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[metric]);
  const label=metric==="topKm"?"KM":metric==="topDrift"?"DRIFT":"MOEDAS";
  const fmt=(v:number)=>metric==="topKm"?`${(v/1000).toFixed(2)} km`:metric==="topDrift"?Math.floor(v).toLocaleString("pt-BR"):Math.floor(v).toLocaleString("pt-BR");
  return <div className="modal-scrim"><section className="result-panel tops-panel"><Button variant="ghost" size="icon" className="close-help" onClick={onClose}><X/></Button><div className="eyebrow"><Trophy/> RANKING GLOBAL</div><h2>TOPS</h2><div className="seg-group"><button className={`seg ${metric==="topKm"?"on":""}`} onClick={()=>setMetric("topKm")}><Gauge/> Top KM</button><button className={`seg ${metric==="topDrift"?"on":""}`} onClick={()=>setMetric("topDrift")}><Flag/> Top Drift</button><button className={`seg ${metric==="wallet"?"on":""}`} onClick={()=>setMetric("wallet")}><Coins/> Top Money</button></div>
    {loading&&<p className="account-note">Carregando ranking…</p>}{error&&<p className="account-error">{error}</p>}{!loading&&!error&&rows.length===0&&<p className="account-note">Ainda não há recordes registrados neste ranking.</p>}
    <ol className="tops-list">{rows.map((p,i)=>{const car=carById(p.selected);return <li key={p.uid} className="top-entry"><div className="top-place">{i+1}</div><div className="top-car"><Showcase staticRender cars={[{look:{car:p.selected,skin:p.equipped.skin,wheels:p.equipped.wheels,effect:p.equipped.effect}}]} cols={1}/></div><div className="top-player"><b>{p.username??"Jogador"}</b><small>{car.name} {car.model}</small><strong>{fmt(p.value)} {metric==="topDrift"?"PTS":metric==="wallet"?"MOEDAS":""}</strong></div></li>;})}</ol>
  </section></div>;
}
