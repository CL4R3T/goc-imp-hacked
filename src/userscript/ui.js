// Prediction reads snapshots. Strategy execution requires a live committed provider.
const EXPECTED_BUILD=RULES.SUPPORTED_BUILDS[0];
const INSTANCE='__GOC_IMPOSSIBLE_PREDICTOR_V1__';
const HOST_ID='goc-impossible-predictor';
const SOURCE_NAMES={coin:'Coins',dice:'Dice',card:'Cards',d20:'D20',roulette:'Roulette',lottery:'Lottery',dart:'Darts',rocket:'Rockets',element:'Elements',animal:'Animals',plant:'Plants',fossil:'Fossil Dig'};
const GAME_NAMES={coin:'Coin',deal:'The Deal',plinko:'Plinko',slot:'Slots'};
if(window[INSTANCE]?.destroy) window[INSTANCE].destroy();
let disposed=false,collapsed=true,allowUnknown=false,follow=true,showClaimed=false;
let wheelTarget=null,selectedId=null,manual=null,snapshot=null,lastSignature='';
let lastAutoId=null,lastDBRead=0,dbBusy=false,dbSnapshot=null,uiMessage='',drag=null;
let detectedBuild=null,previewEvent=null,lastVisibleEventId=null,panelPosition=null;
const host=document.createElement('div');
host.id=HOST_ID;
host.style.cssText='position:fixed;right:18px;bottom:18px;z-index:2147483646;width:106px;max-width:calc(100vw - 20px);font:13px system-ui,sans-serif;color-scheme:dark;';
const shadow=host.attachShadow({mode:'open'});
shadow.innerHTML=`<style>
:host{all:initial;font:13px/1.5 system-ui,sans-serif;color:#e9eef6;color-scheme:dark}*{box-sizing:border-box}
[hidden]{display:none!important}.launcher{width:100%;padding:8px 10px;color:#ffd36d;background:#171d29ee;border:1px solid #645438;border-radius:20px;box-shadow:0 3px 16px #0005}
.panel{background:#10141eeF;border:1px solid #3b414f;border-radius:14px;box-shadow:0 14px 55px #0008;overflow:hidden;backdrop-filter:blur(16px)}
header{display:flex;align-items:center;gap:8px;padding:10px 13px;background:#1b202c;cursor:move;touch-action:none;user-select:none}header strong{font-size:13px;color:#ffd36d;flex:1}header button{padding:2px 8px}
button,input,select,textarea{font:inherit;color:inherit}button{border:1px solid #414958;background:#252c3a;border-radius:6px;padding:5px 9px;cursor:pointer}button:hover{background:#354156}button:disabled{cursor:default;opacity:.5}input[type=checkbox]{accent-color:#ffc65a}
.body{max-height:min(78vh,820px);overflow:auto;padding:12px}.status{font-size:11px;color:#9eacbf;margin-bottom:8px}.good{color:#7ce5af}.bad{color:#ff999d}.amber{color:#ffd36d}.muted{color:#96a1b2}.tiny{font-size:11px}.mono{font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.row label{display:flex;align-items:center;gap:5px}.row select{flex:1;min-width:0}select,textarea{background:#0c1018;border:1px solid #414958;border-radius:6px;padding:6px;width:100%}
.event{font-weight:650;margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.box{background:#171d29;border:1px solid #303949;border-radius:9px;padding:10px;margin-top:10px}
.outcome{font-size:15px;margin:5px 0}.currencies{margin-bottom:10px}.wheel-summary{border-top:1px solid #303747;padding-top:10px;margin-top:9px}.wheel-summary select{width:auto;flex:1}.game-summary{table-layout:fixed}.game-summary th:first-child{width:16%}.game-summary th:nth-child(2){width:31%}.game-summary td{padding:8px 4px;overflow-wrap:anywhere}.game-summary .tiny{line-height:1.55}.new-card{margin-top:7px}.new-card+.new-card{border-top:1px solid #303747;padding-top:7px}

table{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}th,td{padding:6px 5px;text-align:left;border-bottom:1px solid #303747;vertical-align:top}th{font-size:11px;color:#96a1b2;font-weight:500}details>summary{cursor:pointer;list-style-position:inside;color:#dbe6f6}textarea{min-height:100px;resize:vertical;margin-top:7px}.empty{padding:18px 4px;color:#a8b5c8}.toolbar{margin-top:11px;border-top:1px solid #303747;padding-top:9px}.warn{border:1px solid #79603b;color:#ffd36d;background:#30291c;border-radius:7px;padding:8px;margin:8px 0}.error{white-space:pre-wrap;color:#ffb7bb}.break{overflow-wrap:anywhere}
fieldset{border:0;margin:0 0 9px;padding:0;min-width:0}legend{font-weight:650;margin:8px 0 5px}.segments{display:flex;gap:4px;flex-wrap:wrap}.segments button{flex:1 0 auto}button[aria-pressed=true]{background:#ffd36d;border-color:#ffd36d;color:#211a0b}.setting-line{display:flex;align-items:center;gap:6px;margin:5px 0}.setting-line input{width:6em;background:#10141e;color:inherit;border:1px solid #414958;border-radius:4px;padding:3px}.setting-line select{width:auto}.weights{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}.candidate{padding:8px 0;border-top:1px solid #414958}.candidate button{margin-top:4px}
.run-main .run-title{display:block;color:#ffd36d;font-size:17px;margin-bottom:8px}
.choose-summary{display:flex;justify-content:space-between;gap:10px;align-items:center}
.choose-summary > :last-child{text-align:right}
.run-main .candidate{margin-top:8px;padding:10px 0;display:flex;gap:8px 12px;flex-wrap:wrap;justify-content:space-between;align-items:center}
.run-main .candidate > div{flex:1 1 200px;min-width:0}
.run-main .candidate button{margin:0;padding:7px 12px;background:#ffd36d;border-color:#ffd36d;color:#211a0b;font-weight:650}
.run-main .candidate button:hover{background:#ffe5a4}
.run-main [data-run="stop"]{margin-top:8px;padding:7px 12px}
.prediction-details{margin-top:10px;border-top:1px solid #303747;padding-top:8px}
.prediction-details[open] > summary{margin-bottom:8px}
.imp-picker{display:block;margin:0 0 10px}.imp-picker select{margin-top:4px}
.imp-checklist{margin:6px 0;max-height:35vh;overflow:auto}
.imp-check-row{display:grid;grid-template-columns:auto minmax(0,90px) minmax(0,1fr) auto;align-items:center;gap:6px;padding:5px 0;border-bottom:1px solid #303747;cursor:pointer}
.imp-source,.imp-content{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.imp-probability{white-space:nowrap}.run-main [data-run="auto"]{margin-top:8px;padding:7px 12px;background:#ffd36d;border-color:#ffd36d;color:#211a0b;font-weight:650}
.opening-log-entries{list-style:none;padding:0;margin:6px 0 0;max-height:160px;overflow:auto;overflow-wrap:anywhere}
.opening-log-entries li{padding:4px 0}.opening-log-entries li+li{border-top:1px solid #303747}

header{flex-wrap:wrap}header button{white-space:nowrap}
@media(max-width:450px){header{gap:4px;padding:9px 7px}header button{padding:3px 5px}}
.zero-row{padding:10px 0;border-bottom:1px solid #303747}
.zero-row summary{display:flex;align-items:center;gap:8px}
.zero-row summary::before{content:"▸";color:#ffd36d}
.zero-row[open] summary::before{content:"▾"}
.zero-row .imp-content{flex:1}
.zero-row[open] .imp-content{white-space:normal;overflow-wrap:anywhere}
.zero-row .box{line-height:1.7}
.zero-row button{margin-top:8px}
</style><button class="launcher" data-action="open" title="打开 Impossible 面板">Imp 预测</button><section class="panel" hidden><header><strong>Impossible</strong><button data-page="prediction" aria-pressed="true">预测</button><button data-page="strategy" aria-pressed="false">策略</button><button data-page="zero" aria-pressed="false">筛选0Mega</button><button data-action="refresh" title="刷新读取">↻</button><button data-action="collapse" title="关闭面板">×</button></header><div class="body" hidden><div class="status">正在连接游戏状态…</div></div></section>`;
document.documentElement.appendChild(host);
const body=shadow.querySelector('.body');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=value=>JSON.parse(JSON.stringify(value));
const number=value=>Number.isFinite(value)?value.toLocaleString('en-US'):'—';

