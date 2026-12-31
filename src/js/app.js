
import { IMG } from './images.js';
import { DECK, MAJOR_NUM, BIRTHDAY_POSITIONS, SEASONS_SLOTS, YEAR_MODES, yearModeKey, dsum, toMajor, toDigit } from './deck.js';
import { compose, whenLoaded } from './share.js';
import { hydrateCardImages, primeImage, prepareCardImage, cardFaceReady, prepareCardFace, getLoadedImage } from './card-images.js';
import { icon, spreadIcon } from './icons.js';
import { loadQuestionFont } from './question-font.js';

await window.orcaStylesReady;
const decodedBack=await window.orcaBackReady;
if(decodedBack)primeImage(IMG.BACK,decodedBack);

/* ---------- 主题 ---------- */
const root=document.documentElement, themeBtn=document.getElementById('themeBtn');
const th=localStorage.getItem('lx-theme');
root.dataset.theme=(th==='light'||th==='dark')?th:(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
function paintTheme(){
  const dark=root.dataset.theme==='dark';
  document.querySelectorAll('img[data-light][data-dark]').forEach(img=>{const src=dark?img.dataset.dark:img.dataset.light;if(img.getAttribute('src')!==src){img.style.visibility='hidden';img.onload=()=>{img.style.visibility=''};img.src=src;if(img.complete&&img.naturalWidth)img.style.visibility=''}});
  themeBtn.innerHTML=icon(dark?'sun':'moon');
  themeBtn.setAttribute('aria-label',dark?'切换浅色主题':'切换深色主题');
  document.querySelector('meta[name="theme-color"]').content=dark?'#19213d':'#fcfcfa';
}
paintTheme();
themeBtn.onclick=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';localStorage.setItem('lx-theme',root.dataset.theme);paintTheme()};
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',e=>{if(!localStorage.getItem('lx-theme')){root.dataset.theme=e.matches?'dark':'light';paintTheme()}});

/* ---------- 体感反馈 ---------- */
function buzz(p){try{if(navigator.vibrate)navigator.vibrate(p);}catch(e){}}
function pulse(b){b.classList.remove('pulse');void b.offsetWidth;b.classList.add('pulse');}

/* ---------- 偏好 ---------- */
const SPREADS={'1':{name:'单牌阵',n:1},'2':{name:'双牌阵',n:2},
               '3':{name:'三张牌阵',n:3},'bday':{name:'生日牌阵',n:5},
               'seasons':{name:'四季牌阵',n:5},'year':{name:'年轮牌阵',n:12}};
const NAMED_SPREADS=new Set(['bday','seasons','year']);
const FIXED_DECK_SPREADS=new Set(['bday','seasons','year']);
function readPrefs(){try{return JSON.parse(localStorage.getItem('lx-prefs')||'{}')}catch{return {}}}
const prefs=Object.assign({rev:false,minor:true,spread:'3',bday:null,yearMode:'clock'},
  readPrefs());
function savePrefs(){localStorage.setItem('lx-prefs',JSON.stringify(
  {rev:tRev.checked,minor:tMinor.checked,spread,bday,yearMode}));}

/* ---------- 元素 ---------- */
const tRev=document.getElementById('tRev'), tMinor=document.getElementById('tMinor');
const drawSection=document.getElementById('draw'), revealSection=document.getElementById('reveal');
const questionInput=document.getElementById('questionInput'),questionEditor=document.getElementById('questionEditor'),questionText=document.getElementById('readingQuestion');
const slotsEl=document.getElementById('slots'), fanPrompt=document.getElementById('fanPrompt');
const fanWrap=document.getElementById('fanWrap'), fanTrack=document.getElementById('fanTrack');
const fanMid=document.getElementById('fanMid'), fanzone=document.getElementById('fanzone');
const bdayEmpty=document.getElementById('bdayEmpty');
const spreadInd=document.getElementById('spreadInd'), spreadName=document.getElementById('spreadName');
const spreadOv=document.getElementById('spreadOv'), spreadBd=document.getElementById('spreadBd');
const spreadOptNote=document.getElementById('spreadOptNote');
const sp3Sub=document.getElementById('sp3Sub');
const bdayRow=document.getElementById('bdayRow'), bdayHead=document.getElementById('bdayHead');
const bdayForm=document.getElementById('bdayForm');
const bY=document.getElementById('bY'), bM=document.getElementById('bM'), bD=document.getElementById('bD');
const bStart=document.getElementById('bStart'), bErr=document.getElementById('bErr');
const bdayGo=document.getElementById('bdayGo');
const rvPrompt=document.getElementById('rvPrompt'), rvRow=document.getElementById('rvRow');
const yearList=document.getElementById('yearList'), revealAllBtn=document.getElementById('revealAll');
const yearModeTabs=document.getElementById('yearModeTabs');
const yearModeTabBtns=Array.from(yearModeTabs.querySelectorAll('[data-year-mode]'));
const rvHidden=document.getElementById('rvHidden'), hCard=document.getElementById('hCard');
const reShuffle=document.getElementById('reShuffle'), shareBtn=document.getElementById('shareBtn');
const shareOv=document.getElementById('shareOv'), shareImg=document.getElementById('shareImg');
const historyOv=document.getElementById('historyOv'), historyList=document.getElementById('historyList');
const historyBtn=document.getElementById('historyBtn');
const historyClear=document.getElementById('historyClear'), historyCount=document.getElementById('historyCount');
const historyExport=document.getElementById('historyExport'), historyImport=document.getElementById('historyImport'), historyFile=document.getElementById('historyFile');

/* ---------- 状态 ---------- */
let spread=Object.hasOwn(SPREADS,prefs.spread)?prefs.spread:'3';
let yearMode=yearModeKey(prefs.yearMode);
let count=SPREADS[spread].n;
let picks=[], hidden=null, busy=false, recorded=false, pendingHiddenImage=null;
const preparedImages=new WeakMap();
function preparePick(p){preparedImages.set(p,prepareCardImage(IMG[p.key]));}
let readingId=null, readingTs=Date.now(), drawRevision=0, readingQuestion='';
function cleanQuestion(value){return Array.from(String(value??'').replace(/\s+/gu,' ').trim()).slice(0,120).join('');}
function escapeText(value){return value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
/* ---------- 问题浮窗 ---------- */
const questionOv=document.getElementById('questionOv'),questionOpen=document.getElementById('questionOpen');
const questionCount=document.getElementById('questionCount'),questionPlaceholder=document.getElementById('questionPlaceholder'),questionPreview=document.getElementById('questionPreview');
let savedQuestion='';
function syncQuestion(){
  questionEditor.hidden=false;
  questionPlaceholder.hidden=!!savedQuestion;questionPreview.hidden=!savedQuestion;questionPreview.textContent=savedQuestion;
  questionText.textContent=savedQuestion;questionText.hidden=true;
}
function countQuestion(){
  const chars=Array.from(questionInput.value);
  if(chars.length>120){const caret=questionInput.selectionStart;questionInput.value=chars.slice(0,120).join('');questionInput.setSelectionRange(Math.min(caret,questionInput.value.length),Math.min(caret,questionInput.value.length));}
  questionCount.textContent=Array.from(questionInput.value).length+' / 120';
}
function sizeQuestion(){
  const view=window.visualViewport;
  questionOv.style.setProperty('--question-viewport-height',(view?.height??innerHeight)+'px');
  questionOv.style.setProperty('--question-viewport-top',(view?.offsetTop??0)+'px');
}
function openQuestion(){
  questionInput.value=savedQuestion;countQuestion();sizeQuestion();questionOv.showModal();
  window.visualViewport?.addEventListener('resize',sizeQuestion);window.visualViewport?.addEventListener('scroll',sizeQuestion);
  questionInput.focus({preventScroll:true});questionInput.setSelectionRange(questionInput.value.length,questionInput.value.length);
}
questionOpen.onclick=openQuestion;
questionInput.addEventListener('input',e=>{if(!e.isComposing)countQuestion()});
questionInput.addEventListener('compositionend',countQuestion);
document.getElementById('questionForm').onsubmit=e=>{
  e.preventDefault();countQuestion();savedQuestion=cleanQuestion(questionInput.value);syncQuestion();questionOv.close();
};
for(const id of ['questionClose','questionCancel'])document.getElementById(id).onclick=()=>questionOv.close();
questionOv.addEventListener('close',()=>{
  window.visualViewport?.removeEventListener('resize',sizeQuestion);window.visualViewport?.removeEventListener('scroll',sizeQuestion);
  questionInput.value=savedQuestion;questionOpen.focus({preventScroll:true});
});
// Native dialog keeps focus and pointer input out of the page behind it.
questionOv.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation()});
let bday=prefs.bday||null;
let fanPool=[], fanCards=[], fanRaf=0, tsx=0, tsy=0, fanMoved=false;
let rvCards=[];
let fanVisible=[];
let yearFocusIndex=-1;

