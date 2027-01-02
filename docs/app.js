'use strict';
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-GB');
const repo='https://github.com/ThomasPrellberg/ntil';
const blue='#214bc9', orange='#dd6327', teal='#007968';
const rotations={rot4:'90°',rot2:'180°',none:'None'};
let records,lookup,boards,selected,points=[],code='',maxN,plot,hover=0;
const cache=new Map();
let bounds;
function showBounds(data,stale){
  if(data)bounds=data;
  const label=b=>b.label+(b.starred?'*':'');
  const link=$('boundsLink');
  let status='Check unavailable';
  if(bounds){
    const {lower,upper,checked}=bounds;
    $('limits').textContent=label(lower)+' ≤ C₉₈ ≤ '+label(upper);
    const when=new Date(checked).toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'UTC'});
    status=(stale?'Last checked ':'Checked ')+when;
    if(selected)drawChart();
  }
  $('checked').textContent=status;
  $('checked').classList.toggle('stale',stale);
  $('checkInfo').textContent=status+'.';
  link.title='Terry Tao’s catalogue · 98a · '+status+
    (bounds&&(bounds.lower.starred||bounds.upper.starred)?' · * Awaiting verification':'');
}

// Also refresh a plot left open overnight, including on return to a suspended tab.
let lastCheck=0;
function refreshBounds(){
  if(document.hidden||Date.now()-lastCheck<3600000)return;
  lastCheck=Date.now();
  TaoBounds.load(showBounds);
}
function markSolved(row,{n,k}){
  if(k===2*n)row.dataset.solved='true';
}
function updateRow(item){
  const li=document.createElement('li'), body=document.createElement('div');
  const detail=document.createElement('small');
  const link=document.createElement(item.type==='hjsw'?'button':'a');
  if(item.type==='bounds'){
    link.href=$('boundsLink').href;
    link.innerHTML='Asymptotic bounds <svg><use href="#external"/></svg>';
    detail.textContent=item.limits.join(' ≤ C₉₈ ≤ ');
  }else if(item.type==='hjsw'){
    link.className='link';
    link.textContent='HJSW construction';
    link.onclick=()=>$('hjswInfo').click();
    detail.textContent='Added to the density plot';
  }else{
    const size=fmt(item.n)+' × '+fmt(item.n);
    if(item.type==='launch'){
      link.textContent='Catalogue launched';
      detail.textContent=fmt(item.count)+' grids up to '+size;
    }else{
      markSolved(li,item);
      link.textContent=fmt(item.k)+' points on '+size;
      detail.textContent=item.credit;
    }
    link.href='#n='+item.n;
    link.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      select(item.n);
      $('preview').scrollIntoView({block:'start'});
    };
  }
  const stamp=document.createElement('time'),clock=document.createElement('span');
  stamp.dateTime=item.time;
  const when=new Date(item.time),timeZone='Europe/London';
  stamp.textContent=when.toLocaleDateString('en-GB',{dateStyle:'medium',timeZone});
  clock.textContent=when.toLocaleTimeString('en-GB',{timeStyle:'short',timeZone});
  stamp.append(clock);
  body.append(link,detail);
  li.append(body,stamp);
  return li;
}
function record(n){
  let l=0,h=lookup.length;
  while(l+1<h){const m=(l+h)>>1;if(lookup[m][0]<=n)l=m;else h=m}
  const [,k,source,c,file=source]=lookup[l];
  if(c===-1)return {n,k,source,hjsw:true,p:source/2,direct:false,method:source>n?'hjsw-crop':'hjsw'};
  return {n,k,source,c,file,direct:n===source,original:boards.get(file)};
}
function challenge(){
  const n=HJSW.gap(lookup,lookupLimit);
  if(n===null){$('challenge').hidden=true;return}
  const target=Math.ceil(3*n/2);
  $('gapQuestion').textContent='Can you fit '+fmt(target)+' points on a '+fmt(n)+' × '+fmt(n)+' grid? We have '+fmt(record(n).k)+'.';
  const link=$('gapLink');
  link.href='#n='+n;
  link.onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();select(n);
    if(innerWidth<=850)$('preview').scrollIntoView({behavior:'smooth',block:'start'});
  };
  $('challenge').hidden=false;
}
function scale(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const ratio=Math.min(3,window.devicePixelRatio||1);
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  const g=canvas.getContext('2d');
  g.scale(ratio,ratio);
  return {w,h,g};
}
// Plot bounds are independent of the larger range supported by grid lookup.
const {plotLimit,lookupLimit}=NTILLimits;
const chartRange={min:2,max:plotLimit,log:true};
const densityMetric={name:'Density',value:(n,k)=>k/n,format:(v,precision)=>v.toFixed(precision)};
const defectMetric={name:'Defect',value:(n,k)=>2*n-k,format:fmt};
let metric=densityMetric;
function metricText({n,k},precision=5){
  // Resolve half a point per n so a near miss never rounds to 1.5 or 2.
  if(metric===densityMetric)precision=Math.max(precision,String(n).length);
  return metric.format(metric.value(n,k),precision);
}
function changeMetric(){
  metric=$('metricDefect').checked?defectMetric:densityMetric;
  $('densityGuides').hidden=metric===defectMetric;
  $('defectNote').hidden=metric===densityMetric;
  $('gridAxisLabel').hidden=metric===densityMetric;
  $('gridAxisKey').hidden=metric===defectMetric;
  $('graph').setAttribute('aria-label','Grid size on the '+metric.name.toLowerCase()+' plot. Use the arrow keys to change the selected size.');
  $('columnMetric').textContent=$('boardMetric').textContent=metric.name;
  if(!selected)return;
  $('boardValue').textContent=metricText(selected);
  // Updating the cells in place preserves table scroll, focus and the board viewer.
  for(const row of $('rows').children){
    row.children[2].textContent=metricText(record(+row.dataset.n),4);
  }
  hideTip();
}
$('metricDensity').onchange=$('metricDefect').onchange=changeMetric;
changeMetric();
function clearRangeError(){
  $('rangeError').hidden=true;
  for(const id of ['rangeMin','rangeMax'])$(id).setAttribute('aria-invalid','false');
}
function rangeError(id,message){
  $(id).setAttribute('aria-invalid','true');
  $('rangeError').textContent=message;
  $('rangeError').hidden=false;
  $(id).focus();
}
function showRange(){
  $('rangeMin').value=fmt(chartRange.min);
  $('rangeMax').value=fmt(chartRange.max);
  clearRangeError();
}
showRange();
$('resetRange').title='Restore the log scale from 2 to '+fmt(plotLimit);
$('plotLimit').textContent=fmt(plotLimit);
$('entrySize').max=lookupLimit;
function applyRange(min,max){
  chartRange.min=min;
  chartRange.max=max;
  showRange();
  if(selected&&(selected.n<min||selected.n>max))select(Math.max(min,Math.min(max,selected.n)));
  else hideTip();
}
for(const id of ['rangeMin','rangeMax'])$(id).oninput=clearRangeError;
$('rangeForm').onsubmit=e=>{
  e.preventDefault();
  clearRangeError();
  const limits=[];
  for(const id of ['rangeMin','rangeMax']){
    const raw=$(id).value.trim();
    const n=Number(raw.replace(/[, ]/g,''));
    if(!/^(?:\d+|\d{1,3}(?:[, ]\d{3})+)$/.test(raw)||n<1||n>plotLimit)
      return rangeError(id,'Enter a whole number from 1 to '+fmt(plotLimit)+'.');
    limits.push(n);
  }
  const [min,max]=limits;
  if(min>=max)return rangeError('rangeMax','The upper limit must be greater than the lower limit.');
  applyRange(min,max);
};
for(const id of ['scaleLinear','scaleLog'])$(id).onchange=()=>{
  chartRange.log=id==='scaleLog';
  hideTip();
};
$('defectLinear').onchange=$('defectLog').onchange=hideTip;
$('resetRange').onclick=()=>{
  $('scaleLog').checked=true;
  chartRange.log=true;
  applyRange(2,plotLimit);
};
function integerStep(raw){
  const unit=10**Math.floor(Math.log10(Math.max(1,raw)));
  return [1,2,5,10].find(m=>m*unit>=raw)*unit;
}
// Both end labels are mandatory. Use powers of ten and their subdivisions
// over many decades, and evenly spaced integers for narrower windows.
function gridTicks(min,max,log,x,width){
  const ticks=[min,max];
  const add=n=>{
    if(n>min&&n<max&&ticks.every(t=>Math.abs(x(n)-x(t))>=(width(n)+width(t))/2+12))
      ticks.push(n);
  };
  if(log&&max/min>=8){
    for(const m of [1,2,5])for(let n=m;n<max;n*=10)add(n);
  }else{
    const count=Math.max(2,(x(max)-x(min))/Math.max(45,width(max)+18));
    const stride=integerStep((max-min)/count);
    for(let n=Math.ceil(min/stride)*stride;n<max;n+=stride)add(n);
  }
  return ticks.sort((a,b)=>a-b);
}
function verticalAxis(low,high,defect){
  if(defect){
    const step=integerStep((high-low)/6);
    const floor=Math.floor(low/step)*step;
    // Even a window of entirely solved sizes needs a nonempty vertical span.
    return {floor,ceiling:Math.max(floor+step,Math.ceil(high/step)*step),step};
  }
  const step=low<.9?.5:low<1.25?.25:.1;
  return {floor:Math.max(0,Math.floor((low-.01)/step)*step),ceiling:2,step};
}
// Zero has its own row outside the log domain. Keep integer ticks even
// when zoomed into just a few missing points on a large board.
function logDefectAxis(low,high,height){
  if(!high)return {floor:1,ceiling:2,ticks:[]};
  const min=Math.max(1,low);
  let floor,ceiling;
  const candidates=[];
  if(high/min>=25||(min>2&&high/min>=5)){
    const bounds=[];
    for(let p=1;p<=high;p*=10)for(const m of [1,2,3,5,7,10])bounds.push(m*p);
    floor=bounds.filter(t=>t<=min).at(-1);
    ceiling=bounds.find(t=>t>=high);
    // Give the decades priority over intermediate labels.
    for(const m of [1,2,5])for(let t=m;t<ceiling;t*=10)candidates.push(t);
  }else if(min<=2&&high>=4){
    floor=min;
    for(ceiling=min;ceiling<high;ceiling*=2)candidates.push(ceiling);
  }else{
    const step=integerStep((high-min)/6);
    floor=Math.max(1,Math.floor(min/step)*step);
    ceiling=Math.max(floor+step,Math.ceil(high/step)*step);
    for(let t=ceiling-step;t>floor;t-=step)candidates.push(t);
  }
  const ticks=[floor,ceiling],scale=height/Math.log(ceiling/floor);
  for(const t of candidates){
    if(t>floor&&ticks.every(u=>Math.abs(Math.log(t/u))*scale>=19))ticks.push(t);
  }
  return {floor,ceiling,ticks};
}
// On each interval of constant k, density decreases while defect increases.
// Keep both endpoints, including both extrema in each half-pixel bucket.
function drawChart(){
  if(!records)return;
  const {g,w,h}=scale($('graph'));
  if(!w)return;
  const {min,max,log}=chartRange;
  const defect=metric===defectMetric;
  const logDefect=defect&&!$('defectLinear').checked;
  const {value}=metric;
  g.font='12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const left=defect?Math.max(36,Math.ceil(g.measureText(fmt(2*max)).width)+12):36;
  const label=t=>t>=1000&&t%1000===0?t/1000+'k':fmt(t);
  const right=w-Math.max(22,Math.ceil(g.measureText(label(max)).width/2)+3);
  const top=13,bottom=h-27;
  const f=x=>log?Math.log(x):x,base=f(min),span=f(max)-base;
  const x=n=>left+(right-left)*(f(n)-base)/span;
  const at=xx=>{const v=base+(xx-left)/(right-left)*span;return Math.max(min,Math.min(max,Math.round(log?Math.exp(v):v)))};
  const data=[],zeros=[];
  const detailed=logDefect&&(max-min)*9<right-left;
  let low=Infinity,high=0,idx=0,hasHJSW=false;
  while(idx<lookup.length-1&&lookup[idx+1][0]<=min)idx++;
  for(let n=min;n<=max;){
    const end=Math.min(max,(lookup[idx+1]?.[0]||max+1)-1);
    const k=lookup[idx][1],generated=lookup[idx][3]===-1;
    let startValue=value(n,k);
    const endValue=value(end,k);
    low=Math.min(low,startValue,endValue);
    high=Math.max(high,startValue,endValue);
    if(generated)hasHJSW=true;
    // Only the first size of a constant-k interval can have defect zero.
    // Break the line before bucketing, then keep the rest of that interval.
    if(defect&&startValue===0){
      zeros.push(n);
      if(logDefect){
        if(data.at(-1))data.push(null);
        n++;
        if(n>end){idx++;continue}
        startValue=value(n,k);
      }
    }
    const last=data.at(-1);
    // On a log axis even a constant-k interval curves. Keep its interior
    // points whenever a segment would span several screen pixels.
    if(logDefect&&(detailed||(end>n&&x(end)-x(n)>5))){
      for(let i=n;i<=end;i++)data.push([x(i),value(i,k),value(i,k),generated]);
    }else if(last&&last[3]===generated&&Math.abs(x(end)-last[0])<.45){
      last[1]=Math.min(last[1],startValue,endValue);
      last[2]=Math.max(last[2],startValue,endValue);
    }else{
      data.push([x(n),startValue,startValue,generated]);
      if(end!==n)data.push([x(end),endValue,endValue,generated]);
    }
    n=end+1;idx++;
  }
  const separate=logDefect&&zeros.length>0;
  const axisBottom=separate?bottom-40:bottom;
  const axis=logDefect?logDefectAxis(low,high,axisBottom-top):verticalAxis(low,high,defect);
  const {floor,ceiling,step}=axis;
  $('hjswKey').hidden=!hasHJSW;
  $('zeroKey').hidden=!zeros.length;
  const count=fmt(zeros.length)+(zeros.length===1?' size':' sizes');
  if($('zeroCount').textContent!==count)$('zeroCount').textContent=count;
  const guideText=floor>1.5?'2.0':'1.5 and 2.0';
  if($('guideKey').textContent!==guideText)$('guideKey').textContent=guideText;
  const logHeight=logDefect?(axisBottom-top)/Math.log(ceiling/floor):0;
  const y=logDefect
    ?z=>z===0?bottom:axisBottom-logHeight*Math.log(z/floor)
    :z=>bottom-(bottom-top)*(z-floor)/(ceiling-floor);
  const pointY=r=>y(value(r.n,r.k));
  g.textAlign='right';g.textBaseline='middle';g.lineWidth=1;
  if(separate){
    g.fillStyle='#e3f6ed';g.fillRect(left-5,bottom-11,right-left+10,22);
    g.fillStyle='#087654';g.fillText('0',left-8,bottom);
  }
  const yTicks=axis.ticks||Array.from({length:1+Math.round((ceiling-floor)/step)},(_,i)=>ceiling-i*step);
  for(const t of yTicks){
    const yy=Math.round(y(t))+.5;
    g.fillStyle='#586780';g.fillText(defect?fmt(t):t.toFixed(step===.25?2:1),left-8,yy);
    if(!defect&&(t===ceiling||Math.abs(t-1.5)<.00001))continue;
    g.strokeStyle='#e0e6f0';g.beginPath();g.moveTo(left,yy);g.lineTo(right,yy);g.stroke();
  }
  const ticks=gridTicks(min,max,log,x,n=>g.measureText(label(n)).width);
  for(const t of ticks){
    const xx=Math.round(x(t))+.5;
    g.fillStyle='#586780';g.textAlign='center';g.fillText(label(t),xx,bottom+17);
    g.strokeStyle='#eff2f7';g.beginPath();g.moveTo(xx,top+.5);g.lineTo(xx,axisBottom);g.stroke();
  }
  if(!logDefect){
    g.beginPath();
    for(const [xx,lo,hi] of data){g.lineTo(xx,y(hi));if(lo!==hi)g.lineTo(xx,y(lo))}
    g.lineTo(right,bottom);g.lineTo(left,bottom);g.closePath();
    const grad=g.createLinearGradient(0,top,0,bottom);grad.addColorStop(0,'#e2edffda');grad.addColorStop(1,'#f1f6ff45');g.fillStyle=grad;g.fill();
  }
  if(logDefect&&!high){
    g.fillStyle='#087654';g.textAlign='center';
    g.fillText('Every size shown reaches 2n points.',(left+right)/2,(top+axisBottom)/2,right-left);
  }
  // Keep both fixed references even if the asymptotic upper bound improves.
  const guides=new Set(defect?[]:[1.5,2]);
  if(bounds&&!defect){guides.add(bounds.lower.value);guides.add(bounds.upper.value)}
  let highlighted=false;
  g.setLineDash([5,4]);g.lineWidth=1.35;
  for(const height of guides){
    if(height<floor)continue;
    const fixed=height===1.5||height===2;
    if(!fixed)highlighted=true;
    g.strokeStyle=fixed?'#79718f':'#9a5194';
    g.beginPath();g.moveTo(left,y(height));g.lineTo(right,y(height));g.stroke();
  }
  $('boundGuide').hidden=!highlighted;
  g.setLineDash([]);
  g.lineJoin='round';g.lineCap='round';
  for(const generated of [false,true]){
    if(generated&&!hasHJSW)continue;
    g.beginPath();
    for(let i=0;i<data.length;i++){
      if(!data[i])continue;
      const [xx,lo,hi,kind]=data[i];
      if(kind!==generated)continue;
      if(!data[i-1])g.moveTo(xx,y(hi));
      else{
        const [prevX,prevLo,,prevKind]=data[i-1];
        if(prevKind!==kind)g.moveTo(prevX,y(prevLo));
        g.lineTo(xx,y(hi));
      }
      if(lo!==hi)g.lineTo(xx,y(lo));
    }
    g.strokeStyle=generated?teal:'#8eacdd';g.lineWidth=generated?2:1.65;g.stroke();
  }
  // An isolated positive defect between two solved sizes has no line to draw.
  if(logDefect)for(let i=0;i<data.length;i++){
    if(!data[i]||(!detailed&&(data[i-1]||data[i+1])))continue;
    const [xx,lo,,generated]=data[i];
    g.fillStyle=generated?teal:'#86a4d7';
    g.beginPath();g.arc(xx,y(lo),detailed?3:2.6,0,Math.PI*2);g.fill();
  }
  const visible=records.filter(r=>r.n>=min&&r.n<=max&&record(r.n).direct);
  for(const r of visible){
    if(defect&&r.k===2*r.n)continue;
    g.fillStyle=blue;g.beginPath();g.arc(x(r.n),pointY(r),w<450?2.55:3.35,0,Math.PI*2);g.fill();
  }
  g.fillStyle='#087654';
  for(const n of zeros){
    g.beginPath();g.arc(x(n),bottom,detailed?3.9:2.85,0,Math.PI*2);g.fill();
  }
  for(const n of [selected?.n,hover]){
    if(!n||n<min||n>max)continue;
    const xx=x(n),yy=pointY(record(n));
    const colour=n===selected.n?orange:'#263956';
    if(yy+5<axisBottom){
      g.strokeStyle=colour;g.lineWidth=1.15;g.setLineDash([3,3]);g.beginPath();g.moveTo(xx,yy+5);g.lineTo(xx,axisBottom);g.stroke();g.setLineDash([]);
    }
    g.beginPath();g.arc(xx,yy,5.6,0,Math.PI*2);g.fillStyle=colour;g.fill();g.strokeStyle='white';g.lineWidth=1.65;g.stroke();
  }
  const canvas=$('graph');
  canvas.setAttribute('aria-valuemin',min);canvas.setAttribute('aria-valuemax',max);
  canvas.setAttribute('aria-valuenow',Math.min(max,Math.max(min,selected.n)));
  canvas.setAttribute('aria-valuetext',selected.n>max?'Selection outside plot. Right endpoint '+fmt(max):'Grid '+selected.n+', '+selected.k+' points, '+metric.name.toLowerCase()+' '+metricText(selected));
  plot={x,pointY,at,min,max,w,h,visible};
}
function onGraph(event){
  const rect=$('graph').getBoundingClientRect(),cx=event.clientX-rect.left,cy=event.clientY-rect.top;
  let size=plot.at(cx),d=9;
  for(const r of plot.visible){
    const dist=Math.hypot(plot.x(r.n)-cx,plot.pointY(r)-cy);
    if(dist<d){size=r.n;d=dist}
  }
  return size;
}
function hideTip(){hover=0;$('tip').hidden=true;drawChart()}
$('graph').onpointermove=e=>{
  if(!plot||e.pointerType==='touch')return;
  const n=onGraph(e);if(hover===n)return;
  hover=n;drawChart();
  const r=record(n),tip=$('tip');
  tip.innerHTML='<b>'+fmt(n)+' × '+fmt(n)+'</b> · '+fmt(r.k)+' points<br>'+metric.name+' '+metricText(r)+' · '+(r.hjsw?sourceName(r):r.direct?'Direct':r.source>n?'Cropped':'Padded');
  tip.hidden=false;
  const xx=plot.x(n),yy=plot.pointY(r);
  tip.style.left=(xx>plot.w/2?Math.max(0,xx-tip.offsetWidth-12):Math.min(plot.w-tip.offsetWidth,xx+12))+'px';
  tip.style.top=Math.min(yy,plot.h-tip.offsetHeight)+'px';
};
$('graph').onpointerleave=hideTip;
$('graph').onclick=e=>{if(plot){const n=onGraph(e);hideTip();select(n)}};
$('graph').onkeydown=e=>{
  if(!plot)return;
  const n=selected.n,delta=e.shiftKey?10:1;
  const target={ArrowLeft:n-delta,ArrowRight:n+delta,ArrowUp:n+delta,ArrowDown:n-delta,Home:plot.min,End:plot.max}[e.key];
  if(target!==undefined){e.preventDefault();select(Math.min(plot.max,Math.max(plot.min,target)))}
};
const showBoard=createBoardViewer(scale);
function sourceName(r){
  if(r.hjsw)return (r.method==='hjsw-crop'?'HJSW crop':'HJSW')+' · p = '+fmt(r.p);
  return r.direct?r.original.credit:(r.source>r.n?'Crop of ':'Padded from ')+fmt(r.source);
}
const pageSize=100;
let pageStart;
function renderTable(at=selected.n){
  const body=$('rows'),wrap=$('tablewrap');
  const all=$('showAll').checked;
  $('prevPage').hidden=$('nextPage').hidden=!all;
  $('back').disabled=!neighbour(-1);$('forward').disabled=!neighbour(1);
  let list;
  if(all){
    // Page through the lookup range without materialising a million rows.
    pageStart=Math.floor((at-1)/pageSize)*pageSize+1;
    const end=Math.min(lookupLimit,pageStart+pageSize-1);
    list=Array.from({length:end-pageStart+1},(_,i)=>pageStart+i);
    $('prevPage').disabled=pageStart===1;
    $('nextPage').disabled=end===lookupLimit;
    $('count').textContent=fmt(pageStart)+'–'+fmt(end)+' of '+fmt(lookupLimit);
  }else{
    list=records.map(r=>r.n);
    if(!boards.has(selected.n))list.push(selected.n);
    list.sort((a,b)=>a-b);
    $('count').textContent=fmt(records.length)+' source grids · enter any size above';
  }
  body.replaceChildren();
  for(const n of list){
    const r=record(n);
    const row=body.insertRow();
    row.dataset.n=n;
    markSolved(row,r);
    const b=document.createElement('button');
    b.textContent=fmt(n);b.setAttribute('aria-label','Show grid '+n);
    row.insertCell().append(b);
    row.insertCell().textContent=fmt(r.k);
    row.insertCell().textContent=metricText(r,4);
    row.insertCell().textContent=sourceName(r);
    if(n===selected.n){row.className='active';b.setAttribute('aria-current','true')}
  }
  const active=body.querySelector('.active');
  if(!active){wrap.scrollTop=0;return}
  const offset=active.getBoundingClientRect().top-wrap.getBoundingClientRect().top;
  if(offset<45||offset+active.offsetHeight>wrap.clientHeight){
    wrap.scrollTop+=offset-44-active.offsetHeight*2;
  }
}
$('showAll').onchange=()=>renderTable();
$('prevPage').onclick=()=>renderTable(pageStart-pageSize);
$('nextPage').onclick=()=>renderTable(pageStart+pageSize);
$('rows').onclick=e=>{
  const row=e.target.closest('[data-n]');
  if(row){select(+row.dataset.n);if(innerWidth<=850)$('preview').scrollIntoView({behavior:'smooth',block:'start'})}
};
$('lookup').onsubmit=e=>{
  e.preventDefault();const input=$('jump'),v=input.value.replace(/[ ,]/g,'');
  if(!/^\d+$/.test(v)||+v<1||+v>lookupLimit){input.setCustomValidity('Enter an integer from 1 to '+fmt(lookupLimit)+'.');input.reportValidity();return}
  select(+v);input.value='';
  if(innerWidth<=850)$('preview').scrollIntoView({behavior:'smooth',block:'start'});
};
$('jump').oninput=()=> $('jump').setCustomValidity('');
function neighbour(delta){
  if($('showAll').checked){
    const n=selected.n+delta;
    return n>=1&&n<=lookupLimit?n:undefined;
  }
  const list=delta<0?records.slice().reverse():records;
  return list.find(r=>(r.n-selected.n)*delta>0)?.n;
}
$('back').onclick=()=>select(neighbour(-1));
$('forward').onclick=()=>select(neighbour(1));
function metadata(r){
  const meta=$('credit'),o=r.original;meta.replaceChildren();
  if(r.hjsw){
    const name=document.createElement('a');
    name.href='https://arxiv.org/pdf/2508.07632#page=7';name.rel='noopener';name.target='_blank';
    name.innerHTML='Hall, Jackson, Sudbery &amp; Wild (1975) <svg><use href="#external"/></svg>';
    const detail=r.method==='hjsw-crop'?'Top-left crop of '+fmt(r.source)+' × '+fmt(r.source):'3(p − 1) points';
    meta.append(name,document.createElement('br'),'Modular hyperbola · p = '+fmt(r.p)+' · '+detail);
    const other=boards.get(r.n);
    if(other){
      const link=document.createElement('a');link.className='origin';
      link.href='boards/'+r.n+'.rle';link.download=r.n+'.rle';
      link.textContent=fmt(other.k)+' points by '+other.credit+' · RLE';
      meta.append(link);
    }
    return;
  }
  const name=document.createElement(o.source?'a':'b');name.textContent=o.credit;
  if(o.source){
    name.href=o.source;name.rel='noopener';name.target='_blank';
    name.insertAdjacentHTML('beforeend',' <svg><use href="#external"/></svg>');
  }
  meta.append(name,document.createElement('br'));
  meta.append(document.createTextNode(o.method+(o.date?' · '+new Date(o.date+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'')));
  if(!r.direct){
    const a=document.createElement('a');a.className='origin';
    const earlier=o.archive||!record(r.source).direct;
    a.href=earlier?'boards/'+r.file+'.rle':'#n='+r.source;
    a.textContent=(r.source>r.n?'Cropped from ':'Padded from ')+fmt(r.source)+' × '+fmt(r.source);
    if(earlier){a.textContent+=' · source RLE';a.download=r.file+'.rle'}
    meta.append(a);
  }
}
async function select(n){
  if(!n)return;
  const r=selected=record(n);
  if(location.hash!=='#n='+n)history.replaceState(null,'','#n='+n);
  // A table or history link may select a grid outside a custom window.
  // Extend only the necessary endpoint, keeping the chosen axis scale.
  if(n<=plotLimit&&(n<chartRange.min||n>chartRange.max)){
    chartRange.min=Math.min(chartRange.min,n);
    chartRange.max=Math.max(chartRange.max,n);
    showRange();
  }
  $('outsidePlot').hidden=n<=plotLimit;
  if(n>plotLimit)$('outsidePlot').textContent='Grid '+fmt(n)+' is above the plot limit of '+fmt(plotLimit)+'.';
  points=[];code='';$('code').value='';$('copyStatus').textContent='';
  $('boardTitle').textContent=fmt(n)+' × '+fmt(n);
  $('boardCount').textContent=fmt(r.k)+(r.k===1?' point':' points');
  $('bigTitle').textContent=$('boardTitle').textContent+' · '+fmt(r.k)+' points';
  $('k').textContent=fmt(r.k);$('boardValue').textContent=metricText(r);
  $('sym').textContent='…';$('board').setAttribute('aria-label',$('bigTitle').textContent);
  const buttons=[$('copyBtn'),$('saveRLE'),$('saveXY'),$('expandBtn')];
  buttons.forEach(b=>b.disabled=true);
  metadata(r);renderTable();hideTip();showBoard(n,points);
  try{
    if(!r.hjsw&&!cache.has(r.file)){
      const version=revision;
      const res=await fetch('boards/'+r.file+'.rle?k='+r.original.k+'&v='+version,
                            {signal:AbortSignal.timeout?.(30000)});
      if(!res.ok)throw Error('Board unavailable');
      const text=await res.text(), result=RLE.parse(text);
      if(version!==revision)return;
      if(result.n!==r.source||result.points.length!==r.original.k)throw Error('Outdated board');
      cache.set(r.file,{text,coords:result.points});
    }
    if(r!==selected)return;
    if(r.hjsw){
      points=HJSW.points(r.p,n);
    }else{
      const {coords}=cache.get(r.file);
      const dx=r.c&1?r.source-n:0,dy=r.c&2?r.source-n:0;
      points=r.source<=n?coords:coords.filter(([x,y])=>x>=dx&&x<dx+n&&y>=dy&&y<dy+n).map(([x,y])=>[x-dx,y-dy]);
    }
    if(points.length!==r.k)throw Error('Unexpected count');
    code=r.direct?cache.get(r.file).text:RLE.encode(n,points);
    $('sym').textContent=rotations[r.direct?r.original.sym:RLE.symmetry(n,points)];
    $('code').value=code;showBoard(n,points);buttons.forEach(b=>b.disabled=false);
  }catch(err){
    if(selected===r){
      r.failed=true;
      $('copyStatus').textContent='Could not load this configuration. Retrying shortly.';
    }
    console.error(err);
  }
}
function download(filename,text){
  const blob=new Blob([text],{type:filename.endsWith('csv')?'text/csv;charset=utf-8':'text/plain;charset=utf-8'});
  const href=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=href;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(href),10000);
}
function base(){return 'ntil-'+selected.n+'-'+selected.k}
$('saveRLE').onclick=()=>download(base()+'.rle',code);
$('saveXY').onclick=()=>download(base()+'.txt',points.map(p=>p.join(' ')).join('\n')+'\n');
$('copyBtn').onclick=async()=>{
  try{await navigator.clipboard.writeText(code);$('copyStatus').textContent='RLE copied.'}
  catch{$('inspect').open=true;$('code').select();$('copyStatus').textContent='The RLE is selected. Use your usual copy shortcut.'}
};
$('csv').onclick=()=>download('ntil-bounds.csv','n,k,k_over_n,source_n,method\n'+
  Array.from({length:maxN},(_,i)=>{const r=record(i+1);return [r.n,r.k,(r.k/r.n).toFixed(10),r.source,r.hjsw?r.method:r.direct?'direct':r.source>r.n?'crop':'padding'].join(',')}).join('\n')+'\n');
