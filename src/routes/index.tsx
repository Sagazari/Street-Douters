import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, ChevronsUp, Play, Pause, RotateCcw, Maximize, Minimize, Trophy, Coins, Flag, ChevronRight, X, Volume2, VolumeX, Warehouse, User, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AccountPanel } from '../components/AccountPanel';
import { Garage } from '../components/Garage';
import { Online } from '../components/Online';
import { GameAudio } from '../game/audio';
import { CARS, carById } from '../game/cars';
import { initial, jump, score, speedOf, step, type State } from '../game/engine';
import { ROW_SPACING, WIN_BONUS, eloDelta, type Room, type Scenery } from '../game/match';
import { controlFor, steeringOf, type Held } from '../game/input';
import { draw, paletteNames, sceneryPalette, type Palette } from '../game/render';
import { MatchRunner, type BoardRow } from '../lib/matchRunner';
import { leaveRoom } from '../lib/rooms';
import { applyRating, finishRun, getServerState, getState, initStore, subscribe } from '../lib/store';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    {title:'Street Detours — drift, turbo e double jump'},
    {name:'description',content:'Dirija um Skyline R34, faça drift, salte rampas, desvie de caminhões e monte sua garagem em Street Detours.'},
    {property:'og:title',content:'Street Detours — A rua é sua'},
    {property:'og:description',content:'Corrida infinita com drift, salto duplo, loja de carros e desafio No Coin.'},
    {property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'},
  ]}), component:Game,
});
type Phase='menu'|'play'|'pause'|'over';
type Panel='none'|'garage'|'account'|'online';
type MatchEnd={won:boolean;winnerName:string;ratingDelta:number|null;ranked:boolean};
type Hud={score:number;coins:number;speed:number;drift:number;distance:number;jumps:number};
const emptyHud:Hud={score:0,coins:0,speed:65,drift:0,distance:0,jumps:0};
type DebugGame={state:State;start:()=>void;jump:()=>void;sim:(seconds:number,held?:Partial<Held>)=>void};
declare global { interface Window { __game?:DebugGame } }
const typing=(t:EventTarget|null)=>t instanceof HTMLElement&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable);
function Game() {
  const canvas=useRef<HTMLCanvasElement>(null),stage=useRef<HTMLElement>(null);
  const app=useSyncExternalStore(subscribe,getState,getServerState);
  const state=useRef<State>(initial()),keys=useRef<Held>({left:false,right:false,drift:false});
  const phaseRef=useRef<Phase>('menu'),panelRef=useRef<Panel>('none'),audio=useRef<GameAudio|null>(null);
  const viewRef=useRef('skyline'),liftRef=useRef(0),selectedRef=useRef('skyline');
  const matchRef=useRef<MatchRunner|null>(null),sceneryRef=useRef<Scenery>('day'),appRef=useRef(app);
  const [match,setMatch]=useState<Room|null>(null),[board,setBoard]=useState<BoardRow[]>([]),[count,setCount]=useState(0),[matchEnd,setMatchEnd]=useState<MatchEnd|null>(null),[fallen,setFallen]=useState(false);
  const [phase,setPhase]=useState<Phase>('menu'),[hud,setHud]=useState<Hud>(emptyHud);
  const [noCoin,setNoCoin]=useState(false),[full,setFull]=useState(false),[help,setHelp]=useState(false),[ready,setReady]=useState(false);
  const [panel,setPanelState]=useState<Panel>('none'),[previewId,setPreviewId]=useState('skyline'),[muted,setMuted]=useState(false);
  const car=carById(app.selected);
  selectedRef.current=app.selected;appRef.current=app;
  viewRef.current=phase==='menu'&&panel==='garage'?previewId:app.selected;
  liftRef.current=phase==='menu'&&panel==='garage'?0.17:0;
  function setPanel(p:Panel){panelRef.current=p;setPanelState(p);if(p==='garage')setPreviewId(selectedRef.current);}
  function getAudio(){if(!audio.current)audio.current=new GameAudio();return audio.current;}
  function changePhase(value:Phase) {phaseRef.current=value;setPhase(value);keys.current={left:false,right:false,drift:false};}
  function updateHud() {const s=state.current;setHud({score:score(s),coins:s.coins,speed:Math.round(speedOf(s.car)*3.6),drift:Math.floor(s.driftCombo*3),distance:Math.floor(s.car.z),jumps:s.jumps});}
  function start() {
    matchRef.current=null;sceneryRef.current='day';setMatch(null);setMatchEnd(null);
    state.current=initial(noCoin,carById(selectedRef.current).stats);setHud(emptyHud);changePhase('play');setHelp(false);setPanel('none');
    const a=getAudio();a.start();a.reset();
  }
  function startOnline(room:Room) {
    const a=appRef.current;if(!a.uid)return;
    const rules={jump:room.settings.jump,drift:room.settings.drift,spacing:ROW_SPACING};
    state.current=initial(room.settings.noCoin,carById(selectedRef.current).stats,rules);
    sceneryRef.current=room.settings.scenery;setMatchEnd(null);setFallen(false);setBoard([]);setCount(3);setMatch(room);
    const runner=new MatchRunner(room,a.uid,winner=>endOnline(room,winner));
    matchRef.current=runner;void runner.connect();
    setHud(emptyHud);changePhase('play');setPanel('none');setHelp(false);
    const snd=getAudio();snd.start();snd.reset();
  }
  function endOnline(room:Room,winner:string|null) {
    const a=appRef.current,s=state.current,won=winner===a.uid;
    const others=Object.entries(room.players).filter(([id])=>id!==a.uid);
    let ratingDelta:number|null=null;
    if(room.ranked&&others[0]&&winner){ratingDelta=eloDelta(a.rating,others[0][1].rating,won);}
    finishRun(s.coins,score(s));
    applyRating(ratingDelta??0,won?WIN_BONUS:0);
    const name=winner?(room.players[winner]?.name??'Jogador'):'Ninguém';
    setMatchEnd({won,winnerName:name,ratingDelta,ranked:room.ranked});
    updateHud();changePhase('over');
  }
  function leaveOnline() {
    const runner=matchRef.current,a=appRef.current;
    if(runner){runner.disconnect();if(a.uid)void leaveRoom(a.uid,runner.room.code).catch(()=>undefined);}
    matchRef.current=null;sceneryRef.current='day';setMatch(null);setMatchEnd(null);setFallen(false);changePhase('menu');
  }
  function leap() {if(phaseRef.current==='play'){jump(state.current);updateHud();}}
  function finish() {
    const result=score(state.current);
    finishRun(state.current.coins,result);
    updateHud();changePhase('over');
  }
  useEffect(()=>{initStore();setMuted(getAudio().muted);return()=>{audio.current?.stop();};},[]);
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{
      if(typing(e.target))return;
      const control=controlFor(e.code);
      if(control){e.preventDefault();if(phaseRef.current!=='play')return;if(control==='jump'){if(!e.repeat)leap();}else keys.current[control]=true;}
      else if(e.code==='Enter'&&phaseRef.current!=='play'){if(panelRef.current!=='none')return;if(phaseRef.current==='pause')changePhase('play');else start();}
      else if(e.code==='Escape'||e.code==='KeyP'){if(panelRef.current!=='none'){setPanel('none');return;}if(matchRef.current)return;if(phaseRef.current==='play')changePhase('pause');else if(phaseRef.current==='pause')changePhase('play');}
    };
    const up=(e:KeyboardEvent)=>{const control=controlFor(e.code);if(control&&control!=='jump')keys.current[control]=false;};
    const blur=()=>{keys.current={left:false,right:false,drift:false};if(phaseRef.current==='play'&&!matchRef.current)changePhase('pause');};
    const visibility=()=>{if(document.hidden)blur();};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);};
  },[noCoin]);
  useEffect(()=>{
    const el=canvas.current,c=el?.getContext('2d');if(!el||!c)return;
    const styles=getComputedStyle(document.documentElement);
    const base=Object.fromEntries(paletteNames.map(n=>[n,styles.getPropertyValue(`--scene-${n}`).trim()])) as Palette;
    const palettes=new Map<Scenery,Palette>();
    const paletteFor=(id:Scenery)=>{let p=palettes.get(id);if(!p){p=sceneryPalette(base,id);palettes.set(id,p);}return p;};
    let width=0,height=0,raf=0,last=performance.now(),acc=0;
    const resize=()=>{const rect=el.getBoundingClientRect();width=rect.width;height=rect.height;const dpr=Math.min(window.devicePixelRatio||1,2);el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);c.setTransform(dpr,0,0,dpr,0,0);};
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    const advance=(dt:number,held:Held)=>{step(state.current,dt,{steer:steeringOf(held),drift:held.drift});};
    const loop=(t:number)=>{
      const dt=Math.min((t-last)/1000,0.05);last=t;
      const s=state.current,sound=audio.current;
      const runner=matchRef.current,now=performance.now();
      const go=!runner||runner.countdown(now)===0;
      if(runner&&phaseRef.current==='play'){const n=runner.countdown(now);setCount(c=>c===n?c:n);}
      if(phaseRef.current==='play'&&go){advance(dt,keys.current);acc+=dt;if(acc>0.08){updateHud();if(runner)setBoard(runner.board());acc=0;}}
      if(runner&&phaseRef.current==='play'&&go){runner.tick(s,appRef.current.username??'Jogador',selectedRef.current,now);if(s.over)setFallen(true);}
      if(sound){
        for(const ev of s.events)sound.handle(ev);
        sound.update(speedOf(s.car)/s.stats.maxSpeed,s.drifting,s.car.air,phaseRef.current==='play'&&!s.over);
      }
      s.events.length=0;
      if(phaseRef.current==='play'&&s.over&&!runner)finish();
      draw(c,s,width,height,paletteFor(sceneryRef.current),phaseRef.current==='menu',viewRef.current,liftRef.current,runner?runner.ghosts(now):[]);
      if(!el.dataset['sceneReady']){el.dataset['sceneReady']='true';setReady(true);}
      raf=requestAnimationFrame(loop);
    };raf=requestAnimationFrame(loop);
    if(import.meta.env.DEV)window.__game={get state(){return state.current;},start,jump:leap,sim:(seconds,held={})=>{for(let i=0;i<seconds*120;i++)advance(1/120,{left:false,right:false,drift:false,...held});updateHud();if(state.current.over)finish();}};
    return()=>{matchRef.current?.disconnect();cancelAnimationFrame(raf);observer.disconnect();if(import.meta.env.DEV)delete window.__game;};
  },[noCoin]);
  useEffect(()=>{const changed=()=>setFull(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed);},[]);
  async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await stage.current?.requestFullscreen();}catch{/* The game already fills the browser on unsupported devices. */}}
  function toggleMute(){const a=getAudio();a.setMuted(!a.muted);setMuted(a.muted);}
  const hold=(key:keyof Held,label:string,icon:React.ReactNode,extra='')=>(
    <Button variant="secondary" aria-label={label} title={label} disabled={phase!=='play'}
      onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);keys.current[key]=true;}}
      onPointerUp={()=>{keys.current[key]=false;}} onLostPointerCapture={()=>{keys.current[key]=false;}} onPointerCancel={()=>{keys.current[key]=false;}}
      onContextMenu={e=>e.preventDefault()} className={`drive-button ${extra}`}>{icon}</Button>
  );
  const inGarage=phase==='menu'&&panel==='garage';
  return <main ref={stage} className="game-stage" data-ready={ready}>
    <canvas ref={canvas} className="game-canvas" aria-label={`Pista de Street Detours com ${car.name} ${car.model}`} />
    <div className={`scene-vignette ${phase==='menu'?'menu-vignette':''}`} />
    <header className="game-header">
      <div className="brand"><span className="brand-symbol">S<span>D</span><i /></span><div><strong>STREET DETOURS</strong><small>URBAN RUN / VOL. 01</small></div></div>
      <div className="header-actions">
        {phase==='menu'&&<span className="wallet-chip" title="Suas moedas"><Coins/>{app.wallet.toLocaleString('pt-BR')}</span>}
        <Button variant="ghost" size="icon" onClick={toggleMute} aria-label={muted?'Ligar som':'Desligar som'} title={muted?'Ligar som':'Desligar som'}>{muted?<VolumeX/>:<Volume2/>}</Button>
        <Button variant="ghost" size="icon" onClick={fullscreen} aria-label={full?'Sair da tela cheia':'Tela cheia'} title="Tela cheia">{full?<Minimize/>:<Maximize/>}</Button>
        {phase==='play'&&<Button variant="ghost" size="icon" onClick={()=>changePhase('pause')} aria-label="Pausar" title="Pausar"><Pause/></Button>}
      </div>
    </header>
    {phase==='menu'&&!inGarage&&<>
      <section className="menu-title"><div className="eyebrow"><span /> SEM FREIO. SEM FIM.</div><h1>STREET<br/><span>DETOURS</span><i>↗</i></h1><p>A rua é sua. O limite, não.</p></section>
      <section className="menu-bottom">
        <div className="car-label"><span className="car-number">{String(Math.max(1,CARS.findIndex(x=>x.id===car.id)+1)).padStart(2,'0')}</span><div><small>SEU CARRO</small><h2>{car.name} <span>{car.model}</span></h2></div><span className="car-tag">{car.tag}</span></div>
        <div className="menu-toolbar"><div className="mode-switch" role="group" aria-label="Modo de corrida"><Button variant="ghost" className={!noCoin?'selected':''} onClick={()=>setNoCoin(false)} aria-pressed={!noCoin}><Flag/>Livre</Button><Button variant="ghost" className={noCoin?'selected':''} onClick={()=>setNoCoin(true)} aria-pressed={noCoin}><Coins/>No Coin</Button></div><div className="record"><Trophy/><span>RECORDE<strong>{app.best.toLocaleString('pt-BR')}</strong></span></div></div>
        <div className="menu-actions"><Button variant="secondary" onClick={()=>setPanel('garage')}><Warehouse/>Garagem</Button><Button variant="secondary" onClick={()=>setPanel('online')}><Users/>Online</Button><Button variant="secondary" onClick={()=>setPanel('account')}><User/>{app.username??(app.loggedIn?'Meu perfil':'Conta')}</Button></div>
        <Button onClick={start} className="start-button"><Play fill="currentColor"/> {noCoin?'CORRER SEM MOEDAS':'VAMOS PRA RUA'} <ChevronRight/></Button>
        <div className="menu-foot"><span>DRIFT · SALTO DUPLO · CORRIDA INFINITA</span><Button variant="link" onClick={()=>setHelp(true)} className="controls-link">Controles <ArrowUp/></Button></div>
      </section>
    </>}
    {inGarage&&<Garage previewId={previewId} setPreviewId={setPreviewId} onClose={()=>setPanel('none')} />}
    {phase==='menu'&&panel==='account'&&<AccountPanel onClose={()=>setPanel('none')} />}
    {phase==='menu'&&panel==='online'&&<Online onClose={()=>setPanel('none')} onStart={startOnline} onNeedAccount={()=>setPanel('account')} />}
    {phase!=='menu'&&<>
      <div className="race-hud"><div className="score-counter"><small>{noCoin?'NO COIN':'PONTOS'}</small><strong>{hud.score.toLocaleString('pt-BR')}</strong><span>{hud.distance} m</span></div><div className="coin-counter"><Coins/><strong>{hud.coins}</strong></div></div>
      {match&&phase==='play'&&<ul className="board" aria-label="Placar da partida">{board.map(r=><li key={r.id} className={`${r.alive?'':'out'} ${r.me?'me':''}`}><b>{r.name}</b><span>{r.alive?`${r.z} m`:'caiu'}</span></li>)}</ul>}
      {match&&phase==='play'&&count>0&&<div className="countdown">{count}</div>}
      {match&&phase==='play'&&fallen&&<div className="fallen-note">VOCÊ CAIU — esperando o fim da partida…</div>}
      {hud.drift>0&&phase==='play'&&<div className="drift-callout">DRIFT <span>+{hud.drift}</span></div>}
      <div className="race-bottom"><div className="speedometer"><strong>{hud.speed}</strong><span>KM/H</span><div className="speed-bars">{Array.from({length:10},(_,i)=><i key={i} className={i<hud.speed/16?'lit':''}/>)}</div></div><div className="drive-controls"><div className="steering-controls">{hold('left','Esquerda',<ArrowLeft/>)}{hold('right','Direita',<ArrowRight/>)}</div><div className="action-controls">{hold('drift','Drift',<><RotateCcw/><span>DRIFT</span></>,'drift-button')}<Button variant="secondary" className="drive-button jump-button" disabled={phase!=='play'||hud.jumps>=2} onPointerDown={e=>{e.preventDefault();leap();}} onClick={e=>{if(e.detail===0)leap();}} aria-label={hud.jumps===1?'Double jump':'Pular'} title="Pular / Double jump">{hud.jumps===1?<ChevronsUp/>:<ArrowUp/>}<span>{hud.jumps===1?'DOUBLE':'PULAR'}</span><div className="jump-dots"><i className={hud.jumps<1?'available':''}/><i className={hud.jumps<2?'available':''}/></div></Button></div></div></div>
    </>}
    {(phase==='over'||phase==='pause')&&<div className="modal-scrim"><section className="result-panel"><div className="eyebrow">{matchEnd?(matchEnd.ranked?'RANQUEADA 1V1':'FIM DA PARTIDA'):phase==='pause'?'PIT STOP':noCoin&&hud.coins>0?'PEGOU UMA MOEDA':'FIM DA CORRIDA'}</div><h2>{matchEnd?(matchEnd.won?'VENCEU!':'PERDEU'):phase==='pause'?'RESPIRA.':"MAIS UMA?"}</h2>{matchEnd&&<p className="match-result">Vencedor: <b>{matchEnd.winnerName}</b>{matchEnd.ratingDelta!==null&&<> · ranking <b>{matchEnd.ratingDelta>=0?'+':''}{matchEnd.ratingDelta}</b> (agora {app.rating})</>}{matchEnd.won&&<> · +{WIN_BONUS} moedas</>}</p>}{phase==='over'&&<><div className="result-score">{hud.score.toLocaleString('pt-BR')}<small>PONTOS</small></div><div className="result-stats"><span><Flag/>{hud.distance} m</span><span><Coins/>+{hud.coins}</span><span><Trophy/>{app.best}</span></div></>}{!matchEnd&&<Button className="start-button" onClick={()=>phase==='pause'?changePhase('play'):start()}>{phase==='pause'?<Play/>:<RotateCcw/>}{phase==='pause'?'CONTINUAR':'TENTAR DE NOVO'}</Button>}<Button variant={matchEnd?'default':'ghost'} className={matchEnd?'start-button':''} onClick={()=>matchEnd?leaveOnline():changePhase('menu')}>{matchEnd?'SAIR DA PARTIDA':'Voltar à garagem'}</Button></section></div>}
    {help&&<div className="modal-scrim"><section className="result-panel controls-panel"><Button variant="ghost" size="icon" className="close-help" onClick={()=>setHelp(false)} aria-label="Fechar controles"><X/></Button><div className="eyebrow">NO VOLANTE</div><h2>CONTROLES</h2><dl><div><dt>Virar</dt><dd>← → / A D</dd></div><div><dt>Drift</dt><dd>Shift</dd></div><div><dt>Pular / double jump</dt><dd>Espaço / ↑</dd></div><div><dt>Pausar</dt><dd>P / Esc</dd></div></dl><p>Rampas fazem o carro voar. Caminhões vermelhos vêm na sua direção. No Coin: a corrida termina se você pegar uma moeda.</p><Button className="start-button" onClick={()=>setHelp(false)}>FECHOU <ChevronRight/></Button></section></div>}
  </main>;
}