tRev.checked=!!prefs.rev;
tMinor.checked=prefs.minor!==false;
syncSpreadIcon();
syncYearModeTabs();

function syncSpreadIcon(){
  document.getElementById('spreadIcon').innerHTML=spreadIcon(spread);
  spreadName.textContent=NAMED_SPREADS.has(spread)?SPREADS[spread].name:'';
  spreadInd.setAttribute('aria-label','选择牌阵 '+SPREADS[spread].name);
}
function syncYearModeTabs(){
  yearModeTabs.hidden=spread!=='year';
  yearModeTabBtns.forEach(btn=>{
    const active=btn.dataset.yearMode===yearMode;
    btn.setAttribute('aria-selected',String(active));
    btn.tabIndex=active?0:-1;
  });
}
function setYearMode(nextMode){
  const mode=yearModeKey(nextMode);
  if(mode===yearMode)return;
  yearMode=mode;
  savePrefs();
  syncYearModeTabs();
  if(spread!=='year')return;
  const spec=YEAR_MODES[yearMode];
  picks.forEach((p,i)=>{if(!p.extra&&i<12)p.position=spec.positions[i];});
  if(!drawSection.hidden){renderSlots();updatePrompt();}
  if(!revealSection.hidden){
    rvRow.dataset.yearMode=yearMode;
    rvRow.querySelectorAll('.rcard').forEach(el=>{
      const i=+el.dataset.i,p=picks[i],pos=spec.coords[i];
      if(!p||!pos)return;
      el.style.setProperty('--ux',pos.ux);
      el.style.setProperty('--uy',pos.uy);
      const posEl=el.querySelector('.rposition');if(posEl)posEl.textContent=p.position;
      const flipBtn=el.querySelector('.flip');
      if(flipBtn){
        const label=p.flipped
          ?(p.position+'牌，'+p.cn+(p.rev?(p.uprighted?'，逆位（已旋正）':'，逆位'):''))
          :('翻开'+p.position+'牌');
        flipBtn.setAttribute('aria-label',label);
      }
    });
    renderYearUI();
    if(recorded)recordReading();
  }
  buzz(9);
}
yearModeTabs.addEventListener('click',e=>{
  const tab=e.target.closest('[data-year-mode]');
  if(tab)setYearMode(tab.dataset.yearMode);
});
yearModeTabs.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  const current=yearModeTabBtns.indexOf(e.target.closest('[data-year-mode]'));
  if(current<0)return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?yearModeTabBtns.length-1:(current+(e.key==='ArrowRight'?1:-1)+yearModeTabBtns.length)%yearModeTabBtns.length;
  const btn=yearModeTabBtns[next];
  setYearMode(btn.dataset.yearMode);
  btn.focus();
});
function syncOptionControls(selected=spread){
  const locked=FIXED_DECK_SPREADS.has(selected);
  tMinor.disabled=locked;
  tMinor.closest('.sw')?.classList.toggle('is-locked',locked);
  if(selected==='seasons')spreadOptNote.textContent='四季牌阵固定抽取大阿与四花色小阿；更改逆位后将重新洗牌。';
  else if(selected==='year')spreadOptNote.textContent='年轮牌阵仅使用大阿尔卡纳；更改逆位后将重新洗牌。';
  else if(selected==='bday')spreadOptNote.textContent='生日牌阵按出生日期计算大阿尔卡纳。';
  else spreadOptNote.textContent='更改设置后，将重新洗牌。';
}
const rvExtra=document.getElementById('rvExtra');
/* ---------- S1 牌位 ---------- */
function renderSlots(){
  slotsEl.dataset.spread=spread;
  slotsEl.setAttribute('data-n',count);
  if(spread!=='year')delete slotsEl.dataset.yearMode;
  let html='';
  if(spread==='seasons'){
    for(let i=0;i<count;i++){
      const p=picks[i],spec=SEASONS_SLOTS[i];
      if(p){
        html+='<div class="slot done" data-area="'+spec.area+'" aria-label="'+spec.position+'"><div class="slotcard"><span class="back-art"></span></div></div>';
      }else{
        html+='<div class="slot'+(i===picks.length?' next':'')+'" data-area="'+spec.area+'" aria-label="'+spec.position+'"><div class="ph"><span>'+spec.short+'</span></div></div>';
      }
    }
  }else if(spread==='year'){
    const spec=YEAR_MODES[yearMode];
    slotsEl.dataset.yearMode=yearMode;
    for(let i=0;i<count;i++){
      const p=picks[i],pos=spec.coords[i],style=' style="--ux:'+pos.ux+';--uy:'+pos.uy+'"';
      if(p){
        html+='<div class="slot done"'+style+' aria-label="'+spec.positions[i]+'"><div class="slotcard"><span class="back-art"></span></div></div>';
      }else{
        html+='<div class="slot'+(i===picks.length?' next':'')+'"'+style+' aria-label="'+spec.positions[i]+'"><div class="ph"><span>'+(i+1)+'</span></div></div>';
      }
    }
    html+='<div class="year-slot-center" aria-hidden="true"><span>'+(picks.length<count?spec.positions[picks.length]:'年轮')+'</span></div>';
  }else{
    for(let i=0;i<count;i++){
      const p=picks[i];
      if(p){
        html+='<div class="slot done"><div class="slotcard"><span class="back-art"></span></div></div>';
      }else{
        html+='<div class="slot'+(i===picks.length?' next':'')+'"><div class="ph"><span>'+['I','II','III','IIII','V'][i]+'</span></div></div>';
      }
    }
  }
  slotsEl.innerHTML=html;
}
function markNext(){
  slotsEl.querySelectorAll('.slot').forEach((s,i)=>
    s.classList.toggle('next',i===picks.length));
}