new ResizeObserver(()=>{if(selected)drawChart()}).observe($('chart'));
window.onhashchange=()=>{
  if(location.hash==='#submit')openSubmission();
  else if(records)select(hashN());
};
function hashN(){const n=Number(location.hash.slice(3));return /^#n=\d+$/.test(location.hash)&&n>=1&&n<=lookupLimit?n:100}
// One small, uncached request keeps open tabs current. Only a new catalogue
// digest requires a full download. Never combine two different deployments.
let revision='',feed='',refreshing=false,lastRefresh=0;
async function loadCatalogue(version){
  const query=version?'v='+version:'t='+Date.now();
  const res=await fetch('catalogue.json?'+query,{cache:'no-cache',signal:AbortSignal.timeout?.(30000)});
  if(!res.ok)throw Error('Catalogue unavailable');
  const bytes=await res.arrayBuffer();
  if(version && globalThis.crypto?.subtle){
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(hex!==version)throw Error('Catalogue deployment still in progress');
  }
  const data=JSON.parse(new TextDecoder().decode(bytes));
  const merged=HJSW.merge(data.lookup,lookupLimit);
  const sources=new Map(data.records.map(r=>[r.n,r]));
  for(const r of data.archive||[])sources.set(r.archive,r);
  const largest=data.records.at(-1).n;
  revision=version;
  cache.clear();
  records=data.records;lookup=merged;boards=sources;maxN=Math.max(plotLimit,largest);
  challenge();
  $('layout').hidden=false;$('load').hidden=true;
  if(location.hash==='#submit')openSubmission();
  await select(hashN());
}
async function refreshCatalogue(){
  if(refreshing || (records && (document.hidden || Date.now()-lastRefresh<5000)))return;
  refreshing=true;lastRefresh=Date.now();
  try{
    const res=await fetch('live.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout?.(10000)});
    if(!res.ok)throw Error('Update check unavailable');
    const {revision:version,updates,history}=await res.json();
    if(!/^[a-f0-9]{64}$/.test(version)||!Array.isArray(updates))throw Error('Invalid update data');
    if(version!==revision)await loadCatalogue(version);
    else if(selected?.failed)await select(selected.n);
    const items=Array.isArray(history)?history:updates;
    const next=JSON.stringify(items);
    if(next!==feed){
      const list=$('updates');
      // Keep the update being read in place when new entries arrive.
      const anchor=list.scrollTop>0&&Array.from(list.children).find(
        li=>li.offsetTop+li.offsetHeight>list.scrollTop);
      const offset=anchor?anchor.offsetTop-list.scrollTop:0;
      const rows=items.map(item=>{
        const li=updateRow(item);
        li.dataset.key=JSON.stringify(item);
        return li;
      });
      list.replaceChildren(...rows);
      if(anchor){
        const match=rows.find(li=>li.dataset.key===anchor.dataset.key);
        if(match)list.scrollTop=match.offsetTop-offset;
      }
      $('updateCount').textContent=items.length>3?items.length+' entries · ':'';
      $('latest').hidden=!items.length;
      feed=next;
    }
  }catch(err){
    console.warn('Could not refresh the catalogue',err);
    // Also allow a plain checkout to work before tools/updates.py has run.
    if(!records){
      try{await loadCatalogue('')}
      catch(error){$('load').textContent='The catalogue could not load. Retrying shortly.';console.error(error)}
    }
  }finally{refreshing=false}
}
refreshCatalogue();
document.addEventListener('visibilitychange',refreshCatalogue);
window.addEventListener('pageshow',refreshCatalogue);
window.addEventListener('focus',refreshCatalogue);
window.addEventListener('online',refreshCatalogue);
setInterval(refreshCatalogue,60000);
refreshBounds();
document.addEventListener('visibilitychange',refreshBounds);
setInterval(refreshBounds,3600000);

let worker,checkedEntry,issueText='',attachmentName=null;
function clearIssue(){
  $('send').hidden=true;$('issue').removeAttribute('href');
  attachmentName=null;$('downloadSubmission').hidden=true;
  $('copyIssue').textContent='Copy submission';issueText='';
  $('manualCopy').hidden=true;$('manualCopy').value='';
}
function reset(){
  if(worker)worker.terminate();
  worker=null;checkedEntry=null;clearIssue();
  $('bulkReview').hidden=true;$('bulkReview').open=false;$('bulkResults').replaceChildren();
  $('verdict').hidden=true;$('check').textContent='Check RLE';
}
function result(text,error=false){
  const v=$('verdict');v.hidden=false;v.textContent=text;v.classList.toggle('invalid',error);
}
function sample(){reset();$('entry').value='x = 3, y = 3\n2o$obo$b2o!';$('entrySize').value=''}
$('about').onclick=()=>{$('infoDlg').showModal();$('infoDlg').scrollTop=0};
$('hjswInfo').onclick=()=>{$('infoDlg').showModal();$('hjswHeading').scrollIntoView({block:'start'})};
$('format').onclick=()=>{$('infoDlg').showModal();$('infoDlg').scrollTop=$('infoDlg').scrollHeight};
$('helpRLE').onclick=$('format').onclick;
function openSubmission(){
  if(!$('submitDlg').open)$('submitDlg').showModal();
  $('submitDlg').scrollTop=0;
}
$('submit').onclick=openSubmission;
$('example').onclick=sample;
$('tryRLE').onclick=()=>{$('infoDlg').close();sample();if(!$('submitDlg').open)$('submitDlg').showModal()};
for(const b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
for(const d of document.querySelectorAll('dialog'))d.onclick=e=>{
  const r=d.getBoundingClientRect();
  if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
};
$('submitDlg').onclose=()=>{
  reset();
  if(location.hash==='#submit')history.replaceState(null,'','#n='+(selected?.n||100));
};
$('entry').oninput=$('entrySize').oninput=reset;
$('openFile').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  reset();e.target.value='';
  if(f.size>8000000){result('Use the command-line verifier for files over 8 MB.',true);return}
  $('entry').value=await f.text();
};
$('copyIssue').onclick=async()=>{
  const text=issueText;
  try{
    await navigator.clipboard.writeText(text);
    if(text===issueText)$('copyIssue').textContent='Copied';
  }catch{
    if(text!==issueText)return;
    const box=$('manualCopy');box.value=text;box.hidden=false;box.select();
    $('copyIssue').textContent='Selected';
  }
};
$('downloadSubmission').onclick=()=>{
  if(attachmentName&&checkedEntry)download(attachmentName,checkedEntry.rle);
};
// Keep the first strongest valid board for each size. An accepted board
// also supplies a padded bound at every larger size in this submission.
function reviewBatch(entries){
  const best=new Map(),accepted=[];
  entries.forEach((entry,i)=>{
    if(!entry.ok)return;
    const previous=best.get(entry.n);
    if(previous===undefined||entry.k>entries[previous].k)best.set(entry.n,i);
  });
  const lines=entries.map(({ok,n,k,error},i)=>{
    const line=document.createElement('li');
    if(!ok){
      line.className='invalid';line.textContent='Invalid: '+error;
    }else{
      line.textContent='n = '+fmt(n)+' · '+fmt(k)+' points · ';
      const winner=best.get(n);
      if(winner!==i)line.textContent+=(entries[winner].k===k?'Tied with':'Fewer points than')+' board '+(winner+1)+'.';
    }
    return line;
  });
  let padded=0;
  for(const n of [...best.keys()].sort((a,b)=>a-b)){
    const i=best.get(n),entry=entries[i],line=lines[i],bound=record(n).k;
    if(entry.k<=bound){
      line.textContent+=entry.k===bound?'Matches the catalogue.':'Catalogue has '+fmt(bound)+'.';
    }else if(entry.k<=padded){
      line.textContent+='Already covered by padding a smaller board in this batch.';
    }else{
      line.className='included';line.textContent+='Included.';
      accepted.push(entry);padded=entry.k;
    }
  }
  $('bulkResults').replaceChildren(...lines);
  $('bulkReview').hidden=false;
  const count=accepted.length,invalid=entries.length-entries.filter(entry=>entry.ok).length;
  const summary=count+' of '+entries.length+' boards to submit. '+(invalid?invalid+' invalid. ':'')+
    (count?'Only improvements are included.':'No improvements to submit.');
  if(!count){result(summary,invalid>0);$('bulkReview').open=true;return null}
  return {...accepted[0],count,summary,rle:accepted.map(entry=>entry.rle).join('\n')};
}
// Editing attribution never needs another geometry check. Regenerate both
// the prefilled URL and the clipboard text from the same verified RLE.
function prepareIssue(){
  if(!checkedEntry)return;
  clearIssue();
  const {n,k,rle,count=1,summary}=checkedEntry,r=record(n);
  const lead='Valid · '+fmt(k)+' points on '+fmt(n)+' × '+fmt(n)+'. ';
  if(!summary&&k<=r.k){
    result(lead+(k===r.k?'This matches the catalogue bound.':'The catalogue already has '+fmt(r.k)+' points at this size.'));return;
  }
  const credit=$('creditTo').value.trim();
  if([...credit].length>160||/[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]|\x60{3}/.test(credit)){
    result('Please use a single line of plain text for the credit, up to 160 characters.',true);return;
  }
  if(new TextEncoder().encode(rle).length>8000000){
    result('The encoded RLE is over 8 MB. Split it into smaller submissions.',true);return;
  }
  const {body,filename}=RLE.submission(n,k,rle,credit,count);
  result(summary||lead+'This improves the catalogue by '+fmt(k-r.k)+' points.');
  issueText=body;attachmentName=filename;
  $('downloadSubmission').hidden=!filename;
  const url=new URL(repo+'/issues/new');url.searchParams.set('title',count>1?'[NTIL] bulk':'[NTIL] n = '+n);
  url.searchParams.set('body',body);
  const useCopy=url.href.length>1950;
  if(useCopy)url.searchParams.delete('body');
  $('submitNote').textContent=filename
    ? 'Download the RLE, open GitHub, '+(useCopy?'paste the copied submission text, ':'')+'then attach the downloaded .txt file to the issue body before submitting. Keep the title as supplied.'
    : useCopy?'Copy the submission, open GitHub and paste it into the issue body. Keep the title as supplied.':'Review the prefilled issue on GitHub before submitting it.';
  $('issue').href=url.href;$('send').hidden=false;
}
$('creditTo').oninput=prepareIssue;
$('check').onclick=()=>{
  if(worker){reset();return}
  reset();
  if(!records){result('Wait for the catalogue to load, then try again.',true);return}
  const text=$('entry').value;
  if(text.length>8000000||new TextEncoder().encode(text).length>8000000){result('Submit at most 8 MB of RLE at a time.',true);return}
  worker=new Worker('check-worker.js?v=3');$('check').textContent='Cancel';
  worker.onerror=()=>{reset();result('Could not start the verifier. Try refreshing the page.',true)};
  worker.onmessage=({data})=>{
    if(data.progress!==undefined){
      const label=data.count>1?'Checking board '+data.index+' of '+data.count:'Checking directions';
      result(label+'… '+Math.round(100*data.progress)+'%');return;
    }
    reset();
    if(!data.ok){result(data.error,true);return}
    checkedEntry=data.entries?reviewBatch(data.entries):data;
    prepareIssue();
  };
  worker.postMessage({text,n:Number($('entrySize').value)});
};
