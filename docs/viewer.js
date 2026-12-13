'use strict';

// Both views use the original, row-ordered coordinates. Only the display
// changes with magnification. All distances in this module are CSS pixels.
function createBoardViewer(scale) {
  const el=id=>document.getElementById(id);
  const preview=el('board'), detail=el('bigBoard'), dialog=el('bigDlg');
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  let n=1, points=[], zoom=1, left=0, top=0, frame=0;
  const touches=new Map();
  let moved=false, down=null;
  const maxZoom=()=>Math.max(2,Math.pow(2,Math.ceil(Math.log2(n*12/Math.max(1,detail.clientWidth)))));

  function render(canvas,z,x0,y0) {
    if(!canvas.clientWidth)return;
    const {g,w,h}=scale(canvas);
    const s=w*z/n;
    g.fillStyle='#fbfcff';g.fillRect(0,0,w,h);
    const gap=s>=4?1:Math.max(1,Math.ceil(n/(20*z)));
    g.lineWidth=.65;
    function grid(start,vertical){
      for(let i=Math.max(gap,Math.ceil(start/gap)*gap);i<n&&i<=start+n/z;i+=gap){
        const a=(i-start)*s;
        g.strokeStyle=gap===1&&i%10!==0?'#e3e9f4':'#c7d4e9';
        g.beginPath();
        if(vertical){g.moveTo(a,0);g.lineTo(a,h)}
        else{g.moveTo(0,a);g.lineTo(w,a)}
        g.stroke();
      }
    }
    grid(x0,true);grid(y0,false);
    if(!points.length)return;

    // A nearly opaque marker for isolated points. When points overlap, cap
    // total ink per unit area, so a dense cloud still reveals its structure.
    const spacing=w*z/Math.sqrt(points.length);
    const side=clamp(.6*spacing,1.75,4.4);
    const radius=s>=3?clamp(.44*s,1.7,13):side/2;
    const square=spacing<5;
    const pad=radius/s;
    const firstY=y0-pad-.5,lastY=y0+n/z+pad-.5;
    const firstX=x0-pad-.5,lastX=x0+n/z+pad-.5;
    let lo=0,hi=points.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(points[mid][1]<firstY)lo=mid+1;
      else hi=mid;
    }
    g.fillStyle='#103eaa';
    g.globalAlpha=Math.min(1,.94*(spacing/side)**2);
    if(!square)g.beginPath();
    for(let i=lo;i<points.length;i++){
      const [a,b]=points[i];
      if(b>lastY)break;
      if(a<firstX||a>lastX)continue;
      const x=(a+.5-x0)*s,y=(b+.5-y0)*s;
      if(square)g.fillRect(x-radius,y-radius,side,side);
      else{g.moveTo(x+radius,y);g.arc(x,y,radius,0,2*Math.PI)}
    }
    if(!square)g.fill();
    g.globalAlpha=1;
  }

  function redraw(){
    if(!dialog.open||frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(!dialog.open)return;
      render(detail,zoom,left,top);
      el('zoomValue').textContent=Number(zoom.toFixed(2)).toLocaleString('en-GB')+'×';
      el('zoomOut').disabled=el('fitBoard').disabled=zoom<=1;
      el('zoomIn').disabled=zoom>=maxZoom();
      detail.classList.toggle('zoomed',zoom>1);
    });
  }
  function change(z,x,y){
    zoom=clamp(z,1,maxZoom());
    const end=n-n/zoom;
    left=clamp(x,0,end);top=clamp(y,0,end);
    detail.nextElementSibling.hidden=true;
    redraw();
  }
  function magnify(factor,x=.5,y=.5,oldX=x,oldY=y){
    const z=clamp(zoom*factor,1,maxZoom());
    change(z,left+n*(oldX/zoom-x/z),top+n*(oldY/zoom-y/z));
  }
  function reset(){change(1,0,0)}
  function open(){
    dialog.showModal();
    reset();
    detail.focus({preventScroll:true});
  }
  function position(e){
    const r=e.currentTarget.getBoundingClientRect();
    return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};
  }
  function coordinates(e){
    const canvas=e.currentTarget,label=canvas.nextElementSibling;
    const {x,y}=position(e),large=canvas===detail;
    const size=large?n/zoom:n;
    const a=Math.min(n-1,Math.floor((large?left:0)+size*x));
    const b=Math.min(n-1,Math.floor((large?top:0)+size*y));
    label.hidden=false;
    label.textContent='('+a+', '+b+')';
    label.style.left=x<.5?'auto':'6px';
    label.style.right=x<.5?'6px':'auto';
  }
  for(const canvas of [preview,detail]){
    canvas.onpointerleave=()=>canvas.nextElementSibling.hidden=true;
  }
  preview.onpointermove=coordinates;
  preview.onclick=()=>{if(!el('expandBtn').disabled)open()};
  preview.title='Enlarge and zoom';
  el('expandBtn').onclick=open;
  el('zoomIn').onclick=()=>magnify(2);
  el('zoomOut').onclick=()=>magnify(.5);
  el('fitBoard').onclick=reset;
  detail.onwheel=e=>{
    e.preventDefault();
    const {x,y}=position(e);
    magnify(2**clamp(-e.deltaY*(e.deltaMode?16:1)/230,-1,1),x,y);
  };
  function gesture(){
    const [a,b]=touches.values();
    if(!b)return {...a,distance:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)||1};
  }
  detail.onpointerdown=e=>{
    if(e.button!==0||touches.size>=2)return;
    detail.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,position(e));
    down=gesture();moved=touches.size>1;
    detail.nextElementSibling.hidden=true;
    detail.classList.toggle('dragging',zoom>1);
  };
  detail.onpointermove=e=>{
    if(!touches.has(e.pointerId)){
      if(!touches.size&&e.pointerType!=='touch')coordinates(e);
      return;
    }
    const old=gesture();
    touches.set(e.pointerId,position(e));
    const cur=gesture();
    if(!moved&&Math.hypot(cur.x-down.x,cur.y-down.y)*detail.clientWidth<4)return;
    moved=true;
    magnify(cur.distance/old.distance,cur.x,cur.y,old.x,old.y);
  };
  function release(e){
    if(!touches.delete(e.pointerId))return;
    if(!moved&&e.type==='pointerup')magnify(e.shiftKey ? .5 : 2,down.x,down.y);
    if(!touches.size)detail.classList.remove('dragging');
  }
  detail.onpointerup=detail.onpointercancel=detail.onlostpointercapture=release;
  dialog.onclose=()=>{touches.clear();detail.classList.remove('dragging')};
  dialog.onkeydown=e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const delta=n/(zoom*5);
    switch(e.key){
      case '+':case '=':magnify(2);break;
      case '-':case '_':magnify(.5);break;
      case 'Home':case '0':reset();break;
      case 'ArrowLeft':change(zoom,left-delta,top);break;
      case 'ArrowRight':change(zoom,left+delta,top);break;
      case 'ArrowUp':change(zoom,left,top-delta);break;
      case 'ArrowDown':change(zoom,left,top+delta);break;
      default:return;
    }
    e.preventDefault();
  };
  new ResizeObserver(()=>render(preview,1,0,0)).observe(preview);
  new ResizeObserver(redraw).observe(detail);
  return function show(size,coords){
    n=size;points=coords;
    render(preview,1,0,0);
    if(dialog.open)reset();
  };
}