/* ---------- 扇形牌阵 ---------- */
function poolForPick(){
  if(spread==='seasons'){
    const pool=SEASONS_SLOTS[Math.min(picks.length,4)].pool;
    return pool==='major'?DECK.filter(c=>c.major):DECK.filter(c=>c.suit===pool);
  }
  if(spread==='year')return DECK.filter(c=>c.major);
  return tMinor.checked?DECK:DECK.filter(c=>c.major);
}
function renderFan(){
  fanPool=poolForPick().slice();
  for(let i=fanPool.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    const t=fanPool[i];fanPool[i]=fanPool[j];fanPool[j]=t;
  }
  fanTrack.innerHTML=fanPool.map((c,i)=>
    '<button type="button" class="fcard" aria-label="选择第 '+(i+1)+' 张牌" data-key="'+c.key+'" data-i="'+i+'" style="left:'+(i*STEP)+'px">'
    +'<div class="fcard-i back-art"></div></button>').join('');
  fanCards=Array.prototype.slice.call(fanTrack.children);
  cardWidth=fanCards[0]?.offsetWidth||100;
  fanTrack.style.width=((fanPool.length-1)*STEP+cardWidth)+'px';
  // Commit the shorter track before assigning scrollLeft; the old 78-card
  // scroll offset otherwise survives the first switch to 22 cards.
  fanVisible=[];
  fanWrap.scrollLeft=Math.max(0,(fanPool.length-1)*STEP/2+cardWidth/2-fanWrap.clientWidth/2);
  updateFan();
}
const STEP=52;
let cardWidth=100;
function updateFan(){
  if(drawSection.hidden||spread==='bday')return;
  const W=fanWrap.clientWidth, sl=fanWrap.scrollLeft;
  const trackW=(fanPool.length-1)*STEP+cardWidth, pad=Math.max(0,(W-trackW)/2);
  const c=sl+W/2-pad;
  const first=Math.max(0,Math.floor((sl-pad-90)/STEP));
  const last=Math.min(fanPool.length-1,Math.ceil((sl-pad+W+90)/STEP));
  const dipMax=Math.max(48,fanWrap.clientHeight*0.30);
  for(const i of fanVisible){if(i<first||i>last)fanCards[i].style.visibility='hidden';}
  fanVisible=[];
  for(let i=first;i<=last;i++){
    fanVisible.push(i);
    const el=fanCards[i]; if(!el)continue;
    const dx=i*STEP+cardWidth/2-c;
    const rot=Math.max(-42,Math.min(42,dx*.06));
    const dip=Math.min(dipMax,dx*dx/5200);
    const sc=Math.max(.45,1-Math.abs(dx)/1400);
    el.style.visibility=el.classList.contains('gone')?'hidden':'visible';
    el.style.transform='translate3d(0,'+dip.toFixed(1)+'px,0) rotate('+rot.toFixed(2)+'deg) scale('+sc.toFixed(3)+')';
  }
}
fanWrap.addEventListener('scroll',()=>{
  if(fanRaf)return;
  fanRaf=requestAnimationFrame(()=>{fanRaf=0;updateFan();});
},{passive:true});
fanWrap.addEventListener('touchstart',e=>{
  tsx=e.touches[0].clientX;tsy=e.touches[0].clientY;fanMoved=false;
},{passive:true});
fanWrap.addEventListener('touchmove',e=>{
  if(!fanMoved&&(Math.abs(e.touches[0].clientX-tsx)>9||Math.abs(e.touches[0].clientY-tsy)>9))fanMoved=true;
},{passive:true});
fanWrap.addEventListener('click',e=>{
  if(fanMoved||busy)return;
  const c=e.target.closest('.fcard');
  if(!c)return;
  pickFan(parseInt(c.dataset.i,10));
});
fanWrap.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  const current=e.target.closest('.fcard');if(!current)return;
  e.preventDefault();
  const direction=e.key==='ArrowLeft'||e.key==='End'?-1:1;
  let index=e.key==='Home'?0:e.key==='End'?fanCards.length-1:+current.dataset.i+direction;
  while(index>=0&&index<fanCards.length&&fanCards[index].classList.contains('gone'))index+=direction;
  if(index<0||index>=fanCards.length)return;
  focusFan(index);
});
function focusFan(index){
  const trackW=(fanPool.length-1)*STEP+cardWidth, pad=Math.max(0,(fanWrap.clientWidth-trackW)/2);
  fanWrap.scrollLeft=Math.max(0,pad+index*STEP+cardWidth/2-fanWrap.clientWidth/2);
  updateFan();fanCards[index].focus({preventScroll:true});
}
window.addEventListener('resize',()=>{
  if(drawSection.hidden||spread==='bday')return;
  cardWidth=fanCards[0]?.offsetWidth||100;
  fanTrack.style.width=((fanPool.length-1)*STEP+cardWidth)+'px';
  updateFan();
});