function findBuild(){
  const scripts=[...document.scripts].map(s=>s.src).filter(Boolean);
  return scripts.map(s=>{try{return new URL(s,location.href).pathname.split('/').at(-1);}catch{return '';}}).find(s=>/^index-[\w-]+\.js$/.test(s))||null;
}
function isContext(value){return value && Array.isArray(value.impossibleEvents) && typeof value.impossibleCards==='object';}
function findLive(room=null){
  const anchors=[document.getElementById('root'),...document.querySelectorAll('#root > *,body > #root > *')].filter(Boolean);
  let first=null;
  for(const element of anchors){
    const key=Object.getOwnPropertyNames(element).find(k=>k.startsWith('__reactContainer$')||k.startsWith('__reactFiber$'));
    if(key){first=element[key];break;}
  }
  if(!first)return null;
  // HostRoot's stateNode.current points to the committed tree, avoiding stale alternates.
  first=first.stateNode?.current||first.current||first;
  const stack=[first],seen=new Set();
  let value=null,preview=null;
  while(stack.length && seen.size<50000){
    const fiber=stack.pop();
    if(!fiber||seen.has(fiber))continue;
    seen.add(fiber);
    const props=fiber.memoizedProps;
    // Room cards share a preview callback, including in paginated layouts.
    if(room && props?.event?.id && typeof props.onOpen==='function' &&
        typeof props.onToggleTurn==='function' && typeof props.registerNode==='function'){
      room.open=props.onOpen;
    }
    if(isContext(props?.value))value=props.value;
    let dep=fiber.dependencies?.firstContext;
    for(let count=0;dep&&count<30;count++,dep=dep.next){if(isContext(dep.memoizedValue))value ||= dep.memoizedValue;}
    if(props?.event?.id && typeof props.onStart==='function' && typeof props.onDismiss==='function')preview=props.event;
    if(fiber.sibling)stack.push(fiber.sibling);
    if(fiber.child)stack.push(fiber.child);
  }
  if(!value)return null;
  previewEvent=preview;
  return {kind:'live',label:'页面实时状态',actions:value,events:value.impossibleEvents,cards:value.impossibleCards,
    tokens:value.impossibleSpinCurrency,activeId:value.activeImpossibleEvent?.id||null,
    progress:Array.isArray(value.impossibleWheelProgress)?value.impossibleWheelProgress:null};
}

