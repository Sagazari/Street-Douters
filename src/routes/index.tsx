import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, ChevronsUp, Play, Pause, RotateCcw, Maximize, Minimize, Trophy, Coins, Flag, ChevronRight, X, Volume2, VolumeX, Warehouse, User, Users, Swords, Target, Gift, UserCircle, Zap, Magnet, Droplets, ArrowUpFromLine, Gauge, ArrowDown, ShieldCheck, ChartNoAxesCombined } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AccountPanel } from '../components/AccountPanel';
import { AdminPanel } from '../components/AdminPanel';
import { TopsPanel } from '../components/TopsPanel';
import { Boot } from '../components/Boot';
import { FriendsPanel as FriendsPanelAlias } from '../components/Friends';
import { Garage } from '../components/Garage';
import { MissionsPanel } from '../components/Missions';
import { Online } from '../components/Online';
import { ProfileModal } from '../components/Profile';
import { RankBadge } from '../components/RankBadge';
import { Showcase } from '../components/Showcase';
import { ChestModal, ChestShopModal, PromoModal } from '../components/Rewards';
import { GameAudio } from '../game/audio';
import { cheats as cheatCfg, loadCheats, OFF as OFF_CHEATS } from '../game/cheats';
import { CARS, carById } from '../game/cars';
import type { Look } from '../game/cosmetics';
import { activatePower, initial, jump, score, speedOf, step, type PowerType, type State } from '../game/engine';
import { controlFor, steeringOf, type Held } from '../game/input';
import { ROW_SPACING, WIN_BONUS, type Room, type Scenery } from '../game/match';
import { readPalette } from '../game/palette';
import { missionDone, rankOf } from '../game/progress';
import { draw, sceneryPalette, type Palette } from '../game/render';
import { checkAdminAccess, type PublicProfile } from '../lib/firebase';
import { MatchRunner, type BoardRow } from '../lib/matchRunner';
import { leaveRoom } from '../lib/rooms';
import { enterLandscape, leaveLandscape } from '../lib/screen';
import { finishMatch, finishRun, getServerState, getState, initStore, subscribe, type RunStats } from '../lib/store';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    {title:'Street Detours — drift, turbo e double jump'},
    {name:'description',content:'Dirija um Skyline R34, faça drift, salte rampas, desvie de caminhões, suba de rank e abra baús em Street Detours.'},
    {property:'og:title',content:'Street Detours — A rua é sua'},
    {property:'og:description',content:'Corrida infinita com drift, salas online, ranqueada, baús e garagem.'},
    {property:'og:type',content:'website'},{property:'og:image',content:'/brand/og-image.jpg'},{name:'twitter:card',content:'summary_large_image'},{name:'twitter:image',content:'/brand/og-image.jpg'},
  ]}), component:Game,
});
type Phase='menu'|'play'|'pause'|'over';
type Panel='none'|'garage'|'account'|'online'|'missions'|'friends'|'profile'|'tops'|'admin';
type Hud={score:number;coins:number;speed:number;drift:number;distance:number;jumps:number;damage:number;powers:Record<PowerType,number>;timers:{lift:number;boost:number;magnet:number}};
const emptyHud:Hud={score:0,coins:0,speed:65,drift:0,distance:0,jumps:0,damage:0,powers:{lift:0,boost:0,oil:0,magnet:0},timers:{lift:0,boost:0,magnet:0}};
type MatchEnd={won:boolean;winnerName:string;ranked:boolean;room:Room};
type DebugGame={state:State;start:()=>void;jump:()=>void;sim:(seconds:number,held?:Partial<Held>)=>void};
declare global { interface Window { __game?:DebugGame } }
const typing=(t:EventTarget|null)=>t instanceof HTMLElement&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable);
const newRun=()=>({ramps:0,smash:0});

function Rail({icon,label,onClick,badge,accent}:{icon:React.ReactNode;label:string;onClick:()=>void;badge?:number;accent?:boolean}) {
  return <button className={`rail-btn ${accent?'accent':''}`} onClick={onClick} aria-label={label}><span className="rail-icon">{icon}{badge?<i className="rail-badge">{badge}</i>:null}</span><span className="rail-label">{label}</span></button>;
}

