'use strict';

const motionReduced=matchMedia('(prefers-reduced-motion: reduce)');
const motionKpis=new Map();
const motionMonitor=new Map();
let previousNavSelection=null;
const localEase='cubic-bezier(.2,.75,.25,1)';

function localAnimate(element,keyframes,duration=180){
  if(!element?.animate||motionReduced.matches||document.hidden)return null;
  return element.animate(keyframes,{duration,easing:localEase});
}

function closeLocalDialog(dialog,value){
  if(!dialog?.open||dialog.dataset.closing==='true')return Promise.resolve();
  const animation=localAnimate(dialog,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(5px) scale(.985)'}],130);
  if(!animation){dialog.close(value);return Promise.resolve();}
  dialog.dataset.closing='true';
  return animation.finished.catch(()=>{}).then(()=>{if(dialog.open)dialog.close(value);delete dialog.dataset.closing;});
}

function animateExpandedPanel(dialog,from){
  if(!from)return;
  const to=dialog.getBoundingClientRect();
  const dx=from.left+from.width/2-to.left-to.width/2,dy=from.top+from.height/2-to.top-to.height/2;
  localAnimate(dialog,[{opacity:.7,transform:`translate(${dx}px,${dy}px) scale(.88)`},{opacity:1,transform:'none'}],240);
}

function selectedRect(container,element){
  if(!element)return null;
  const root=container.getBoundingClientRect(),rect=element.getBoundingClientRect();
  return {x:rect.left-root.left,width:rect.width};
}

function slideLocalSelection(container,selected,previous){
  if(!container||!selected)return;
  const next=selectedRect(container,selected);
  if(!next?.width)return;
  let indicator=container.querySelector(':scope > .local-selection-indicator');
  if(!indicator){indicator=document.createElement('span');indicator.className='local-selection-indicator';indicator.setAttribute('aria-hidden','true');container.append(indicator);}
  indicator.style.width=next.width+'px';indicator.style.transform=`translateX(${next.x}px)`;
  if(previous)localAnimate(indicator,[{transform:`translateX(${previous.x}px) scaleX(${previous.width/next.width})`},{transform:`translateX(${next.x}px) scaleX(1)`}],180);
}

function rememberNavSelection(){
  const nav=document.querySelector('.visual-header-nav');
  if(nav)previousNavSelection=selectedRect(nav,nav.querySelector('[aria-current=page]'));
}

function animateNavSelection(nav){
  slideLocalSelection(nav,nav.querySelector('[aria-current=page]'),previousNavSelection);
  previousNavSelection=null;
}

function animateLocalDashboard(root){
  for(const card of root.querySelectorAll('.visual-kpi')){
    const name=card.querySelector('div > span')?.textContent,numberElement=card.querySelector('strong');
    const target=Number(numberElement?.textContent.replaceAll('.',''));
    if(!name||!numberElement||!Number.isSafeInteger(target))continue;
    const old=motionKpis.get(name);motionKpis.set(name,target);
    if(old===undefined||old===target||motionReduced.matches)continue;
    const start=performance.now(); numberElement.setAttribute('aria-label',numberElement.textContent);
    const tick=now=>{if(!numberElement.isConnected)return;const t=Math.min(1,(now-start)/240);numberElement.textContent=new Intl.NumberFormat('id-ID').format(Math.round(old+(target-old)*(1-Math.pow(1-t,3))));if(t<1)requestAnimationFrame(tick);};
    requestAnimationFrame(tick);
  }
  for(const row of root.querySelectorAll('[aria-label="Monitoring SPKL"] tbody tr')){
    const key=[...row.cells].slice(0,3).map(cell=>cell.textContent.trim()).join('|');
    const icons=[...row.querySelectorAll('[data-sort-value]')];
    const before=motionMonitor.get(key); motionMonitor.set(key,icons.map(icon=>icon.dataset.sortValue));
    if(before)icons.forEach((icon,index)=>{if(before[index]!==icon.dataset.sortValue)localAnimate(icon,[{transform:'scale(.68)',opacity:.5},{transform:'scale(1)',opacity:1}],180);});
  }
  const toggle=root.querySelector('.visual-monthly-toggle');
  if(toggle)slideLocalSelection(toggle,toggle.querySelector('[aria-pressed=true]'));
}

document.addEventListener('invalid',event=>{
  const field=event.target;if(!field?.setAttribute)return;
  field.setAttribute('aria-invalid','true');localAnimate(field,[{transform:'translateX(0)'},{transform:'translateX(-3px)'},{transform:'translateX(3px)'},{transform:'translateX(-2px)'},{transform:'none'}],180);
},true);
document.addEventListener('input',event=>{if(event.target.validity?.valid)event.target.removeAttribute('aria-invalid');});

let motionResizeFrame;
window.addEventListener('resize',()=>{cancelAnimationFrame(motionResizeFrame);motionResizeFrame=requestAnimationFrame(()=>{const nav=document.querySelector('.visual-header-nav');if(nav)slideLocalSelection(nav,nav.querySelector('[aria-current=page]'));const toggle=document.querySelector('.visual-monthly-toggle');if(toggle)slideLocalSelection(toggle,toggle.querySelector('[aria-pressed=true]'));});},{passive:true});