function finalCounts(events){
  const counts={};
  for(const event of events)if(event.chain?.claimed && event.chain?.settled){
    const level=Math.max(0,Math.floor(Number(event.chain.level)||0));counts[level]=(counts[level]||0)+1;
  }
  return counts;
}
async function readDatabase(){
  if(dbBusy||disposed)return;
  dbBusy=true;lastDBRead=Date.now();
  let db=null;
  try{
    if(indexedDB.databases){
      const databases=await indexedDB.databases();
      if(!databases.some(d=>d.name==='gameofchance'))throw new Error('未找到已有游戏数据库。');
    }
    db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('gameofchance');
      let timedOut=false;
      const deadline=setTimeout(()=>{timedOut=true;reject(new Error('读取存档超时。'));},5000);
      req.onupgradeneeded=()=>{req.transaction.abort();}; // Never create a new database.
      req.onerror=()=>{clearTimeout(deadline);reject(req.error||new Error('无法打开已有存档。'));};
      req.onsuccess=()=>{clearTimeout(deadline);if(disposed||timedOut){req.result.close();if(!timedOut)reject(new Error('面板已关闭。'));}else resolve(req.result);};
    });
    if(!db.objectStoreNames.contains('keyval'))throw new Error('存档结构不匹配。');
    const keys=['goc_game_state',...RULES.WHEEL_SOURCES.map(s=>'stats_'+s)];
    const entries=await new Promise((resolve,reject)=>{
      const tx=db.transaction('keyval','readonly'),store=tx.objectStore('keyval'),output={};
      for(const key of keys){const req=store.get(key);req.onsuccess=()=>{output[key]=req.result;};}
      tx.oncomplete=()=>resolve(output);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('读取存档中断。'));
    });
    const decode=v=>typeof v==='string'?JSON.parse(v):v;
    const state=decode(entries.goc_game_state),imp=state?.impossibleChainState;
    if(!Array.isArray(imp?.events))throw new Error('存档中没有 Impossible 状态。');
    const stats={};
    for(const source of RULES.WHEEL_SOURCES){
      try{stats[source]=decode(entries['stats_'+source])||{};}catch{stats[source]={};}
    }
    dbSnapshot={kind:'idb',label:'存档快照（可能滞后）',events:imp.events,cards:imp.cards||{},
      tokens:imp.spinCurrency||0,activeId:imp.activeEventId||null,
      progress:RULES.wheelEligibility(stats,state.unlockedGames||{})};
    uiMessage='已读取本地存档快照。';
  }catch(error){uiMessage='备用读取：'+error.message;}
  finally{db?.close();dbBusy=false;if(!disposed)refresh(true);}
}