/* ---------- 抽牌：牌飞进牌位 ---------- */
function flyToSlot(fEl,fr,slotEl,done){
  const sr=slotEl.getBoundingClientRect();
  const ghost=document.createElement('div');ghost.className='flyghost';
  const artwork=document.createElement('span');artwork.className='back-art';ghost.append(artwork);
  ghost.style.cssText='left:'+fr.left+'px;top:'+fr.top+'px;width:'+fr.width+'px;height:'+fr.height+'px';
  document.body.appendChild(ghost);
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  // Only transform/opacity animate: left/top/width/height used to force layout
  // on every animation frame, alongside dozens of shadowed fan cards.
  const animation=ghost.animate([
    {transform:'none',opacity:1},
    {transform:'translate('+ (sr.left-fr.left)+'px,'+(sr.top-fr.top)+'px) scale('+(sr.width/fr.width)+','+(sr.height/fr.height)+')',opacity:.9}
  ],{duration:reduced?0:280,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
  animation.finished.then(()=>{ghost.remove();done();}).catch(()=>ghost.remove());
}
function pickFan(i){
  if(busy||picks.length>=count)return;
  const fEl=fanCards[i];
  if(!fEl||fEl.classList.contains('gone'))return;
  const slotEl=slotsEl.querySelectorAll('.slot')[picks.length];
  if(!slotEl)return;
  busy=true;const revision=drawRevision;
  const restoreFocus=document.activeElement===fEl;
  const fr=fEl.getBoundingClientRect();   // 在隐藏之前记录飞牌起点
  fEl.classList.add('gone');fEl.style.visibility='hidden';
  const meta=spread==='seasons'?{position:SEASONS_SLOTS[picks.length].position,area:SEASONS_SLOTS[picks.length].area}:(spread==='year'?{position:YEAR_MODES[yearMode].positions[picks.length]}:{});
  picks.push({...fanPool[i],...meta,rev:tRev.checked&&Math.random()<0.4,flipped:false});
  preparePick(picks.at(-1));
  if(picks.length===count){questionOpen.disabled=true;const c=computeHidden();if(c)pendingHiddenImage=prepareCardImage(IMG[c.key]);}
  markNext();
  updatePrompt();
  flyToSlot(fEl,fr,slotEl,()=>{
    if(revision!==drawRevision)return;
    busy=false;renderSlots();
    buzz(12);
    if(picks.length===count){buzz([12,50,12]);goReveal();}
    else if(spread==='seasons'){
      renderFan();
      if(restoreFocus&&fanCards.length)focusFan(Math.floor(fanCards.length/2));
    }else if(restoreFocus){
      const remaining=fanCards.map((card,index)=>({card,index})).filter(({card})=>!card.classList.contains('gone'));
      const next=remaining.find(({index})=>index>i)||remaining.at(-1);
      if(next)focusFan(next.index);
    }
  });
}

/* ---------- S1 提示语 ---------- */
function updatePrompt(){
  if(spread==='bday')fanPrompt.textContent='';
  else if(spread==='seasons')fanPrompt.textContent='已选 '+picks.length+' / 5 · '+SEASONS_SLOTS[Math.min(picks.length,4)].hint;
  else if(spread==='year')fanPrompt.textContent='已选 '+picks.length+' / 12 · '+YEAR_MODES[yearMode].positions[Math.min(picks.length,11)];
  else fanPrompt.textContent='已选 '+picks.length+' / '+count;
}

/* ---------- S2 翻牌屏 ---------- */
function frontMarkup(p){
  return '<span class="face front"><span class="back-art" aria-hidden="true"></span><img class="'+(p.rev&&!p.uprighted?'rev':'')+'" data-card-src="'+IMG[p.key]+'" alt="'+p.cn+'" draggable="false" hidden>'
    +'<span class="card-image-status" role="status">牌面加载中…</span></span>';
}
function retryMarkup(){return '<button type="button" class="btn image-retry" hidden>重试牌面</button>';}
function cardMarkup(p,i){
  const pos=spread==='year'&&!p.extra?YEAR_MODES[yearMode].coords[i]:null;
  return '<div class="rcard'+(p.rev?' rev':'')+'" data-i="'+i+'"'
    +(p.area?' data-area="'+p.area+'"':'')
    +(pos?' style="--ux:'+pos.ux+';--uy:'+pos.uy+'"':'')+'>'
    +(p.position?'<div class="rposition">'+p.position+'</div>':'')
    +'<button type="button" class="flip" aria-label="翻开'+(p.position?p.position+'牌':'第 '+(i+1)+' 张牌')+'"><span class="flip-inner">'
    +'<span class="face back"><span class="back-art" aria-hidden="true"></span></span>'
    +frontMarkup(p)
    +'</span></button>'+retryMarkup()+'<div class="rname">'+p.cn+'</div>'
    +(p.rev?'<div class="rrev"><span>逆位</span><button type="button" class="straighten" aria-label="旋正'+p.cn+'">'+icon('rotate')+'旋正</button></div>':'')+'</div>';
}
function renderYearUI(){
  if(spread!=='year'){yearList.hidden=true;yearList.replaceChildren();revealAllBtn.hidden=true;return;}
  const focusEl=document.getElementById('yearFocus');
  if(focusEl){
    const p=yearFocusIndex>=0?picks[yearFocusIndex]:null;
    if(p&&p.flipped){
      const src=getLoadedImage(IMG[p.key])?.src||IMG[p.key];
      focusEl.innerHTML='<div class="yf-pos">'+p.position+'</div>'
        +'<div class="yf-card"><img class="'+(p.rev&&!p.uprighted?'rev':'')+'" src="'+src+'" alt="'+p.cn+'" draggable="false"></div>'
        +'<div class="yf-name">'+p.cn+'</div>'
        +(p.rev?'<div class="rrev yf-rev"><span>'+(p.uprighted?'逆位（已旋正）':'逆位')+'</span>'
          +(p.uprighted?'':'<button type="button" class="straighten" data-straighten-i="'+yearFocusIndex+'" aria-label="旋正'+p.cn+'">'+icon('rotate')+'旋正</button>')
          +'</div>':'');
    }else{
      focusEl.innerHTML='<div class="yf-empty"><p class="yf-title">年轮牌阵</p><p class="yf-sub">'+YEAR_MODES[yearMode].promptSub+'</p></div>';
    }
  }
  rvRow.querySelectorAll('.rcard').forEach(el=>el.classList.toggle('is-selected',+el.dataset.i===yearFocusIndex));
  yearList.hidden=false;
  yearList.innerHTML=picks.map((p,i)=>'<div class="yl-item'+(i===yearFocusIndex?' is-selected':'')+(p.flipped?'':' is-unflipped')+'">'
    +'<button type="button" class="yl-pick" data-year-i="'+i+'" aria-label="'+(p.flipped?'查看':'翻开')+p.position+'牌">'
    +'<span class="yl-pos">'+p.position+'</span>'
    +'<span class="yl-name">'+(p.flipped?p.cn:'未翻开')+'</span>'
    +'</button>'
    +(p.flipped&&p.rev?'<span class="yl-rev"><span>'+(p.uprighted?'逆位（已旋正）':'逆位')+'</span>'
      +(p.uprighted?'':'<button type="button" class="straighten" data-straighten-i="'+i+'" aria-label="旋正'+p.cn+'">'+icon('rotate')+'旋正</button>')
      +'</span>':'')
    +'</div>').join('');
  revealAllBtn.hidden=picks.length===0||picks.every(p=>p.flipped);
}
function renderReveal(){
  rvRow.dataset.spread=spread;
  rvRow.dataset.n=String(count);
  if(spread==='year')rvRow.dataset.yearMode=yearMode;else delete rvRow.dataset.yearMode;
  yearFocusIndex=-1;
  rvRow.innerHTML=picks.slice(0,count).map(cardMarkup).join('')+(spread==='year'?'<div class="year-focus" id="yearFocus" aria-live="polite"></div>':'');
  rvCards=Array.from(rvRow.querySelectorAll('.rcard'));
  hydrateCardImages(rvRow,{prepared:picks.slice(0,count).map(p=>preparedImages.get(p))});
  rvRow.classList.add('pre');
  rvExtra.hidden=true;rvExtra.replaceChildren();
  hidden=null;rvHidden.hidden=true;hCard.innerHTML='';
  hCard.classList.remove('flipped','guide','front-ready');delete hCard.dataset.flipPending;
  shareBtn.hidden=true;
  renderYearUI();
  updateRvPrompt();
}
function goReveal(){
  if(busy||picks.length<count)return;
  readingQuestion=savedQuestion;
  questionEditor.hidden=true;questionText.textContent=readingQuestion;questionText.hidden=!readingQuestion;
  renderReveal();
  fanzone.hidden=true;
  drawSection.hidden=true;revealSection.hidden=false;
  rvRow.classList.remove('pre');
  rvRow.querySelector('.rcard')?.classList.add('guide');
  buzz(12);
}
// The wheel at the end of the primary reading (upright or reversed) offers one
// extra card from the remaining pool. A revealed hidden wheel also qualifies.
function syncWheel(){
  revealSection.querySelectorAll('.wheel-action').forEach(b=>b.remove());
  if(spread==='seasons'||spread==='year')return;
  const last=picks[count-1];
  const mainWheel=last?.flipped&&last.key==='M10';
  const hiddenWheel=hidden?.flipped&&hidden.key==='M10';
  if((!mainWheel&&!hiddenWheel)||picks.length>count)return;
  const button=document.createElement('button');button.type='button';
  button.className='btn wheel-action';button.innerHTML=icon('plus')+'再抽一张';
  button.onclick=()=>{
    if(picks.length>count)return;
    const used=new Set(picks.map(p=>p.key));
    // The shuffled deck is fixed for this round. Conceptual hidden cards never consume it.
    const pool=fanPool.filter(p=>!used.has(p.key));
    const card=pool[Math.floor(Math.random()*pool.length)];
    if(!card)return;
    picks.push({...card,rev:tRev.checked&&Math.random()<.4,flipped:false,extra:true});
    preparePick(picks.at(-1));
    button.remove();
    rvExtra.hidden=false;rvExtra.innerHTML='<div class="rvh-cap">追加牌</div>'+cardMarkup(picks.at(-1),picks.length-1);
    hydrateCardImages(rvExtra,{prepared:[preparedImages.get(picks.at(-1))]});
    rvExtra.querySelector('.rcard').classList.add('guide');
    updateRvPrompt();buzz(12);
  };
  (mainWheel?rvRow.lastElementChild:hCard).append(button);
}
function afterFlip(){
  if(spread==='3'&&picks.slice(0,count).every(p=>p.flipped)&&!hidden)showHidden();
  document.querySelectorAll('.rcard.guide').forEach(g=>g.classList.remove('guide'));
  const next=[...rvRow.querySelectorAll('.rcard'),...(hidden?[hCard]:[]),...rvExtra.querySelectorAll('.rcard')].find(c=>!c.classList.contains('flipped'));
  if(next)next.classList.add('guide');
  syncWheel();renderYearUI();updateRvPrompt();
  if(picks.every(p=>p.flipped)&&(!hidden||hidden.flipped)){
    buzz([12,50,12]);
    recordReading();
  }
}
async function flipReadingCard(e){
  if(e.target.closest('.wheel-action,.image-retry,.straighten'))return;
  const c=e.target.closest('.rcard');
  if(!c||c.dataset.flipPending)return;
  if(c.classList.contains('flipped')){
    if(spread==='year'&&c.closest('#rvRow')){yearFocusIndex=+c.dataset.i;renderYearUI();}
    return;
  }
  const p=picks[+c.dataset.i]; if(!p)return;
  if(!cardFaceReady(c)){
    const revision=drawRevision;c.dataset.flipPending='1';c.querySelector('.flip').setAttribute('aria-busy','true');
    await prepareCardFace(c);
    c.querySelector('.flip').removeAttribute('aria-busy');delete c.dataset.flipPending;
    if(!c.isConnected||revision!==drawRevision)return;
  }
  c.classList.add('flipped');
  c.querySelector('.flip').setAttribute('aria-label',(p.position?p.position+'牌，':'')+p.cn+(p.rev?'，逆位':''));
  p.flipped=true;
  if(spread==='year'&&c.closest('#rvRow'))yearFocusIndex=+c.dataset.i;
  buzz(9);
  afterFlip();
}
// Uprighting changes presentation only: the original reversed reading is retained.
revealSection.addEventListener('click',e=>{
  const button=e.target.closest('.straighten');if(!button)return;
  const idx=button.dataset.straightenI!==undefined?+button.dataset.straightenI:+button.closest('.rcard')?.dataset.i;
  const p=picks[idx];
  if(!p?.rev||!p.flipped||p.uprighted)return;
  p.uprighted=true;
  const card=rvRow.querySelector('.rcard[data-i="'+idx+'"]')||rvExtra.querySelector('.rcard[data-i="'+idx+'"]');
  if(card){
    card.classList.add('uprighted');
    card.querySelector('.front img')?.classList.remove('rev');
    const rrevSpan=card.querySelector('.rrev span');if(rrevSpan)rrevSpan.textContent='逆位（已旋正）';
    const stBtn=card.querySelector('.straighten');if(stBtn)stBtn.hidden=true;
    card.querySelector('.flip')?.setAttribute('aria-label',(p.position?p.position+'牌，':'')+p.cn+'，逆位（已旋正）');
  }
  if(spread==='year')renderYearUI();
  if(recorded)recordReading();
  buzz(9);
});
yearList.addEventListener('click',e=>{
  if(e.target.closest('.straighten'))return;
  const btn=e.target.closest('[data-year-i]');if(!btn)return;
  const i=+btn.dataset.yearI,p=picks[i];if(!p)return;
  if(p.flipped){yearFocusIndex=i;renderYearUI();}
  else rvRow.querySelector('.rcard[data-i="'+i+'"]')?.click();
});
revealAllBtn.onclick=async()=>{
  if(spread!=='year')return;
  const revision=drawRevision;
  const pending=picks.map((p,i)=>({p,i,el:rvRow.querySelector('.rcard[data-i="'+i+'"]')})).filter(x=>!x.p.flipped&&x.el);
  if(!pending.length)return;
  revealAllBtn.disabled=true;
  await Promise.all(pending.map(x=>cardFaceReady(x.el)?Promise.resolve(true):prepareCardFace(x.el)));
  revealAllBtn.disabled=false;
  if(revision!==drawRevision)return;
  pending.forEach(({p,el})=>{
    p.flipped=true;el.classList.add('flipped');
    el.querySelector('.flip')?.setAttribute('aria-label',(p.position?p.position+'牌，':'')+p.cn+(p.rev?'，逆位':''));
  });
  if(yearFocusIndex<0)yearFocusIndex=0;
  buzz([12,50,12]);
  afterFlip();
};
rvRow.addEventListener('click',flipReadingCard);
rvExtra.addEventListener('click',flipReadingCard);
hCard.addEventListener('click',async e=>{
  if(e.target.closest('.wheel-action,.image-retry,.straighten'))return;
  if(!hidden||hidden.flipped||hCard.classList.contains('flipped')||hCard.dataset.flipPending)return;
  if(!cardFaceReady(hCard)){
    const target=hidden,revision=drawRevision;hCard.dataset.flipPending='1';hCard.querySelector('.flip').setAttribute('aria-busy','true');
    await prepareCardFace(hCard);
    if(hidden!==target||revision!==drawRevision)return;
    hCard.querySelector('.flip')?.removeAttribute('aria-busy');delete hCard.dataset.flipPending;
  }
  hCard.classList.add('flipped');
  hidden.flipped=true;
  hCard.querySelector('button').setAttribute('aria-label',hidden.cn+'，隐藏牌');
  buzz(9);
  afterFlip();
});
function computeHidden(){
  if(spread!=='3')return null;
  if(tMinor.checked)return null;                  // 使用小阿尔卡纳时不算隐藏牌
  if(picks.slice(0,count).some(p=>p.num==null))return null;          // 防御：缺数字的牌无法计算
  let s=0; for(const p of picks.slice(0,count))s+=p.num;
  while(s>21)s=dsum(s);
  return DECK[s];
}
function showHidden(){
  const c=computeHidden();
  if(!c){updateRvPrompt();return;}
  hidden={...c,flipped:false,hidden:true};
  hCard.innerHTML='<button type="button" class="flip" aria-label="翻开隐藏牌"><span class="flip-inner">'
    +'<span class="face back"><span class="back-art" aria-hidden="true"></span></span>'
    +frontMarkup(hidden)
    +'</span></button>'+retryMarkup()+'<div class="rname">'+hidden.cn+'</div>';
  hydrateCardImages(hCard,{prepared:[pendingHiddenImage||prepareCardImage(IMG[hidden.key])]});
  rvHidden.hidden=false;
  setTimeout(()=>{if(hidden&&!hidden.flipped)hCard.classList.add('guide');},420);
  updateRvPrompt();
}
function updateRvPrompt(){
  const mainAll=picks.length>0&&picks.every(p=>p.flipped);
  if(mainAll&&shareBtn.hidden){
    shareBtn.hidden=false;
    shareBtn.classList.remove('appear');void shareBtn.offsetWidth;shareBtn.classList.add('appear');
  }
  rvPrompt.textContent='';
  shareBtn.hidden=!mainAll;
}

/* ---------- 牌阵选择面板 ---------- */
function syncRows(selected=spread){
  document.querySelectorAll('.sp-row').forEach(r=>{
    const active=r.dataset.s===selected;r.classList.toggle('on',active);
    r.querySelector('.sp-head').setAttribute('aria-pressed',String(active));
  });
}
function openSheet(expandBday){
  const selected=expandBday?'bday':spread;
  syncRows(selected);
  syncOptionControls(selected);
  sp3Sub.textContent=tMinor.checked?'3 张':'3 张 · 含隐藏牌';
  spreadOv.hidden=false;
  if(expandBday){
    bdayForm.hidden=false;
    if(bday){bY.value=bday.y;bM.value=bday.m;bD.value=bday.d;}
    bErr.hidden=true;
    [bY,bM,bD].forEach(i=>i.classList.remove('bad'));
  }else{
    bdayForm.hidden=true;
  }
}
function closeSheet(){spreadOv.hidden=true;}
spreadInd.onclick=()=>openSheet(false);
document.getElementById('spreadClose').onclick=closeSheet;
bdayGo.onclick=()=>openSheet(true);
spreadBd.onclick=closeSheet;
document.querySelectorAll('.sp-head').forEach(h=>{
  h.onclick=()=>{
    const s=h.parentElement.dataset.s;
    if(s==='bday'){
      bdayForm.hidden=false;syncRows('bday');syncOptionControls('bday');
      if(bday){bY.value=bday.y;bM.value=bday.m;bD.value=bday.d;}
      return;
    }
    bdayForm.hidden=true;
    if(s===spread){closeSheet();return;}
    spread=s; count=SPREADS[s].n;
    syncSpreadIcon();
    syncYearModeTabs();
    savePrefs();
    syncRows();
    syncOptionControls();
    closeSheet();
    resetDraw();
    buzz(15);
  };
});
tRev.onchange=()=>{savePrefs();resetDraw();};
tMinor.onchange=()=>{if(!FIXED_DECK_SPREADS.has(spread)){savePrefs();resetDraw();}};

/* ---------- 生日牌阵 ---------- */
bStart.onclick=()=>{
  const y=parseInt(bY.value,10), m=parseInt(bM.value,10), d=parseInt(bD.value,10);
  const nowY=new Date().getFullYear();
  const bad=[];
  if(!(y>=1900&&y<=nowY))bad.push(bY);
  if(!(m>=1&&m<=12))bad.push(bM);
  const dim=(y>=1900&&y<=nowY&&m>=1&&m<=12)?new Date(y,m,0).getDate():31;
  if(!(d>=1&&d<=dim))bad.push(bD);
  [bY,bM,bD].forEach(i=>i.classList.remove('bad'));
  if(bad.length){
    bad.forEach(i=>i.classList.add('bad'));
    bErr.hidden=false;
    bErr.textContent='请填写有效的出生日期';
    return;
  }
  bErr.hidden=true;
  bday={y,m,d};
  spread='bday'; count=5;
  syncSpreadIcon();
  syncYearModeTabs();
  savePrefs();
  drawRevision++;readingId=null;readingTs=Date.now();recorded=false;
  const yc=toMajor(dsum(y));      // 年份牌：各位相加，<=21 分界
  const mc=DECK[m];              // 月份牌：1-12 直接对应
  const dc=toMajor(d);           // 日子牌：>21 则各位再相加
  const k=toDigit(dsum(y)+dsum(m)+dsum(d)); // 业力持续归约到 1–9
  const kc=DECK[k];
  const fc=DECK[toDigit(dsum(nowY)+m+d)]; // 当年年份各位之和 + 出生月 + 出生日，归约到 1–9
  picks=[yc,mc,dc,kc,fc].map((c,i)=>({...c,rev:false,flipped:false,position:BIRTHDAY_POSITIONS[i]}));
  picks.forEach(preparePick);
  closeSheet();
  renderSlots();
  updatePrompt();
  goReveal();
};

/* ---------- 重新洗牌 ---------- */
reShuffle.onclick=()=>{pulse(reShuffle);buzz(20);resetDraw();};
function resetDraw(){
  syncYearModeTabs();
  readingQuestion='';questionEditor.hidden=false;questionOpen.disabled=false;syncQuestion();
  drawRevision++;readingId=null;readingTs=Date.now();recorded=false;fanzone.hidden=false;drawSection.hidden=false;revealSection.hidden=true;
  document.querySelectorAll('.flyghost').forEach(el=>el.remove());
  picks=[]; hidden=null; pendingHiddenImage=null; busy=false; yearFocusIndex=-1;
  renderSlots();
  renderReveal();
  if(spread==='bday'){
    fanWrap.hidden=true; fanMid.hidden=true; bdayEmpty.hidden=false;
  }else{
    fanWrap.hidden=false; fanMid.hidden=false; bdayEmpty.hidden=true;
    renderFan();
  }
  updatePrompt();
  drawSection.hidden=false;
  revealSection.hidden=true;
}

/* ---------- 历史抽卡记录（localStorage，iOS webapp 持久化） ---------- */
const HKEY='lx-history', HMAX=100;
function loadHistory(){
  try{const a=JSON.parse(localStorage.getItem(HKEY)||'[]');return Array.isArray(a)?a:[];}
  catch(e){return [];}
}
function saveHistory(list){
  try{localStorage.setItem(HKEY,JSON.stringify(list));}catch(e){}
}
function addHistory(rec){
  const list=loadHistory();
  list.unshift(rec);
  while(list.length>HMAX)list.pop();
  saveHistory(list);
}
function orderedCards(){
  return [...picks.slice(0,count).filter(p=>p.flipped),...(hidden?.flipped?[hidden]:[]),...picks.slice(count).filter(p=>p.flipped)];
}
function recordYearMode(rec){
  if(rec?.yearMode==='clock'||rec?.yearMode==='houses')return rec.yearMode;
  return rec?.cards?.some(c=>typeof c.position==='string'&&c.position.includes('宫'))?'houses':'clock';
}
function cardsForRecord(rec){
  return rec.cards.map((c,i)=>{
    if(c.extra||c.hid||c.hidden)return c;
    if(rec.spread==='bday'&&i<5)return {...c,position:c.position||BIRTHDAY_POSITIONS[i]};
    if(rec.spread==='seasons'&&i<5)return {...c,position:c.position||SEASONS_SLOTS[i].position,area:c.area||SEASONS_SLOTS[i].area};
    if(rec.spread==='year'&&i<12)return {...c,position:c.position||YEAR_MODES[recordYearMode(rec)].positions[i]};
    return c;
  });
}
function orderSavedCards(cards){
  return [...cards.filter(c=>!c.hid&&!c.hidden&&!c.extra),...cards.filter(c=>c.hid||c.hidden),...cards.filter(c=>c.extra&&!c.hid&&!c.hidden)];
}
/* 一次完整揭示 = 一条记录（含隐藏牌，若已翻开） */
function recordReading(){

  const cards=orderedCards().map(p=>({key:p.key,cn:p.cn,rev:!!p.rev,...(p.rev&&p.uprighted?{uprighted:true}:{}),...(p.extra?{extra:true}:{}),...(p.hidden?{hid:true}:{}),...(p.position?{position:p.position}:{}),...(p.area?{area:p.area}:{})}));
  if(!readingId)readingId=Date.now()+'-'+Math.random().toString(36).slice(2,7);
  const rec={id:readingId,ts:readingTs,spread,...(spread==='year'?{yearMode}:{}),cards,...(readingQuestion?{question:readingQuestion}:{})};
  const list=loadHistory(),index=list.findIndex(r=>r.id===readingId);
  if(index>=0){list[index]=rec;saveHistory(list)}else addHistory(rec);
  recorded=true;
}
function fmtTs(ts){
  const d=new Date(ts);
  const p=n=>String(n).padStart(2,'0');
  return (d.getFullYear()===new Date().getFullYear()?'':d.getFullYear()+'年')+(d.getMonth()+1)+'月'+d.getDate()+'日 '+p(d.getHours())+'时'+p(d.getMinutes())+'分';
}
let disposeHistoryImages=()=>{};
function renderHistory(){
  disposeHistoryImages();
  const list=loadHistory();
  historyCount.textContent=list.length?'共 '+list.length+' 条 · 存于本机':'';
  historyClear.hidden=list.length===0;
  historyExport.hidden=list.length===0;
  if(!list.length){
    historyList.innerHTML='<div class="hd-empty"><p class="hd-e-orn"></p>'
      +'<p class="hd-e-t">尚 无 记 录</p>'
      +'<p class="hd-e-s">完成一次抽卡后自动存档</p></div>';
    return;
  }
  historyList.innerHTML=list.map(r=>{
    const cards=orderSavedCards(cardsForRecord(r));
    const main=cards.filter(c=>!c.hid&&!c.hidden&&!c.extra);
    const thumb=(c,secondary=false)=>'<div class="hd-thumb'+(secondary?' secondary':'')+'"><img class="'+(c.rev&&!c.uprighted?'rev':'')+'" data-card-src="'+(IMG[c.key]||IMG.BACK)+'" alt="'+c.cn+'" loading="lazy" decoding="async" draggable="false"></div>';
    const label=c=>{
      const parts=c.cn.split(' · '),number=parts.length>1?parts.shift():c.cn,name=parts.join(' · ');
      return '<figcaption class="hd-caption">'
        +'<span class="hd-card-number">'+number+'</span>'+(name?'<span class="hd-card-name">'+name+'</span>':'')
        +(c.rev?'<span class="hd-card-state">'+(c.uprighted?'逆位（已旋正）':'逆位')+'</span>':'')+'</figcaption>';
    };
    const figures=main.map((c,i)=>'<figure class="hd-reading-card"'+(r.spread==='seasons'?' data-area="'+(c.area||SEASONS_SLOTS[i]?.area||'')+'"':'')+'>'+(c.position?'<span class="hd-kind">'+c.position.replace(/[：:]/g,'')+'</span>':'')+thumb(c)+label(c)+'</figure>').join('');
    const supplemental=cards.filter(c=>c.hid||c.hidden||c.extra).map(c=>'<figure class="hd-secondary"><span class="hd-kind">'+(c.extra?'追加牌':'隐藏牌')+'</span>'+thumb(c,true)+label(c)+'</figure>').join('');
    return '<article class="hd-item" data-id="'+r.id+'">'
      +'<div class="hd-meta"><span class="hd-spread">'+(SPREADS[r.spread]?SPREADS[r.spread].name:r.spread)+'</span>'
      +'<span class="hd-date">'+fmtTs(r.ts)+'</span>'
      +'<button class="hd-share" data-share="'+r.id+'" aria-label="重新分享此页">'+icon('share')+'</button>'
      +'<button class="hd-del" data-del="'+r.id+'" aria-label="删除此条">'+icon('trash')+'</button></div>'
      +(cleanQuestion(r.question)?'<p class="hd-question user-text">'+escapeText(cleanQuestion(r.question))+'</p>':'')
      +'<div class="hd-names"><div class="hd-cards" data-n="'+main.length+'" data-spread="'+r.spread+'">'+figures+'</div>'
      +(supplemental?'<div class="hd-supplements">'+supplemental+'</div>':'')+'</div></article>';
  }).join('');
  disposeHistoryImages=hydrateCardImages(historyList);
}
historyList.addEventListener('click',e=>{
  const sh=e.target.closest('[data-share]');
  if(sh){
    const rec=loadHistory().find(r=>r.id===sh.dataset.share);
    if(rec)reshareRecord(rec);
    return;
  }
  const b=e.target.closest('[data-del]');
  if(!b)return;
  saveHistory(loadHistory().filter(r=>r.id!==b.dataset.del));
  renderHistory();
  buzz(8);
});
/* 重新分享历史记录：用存档数据原样重绘分享卡（日期取抽卡当日） */
async function reshareRecord(rec){
  try{
    const jobs=rec.cards.map(c=>IMG[c.key]?whenLoaded(IMG[c.key],{retry:true}):Promise.resolve());
    await Promise.all(jobs);
    await Promise.all([document.fonts.load('16px OrcaWoodblock'),loadQuestionFont(cleanQuestion(rec.question)),whenLoaded(root.dataset.theme==='dark'?'assets/app-icon-orca-dark.png':'assets/app-icon-orca-engraved.png',{retry:true})]);
    await document.fonts.ready;
    shareImg.src=compose(orderSavedCards(cardsForRecord(rec)),rec.ts,cleanQuestion(rec.question),rec.spread,rec.spread==='year'?recordYearMode(rec):'').toDataURL('image/png');
    shareOv.dataset.returnTo="history";
    setHistory(false);
    shareOv.hidden=false;
    buzz(9);
  }catch(e){}
}
historyClear.onclick=()=>{
  if(!loadHistory().length)return;
  if(!confirm('清空本机的全部抽牌记录？此操作无法撤销。'))return;
  saveHistory([]);
  renderHistory();
  buzz(12);
};
/* 导出与导入：跨设备、跨域名迁移抽牌记录 */
function backupPayload(){
  return JSON.stringify({app:'OrcaTarot',version:1,exportedAt:new Date().toISOString(),history:loadHistory()},null,2);
}
function parseBackup(text){
  const data=JSON.parse(text);
  const arr=Array.isArray(data)?data:(data&&Array.isArray(data.history)?data.history:null);
  if(!arr)throw new Error('未找到记录数组');
  return arr.filter(r=>r&&typeof r==='object'&&typeof r.id==='string'&&Array.isArray(r.cards)&&typeof r.ts==='number');
}
function mergeBackup(arr){
  const list=loadHistory(),ids=new Set(list.map(r=>r.id));
  let added=0,dupes=0;
  arr.forEach(r=>{if(ids.has(r.id)){dupes++;return}list.push(r);ids.add(r.id);added++});
  list.sort((a,b)=>b.ts-a.ts);
  while(list.length>HMAX)list.pop();
  saveHistory(list);
  renderHistory();
  return {added,dupes};
}
historyExport.onclick=()=>{
  const list=loadHistory();
  if(!list.length)return;
  const text=backupPayload();
  try{
    const url=URL.createObjectURL(new Blob([text],{type:'application/json;charset=utf-8'}));
    const a=document.createElement('a'),d=new Date(),p=n=>String(n).padStart(2,'0');
    a.href=url;a.download='jinglingxia-history-'+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'.json';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }catch(e){}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).catch(()=>{});
  alert('已导出 '+list.length+' 条抽牌记录：备份文件已下载，同时已复制到剪贴板。');
};
const importOv=document.getElementById('importOv'), importText=document.getElementById('importText'), importMsg=document.getElementById('importMsg');
function openImport(){importText.value='';importMsg.textContent='';importOv.hidden=false;importText.focus();buzz(9);}
function closeImport(){importOv.hidden=true;}
historyImport.onclick=openImport;
document.getElementById('importClose').onclick=closeImport;
document.getElementById('importPick').onclick=()=>historyFile.click();
historyFile.onchange=()=>{
  const f=historyFile.files&&historyFile.files[0];
  if(!f)return;
  const reader=new FileReader();
  reader.onload=()=>{importText.value=String(reader.result||'');importMsg.textContent='已读取 '+f.name+'，点「确认导入」完成合并。'};
  reader.onerror=()=>{importMsg.textContent='文件读取失败，请重试或直接粘贴 JSON。'};
  reader.readAsText(f);
  historyFile.value='';
};
document.getElementById('importOk').onclick=()=>{
  try{
    const arr=parseBackup(importText.value.trim());
    const {added,dupes}=mergeBackup(arr);
    closeImport();
    alert('导入完成：新增 '+added+' 条，跳过重复 '+dupes+' 条。');
    buzz(9);
  }catch(e){
    importMsg.textContent='无法识别备份内容，请粘贴完整的导出 JSON。';
  }
};
function setHistory(open){
  historyOv.hidden=!open;
  document.body.classList.toggle('history-open',open);
  document.getElementById('drawBtn').setAttribute('aria-current',open?'false':'page');
  historyBtn.setAttribute('aria-current',open?'page':'false');
}
historyBtn.onclick=()=>{renderHistory();setHistory(true);buzz(9);};

/* ---------- 添加到主屏幕引导（iOS Safari 首次；#guide 或点牌匾3次可随时预览） ---------- */
const GKEY='lx-guide-done', VKEY='lx-visited', UKEY='lx-icon-notice-v2';
const guideOv=document.getElementById('guideOv');
const suppressUpdateForGuide=location.hash==='#guide'||new URLSearchParams(location.search).has('guide');
function isIosSafari(){
  const ua=navigator.userAgent;
  const ios=/iPad|iPhone|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const safari=/Safari/.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS|Chrome/.test(ua);
  return ios&&safari&&!navigator.standalone;
}
function injectGuideImgs(){
  document.getElementById('gdImgMenu').src=IMG.ios_menu;
  document.getElementById('gdImgShot').src=IMG.ios_share;
  document.getElementById('gdImgWebapp').src=IMG.ios_webapp;
}
function closeGuide(){
  guideOv.hidden=true;
  try{localStorage.setItem(GKEY,'1');}catch(e){}
  if(!suppressUpdateForGuide)requestAnimationFrame(initUpdate);
}
function openGuide(){injectGuideImgs();guideOv.hidden=false;}
document.getElementById('guideOk').onclick=closeGuide;
document.getElementById('guideClose').onclick=closeGuide;
guideOv.addEventListener('click',e=>{if(e.target===guideOv)closeGuide();});
function initGuide(force){
  const forced=force||/guide/.test(location.hash+location.search);
  if(!forced&&!isIosSafari())return;
  try{
    if(!forced&&localStorage.getItem(GKEY))return;
    injectGuideImgs();
    guideOv.hidden=false;
  }catch(e){}
}
/* 地址栏补 #guide 即时预览，无需刷新 */
window.addEventListener('hashchange',()=>{if(/guide/.test(location.hash))openGuide();});/* ---------- 版本更新提示（一次性；#update 可随时预览） ---------- */
const updateOv=document.getElementById('updateOv');
function closeUpdate(){updateOv.hidden=true;try{localStorage.setItem(UKEY,'1');}catch(e){}}
function openUpdate(){updateOv.hidden=false;}
document.getElementById('updOk').onclick=()=>{closeUpdate();buzz(9);};
document.getElementById('updClose').onclick=closeUpdate;
updateOv.addEventListener('click',e=>{if(e.target===updateOv)closeUpdate();});
function initUpdate(){
  const forced=location.hash==='#update'||new URLSearchParams(location.search).has('update');
  if(forced){if(guideOv.hidden)openUpdate();return;}
  // An absent/zero value means unseen on every browser; only dismissal marks it seen.
  // The v2 key intentionally supersedes the earlier gated notice.
  if(!guideOv.hidden||suppressUpdateForGuide)return;
  try{if(localStorage.getItem(UKEY)!=='1')openUpdate();}catch{openUpdate();}
}
window.addEventListener('hashchange',()=>{if(location.hash==='#update'&&guideOv.hidden)openUpdate();});
/* ---------- 新版本检测：iOS 主屏 App 回前台不重新加载页面，靠这里对比构建号提示刷新 ---------- */
/* 服务端 HTML 是 no-cache，但 WebKit 恢复挂起页面时不发请求；manifest.json 带 no-store
   拉回来对比 BUILD_COMMIT，不一致就出顶部提示条，点击 reload 拿最新版。 */
const VER_CHECK_GAP=60000;
let verCheckedAt=0,verBanner=null;
function showNewVersion(){
  if(verBanner)return;
  verBanner=document.createElement('div');
  verBanner.id='newVerBar';
  verBanner.setAttribute('role','status');
  verBanner.innerHTML='<span class="nv-text">鲸灵匣有新版本</span>'
    +'<button type="button" class="nv-go" id="newVerGo">更新</button>';
  document.body.appendChild(verBanner);
  document.getElementById('newVerGo').onclick=()=>location.reload();
}
function checkNewVersion(force){
  const commit=window.BUILD_COMMIT;
  if(!commit||commit==='uncommitted')return;
  const now=Date.now();
  if(!force&&now-verCheckedAt<VER_CHECK_GAP)return;
  verCheckedAt=now;
  fetch('manifest.json',{cache:'no-store'})
    .then(r=>r.ok?r.json():null)
    .then(d=>{
      if(d&&d.source_commit&&d.source_commit!==commit)showNewVersion();
    })
    .catch(()=>{});
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkNewVersion();});
window.addEventListener('pageshow',e=>{if(e.persisted)checkNewVersion(true);});
checkNewVersion();
/* 测试手势：连续点牌匾 3 次，随时预览引导 */
(function(){
  let taps=0,timer=null;
  document.querySelector('.brand').addEventListener('click',()=>{
    taps++;
    clearTimeout(timer);
    timer=setTimeout(()=>taps=0,700);
    if(taps>=3){taps=0;openGuide();buzz(9);}
  });
})();
/* 换牌阵入口：本机首次到访时轻浮一下，之后安静 */
try{
  if(!localStorage.getItem(VKEY)){
    localStorage.setItem(VKEY,'1');
    requestAnimationFrame(()=>spreadInd.classList.add('bounce'));
  }
}catch(e){}

