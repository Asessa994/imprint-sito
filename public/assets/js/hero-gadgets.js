(function () {
  'use strict';
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(n) { n = clamp(n); return n * n * (3 - 2 * n); }
  window.ImprintGadgets = function (layer, stage) {
    var api = this, layout = null, visible = false, frozen = false, muted = false, reveal = 0, editing = false, wholeModels = true;
    var reduced = matchMedia('(prefers-reduced-motion: reduce)');
    var definitions = [
      {name:'cervello', x:.17, height:.52, aspect:256/224, bottom:.12, angle:-10, z:4, kind:'brain'},
      {name:'borraccia', x:.34, height:1.27, aspect:224/384, bottom:.10, angle:-20, z:3, kind:'reverse', seconds:1.6},
      {name:'notebook', x:.50, height:1.23, aspect:288/384, bottom:.17, angle:13, z:2, kind:'orbit'},
      {name:'scatola', x:.73, height:1.30, aspect:1, bottom:.23, angle:12, z:1, kind:'reverse', seconds:.9},
      {name:'gatto', x:.855, height:1.1, aspect:288/320, bottom:.10, angle:-6, z:4, kind:'once'}
    ];
    var entries = definitions.map(function (definition) {
      var holder = layer.querySelector('[data-gadget="'+definition.name+'"]');
      var viewer=holder.querySelector('model-viewer');
      var viewportScale=definition.kind==='brain'?2:1;
      if(viewportScale>1){
        // Double the rendering area and tan(FOV/2), keeping the brain's printed
        // size and center unchanged while giving its lightning room to extend.
        var fov=Number.parseFloat(viewer.getAttribute('field-of-view'))||30;
        viewer.setAttribute('field-of-view',(2*Math.atan(Math.tan(fov*Math.PI/360)*viewportScale)*180/Math.PI)+'deg');
        viewer.setAttribute('max-field-of-view','90deg');
        Object.assign(viewer.style,{position:'absolute',left:'-50%',top:'-50%',width:'200%',height:'200%'});
      }
      viewer.dataset.viewportScale=String(viewportScale);
      // Only the transparent hit area is clipped. A mask derived from a fallback
      // camera must never crop the actual live GLB or its moving parts.
      var hit=document.createElement('button');hit.type='button';hit.className='gadget-hit';hit.style.clipPath=definition.kind==='brain'?'ellipse(36% 32% at 50% 50%)':window.IMPRINT_MODEL_SHAPES[definition.name];
      hit.setAttribute('aria-label',viewer.getAttribute('alt'));holder.appendChild(hit);
      viewer.inert=true;viewer.setAttribute('aria-hidden','true');viewer.tabIndex=-1;
      var entry=Object.assign({holder:holder, viewer:viewer, hit:hit, framer:null, framingReady:Promise.resolve(), viewportScale:viewportScale, initialOrbit:viewer.getAttribute('camera-orbit'), target:0, progress:0, time:0, loaded:false, down:null, bounds:null}, definition);
      if(window.IMPRINT_HAS_3D&&definition.kind==='brain')entry.framer=new window.ImprintBrainFramer(viewer,window.IMPRINT_BRAIN_FRAMING,function(scale,hitScale){entry.viewportScale=scale;if(Number.isFinite(hitScale))entry.hit.style.transform='scale('+hitScale+')';});
      return entry;
    });
    var ranges={x:[-100,100],y:[-150,150],size:[20,220],angle:[-60,60],layer:[1,5]};
    function defaults(profile){var result={};entries.forEach(function(e){var item=window.IMPRINT_LAYOUT_DEFAULTS&&window.IMPRINT_LAYOUT_DEFAULTS[profile]&&window.IMPRINT_LAYOUT_DEFAULTS[profile][e.name];result[e.name]=item?JSON.parse(JSON.stringify(item)):{x:0,y:0,size:100,angle:e.angle,layer:e.z};});return result;}
    var preferences={version:1,desktop:defaults('desktop'),mobile:defaults('mobile')};
    api.profile='desktop';api.selected='notebook';
    function copy(value){return JSON.parse(JSON.stringify(value));}
    function bounded(key,value){return Math.max(ranges[key][0],Math.min(ranges[key][1],key==='layer'?Math.round(value):Math.round(value*10)/10));}
    function changed(){captureVersion++;dirty=true;if(layout)api.resize(layout);stage.dispatchEvent(new CustomEvent('imprint-layout-change'));}
    api.getSettings=function(){return copy(preferences);};
    api.getItem=function(name){return copy(preferences[api.profile][name]);};
    api.updateItem=function(name,values){if(!preferences[api.profile][name])return;Object.keys(ranges).forEach(function(key){if(typeof values[key]==='number'&&Number.isFinite(values[key]))preferences[api.profile][name][key]=bounded(key,values[key]);});changed();};
    api.replaceSettings=function(value){
      if(!value||value.version!==1||!value.desktop||!value.mobile)throw new Error('File posizioni non valido.');
      var next={version:1,desktop:defaults('desktop'),mobile:defaults('mobile')};
      // i file salvati prima del cambio hanno la paperella al posto della scatola del gatto: stessa posizione
      ['desktop','mobile'].forEach(function(profile){entries.forEach(function(entry){var item=value[profile][entry.name]||(entry.name==='gatto'&&value[profile].paperella);if(!item||Object.keys(ranges).some(function(k){return typeof item[k]!=='number'||!Number.isFinite(item[k]);}))throw new Error('Mancano le posizioni di '+entry.name+'.');Object.keys(ranges).forEach(function(k){next[profile][entry.name][k]=bounded(k,item[k]);});});});
      preferences=next;changed();
    };
    api.resetItem=function(name){preferences[api.profile][name]=defaults(api.profile)[name];changed();};
    api.resetProfile=function(){preferences[api.profile]=defaults(api.profile);changed();};
    api.select=function(name){api.selected=name;entries.forEach(function(entry){entry.holder.dataset.selected=String(entry.name===name);entry.holder.style.zIndex=String(editing&&entry.name===name?20:entry.activeLayer||entry.z);});};
    function rotate(entry,delta){var mv=entry.viewer;if(mv.rotateBy){mv.rotateBy(delta);return;}var orbit=mv.getCameraOrbit();mv.resetTurntableRotation();mv.cameraOrbit=(orbit.theta+delta)+'rad '+orbit.phi+'rad '+orbit.radius+'m';mv.jumpCameraToGoal();}
    var card = layer.querySelector('.gadget-message-card');
    // Keep the message outside the silhouette clip so the open-box label can pop up freely.
    var boxHolder=layer.querySelector('[data-gadget="scatola"]');boxHolder.appendChild(card);
    card.style.left='50%';card.style.top='12%';card.style.pointerEvents='none';
    var frame = 0, last = 0, capturePromise = null, captureVersion = 0, dirty = true;
    var sound = null, quackCount = 0;
    api.snapshot = document.createElement('canvas');
    api.loaded = false;
    stage.dataset.gadgets = 'cervello,borraccia,notebook,scatola,gatto';
    stage.dataset.gadgetRenderer = window.IMPRINT_HAS_3D ? 'model-viewer' : 'rendered-frames'; stage.dataset.modelsLoaded = '0';

    function updateMotion(entry) {
      entry.viewer.dataset.motion = entry.kind;
      entry.viewer.dataset.active = String(entry.target > 0 || (entry.kind === 'duck' || entry.kind === 'once') && entry.time > 0);
      entry.viewer.dataset.animationTime = Number(entry.viewer.currentTime || 0).toFixed(3);
    }
    function wake() { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } }
    function activate(entry, value) {
      if(editing&&entry.kind!=='brain')return;entry.target=value;
      if(entry.kind==='orbit'){
        entry.viewer.autoRotate=Boolean(value&&visible&&!frozen&&!reduced.matches);
        if(!value&&!frozen&&entry.viewer.resetTurntableRotation){entry.viewer.resetTurntableRotation();if(window.IMPRINT_HAS_3D){entry.viewer.cameraOrbit=entry.initialOrbit;entry.viewer.jumpCameraToGoal();}}
      }
      updateMotion(entry);dirty=true;wake();
    }
    function tick(now) {
      frame = 0; var dt = Math.min(.06, (now-last)/1000); last = now; var again = false;
      if (visible && !frozen && !document.hidden) entries.forEach(function (entry) {
        if (!entry.loaded || entry.kind === 'orbit') return;
        var changed = false;
        if (entry.kind === 'reverse') {
          var previous = entry.progress, step = dt / entry.seconds;
          entry.progress = entry.target > previous ? Math.min(entry.target, previous+step) : Math.max(entry.target, previous-step);
          if (entry.progress !== previous) {
            entry.viewer.currentTime = entry.progress * Math.max(0, entry.viewer.duration-.001); changed = true;
            if (entry.name === 'scatola') { var k=clamp((entry.progress-.55)/.45); card.style.setProperty('--k', String(k ? 1+2.2*Math.pow(k-1,3)+1.2*Math.pow(k-1,2) : 0)); }
          }
          again = again || entry.progress !== entry.target;
        } else if (entry.kind === 'brain') {
          var before = entry.time, show = 26/30, end = 56/30;
          if (entry.target) { entry.time = entry.time < show ? Math.min(show,entry.time+dt) : entry.time+dt; if(entry.time>=end)entry.time=show+(entry.time-end); }
          else if(entry.time>0) entry.time=entry.time>show ? Math.max(show,entry.time-dt*3) : Math.max(0,entry.time-dt*1.6);
          if(entry.time!==before){entry.viewer.currentTime=Math.min(entry.time,end-.001);changed=true;}
          again = again || entry.target>0 || entry.time>0;
        } else if ((entry.kind === 'duck' || entry.kind === 'once') && entry.time>0) {
          entry.time += dt; if(entry.time>=entry.viewer.duration){entry.time=0;entry.target=0;}
          entry.viewer.currentTime=entry.time; changed=true; again=again || entry.time>0;
        }
        if(changed){dirty=true;updateMotion(entry);}
      });
      if (again && visible && !frozen) frame=requestAnimationFrame(tick);
    }

    function findQuacks(buffer) {
      var data=buffer.getChannelData(0), win=Math.round(buffer.sampleRate*.01), env=[], maximum=0;
      for(var i=0;i<data.length;i+=win){var m=0;for(var j=i;j<Math.min(i+win,data.length);j++)m=Math.max(m,Math.abs(data[j]));env.push(m);maximum=Math.max(maximum,m);}
      var segments=[],start=-1,quiet=0;
      env.forEach(function(m,k){if(m>maximum*.08){if(start<0)start=k;quiet=0;}else if(start>=0&&++quiet>=4){segments.push([start,k-quiet+1]);start=-1;quiet=0;}});
      if(start>=0)segments.push([start,env.length]);
      return segments.filter(function(s){return s[1]-s[0]>=6;}).map(function(s){return{time:Math.max(0,(s[0]-1)*.01),duration:(s[1]-s[0]+4)*.01};});
    }
    async function quack() {
      if(muted)return;
      try {
        if(!sound){var AudioEngine=window.AudioContext||window.webkitAudioContext;if(!AudioEngine)return;
          var engine=new AudioEngine(), url=document.getElementById('duck-sound').getAttribute('src');
          sound={engine:engine,index:0,buffer:null,segments:[]};
          sound.ready=fetch(url).then(function(response){if(!response.ok)throw new Error('Audio non disponibile');return response.arrayBuffer();}).then(function(bytes){return engine.decodeAudioData(bytes);}).then(function(buffer){sound.buffer=buffer;sound.segments=findQuacks(buffer);});
        }
        if(sound.engine.state==='suspended')await sound.engine.resume();await sound.ready;if(muted)return;
        var source=sound.engine.createBufferSource(),gain=sound.engine.createGain(),now=sound.engine.currentTime;
        source.buffer=sound.buffer;source.connect(gain).connect(sound.engine.destination);
        var segment=sound.segments.length ? sound.segments[sound.index++%sound.segments.length] : {time:0,duration:sound.buffer.duration};
        gain.gain.setValueAtTime(.75,now+Math.max(0,segment.duration-.03));gain.gain.linearRampToValueAtTime(0,now+segment.duration);
        source.start(now,segment.time,segment.duration);stage.dataset.quacksPlayed=String(++quackCount);
      }catch(error){stage.dataset.quackState='unavailable';}
    }
    function squeeze(entry) { entry.time=.0001;entry.target=1;updateMotion(entry);wake();quack(); }
    // Scatola del gatto: l'animazione parte e arriva fino in fondo (si apre, il gatto la richiude)
    function play(entry) { if(editing||entry.time>0)return;entry.time=.0001;entry.target=1;updateMotion(entry);wake(); }

    api.ready=Promise.all(entries.map(function(entry){return new Promise(function(resolve,reject){
      var mv=entry.viewer;
      var onLoad=function(){
        if(entry.loaded)return;entry.loaded=true;
        if(mv.availableAnimations.length){mv.animationName=mv.availableAnimations[0];mv.pause();mv.currentTime=0;}
        if(entry.framer)entry.framingReady=entry.framer.fit();
        entry.framingReady.then(function(){updateMotion(entry);mv.dataset.loaded='true';stage.dataset.modelsLoaded=String(entries.filter(function(e){return e.loaded;}).length);resolve();});
      };
      mv.addEventListener('load',onLoad);
      mv.addEventListener('error',function(event){reject(new Error('Modello '+entry.name+': '+(event.detail&&event.detail.type||'caricamento non riuscito')));});
      mv.addEventListener('camera-change',function(){dirty=true;});
      var input=entry.hit;
      input.addEventListener('pointerenter',function(e){if(visible&&!frozen&&e.pointerType==='mouse'){if(entry.kind==='once')play(entry);else if(entry.kind!=='duck')activate(entry,1);}});
      input.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse'&&entry.kind!=='duck'&&entry.kind!=='once'&&!entry.down)activate(entry,0);});
      input.addEventListener('focusin',function(){if(entry.kind!=='duck'&&entry.kind!=='once')activate(entry,1);});
      input.addEventListener('focusout',function(){if(entry.kind!=='duck'&&entry.kind!=='once')activate(entry,0);});
      input.addEventListener('pointerdown',function(e){
        if(e.button)return;
        entry.down={x:e.clientX,y:e.clientY,lastX:e.clientX,drag:false,settings:api.getItem(entry.name)};
        if(editing){e.preventDefault();api.select(entry.name);stage.dispatchEvent(new CustomEvent('imprint-gadget-select',{detail:entry.name}));input.setPointerCapture(e.pointerId);}
        else if(entry.kind==='orbit'){mv.autoRotate=false;input.setPointerCapture(e.pointerId);}
      });
      input.addEventListener('pointermove',function(e){
        var down=entry.down;if(!down)return;var dx=e.clientX-down.x,dy=e.clientY-down.y;
        if(editing){e.preventDefault();api.updateItem(entry.name,{x:down.settings.x+dx/layout.productWidth*100,y:down.settings.y+dy/layout.productHeight*100});return;}
        if(entry.kind!=='orbit')return;
        if(Math.abs(dy)>Math.abs(dx)&&!down.drag){entry.down=null;return;}
        if(Math.abs(dx)>5)down.drag=true;
        if(down.drag){rotate(entry,-(e.clientX-down.lastX)/entry.bounds.width*Math.PI*2);down.lastX=e.clientX;}
      });
      input.addEventListener('pointerup',function(e){var click=entry.down&&Math.hypot(e.clientX-entry.down.x,e.clientY-entry.down.y)<6;entry.down=null;if(input.hasPointerCapture(e.pointerId))input.releasePointerCapture(e.pointerId);if((entry.kind==='brain'||!editing&&entry.kind==='orbit')&&!input.matches(':hover'))activate(entry,0);if(editing&&entry.kind!=='brain'||!click)return;
        if(entry.kind==='duck')squeeze(entry);else if(entry.kind==='once')play(entry);else if(e.pointerType!=='mouse'&&entry.kind!=='orbit')activate(entry,entry.target?0:1);
      });
      input.addEventListener('pointercancel',function(){entry.down=null;});
      input.addEventListener('keydown',function(e){
        if(editing&&/^Arrow/.test(e.key)){e.preventDefault();var item=api.getItem(entry.name),step=e.shiftKey?2:.2;api.updateItem(entry.name,{x:item.x+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:item.y+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)});return;}
        if(entry.kind==='orbit'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();rotate(entry,(e.key==='ArrowRight'?1:-1)*Math.PI/12);return;}
        if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();if(editing&&entry.kind!=='brain')return;if(entry.kind==='duck')squeeze(entry);else if(entry.kind==='once')play(entry);else activate(entry,entry.target?0:1);
      });
      if(entry.kind==='orbit')mv.autoRotate=false;
      if(mv.loaded)onLoad();
    });})).then(function(){api.loaded=true;stage.dataset.gadgetState='ready';});
    if(!window.IMPRINT_HAS_3D)window.ImprintFrameModels(layer);

    api.resize=function(next){
      layout=next;api.profile=next.width<600?'mobile':'desktop';stage.dataset.layoutProfile=api.profile;
      api.snapshot.width=next.width;api.snapshot.height=next.height;
      var rim=Math.max(1.7,Math.min(4,next.productWidth*.004));
      api.stickerFilter='drop-shadow('+rim+'px 0 0 #fffef6) drop-shadow(-'+rim+'px 0 0 #fffef6) drop-shadow(0 '+rim+'px 0 #fffef6) drop-shadow(0 -'+rim+'px 0 #fffef6) drop-shadow(0 9px 10px rgba(0,0,0,.24))';
      entries.forEach(function(entry){var item=preferences[api.profile][entry.name],h=next.productHeight*entry.height*item.size/100,w=h*entry.aspect;
        entry.activeAngle=item.angle;entry.activeLayer=item.layer;
        entry.bounds={left:next.productLeft+next.productWidth*(entry.x+item.x/100)-w*.5,top:next.seamY+next.productHeight*(entry.bottom+item.y/100)-h,width:w,height:h};
        entry.holder.style.left=entry.bounds.left+'px';entry.holder.style.top=entry.bounds.top+'px';entry.holder.style.width=w+'px';entry.holder.style.height=h+'px';
        entry.holder.style.zIndex=String(editing&&entry.name===api.selected?20:item.layer);entry.viewer.style.filter=api.stickerFilter;
        entry.holder.style.setProperty('--gadget-angle',item.angle+'deg');
        entry.holder.dataset.x=String(item.x);entry.holder.dataset.y=String(item.y);entry.holder.dataset.size=String(item.size);
        var frameKey=Math.round(w*entry.viewportScale)+'x'+Math.round(h*entry.viewportScale);
        if(entry.framer&&entry.loaded&&entry.frameKey!==frameKey){entry.frameKey=frameKey;entry.framingReady=entry.framer.fit();}
      });
      layer.style.clipPath=editing&&wholeModels?'none':'inset(0px 0px '+Math.max(0,next.height-next.seamY-8)+'px 0px)';dirty=true;
      api.setReveal(reveal);
      stage.dispatchEvent(new CustomEvent('imprint-layout-resize'));
      if(api.loaded&&!editing)requestAnimationFrame(function(){requestAnimationFrame(function(){api.capture().catch(function(){});});});
    };
    api.setReveal=function(value){reveal=value;layer.toggleAttribute('inert',!visible||value<.999);entries.forEach(function(entry,index){var p=clamp((value-index*.025)/(1-index*.025));var lift=1-Math.pow(1-p,3);
      entry.holder.style.transform='translateY('+((1-lift)*(layout?layout.productHeight:200)*.85)+'px) rotate('+(entry.activeAngle===undefined?entry.angle:entry.activeAngle)+'deg)';entry.holder.style.opacity=String(smooth(p/.22));
    });};
    api.setVisible=function(value){
      value=Boolean(value);if(value===visible)return;visible=value;frozen=!value;layer.style.opacity=value?'1':'0';layer.toggleAttribute('inert',!value||reveal<.999);
      entries.forEach(function(entry){if(entry.kind==='orbit')entry.viewer.autoRotate=value&&Boolean(entry.target)&&!reduced.matches;});
      if(value)wake();else{cancelAnimationFrame(frame);frame=0;}
    };
    api.freeze=function(){frozen=true;entries.forEach(function(entry){if(entry.kind==='orbit')entry.viewer.autoRotate=false;});};
    api.setMuted=function(value){muted=Boolean(value);};
    api.setEditing=function(value,whole){
      editing=Boolean(value);wholeModels=Boolean(whole);stage.dataset.layoutEditor=String(editing);stage.dataset.wholeModels=String(editing&&wholeModels);layer.dataset.editing=String(editing);
      entries.forEach(function(entry){entry.target=entry.progress=entry.time=0;entry.viewer.autoRotate=false;if(entry.loaded&&entry.viewer.availableAnimations.length)entry.viewer.currentTime=0;if(entry.kind==='orbit'&&entry.viewer.resetTurntableRotation)entry.viewer.resetTurntableRotation();updateMotion(entry);});
      card.style.setProperty('--k','0');api.select(api.selected);if(layout)api.resize(layout);
    };
    api.getBounds=function(){var outer=stage.getBoundingClientRect(),boxes=entries.map(function(e){return (e.viewportScale>1?e.viewer:e.holder).getBoundingClientRect();});return{left:Math.min.apply(null,boxes.map(function(b){return b.left-outer.left;})),top:Math.min.apply(null,boxes.map(function(b){return b.top-outer.top;})),right:Math.max.apply(null,boxes.map(function(b){return b.right-outer.left;})),bottom:Math.max.apply(null,boxes.map(function(b){return b.bottom-outer.top;}))};};
    api.capture=function(){
      if(capturePromise)return capturePromise;if(!api.loaded||!layout)return Promise.resolve(api.snapshot);
      var version=captureVersion;
      capturePromise=Promise.all(entries.map(async function(entry){await entry.framingReady;var blob=await entry.viewer.toBlob({mimeType:'image/png'});return createImageBitmap(blob);})).then(function(images){
        if(version!==captureVersion){images.forEach(function(image){image.close();});return api.snapshot;}
        var context=api.snapshot.getContext('2d'),stageRect=stage.getBoundingClientRect();context.clearRect(0,0,api.snapshot.width,api.snapshot.height);context.save();context.beginPath();context.rect(0,0,layout.width,layout.seamY+8);context.clip();
        entries.slice().sort(function(a,b){return a.activeLayer-b.activeLayer;}).forEach(function(entry){var index=entries.indexOf(entry),b=entry.bounds,scale=entry.viewportScale,margin=(scale-1)*.5;context.save();context.translate(b.left+b.width*.5,b.top+b.height*.88);context.rotate(entry.activeAngle*Math.PI/180);context.filter=api.stickerFilter;context.drawImage(images[index],-b.width*(.5+margin),-b.height*(.88+margin),b.width*scale,b.height*scale);context.restore();images[index].close();});
        var k=Number(card.style.getPropertyValue('--k')||0);
        if(k>.01){var rect=card.getBoundingClientRect();context.save();context.globalAlpha=clamp(k);context.fillStyle='#fff';context.shadowColor='rgba(0,0,0,.3)';context.shadowBlur=16;context.beginPath();context.roundRect(rect.left-stageRect.left,rect.top-stageRect.top,rect.width,rect.height,10);context.fill();context.shadowBlur=0;context.fillStyle=window.IMPRINT_PALETTE.brand;context.font='700 16px Arial';context.textAlign='center';context.textBaseline='middle';context.fillText('Fà e press',rect.left-stageRect.left+rect.width/2,rect.top-stageRect.top+rect.height/2);context.restore();}
        context.restore();dirty=false;stage.dataset.gadgetSnapshot='ready';return api.snapshot;
      }).finally(function(){capturePromise=null;});return capturePromise;
    };
    api.reset=function(){captureVersion++;frozen=false;entries.forEach(function(entry){entry.target=entry.progress=entry.time=0;if(entry.loaded&&entry.viewer.availableAnimations.length){entry.viewer.pause();entry.viewer.currentTime=0;}updateMotion(entry);});card.style.setProperty('--k','0');api.setReveal(0);api.setVisible(false);dirty=true;};
    api.resize({width:stage.clientWidth,height:stage.clientHeight,productLeft:stage.clientWidth*.05,productWidth:stage.clientWidth*.9,productHeight:stage.clientHeight*.38,seamY:stage.clientHeight*.54});
    api.setReveal(0);layer.style.opacity='0';
    document.addEventListener('visibilitychange',function(){if(document.hidden){cancelAnimationFrame(frame);frame=0;}else if(visible)wake();});
  };
})();
