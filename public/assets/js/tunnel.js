(function(){
'use strict';
/* Tunnel della sezione Prodotti.
   p = avanzamento dello scroll mentre la scena e' ferma (0 → 1).
   Desktop: 0–0,10 i prodotti restano fermi; 0,10–0,45 volano verso chi guarda;
   dal 0,12 gli adesivi arrivano dal fondo, senza interruzioni fino alla fine;
   dal 0,30 compare "E tanto altro ancora…". */
var region=document.getElementById('catalog-tunnel');if(!region)return;
var run=region.querySelector('.catalog-tunnel-run'),box=document.getElementById('catalog-tunnel-items'),text=document.getElementById('catalog-tunnel-text');
var stage=region.querySelector('.catalog-tunnel-stage'),orbit=document.getElementById('catalog-orbit');
var center=orbit&&orbit.querySelector('.catalog-center');
var products=orbit?Array.from(orbit.querySelectorAll('.catalog-item')):[];
var desktop=matchMedia('(min-width:901px)'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
var COUNT=100,TRAVEL=9800,items=[],frame=0,started=false,phase='orbit',home=[];
function clamp(v){return v<0?0:v>1?1:v;}
function ease(v){v=clamp(v);return v*v*(3-2*v);}
function rand(i,k){var s=Math.sin(i*12.9898+k*78.233)*43758.5453;return s-Math.floor(s);}

function measureHome(){
 home=products.map(function(el){var cs=getComputedStyle(el);return{x:parseFloat(cs.getPropertyValue('--x'))||50,y:parseFloat(cs.getPropertyValue('--y'))||50};});
}
function fit(){
 if(!orbit||!stage)return;
 stage.style.setProperty('--orbit-fit',desktop.matches?String(Math.min(1,(innerHeight-60)/Math.max(1,orbit.offsetHeight))):'1');
}
function build(list){
 if(!list.length)return;
 var frag=document.createDocumentFragment();
 for(var i=0;i<COUNT;i++){
  var s=list[(i*7)%list.length],img=new Image(),side=210+rand(i,4)*150;
  img.className='catalog-tunnel-item';img.alt='';img.decoding='async';img.draggable=false;
  img.width=s.w;img.height=s.h;img.src='assets/catalog/tunnel/'+s.name+'.webp';
  var ratio=s.w/Math.max(s.w,s.h);
  items.push({el:img,angle:i*2.39996+rand(i,1)*.35,radius:.62+rand(i,2)*.45,z0:-900-(i/COUNT)*13400+(rand(i,3)-.5)*260,tilt:(rand(i,5)-.5)*38,spin:(rand(i,6)-.5)*60,side:side,ratio:ratio,shown:false});
  frag.appendChild(img);
 }
 box.appendChild(frag);
 sizes();
}
// su schermi stretti gli adesivi sono piu' piccoli
function sizes(){var k=desktop.matches?1:.55;items.forEach(function(it){it.el.style.width=Math.round(it.side*it.ratio*k)+'px';});}

function update(){
 frame=0;
 var r=run.getBoundingClientRect(),reg=region.getBoundingClientRect(),vh=innerHeight;
 if(reg.bottom<-50||reg.top>vh+50)return;
 var p=clamp((vh-r.top)/Math.max(1,r.height)),big=desktop.matches,still=reduce.matches;
 region.dataset.progress=String(Math.round(p*1000));

 // ----- i sei prodotti volano in avanti (solo desktop) -----
 var f=big&&!still?ease((p-.1)/.35):0;
 products.forEach(function(el,i){
  var h=home[i]||{x:50,y:50},dx=(h.x-50)/50,dy=(h.y-45)/50,len=Math.max(.35,Math.hypot(dx,dy));
  el.style.setProperty('--fly-x',(dx/len*f*62).toFixed(2)+'vw');
  el.style.setProperty('--fly-y',(dy/len*f*58).toFixed(2)+'vh');
  el.style.setProperty('--fly-s',(1+f*2.3).toFixed(3));
  el.style.setProperty('--fly-o',(1-clamp((f-.4)/.5)).toFixed(3));
 });
 if(center){center.style.setProperty('--center-o',(1-clamp(f*1.8)).toFixed(3));center.style.setProperty('--center-s',(1-f*.12).toFixed(3));}
 var next=f>.02?'fly':'orbit';
 if(next!==phase){phase=next;region.dataset.phase=phase;if(phase==='fly'&&orbit)orbit.dispatchEvent(new CustomEvent('imprint-catalog-close'));}

 // ----- tunnel di adesivi -----
 var show=(still?1:big?clamp((p-.12)/.12):clamp(p/.08))*(still?1:1-clamp((p-.9)/.1)),   // alla fine resta solo la scritta
    q=still?.3:big?clamp((p-.1)/.9):p;
 var R=big?Math.min(innerWidth,vh*1.5)*1.25:innerWidth*1.15,ry=big?.78:1.55;
 for(var i=0;i<items.length;i++){
  var it=items[i],z=it.z0+TRAVEL*q,o=show*clamp((z+5200)/1300)*clamp((950-z)/400);
  if(o<=.01){if(it.shown){it.el.style.visibility='hidden';it.el.style.opacity='0';it.shown=false;}continue;}
  if(!it.shown){it.el.style.visibility='visible';it.shown=true;}
  var x=Math.cos(it.angle)*R*it.radius,y=Math.sin(it.angle)*R*it.radius*ry;
  it.el.style.opacity=o.toFixed(3);
  it.el.style.transform='translate(-50%,-50%) translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,'+z.toFixed(1)+'px) rotate('+(it.tilt+it.spin*q).toFixed(2)+'deg)';
 }

 // ----- "E tanto altro ancora…" -----
 var t=still?1:big?clamp((p-.3)/.16):clamp((p-.1)/.15);
 text.style.setProperty('--text-opacity',t.toFixed(3));
 text.style.setProperty('--text-scale',(.85+.15*ease(t)).toFixed(3));
}
function queue(){if(!frame)frame=requestAnimationFrame(update);}
function layout(){measureHome();fit();sizes();queue();}

// gli adesivi si scaricano solo quando la sezione si avvicina
var observer=new IntersectionObserver(function(changes){
 if(started||!changes.some(function(c){return c.isIntersecting;}))return;
 started=true;observer.disconnect();
 fetch('assets/catalog/tunnel/tunnel.json').then(function(r){return r.ok?r.json():[];}).catch(function(){return[];}).then(function(list){build(list);queue();});
},{rootMargin:'1200px 0px'});
observer.observe(region);
addEventListener('scroll',queue,{passive:true});
addEventListener('resize',layout);
desktop.addEventListener('change',layout);reduce.addEventListener('change',queue);
if(orbit)new ResizeObserver(fit).observe(orbit);
layout();
})();