/* ---------- 分享截图 ---------- */
async function shareNow(){
  try{
    const cards=orderedCards();
    const jobs=cards.map(c=>whenLoaded(IMG[c.key],{retry:true}));
    await Promise.all(jobs);
    await Promise.all([document.fonts.load('16px OrcaWoodblock'),loadQuestionFont(readingQuestion),whenLoaded(root.dataset.theme==='dark'?'assets/app-icon-orca-dark.png':'assets/app-icon-orca-engraved.png',{retry:true})]);
    await document.fonts.ready;
    shareImg.src=compose(cards,readingTs,readingQuestion,spread,spread==='year'?yearMode:'').toDataURL('image/png');
    shareOv.dataset.returnTo="draw";
    shareOv.hidden=false;
    buzz(9);
  }catch(e){console.error("分享失败",e)}
}
shareBtn.onclick=shareNow;
function closeShare(){shareOv.hidden=true;if(shareOv.dataset.returnTo==='history')setHistory(true);}
document.getElementById('shareClose').onclick=closeShare;
shareOv.addEventListener('click',e=>{if(e.target===shareOv)closeShare();});

resetDraw();
// Fonts and motifs continue warming without extra image fetch/decode/cache copies.
document.fonts.load('16px OrcaWoodblock').catch(()=>{});
await window.orcaLoadingComplete;
document.getElementById('appLoading').hidden=true;
document.getElementById('appShell').setAttribute('aria-busy','false');