function Game() {
  const canvas=useRef<HTMLCanvasElement>(null),stage=useRef<HTMLElement>(null);
  const app=useSyncExternalStore(subscribe,getState,getServerState);
  const state=useRef<State>(initial()),keys=useRef<Held>({left:false,right:false,drift:false,accelerate:false,brake:false});
  const phaseRef=useRef<Phase>('menu'),panelRef=useRef<Panel>('none'),audio=useRef<GameAudio|null>(null);
  const viewRef=useRef<Look>({car:'skyline',skin:null,wheels:null,effect:null}),liftRef=useRef(0),appRef=useRef(app);
  const matchRef=useRef<MatchRunner|null>(null),sceneryRef=useRef<Scenery>('day'),runStats=useRef(newRun());
  const [match,setMatch]=useState<Room|null>(null),[board,setBoard]=useState<BoardRow[]>([]),[count,setCount]=useState(0),[matchEnd,setMatchEnd]=useState<MatchEnd|null>(null),[fallen,setFallen]=useState(false);
  const [phase,setPhase]=useState<Phase>('menu'),[hud,setHud]=useState<Hud>(emptyHud);
  const [noCoin,setNoCoin]=useState(false),[full,setFull]=useState(false),[help,setHelp]=useState(false),[ready,setReady]=useState(false);
  const [panel,setPanelState]=useState<Panel>('none'),[previewLook,setPreviewLook]=useState<Look>({car:'skyline',skin:null,wheels:null,effect:null}),[muted,setMuted]=useState(false);
  const [booted,setBooted]=useState(false),[showChest,setShowChest]=useState(false),[showChestShop,setShowChestShop]=useState(false),[profileOf,setProfileOf]=useState<PublicProfile|null>(null),[adminAllowed,setAdminAllowed]=useState(false);
  const [returnCode,setReturnCode]=useState<string|null>(null),[rankedFlag,setRankedFlag]=useState(false),[onlineKey,setOnlineKey]=useState(0);
  const car=carById(app.selected);
  const equippedLook:Look={car:app.selected,skin:app.equipped.skin,wheels:app.equipped.wheels,effect:app.equipped.effect};
  const inGarage=phase==='menu'&&panel==='garage';
  appRef.current=app;
  useEffect(()=>{let live=true;if(app.uid)void checkAdminAccess(app.uid,app.email).then(v=>{if(live)setAdminAllowed(v.allowed);}).catch(()=>{if(live)setAdminAllowed(false);});else setAdminAllowed(false);return()=>{live=false;};},[app.uid,app.email]);
  viewRef.current=inGarage?previewLook:equippedLook;
  liftRef.current=0;
  const rk=rankOf(app.xp);
  const claimable=app.missions.ids.filter(id=>missionDone(app.missions,id)&&!app.missions.claimed.includes(id)).length;
  function setPanel(p:Panel){
    panelRef.current=p;setPanelState(p);
    if(p==='garage')setPreviewLook({car:appRef.current.selected,skin:appRef.current.equipped.skin,wheels:appRef.current.equipped.wheels,effect:appRef.current.equipped.effect});
  }
  function getAudio(){if(!audio.current)audio.current=new GameAudio();return audio.current;}
  function changePhase(value:Phase) {phaseRef.current=value;setPhase(value);keys.current={left:false,right:false,drift:false,accelerate:false,brake:false};}
  function updateHud() {const s=state.current;setHud({score:score(s),coins:s.coins,speed:Math.round(speedOf(s.car)*3.6),drift:Math.floor(s.driftCombo*3),distance:Math.floor(s.car.z),jumps:s.jumps,damage:Math.round(s.damage),powers:{...s.powerInventory},timers:{...s.powerTimers}});}
  const runResult=():RunStats=>{const s=state.current;return{coins:s.coins,score:score(s),distance:s.car.z,driftPts:s.driftPts,ramps:runStats.current.ramps,smash:runStats.current.smash};};
  function start() {
    matchRef.current=null;sceneryRef.current='day';setMatch(null);setMatchEnd(null);runStats.current=newRun();
    {const cfg=adminAllowed?cheatCfg:OFF_CHEATS,base=carById(appRef.current.selected).stats;state.current=initial(noCoin,{...base,maxSpeed:base.maxSpeed*cfg.speed});Object.assign(state.current.cheats,cfg);}setHud(emptyHud);changePhase('play');setHelp(false);setPanel('none');
    const a=getAudio();a.start();a.reset();
  }
  function startOnline(room:Room) {
    const a=appRef.current;if(!a.uid)return;
    const rules={jump:room.settings.jump,drift:room.settings.drift,spacing:ROW_SPACING};
    runStats.current=newRun();
    state.current=initial(room.settings.noCoin,carById(a.selected).stats,rules);
    sceneryRef.current=room.settings.scenery;setMatchEnd(null);setFallen(false);setBoard([]);setCount(3);setMatch(room);
    const runner=new MatchRunner(room,a.uid,winner=>endOnline(room,winner));
    matchRef.current=runner;void runner.connect();
    setHud(emptyHud);changePhase('play');setPanel('none');setHelp(false);
    const snd=getAudio();snd.start();snd.reset();
  }
  function endOnline(room:Room,winner:string|null) {
    const a=appRef.current,won=winner===a.uid;
    finishMatch(runResult(),won,room.ranked,WIN_BONUS);
    setMatchEnd({won,winnerName:winner?(room.players[winner]?.name??'Jogador'):'Ninguém',ranked:room.ranked,room});
    updateHud();changePhase('over');
  }
  /** A sala NÃO fecha: todos voltam para o lobby e o dono pode começar outra rodada. */
  function returnToRoom() {
    const runner=matchRef.current,room=matchEnd?.room;
    runner?.disconnect();matchRef.current=null;sceneryRef.current='day';setMatch(null);setMatchEnd(null);setFallen(false);
    changePhase('menu');
    if(room){setReturnCode(room.code);setRankedFlag(false);setOnlineKey(k=>k+1);setPanel('online');}
  }
  function leaveOnline() {
    const runner=matchRef.current,a=appRef.current;
    if(runner){runner.disconnect();if(a.uid)void leaveRoom(a.uid,runner.room.code).catch(()=>undefined);}
    matchRef.current=null;sceneryRef.current='day';setMatch(null);setMatchEnd(null);setFallen(false);changePhase('menu');setPanel('none');void leaveLandscape();
  }
  function openOnline(ranked:boolean) {
    void enterLandscape(stage.current);
    setReturnCode(null);setRankedFlag(ranked);setOnlineKey(k=>k+1);setPanel('online');
  }
  function closeOnline() { setPanel('none'); if(!matchRef.current)void leaveLandscape(); }
  function leap() {if(phaseRef.current==='play'){jump(state.current);updateHud();}}
  function usePower(type:PowerType) {if(phaseRef.current==='play'&&activatePower(state.current,type)){audio.current?.power(type);updateHud();}}
  function finish() {
    finishRun(runResult());
    updateHud();changePhase('over');
  }
  useEffect(()=>{loadCheats();initStore();setMuted(getAudio().muted);return()=>{audio.current?.stop();};},[]);
  // Efeito global de clique: usa o sample enviado, inclusive nos controles de toque da corrida.
  useEffect(()=>{
    const source=new Audio('/sounds/button-click.mp3');source.preload='auto';
    const play=(target:EventTarget|null)=>{
      if(muted||!(target instanceof Element))return;
      const control=target.closest('button,a,[role=button]');
      if(!control||control.getAttribute('aria-disabled')==='true'||(control instanceof HTMLButtonElement&&control.disabled)||control.hasAttribute('data-silent-click'))return;
      const clip=source.cloneNode(true) as HTMLAudioElement;clip.volume=0.46;
      void clip.play().catch(()=>undefined);
    };
    const pointer=(event:PointerEvent)=>{if(event.button===0)play(event.target);};
    const keyboard=(event:MouseEvent)=>{if(event.detail===0)play(event.target);};
    document.addEventListener('pointerdown',pointer,true);document.addEventListener('click',keyboard,true);
    return()=>{document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('click',keyboard,true);source.pause();};
  },[muted]);
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{
      if(typing(e.target))return;
      const control=controlFor(e.code);
      if(control){e.preventDefault();if(phaseRef.current!=='play')return;if(control==='jump'){if(!e.repeat)leap();}else keys.current[control]=true;}
      else if(e.code==='Enter'&&phaseRef.current!=='play'){if(panelRef.current!=='none')return;if(phaseRef.current==='pause')changePhase('play');else start();}
      else if(e.code==='Escape'||e.code==='KeyP'){if(panelRef.current!=='none'&&panelRef.current!=='online'){setPanel('none');return;}if(matchRef.current)return;if(phaseRef.current==='play')changePhase('pause');else if(phaseRef.current==='pause')changePhase('play');}
    };
    const up=(e:KeyboardEvent)=>{const control=controlFor(e.code);if(control&&control!=='jump')keys.current[control]=false;};
    const blur=()=>{keys.current={left:false,right:false,drift:false,accelerate:false,brake:false};if(phaseRef.current==='play'&&!matchRef.current)changePhase('pause');};
    const visibility=()=>{if(document.hidden)blur();};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);};
  },[noCoin]);
  useEffect(()=>{
    const el=canvas.current,c=el?.getContext('2d');if(!el||!c)return;
    const base:Palette=readPalette();
    const palettes=new Map<Scenery,Palette>();
    const paletteFor=(id:Scenery)=>{let p=palettes.get(id);if(!p){p=sceneryPalette(base,id);palettes.set(id,p);}return p;};
    let width=0,height=0,raf=0,last=performance.now(),acc=0;
    const resize=()=>{const rect=el.getBoundingClientRect();width=rect.width;height=rect.height;const dpr=Math.min(window.devicePixelRatio||1,2);el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);c.setTransform(dpr,0,0,dpr,0,0);};
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    const advance=(dt:number,held:Held)=>{step(state.current,dt,{steer:steeringOf(held),drift:held.drift,accelerate:held.brake?false:undefined,brake:held.brake},matchRef.current?.rng??Math.random);};
    const loop=(t:number)=>{
      const dt=Math.min((t-last)/1000,0.05);last=t;
      const s=state.current,sound=audio.current;
      const runner=matchRef.current,now=performance.now();
      const go=!runner||runner.countdown(now)===0;
      if(runner&&phaseRef.current==='play'){const n=runner.countdown(now);setCount(cc=>cc===n?cc:n);}
      if(phaseRef.current==='play'&&go){advance(dt,keys.current);acc+=dt;if(acc>0.08){updateHud();if(runner)setBoard(runner.board());acc=0;}}
      if(runner&&phaseRef.current==='play'&&go){runner.tick(s,appRef.current.username??'Jogador',appRef.current.selected,now);if(s.over)setFallen(true);}
      for(const ev of s.events){if(ev==='launch')runStats.current.ramps++;if(ev==='smash'||ev==='bump')runStats.current.smash++;sound?.handle(ev);}
      if(sound)sound.update(speedOf(s.car)/s.stats.maxSpeed,!keys.current.brake,s.drifting,s.car.air,phaseRef.current==='play'&&!s.over,s.powerTimers.boost>0,appRef.current.selected==='skyline');
      s.events.length=0;
      if(phaseRef.current==='play'&&s.over&&!runner)finish();
      if(phaseRef.current!=='menu'||panelRef.current==='online') draw(c,s,width,height,paletteFor(sceneryRef.current),phaseRef.current==='menu',viewRef.current,liftRef.current,runner?runner.ghosts(now):[]);
      if(!el.dataset['sceneReady']){el.dataset['sceneReady']='true';setReady(true);}
      raf=requestAnimationFrame(loop);
    };raf=requestAnimationFrame(loop);
    if(import.meta.env.DEV)window.__game={get state(){return state.current;},start,jump:leap,sim:(seconds,held={})=>{for(let i=0;i<seconds*120;i++)advance(1/120,{left:false,right:false,drift:false,accelerate:false,brake:false,...held});updateHud();if(state.current.over)finish();}};
    return()=>{matchRef.current?.disconnect();cancelAnimationFrame(raf);observer.disconnect();if(import.meta.env.DEV)delete window.__game;};
  },[noCoin]);
  useEffect(()=>{const changed=()=>setFull(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed);},[]);
  async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await enterLandscape(stage.current);}catch{/* The game already fills the browser on unsupported devices. */}}
  function toggleMute(){const a=getAudio();a.setMuted(!a.muted);setMuted(a.muted);}
  const hold=(key:keyof Held,label:string,icon:React.ReactNode,extra='')=>(
    <Button variant="secondary" aria-label={label} title={label} disabled={phase!=='play'}
      onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);keys.current[key]=true;}}
      onPointerUp={()=>{keys.current[key]=false;}} onLostPointerCapture={()=>{keys.current[key]=false;}} onPointerCancel={()=>{keys.current[key]=false;}}
      onContextMenu={e=>e.preventDefault()} className={`drive-button ${extra}`}>{icon}</Button>
  );
  return <main ref={stage} className={`game-stage ${phase==='menu'&&panel!=='online'?'menu-screen':''} ${match?'in-match':''} ${panel==='online'&&phase==='menu'?'in-lobby':''}`} data-ready={ready}>
    <canvas ref={canvas} className="game-canvas" aria-label={`Pista de Street Detours com ${car.name} ${car.model}`} />
    {!booted&&<Boot onDone={()=>setBooted(true)} />}
    <div className={`scene-vignette ${phase==='menu'?'menu-vignette':''}`} />
    <header className="game-header">
      <div className="brand"><span className="brand-symbol">S<span>D</span><i /></span><div><strong>STREET DETOURS</strong><small>URBAN RUN / VOL. 01</small></div></div>
      <div className="header-actions">
        {phase==='menu'&&<><span className="wallet-chip" title="Suas moedas"><Coins/>{app.wallet.toLocaleString('pt-BR')}</span><span className="wallet-chip trophy" title="Seus troféus (ganhe vencendo na ranqueada)"><Trophy/>{app.trophies.toLocaleString('pt-BR')}</span></>}
        <Button variant="ghost" size="icon" onClick={toggleMute} aria-label={muted?'Ligar som':'Desligar som'} title={muted?'Ligar som':'Desligar som'}>{muted?<VolumeX/>:<Volume2/>}</Button>
        <Button variant="ghost" size="icon" onClick={fullscreen} aria-label={full?'Sair da tela cheia':'Tela cheia'} title="Tela cheia e horizontal">{full?<Minimize/>:<Maximize/>}</Button>
        {phase==='play'&&!match&&<Button variant="ghost" size="icon" onClick={()=>changePhase('pause')} aria-label="Pausar" title="Pausar"><Pause/></Button>}
      </div>
    </header>
    {phase==='menu'&&panel!=='online'&&<>
      <button className="level-bar" onClick={()=>{if(app.uid&&app.publicId)setProfileOf({uid:app.uid,username:app.username,publicId:app.publicId,selected:app.selected,best:app.best,xp:app.xp,trophies:app.trophies,equipped:app.equipped});else setPanel('account');}} aria-label="Ver meu perfil">
        <RankBadge tierIdx={rk.tierIdx} division={rk.division} size={46}/>
        <span><b style={{color:rk.tier.main}}>{rk.label}</b><i className="level-track"><i style={{width:`${rk.progress*100}%`}}/></i><small>{rk.maxed?'RANK MÁXIMO':`${rk.into}/${rk.need} EXP`}</small></span>
      </button>
    </>}
    {phase==='menu'&&!inGarage&&panel!=='online'&&<>
      <div className="menu-red-backdrop" aria-hidden="true"/><Showcase cars={[{look:equippedLook}]} cols={1} className="menu-car-showcase" />
      <section className="menu-title"><div className="eyebrow"><span /> SEM FREIO. SEM FIM.</div><h1>STREET<br/><span>DETOURS</span><i>↗</i></h1><p>A rua é sua. O limite, não.</p><small className="menu-version">v3.3 · 09/12</small></section>
      <aside className="rail rail-left" aria-label="Menu">
        <Rail icon={<Warehouse/>} label="Garagem" onClick={()=>setPanel('garage')}/>
        <Rail icon={<Target/>} label="Missões" badge={claimable} onClick={()=>setPanel('missions')}/>
        <Rail icon={<Users/>} label="Amigos" badge={app.friends.incoming.length} onClick={()=>setPanel('friends')}/>
      </aside>
      <aside className="rail rail-right" aria-label="Online">
        <Rail icon={<Users/>} label="Salas" onClick={()=>openOnline(false)}/>
        <Rail icon={<UserCircle/>} label="Perfil" onClick={()=>{if(app.uid&&app.publicId)setProfileOf({uid:app.uid,username:app.username,publicId:app.publicId,selected:app.selected,best:app.best,xp:app.xp,trophies:app.trophies,equipped:app.equipped});else setPanel('account');}}/>
        <Rail icon={<User/>} label={app.username??'Conta'} onClick={()=>setPanel('account')}/>
      </aside>
      <aside className="rail rail-bottom" aria-label="Atalhos">
        <Rail icon={<Swords/>} label="Ranqueada" accent onClick={()=>openOnline(true)}/>
        <Rail icon={<Gift/>} label="Baús" badge={app.chests.length} onClick={()=>setShowChestShop(true)}/>
        <Rail icon={<ChartNoAxesCombined/>} label="Tops" onClick={()=>setPanel('tops')}/>
        {adminAllowed&&<Rail icon={<ShieldCheck/>} label="Admin" accent onClick={()=>setPanel('admin')}/>}
      </aside>
      <section className="menu-bottom">
        <div className="car-label"><span className="car-number">{String(Math.max(1,CARS.findIndex(x=>x.id===car.id)+1)).padStart(2,'0')}</span><div><small>SEU CARRO</small><h2>{car.name} <span>{car.model}</span></h2></div><span className="car-tag">{car.tag}</span></div>
        <div className="menu-toolbar"><div className="mode-switch" role="group" aria-label="Modo de corrida"><Button variant="ghost" className={!noCoin?'selected':''} onClick={()=>setNoCoin(false)} aria-pressed={!noCoin}><Flag/>Livre</Button><Button variant="ghost" className={noCoin?'selected':''} onClick={()=>setNoCoin(true)} aria-pressed={noCoin}><Coins/>No Coin</Button></div><div className="record"><Trophy/><span>RECORDE<strong>{app.best.toLocaleString('pt-BR')}</strong></span></div></div>
        <Button onClick={start} className="start-button"><Play fill="currentColor"/> {noCoin?'CORRER SEM MOEDAS':'VAMOS PRA RUA'} <ChevronRight/></Button>
        <div className="menu-foot"><span>DRIFT · SALTO DUPLO · CORRIDA INFINITA</span><Button variant="link" onClick={()=>setHelp(true)} className="controls-link">Controles <ArrowUp/></Button></div>
      </section>
    </>}
    {inGarage&&<><div className="garage-view"><Showcase cars={[{look:previewLook}]} cols={1} className="showcase" interactive /><small className="drag-hint">Arraste para girar o carro</small></div><Garage look={previewLook} setLook={setPreviewLook} onClose={()=>setPanel('none')} /></>}
    {phase==='menu'&&panel==='account'&&<AccountPanel onClose={()=>setPanel('none')} />}
    {phase==='menu'&&panel==='tops'&&<TopsPanel onClose={()=>setPanel('none')} />}
    {phase==='menu'&&panel==='admin'&&<AdminPanel user={app.uid?{uid:app.uid,displayName:app.username,email:app.email}:null} onClose={()=>setPanel('none')} />}
    {phase==='menu'&&panel==='missions'&&<MissionsPanel onClose={()=>setPanel('none')} />}
    {phase==='menu'&&panel==='friends'&&<FriendsPanelAlias onClose={()=>setPanel('none')} onOpenProfile={p=>setProfileOf(p)} />}
    {phase==='menu'&&panel==='online'&&<Online key={onlineKey} initialCode={returnCode} startRanked={rankedFlag} onClose={closeOnline} onStart={startOnline} onNeedAccount={()=>setPanel('account')} />}
    {profileOf&&<ProfileModal profile={profileOf} onClose={()=>setProfileOf(null)} />}
    {phase!=='menu'&&<>
      <div className="race-hud"><div className="score-counter"><small>{noCoin||match?.settings.noCoin?'NO COIN':'PONTOS'}</small><strong>{hud.score.toLocaleString('pt-BR')}</strong><span>{hud.distance} m</span></div><div className="coin-counter"><Coins/><strong>{hud.coins}</strong></div></div>
      {match&&phase==='play'&&<ul className="board" aria-label="Placar da partida">{board.map(r=><li key={r.id} className={`${r.alive?'':'out'} ${r.me?'me':''}`}><b>{r.name}</b><span>{r.alive?`${r.z} m`:'caiu'}</span></li>)}</ul>}
      {match&&phase==='play'&&count>0&&<div className="countdown">{count}</div>}
      {match&&phase==='play'&&fallen&&<div className="fallen-note">VOCÊ CAIU — esperando o fim da partida…</div>}
      {phase==='play'&&hud.damage>35&&<div className="damage-note">CARRO DANIFICADO</div>}
      {hud.drift>0&&phase==='play'&&<div className="drift-callout">DRIFT <span>+{hud.drift}</span></div>}
      <div className="race-bottom"><div className="speedometer"><strong>{hud.speed}</strong><span>KM/H</span><div className="speed-bars">{Array.from({length:10},(_,i)=><i key={i} className={i<hud.speed/16?'lit':''}/>)}</div></div><div className="drive-controls"><div className="steering-controls">{hold('left','Esquerda',<ArrowLeft/>)}{hold('right','Direita',<ArrowRight/>)}</div><div className="action-controls">{hold('drift','Drift',<><RotateCcw/><span>DRIFT</span></>,'drift-button')}<Button variant="secondary" className="drive-button jump-button" disabled={phase!=='play'||hud.jumps>=2||(match?!match.settings.jump:false)} onPointerDown={e=>{e.preventDefault();leap();}} onClick={e=>{if(e.detail===0)leap();}} aria-label={hud.jumps===1?'Double jump':'Pular'} title="Pular / Double jump">{hud.jumps===1?<ChevronsUp/>:<ArrowUp/>}<span>{hud.jumps===1?'DOUBLE':'PULAR'}</span><div className="jump-dots"><i className={hud.jumps<1?'available':''}/><i className={hud.jumps<2?'available':''}/></div></Button></div></div></div>
      {(()=>{const order:PowerType[]=['lift','boost','oil','magnet'],held=order.find(t=>hud.powers[t]>0)??null,running=(['lift','boost','magnet'] as const).find(t=>hud.timers[t]>0)??null,shown:PowerType|null=held??running,total={lift:7,boost:3,magnet:8},icons:Record<PowerType,React.ReactNode>={lift:<ArrowUpFromLine/>,boost:<Zap/>,oil:<Droplets/>,magnet:<Magnet/>},names:Record<PowerType,string>={lift:'Suspensão',boost:'Nitro',oil:'Óleo',magnet:'Ímã'},pct=!held&&running?hud.timers[running]/total[running]:0,blocked=!!held&&held!=='oil'&&hud.timers[held]>0;
        return <button type="button" className={`power-slot ${shown?`has p-${shown}`:'empty'} ${!held&&running?'is-active':''}`} style={{['--pct' as string]:pct} as React.CSSProperties} disabled={phase!=='play'||!held||blocked} onPointerDown={e=>{e.preventDefault();if(held)usePower(held);}} onClick={e=>{if(e.detail===0&&held)usePower(held);}} aria-label={shown?names[shown]:'Sem poder'} title={shown?names[shown]:'Pegue um poder na pista'}>{!held&&running&&<i className="ring"/>}{shown?icons[shown]:<Zap/>}</button>;})()}
    </>}
    {(phase==='over'||phase==='pause')&&<div className="modal-scrim"><section className="result-panel"><div className="eyebrow">{matchEnd?(matchEnd.ranked?'RANQUEADA 1V1':'FIM DA PARTIDA'):phase==='pause'?'PIT STOP':noCoin&&hud.coins>0?'PEGOU UMA MOEDA':'FIM DA CORRIDA'}</div><h2>{matchEnd?(matchEnd.won?'VENCEU!':'PERDEU'):phase==='pause'?'RESPIRA.':"MAIS UMA?"}</h2>{matchEnd&&<p className="match-result">Vencedor: <b>{matchEnd.winnerName}</b>{matchEnd.won&&<> · +{WIN_BONUS} moedas</>}{matchEnd.ranked&&matchEnd.won&&<> · +1 troféu</>}</p>}{phase==='over'&&<><div className="result-score">{hud.score.toLocaleString('pt-BR')}<small>PONTOS</small></div><div className="result-stats"><span><Flag/>{hud.distance} m</span><span><Coins/>+{hud.coins}</span><span><Trophy/>{app.trophies}</span></div><div className="result-xp"><RankBadge tierIdx={rk.tierIdx} division={rk.division} size={34}/><span><b>{rk.label}</b><i className="level-track"><i style={{width:`${rk.progress*100}%`}}/></i></span></div></>}
      {matchEnd?<><Button className="start-button" onClick={returnToRoom}><Users/>VOLTAR À SALA</Button><Button variant="ghost" onClick={leaveOnline}>Sair da sala</Button></>:<><Button className="start-button" onClick={()=>phase==='pause'?changePhase('play'):start()}>{phase==='pause'?<Play/>:<RotateCcw/>}{phase==='pause'?'CONTINUAR':'TENTAR DE NOVO'}</Button><Button variant="ghost" onClick={()=>changePhase('menu')}>Voltar à garagem</Button></>}
    </section></div>}
    {help&&<div className="modal-scrim"><section className="result-panel controls-panel"><Button variant="ghost" size="icon" className="close-help" onClick={()=>setHelp(false)} aria-label="Fechar controles"><X/></Button><div className="eyebrow">NO VOLANTE</div><h2>CONTROLES</h2><dl><div><dt>Virar</dt><dd>← → / A D</dd></div><div><dt>Acelerar / frear</dt><dd>W / S ou botões</dd></div><div><dt>Drift</dt><dd>Shift</dd></div><div><dt>Pular / double jump</dt><dd>Espaço / ↑</dd></div><div><dt>Poderes</dt><dd>Botões na HUD</dd></div><div><dt>Pausar</dt><dd>P / Esc</dd></div></dl><p>Segure drift e vire para derrapar: as marcas saem das rodas de trás. Cones e caixas voam, vans e caminhões batem de verdade. Rampas fazem o carro voar. Caminhões vermelhos vêm na sua direção.</p><Button className="start-button" onClick={()=>setHelp(false)}>FECHOU <ChevronRight/></Button></section></div>}
    {app.promo&&phase!=='play'&&<PromoModal onClaim={()=>setShowChest(true)} />}
    {showChestShop&&<ChestShopModal onClose={()=>setShowChestShop(false)} onOpenRanked={()=>{setShowChestShop(false);setShowChest(true);}} />}
    {showChest&&!app.promo&&<ChestModal onClose={()=>setShowChest(false)} />}
  </main>;
}
