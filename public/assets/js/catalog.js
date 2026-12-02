(function(){
'use strict';
var orbit=document.getElementById('catalog-orbit');if(!orbit)return;
var entries=Array.from(orbit.querySelectorAll('.catalog-item')).map(function(holder){
 var entry={holder:holder,hit:holder.querySelector('.catalog-hit'),viewer:holder.querySelector('model-viewer'),bubble:holder.querySelector('.catalog-bubble'),pinned:false,touch:false};
 var shape=window.IMPRINT_MODEL_SHAPES[holder.dataset.product];if(shape)entry.hit.style.clipPath=shape;return entry;
});
function show(entry,open){entry.holder.dataset.open=String(open);entry.hit.setAttribute('aria-expanded',String(open));entry.bubble.setAttribute('aria-hidden',String(!open));}
function closeOthers(current){entries.forEach(function(e){if(e!==current){e.pinned=false;show(e,false);}});}
entries.forEach(function(entry){
 function loaded(){
  if(entry.holder.dataset.loaded==='true')return;
  entry.holder.dataset.loaded='true';
  if(entry.viewer.availableAnimations&&entry.viewer.availableAnimations.length){entry.viewer.animationName=entry.viewer.availableAnimations[0];entry.viewer.pause();entry.viewer.currentTime=0;}
  entry.viewer.autoRotate=false;
  orbit.dataset.modelsLoaded=String(entries.filter(function(e){return e.holder.dataset.loaded==='true';}).length);
 }
 entry.viewer.addEventListener('load',loaded);
 entry.viewer.addEventListener('error',function(){entry.holder.dataset.loaded='false';entry.viewer.hidden=true;});
 if(entry.viewer.loaded)loaded();
 entry.hit.addEventListener('pointerenter',function(event){if(event.pointerType==='mouse'||event.pointerType==='pen'){closeOthers(entry);show(entry,true);}});
 entry.hit.addEventListener('pointerleave',function(event){if(event.pointerType!=='touch'&&!entry.pinned&&!entry.hit.matches(':focus-visible'))show(entry,false);});
 entry.hit.addEventListener('pointerdown',function(event){entry.touch=event.pointerType==='touch';});
 entry.hit.addEventListener('focus',function(){if(entry.hit.matches(':focus-visible')){closeOthers(entry);show(entry,true);}});
 entry.hit.addEventListener('blur',function(){entry.pinned=false;show(entry,false);});
 entry.hit.addEventListener('click',function(event){if(entry.touch||event.detail===0){closeOthers(entry);entry.pinned=!entry.pinned;show(entry,entry.pinned);}});
 entry.hit.addEventListener('keydown',function(event){if(event.key==='Escape'){entry.pinned=false;show(entry,false);}});
});
if(!window.IMPRINT_HAS_3D)window.ImprintFrameModels(orbit);
var observer=new IntersectionObserver(function(changes){changes.forEach(function(change){orbit.dataset.visible=String(change.isIntersecting);if(!change.isIntersecting)closeOthers(null);});},{rootMargin:'100px 0px'});
observer.observe(orbit);
document.addEventListener('pointerdown',function(event){if(!orbit.contains(event.target))closeOthers(null);},{passive:true});
orbit.addEventListener('imprint-catalog-close',function(){closeOthers(null);});
document.addEventListener('visibilitychange',function(){if(document.hidden){orbit.dataset.visible='false';closeOthers(null);}else{var rect=orbit.getBoundingClientRect();orbit.dataset.visible=String(rect.bottom>-100&&rect.top<innerHeight+100);}});
})();