// Navigation keeps the current reading intact. Dialogs return focus to the
// opener, and Escape is the same action as each visible back control.
document.getElementById('drawBtn').onclick=()=>{setHistory(false);};
window.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(!updateOv.hidden)closeUpdate();else if(!guideOv.hidden)closeGuide();else if(!shareOv.hidden)closeShare();
  else if(!spreadOv.hidden)closeSheet();else setHistory(false);
});
for(const overlay of [spreadOv,shareOv,historyOv,guideOv,updateOv]){
  let returnFocus=null;
  new MutationObserver(()=>{
    if(!overlay.hidden){
      returnFocus=document.activeElement;
      const first=Array.from(overlay.querySelectorAll('button,input')).find(el=>!el.disabled&&el.getClientRects().length);
      (first||(overlay===historyOv?historyBtn:null))?.focus();
    }
    else if(returnFocus?.isConnected)returnFocus.focus();
  }).observe(overlay,{attributes:true,attributeFilter:['hidden']});
  overlay.addEventListener('keydown',e=>{
    if(e.key!=='Tab')return;
    const controls=[...overlay.querySelectorAll('button,input'),...(overlay===historyOv?document.querySelectorAll('.main-nav button'):[])];
    const els=controls.filter(el=>!el.disabled&&el.getClientRects().length);
    const first=els[0],last=els.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
  });
}

// Bind focus restoration before an initial dialog is shown.
initGuide();
initUpdate();
