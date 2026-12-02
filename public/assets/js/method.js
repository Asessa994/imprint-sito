(function(){
 'use strict';
 var region=document.getElementById('method-story'),iframe=document.getElementById('method-frame');
 if(!region||!iframe)return;
 var ready=false,frame=0;
 function update(){
  frame=0;var rect=region.getBoundingClientRect(),distance=Math.max(1,rect.height-innerHeight);
  var progress=Math.max(0,Math.min(1,-rect.top/distance)),active=rect.top<innerHeight&&rect.bottom>0&&!document.hidden;
  region.dataset.progress=String(Math.round(progress*1000));
  if(ready)iframe.contentWindow.postMessage({type:'imprint-story-progress',progress:progress,active:active},location.origin);
 }
 function queue(){if(!frame)frame=requestAnimationFrame(update);}
 var observer=new IntersectionObserver(function(changes){changes.forEach(function(change){if(change.isIntersecting&&!iframe.hasAttribute('src'))iframe.src=iframe.dataset.src;});queue();},{rootMargin:'700px 0px'});
 observer.observe(region);
 addEventListener('message',function(event){
  if(event.source!==iframe.contentWindow||event.origin!==location.origin||!event.data)return;
  if(event.data.type==='imprint-story-ready'){ready=true;queue();}
  if(event.data.type==='imprint-story-renderer')region.dataset.renderer=event.data.renderer;
 });
 addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue);document.addEventListener('visibilitychange',queue);
 new ResizeObserver(queue).observe(region);queue();
})();