function manualSnapshot(config){
  let event=config.event;
  if(!event){
    const seed=PREDICTOR.normalizeSeed(config.seed);
    event={id:'manual-'+seed,label:'手动输入的事件',source:config.source,
      seed,seedVersion:1,probability:config.probabilityPercent??RULES.IMPOSSIBLE_THRESHOLD_PERCENT/2**(config.startLevel||0)};
  }
  return {kind:'manual',label:'手动数据',events:[event],cards:config.heldCards,
    tokens:config.spinCurrency,activeId:event.id,progress:null,config};
}
function chooseEvent(state){
  if(strategySettings.mode==='auto')return {event:null,events:[]};
  if(strategySettings.mode==='choose'){
    const events=batchEvents(state);
    const event=chosenImp(state,events);
    return {event,events:running&&event?[event]:events};
  }
  const autoId=previewEvent?.id||state.activeId;
  if(follow&&autoId&&autoId!==lastAutoId){selectedId=autoId;lastAutoId=autoId;wheelTarget=null;}
  const events=state.events.filter(e=>showClaimed||!e.chain?.claimed||e.id===state.activeId);
  if(!events.some(e=>e.id===selectedId))selectedId=events.at(-1)?.id||null;
  return {event:events.find(e=>e.id===selectedId),events};
}
function configFor(state,event,counts){
  if(state.kind==='manual')return {...state.config,removedSources:[]};
  const available=state.progress?.filter(p=>p.eligible).map(p=>p.source);
  const config={event:clone(event),spinCurrency:state.tokens,wheelUnlocked:RULES.isWheelUnlocked(counts),
    removedSources:[]};
  if(state.cards!==undefined)config.heldCards=clone(state.cards);
  if(available)config.availableSources=available;
  return config;
}
function cardTargetName(card){
  const source=card.targetSource||card.source;
  return source==='global'?'全模式':SOURCE_NAMES[source]||source;
}
function newCardHtml(card,complete){
  if(card.status==='available'||card.status==='already_new'){
    const cards=card.cards.map(item=>{
      const target=cardTargetName(item);
      return '<div class="new-card" data-card="'+esc(item.id)+'"><div class="tiny good">'+esc(target)+' 加速 +'+esc(item.percent)+'%</div><div class="tiny">最高 <strong class="amber mono">'+number(item.maxMegas)+'</strong> Mega</div><div class="tiny muted">'+esc(item.operation)+'</div></div>';
    }).join('');
    return (card.status==='already_new'?'<span class="good">已获新卡</span>':'')+(!complete?'<div class="tiny amber">（仅模拟范围内）</div>':'')+cards;
  }
  if(card.status==='already_duplicate')return '<span class="muted">已获重复卡</span>';
  if(card.status==='none')return '<span class="muted">无</span>';
  return '<span class="amber tiny">待读取收藏</span>';
}
function gamesHtml(result,counts){
  const rows=result.branches.map(branch=>{
    const info=SUMMARY.summarizeBranch(branch);
    const locked=snapshot?.kind!=='manual'&&!RULES.isMinigameUnlocked(branch.game,counts);
    return '<tr data-game="'+branch.game+'"><td><strong>'+esc(GAME_NAMES[branch.game])+'</strong>'+(locked?'<div class="tiny muted">未解锁</div>':'')+'</td><td><strong class="amber mono">'+number(info.maxMegas)+'</strong>'+(info.complete?'':'<span class="tiny amber">（仅模拟范围内）</span>')+'<div class="tiny muted">'+esc(info.operation)+'</div></td><td>'+newCardHtml(info.newCard,info.complete)+'</td></tr>';
  }).join('');
  return '<table class="game-summary"><thead><tr><th>小游戏</th><th>最多 Mega / 结算方式</th><th>新卡加成 / 最高 Mega / 结算方式</th></tr></thead><tbody>'+rows+'</tbody></table>';
}
function wheelHtml(result,config,state){
  if(result.wheel.status==='already_spun')return '<div class="wheel-summary tiny">已转出 <strong class="amber">'+esc(SOURCE_NAMES[result.wheel.source]||result.wheel.source)+'</strong></div>';
  if(!Array.isArray(config.availableSources))return '<div class="wheel-summary tiny amber">需读取可用币种，才能计算最少关闭组合。</div>';
  const available=RULES.WHEEL_SOURCES.filter(s=>config.availableSources.includes(s));
  if(!available.length)return '<div class="wheel-summary tiny muted">尚无符合条件的转盘币种。</div>';
  const original=config.event?.source||config.source;
  if(!available.includes(wheelTarget))wheelTarget=available.includes(original)?original:result.wheel.source||available[0];
  const plan=SUMMARY.minimumWheelRemoval(result.storedSeed,available,wheelTarget);
  const removal=plan.cost===0?'不用关闭':plan.removedSources.map(s=>SOURCE_NAMES[s]||s).join('、');
  return '<div class="wheel-summary"><label class="row tiny">转盘目标 <select data-control="wheel-target" aria-label="目标币种">'+available.map(s=>'<option value="'+s+'" '+(s===wheelTarget?'selected':'')+'>'+esc(SOURCE_NAMES[s]||s)+'</option>').join('')+'</select></label><div class="wheel-plan" style="margin-top:7px">'+(plan.cost===0?'':'最少关闭：')+'<strong class="amber">'+esc(removal)+'</strong></div><div class="tiny muted">'+plan.cost+' token'+(Number.isFinite(state.tokens)?'，当前 '+number(state.tokens):'')+(config.wheelUnlocked===false?' · 转盘未解锁':'')+'</div></div>';
}
function impPicker(event,events){
  if(!events.length)return '';
  const options=events.map(item=>'<option value="'+esc(item.id)+'" '+(item.id===event?.id?'selected':'')+'>'+
    esc((item.chain?.claimed?'[已领取] ':item.chain?'[游玩中] ':'')+(item.label||item.id))+'</option>').join('');
  return '<label class="imp-picker">选择 Imp<select data-control="event"'+(running?' disabled':'')+'>'+options+'</select></label>';
}
function toolbar(state){
  let html='<details class="toolbar" data-import><summary class="tiny muted">工具</summary><div class="status tiny muted" style="margin-top:8px">'+esc(state?.label||'尚未连接')+' · '+esc(detectedBuild||'未识别主包')+'</div>';
  if(state&&strategySettings.mode==='manual'){
    html+='<details data-events><summary class="tiny muted">Imp 列表选项</summary><div class="row tiny"><label><input type="checkbox" data-control="follow" '+(follow?'checked':'')+'>跟随当前事件</label><label><input type="checkbox" data-control="claimed" '+(showClaimed?'checked':'')+'>显示已领取</label></div></details>';
  }
  return html+(uiMessage?'<div class="tiny muted">'+esc(uiMessage)+'</div>':'')+'<div class="row" style="margin-top:8px"><button data-action="idb">读取存档快照</button><button data-action="live">恢复自动读取</button><button data-action="diagnostics">诊断信息</button></div><textarea data-input placeholder="备用：粘贴预测 JSON"></textarea><button data-action="import">载入 JSON</button><div class="tiny muted break" data-diagnostics></div></details>';
}
function predictionHtml(state,event,result,config,counts,error){
  let html='';
  if(!RULES.SUPPORTED_BUILDS.includes(detectedBuild))html+='<div class="warn tiny">'+(detectedBuild?'游戏版本不同，需核对规则。':'未识别游戏版本。')+'<label class="row"><input type="checkbox" data-control="allow" '+(allowUnknown?'checked':'')+'>继续使用已有规则</label></div>';
  if(event)html+='<div class="event" data-event-id="'+esc(event.id)+'" title="'+esc(event.label||event.id)+'">'+esc(event.label||event.id)+'</div>';
  if(state&&state.kind!=='live')html+='<div class="tiny amber">'+esc(state.label)+'</div>';
  if(event?.chain?.claimed)html+='<div class="tiny amber">已领取，仅供回看。</div>';
  if(error)html+='<div class="error box">'+esc(error)+'</div>';
  else if(result){
    const outcome=SUMMARY.naturalOutcome(result.storedSeed,result.branches[0].startLevel);
    const direct=config.event?.chain?RULES.payoutSource(config.event.chain):config.event?.source||config.source;
    const directName=SOURCE_NAMES[direct]||direct||'未知';
    const defaultWheel=result.wheel.source?SOURCE_NAMES[result.wheel.source]||result.wheel.source:'不可用';
    html+='<div class="outcome">'+(event.chain?.settledBy==='player'?'若不停手：':'')+(outcome?'第 <strong class="bad">'+outcome.failureRound+'</strong> 轮失败 · 最终 <strong>Lvl '+outcome.finalLevel+'</strong>':'尚未找到失败轮次')+'</div><div class="currencies tiny muted">来源：'+esc(directName)+' · '+(result.wheel.status==='already_spun'?'已转出：':'转盘结果：')+esc(defaultWheel)+'</div>';
    html+=gamesHtml(result,counts)+wheelHtml(result,config,state);
  }else html+='<div class="empty">'+(event?'请先核对版本。':state?'没有可预测的事件。':'请先打开一个 Impossible 事件。')+'</div>';
  return html;
}
function render(state,event,events,result,config,counts,error){
  const detailsOpen=!!body.querySelector('[data-prediction-details][open]');
  const mode=strategySettings.mode;
  const importOpen=!!body.querySelector('[data-import][open]');
  const eventsOpen=!!body.querySelector('[data-events][open]');
  const input=body.querySelector('[data-input]')?.value||'';
  const checklistScroll=body.querySelector('.imp-checklist')?.scrollTop||0;
  const logScroll=body.querySelector('.opening-log-entries')?.scrollTop||0;
  if(shadow.activeElement?.matches('textarea'))return;
  let html=strategyGroup('决策模式','mode',[['manual','手动模式'],['choose','决策模式'],['auto','自动模式']]);
  if(mode!=='auto')html+=impPicker(event,events);
  html+=runControls(state,event);
  if(mode==='choose')html+='<details class="prediction-details" data-prediction-details'+(detailsOpen?' open':'')+'><summary>预测详情</summary>';
  if(mode!=='auto')html+=predictionHtml(state,event,result,config,counts,error);
  if(mode==='auto')html+=openingLogHtml();
  html+=toolbar(state);
  if(mode==='choose')html+='</details>'+openingLogHtml();
  body.innerHTML=html;
  syncChecklist(checklistScroll);
  const log=body.querySelector('.opening-log-entries');
  if(log)log.scrollTop=logScroll;
  const imp=body.querySelector('[data-import]');if(importOpen)imp.open=true;
  const selector=body.querySelector('[data-events]');if(selector&&eventsOpen)selector.open=true;
  body.querySelector('[data-input]').value=input;
}

