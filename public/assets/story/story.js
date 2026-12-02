(function(){
 'use strict';
 var state=window.ImprintStoryState={progress:0,active:false,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
 var steps=Array.from(document.querySelectorAll('.story-step')),keys=[.08,.29,.48,.78,.98];
 var current=-1,loading=document.getElementById('caricamento'),native=false;
 var version=document.querySelector('meta[name=story-version]').content;
 function phase(p){for(var i=0;i<steps.length;i++)if(p>=+steps[i].dataset.start&&p<+steps[i].dataset.end)return i;return 4;}
 function render(p){
  document.body.dataset.progress=String(Math.round(p*1000));
  var index=phase(p);if(index===current)return;current=index;
  steps.forEach(function(step,i){step.classList.toggle('on',i===index);step.setAttribute('aria-hidden',String(i!==index));});
  document.body.dataset.phase=['logo','file','controllo','stampa','maglia'][index];
 }
 function ready(renderer){document.body.dataset.renderer=renderer;loading.classList.add('via');parent.postMessage({type:'imprint-story-renderer',renderer:renderer},location.origin);}
 window.ImprintStoryUI={render:render};
 addEventListener('message',function(event){
  if(event.source!==parent||event.origin!==location.origin||!event.data||event.data.type!=='imprint-story-progress')return;
  var raw=Math.max(0,Math.min(1,Number(event.data.progress)||0));
  state.progress=state.reduced?keys[phase(raw)]:raw;state.active=Boolean(event.data.active);
  dispatchEvent(new Event('imprint-story-state'));
 });
 render(0);

 async function fallback(){
  native=false;
  var old=document.getElementById('scena'),canvas=old.cloneNode(false);old.replaceWith(canvas);
  var ctx=canvas.getContext('2d'),profile='',count=0,images=new Map(),progress=state.progress,raf=0,revision=0,hasPainted=false;
  function resize(){
   var ratio=Math.min(devicePixelRatio||1,2),w=canvas.clientWidth,h=canvas.clientHeight;
   canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
   var next=w/h>=1.2?'desktop':'mobile';
   if(profile!==next){profile=next;count=0;images.clear();revision++;var version=revision;
    fetch('frames/'+profile+'/meta.json?v='+document.querySelector('meta[name=story-version]').content).then(function(r){if(!r.ok)throw new Error('frames');return r.json();}).then(function(meta){if(version!==revision)return;count=meta.count;wake();}).catch(function(){loading.textContent='La scena non è disponibile. Puoi continuare a scorrere.';});
   }else paint();
  }
  function imageAt(index){
   index=Math.max(0,Math.min(count-1,index));if(images.has(index))return images.get(index);
   var image=new Image(),version=revision;image.decoding='async';images.set(index,image);
   image.onload=function(){if(version===revision)paint();};
   image.src='frames/'+profile+'/'+String(index).padStart(3,'0')+'.webp?v='+document.querySelector('meta[name=story-version]').content;return image;
  }
  function paint(){
   if(!count)return;
   var index=Math.max(0,Math.min(count-1,Math.round(progress*(count-1)))),image=imageAt(index);
   for(var offset=-2;offset<=2;offset++)if(index+offset>=0&&index+offset<count)imageAt(index+offset);
   if(!image.complete||!image.naturalWidth)return;
   var w=canvas.width,h=canvas.height,scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);
   ctx.clearRect(0,0,w,h);ctx.drawImage(image,(w-image.naturalWidth*scale)/2,(h-image.naturalHeight*scale)/2,image.naturalWidth*scale,image.naturalHeight*scale);
   render(progress);
   if(!hasPainted){hasPainted=true;ready('frames');}
   images.forEach(function(value,key){if(Math.abs(key-index)>7)images.delete(key);});
  }
  function tick(){raf=0;if(!state.active||document.hidden)return;
   progress=state.reduced?state.progress:progress+(state.progress-progress)*.18;
   if(Math.abs(state.progress-progress)<.0005)progress=state.progress;
   paint();if(progress!==state.progress)raf=requestAnimationFrame(tick);
  }
  function wake(){if(count&&!raf){progress=state.active?progress:state.progress;paint();if(state.active)raf=requestAnimationFrame(tick);}}
  addEventListener('imprint-story-state',wake);addEventListener('resize',resize);addEventListener('visibilitychange',wake);
  resize();
 }
 var gpu=false;try{gpu=parent.IMPRINT_HAS_3D===true;}catch(error){}
 if(gpu){native=true;import('./native.js?v='+version).then(function(){ready('webgl');}).catch(fallback);}else fallback();
 parent.postMessage({type:'imprint-story-ready'},location.origin);
})();
