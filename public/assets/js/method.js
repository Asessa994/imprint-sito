(function(){
 'use strict';
 var region=document.getElementById('method-story'),iframe=document.getElementById('method-frame');
 if(!region||!iframe)return;
 var ready=false,frame=0,sentP=-1,sentA=null;
 function update(){
  frame=0;var rect=region.getBoundingClientRect(),distance=Math.max(1,rect.height-innerHeight);
  var progress=Math.max(0,Math.min(1,-rect.top/distance)),active=rect.top<innerHeight&&rect.bottom>0&&!document.hidden;
  var mark=String(Math.round(progress*1000));if(region.dataset.progress!==mark)region.dataset.progress=mark;
  // alla scena si scrive solo quando qualcosa cambia (lontano dal PC lo scroll non la sveglia più a ogni fotogramma)
  if(ready&&(progress!==sentP||active!==sentA)){sentP=progress;sentA=active;iframe.contentWindow.postMessage({type:'imprint-story-progress',progress:progress,active:active},location.origin);}
 }
 function queue(){if(!frame)frame=requestAnimationFrame(update);}
 // La scena 3D si avvia (scarica, compila, prepara) in anticipo e in un momento di calma: avviarla mentre si scorre faceva scattare la pagina.
 // A tre schermi di distanza parte appena lo scroll si ferma per un attimo; a 700px parte comunque.
 function load(){if(!iframe.hasAttribute('src'))iframe.src=iframe.dataset.src;}
 var lastScroll=0,calm=0;
 function whenCalm(){if(iframe.hasAttribute('src')||calm)return;calm=setTimeout(function check(){calm=0;if(iframe.hasAttribute('src'))return;if(performance.now()-lastScroll<350){calm=setTimeout(check,200);return;}
  if(window.requestIdleCallback)requestIdleCallback(load,{timeout:600});else load();},200);}
 addEventListener('scroll',function(){lastScroll=performance.now();},{passive:true});
 new IntersectionObserver(function(changes){if(changes[0].isIntersecting)whenCalm();},{rootMargin:'300% 0px'}).observe(region);
 var observer=new IntersectionObserver(function(changes){changes.forEach(function(change){if(change.isIntersecting)load();});queue();},{rootMargin:'700px 0px'});
 observer.observe(region);
 addEventListener('message',function(event){
  if(event.source!==iframe.contentWindow||event.origin!==location.origin||!event.data)return;
  if(event.data.type==='imprint-story-ready'){ready=true;queue();}
  if(event.data.type==='imprint-story-renderer')region.dataset.renderer=event.data.renderer;
 });
 addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue);document.addEventListener('visibilitychange',queue);
 new ResizeObserver(queue).observe(region);queue();
})();