function syncChecklist(scrollTop){
  const toggle=body.querySelector('[data-control="auto-all"]');
  if(toggle){
    toggle.indeterminate=toggle.hasAttribute('data-partial');
    body.querySelector('.imp-checklist').scrollTop=scrollTop;
  }
}

function refresh(force=false){
  if(disposed)return;
  detectedBuild=findBuild();
  let state,error=null;
  let live=null;
  previewEvent=null;
  try{live=findLive();state=manual?manualSnapshot(manual):live||dbSnapshot;}catch(e){error=e.message;}
  // Observe live event transitions even while collapsed; saved events do not open the UI.
  const visibleEventId=live?(previewEvent?.id||live.activeId):null;
  const newlyOpened=visibleEventId&&visibleEventId!==lastVisibleEventId;
  const eventClosed=live&&!visibleEventId&&lastVisibleEventId;
  // A missing live connection alone is not evidence that the player exited the event.
  if(live)lastVisibleEventId=visibleEventId;
  if(newlyOpened&&!running&&panelPage==='prediction'){setPanelOpen(true);return;}
  if(eventClosed&&!collapsed&&!running&&panelPage==='prediction'){setPanelOpen(false);return;}
  shadow.querySelector('.launcher').textContent=running?'自动中 '+completed+'/'+batchIds.size:
    batchIds&&strategySettings.mode==='choose'?'等待选择':'Imp 预测';
  if(collapsed)return;
  snapshot=state;
  if(panelPage==='zero'){
    renderZeroMega(live,force);
    return;
  }
  if(panelPage==='strategy'){
    const signature=JSON.stringify([panelPage,state?.tokens,Boolean(running)]);
    if(!force&&(signature===lastSignature||shadow.activeElement?.matches('[data-pref]')))return;
    const open=body.querySelector('[data-weights]')?.open;
    body.innerHTML=strategyView(state);
    displayedPlans=[];
    if(open&&body.querySelector('[data-weights]'))body.querySelector('[data-weights]').open=true;
    lastSignature=signature;
    return;
  }
  if(!manual && !state && Date.now()-lastDBRead>8000 && !dbBusy)readDatabase();
  if(state?.kind!=='live')previewEvent=null;
  const {event,events}=state?chooseEvent(state):{event:null,events:[]};
  const counts=state?finalCounts(state.events):{};
  const config=event?configFor(state,event,counts):null;
  const signature=JSON.stringify({kind:state?.kind,events:events.map(e=>[e.id,e.label,!!e.chain?.claimed]),config,
    room:strategySettings.mode==='manual'?null:state?.events.filter(e=>!e.chain),activeId:state?.activeId,
    strategyStatus,counts,follow,showClaimed,wheelTarget,allowUnknown,detectedBuild,uiMessage,error});
  if(!force&&signature===lastSignature)return;
  let result=null;
  if(config&&(RULES.SUPPORTED_BUILDS.includes(detectedBuild)||allowUnknown)){
    try{result=PREDICTOR.predict(config);}catch(e){error='预测失败：'+e.message;}
  }
  render(state,event,events,result,config,counts,error);
  if(!shadow.activeElement?.matches('textarea'))lastSignature=signature;
}

function updatePreference(target){
  const field=target.dataset.pref;
  const value=field==='target'?target.value:target.valueAsNumber;
  if(field!=='target'&&(!target.validity.valid||!Number.isFinite(value)))return false;
  const weight=field.startsWith('weight-')?field.slice(7):null;
  if(value!==(weight?strategySettings.weights[weight]:strategySettings[field])){
    saveStrategy(weight?{weights:{...strategySettings.weights,[weight]:value}}:{[field]:value});
    lastSignature='';
  }
  return true;
}
shadow.addEventListener('input',event=>{
  if(event.target.matches('input[data-pref]')&&!running)updatePreference(event.target);
});
shadow.addEventListener('change',event=>{
  const target=event.target;
  if(target.dataset.pref&&!running){
    if(!updatePreference(target))target.reportValidity();
    return;
  }
  if(!target.matches('[data-control]'))return;
  if(target.dataset.control==='event'&&!running){
    if(strategySettings.mode==='choose')chosenImpId=target.value;
    else{selectedId=target.value;follow=false;}
    wheelTarget=null;
  }
  if(target.dataset.control==='auto-all'||target.dataset.control==='auto-event'){
    const boxes=target.dataset.control==='auto-all'?body.querySelectorAll('[data-control="auto-event"]'):[target];
    for(const box of boxes){
      if(target.checked)excludedImpIds.delete(box.value);
      else excludedImpIds.add(box.value);
    }
  }
  if(target.dataset.control==='follow'){follow=target.checked;lastAutoId=null;}
  if(target.dataset.control==='claimed')showClaimed=target.checked;
  if(target.dataset.control==='allow')allowUnknown=target.checked;
  if(target.dataset.control==='wheel-target')wheelTarget=target.value;
  refresh(true);
});
function setPanelOpen(open){
  if(!open&&!collapsed){
    panelPosition={left:host.style.left,top:host.style.top,right:host.style.right,bottom:host.style.bottom};
    drag=null;
  }
  if(!open||collapsed)Object.assign(host.style,open&&panelPosition?panelPosition:{left:'auto',top:'auto',right:'18px',bottom:'18px'});
  collapsed=!open;
  body.hidden=collapsed;
  shadow.querySelector('.panel').hidden=collapsed;
  shadow.querySelector('.launcher').hidden=!collapsed;
  host.style.width=collapsed?'106px':'600px';
  if(open){
    // Reconnect on every open, even if another event was selected or JSON was loaded previously.
    manual=null;follow=true;showClaimed=false;lastAutoId=null;previewEvent=null;lastSignature='';uiMessage='';
    refresh(true);
    body.scrollTop=0;
  }
}
shadow.addEventListener('click',event=>{
  const control=event.target.closest('button');
  if(control?.dataset.page){
    if(panelPage===control.dataset.page)return;
    panelPage=control.dataset.page;
    for(const tab of shadow.querySelectorAll('header [data-page]'))tab.setAttribute('aria-pressed',String(tab.dataset.page===panelPage));
    refresh(true);
    body.scrollTop=0;
    return;
  }
  if(control?.dataset.setting){
    const field=control.dataset.setting;
    if(strategySettings[field]!==control.value){
      if(field==='mode')stopStrategy('');
      saveStrategy({[field]:control.value});
      refresh(true);
    }
    return;
  }
  if(control?.dataset.run!==undefined){
    if(control.dataset.run==='stop'){stopWithLog('已停止，当前 Imp 可手动继续。');refresh(true);}
    else if(control.dataset.run==='auto'){
      const checked=new Set([...body.querySelectorAll('[data-control="auto-event"]:checked')].map(box=>box.value));
      void runStrategy(null,checked);
    }
    else void runStrategy(displayedPlans[Number(control.dataset.run)]);
    return;
  }
  const button=event.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action;
  if(action==='zero-preview'){void previewZeroMega(button.dataset.id,Number(button.dataset.seed));return;}
  if(action==='open'){setPanelOpen(true);return;}
  if(action==='collapse'){setPanelOpen(false);return;}
  if(action==='refresh'){lastSignature='';refresh(true);}
  if(action==='idb')readDatabase();
  if(action==='live'){manual=null;uiMessage='已恢复自动读取。';lastAutoId=null;refresh(true);}
  if(action==='import'){
    try{manual=JSON.parse(shadow.querySelector('[data-input]').value);PREDICTOR.predict(manual);uiMessage='已载入手动数据。';selectedId=null;lastAutoId=null;previewEvent=null;refresh(true);}
    catch(e){manual=null;uiMessage='JSON 无法用于预测：'+e.message;refresh(true);}
  }
  if(action==='diagnostics'){
    const target=shadow.querySelector('[data-diagnostics]');
    target.textContent=JSON.stringify({script:USERSCRIPT_VERSION,build:detectedBuild,expectedBuild:EXPECTED_BUILD,supportedBuilds:RULES.SUPPORTED_BUILDS,
      source:snapshot?.kind||null,eventCount:snapshot?.events.length||0,hasCards:snapshot?.cards!==undefined,
      wheelProgressKnown:Array.isArray(snapshot?.progress),lastMessage:uiMessage});
  }
});
const header=shadow.querySelector('header');
header.addEventListener('pointerdown',event=>{
  if(event.target.closest('button')||event.button!==0)return;
  const box=host.getBoundingClientRect();drag={x:event.clientX,y:event.clientY,left:box.left,top:box.top};
  header.setPointerCapture(event.pointerId);
});
header.addEventListener('pointermove',event=>{
  if(!drag)return;
  host.style.left=Math.max(5,Math.min(innerWidth-host.offsetWidth-5,drag.left+event.clientX-drag.x))+'px';
  host.style.top=Math.max(5,Math.min(innerHeight-40,drag.top+event.clientY-drag.y))+'px';
  host.style.bottom='auto';host.style.right='auto';
});
header.addEventListener('pointerup',()=>{drag=null;});header.addEventListener('pointercancel',()=>{drag=null;});
const timer=setInterval(()=>{if(!document.hidden)refresh();},900);
// The first click after tabbing into the browser chrome also focuses the window.
// Let the strategy page's regular poll refresh it after the click is delivered.
function onFocus(){if(panelPage==='prediction')refresh();}window.addEventListener('focus',onFocus);
window[INSTANCE]={version:USERSCRIPT_VERSION,refresh:()=>refresh(true),destroy(){disposed=true;clearInterval(timer);window.removeEventListener('focus',onFocus);host.remove();delete window[INSTANCE];}};
refresh();
