(function () {
  'use strict';
  function copy(value){return JSON.parse(JSON.stringify(value));}
  var ranges={x:[-100,100],y:[-150,150],size:[20,220],angle:[-60,60],layer:[1,5]};
  function bounded(key,value){return Math.max(ranges[key][0],Math.min(ranges[key][1],key==='layer'?Math.round(value):Math.round(value*10)/10));}
  window.ImprintHeroPlate = function (holder, stage, timing) {
    var api=this, viewer=holder.querySelector('model-viewer'), poster=holder.querySelector('img'), hit=holder.querySelector('button');
    var camera=window.IMPRINT_PLATE_FRAMING, aspect=camera.aspect;
    var layout=null,lastLayout=null,bitmap=poster,capturePending=null,dirty=true,motionVersion=0;
    var framing=Promise.resolve(),angle=-2,loaded=false,visible=false,frozen=true,editing=false,selected=false;
    var frame=0,last=0,position=0,target=0,cycle=false,down=null,plays=0;
    var reduced=matchMedia('(prefers-reduced-motion: reduce)');
    function defaults(profile){return copy(window.IMPRINT_LAYOUT_DEFAULTS[profile].portatarga||{x:0,y:0,size:100,angle:-2,layer:5});}
    var preferences={desktop:defaults('desktop'),mobile:defaults('mobile')};
    api.profile='desktop';api.startMs=timing.start;api.durationMs=timing.duration;
    var resolveModel;
    var modelReady=new Promise(function(resolve){resolveModel=resolve;});
    var posterReady=poster.complete&&poster.naturalWidth?Promise.resolve():new Promise(function(resolve,reject){
      poster.addEventListener('load',resolve,{once:true});poster.addEventListener('error',reject,{once:true});
    });
    api.ready=Promise.all([posterReady,modelReady]);
    function paintMotion(){
      if(loaded)viewer.currentTime=position*Math.max(0,viewer.duration-.001);
      dirty=true;motionVersion++;
      holder.dataset.animationTime=Number(viewer.currentTime||0).toFixed(3);
      holder.dataset.animationProgress=String(Math.round(position*1000));
      holder.dataset.animationActive=String(target>0||position>0);
      hit.setAttribute('aria-pressed',String(target>0));
    }
    function stop(){cancelAnimationFrame(frame);frame=0;last=0;}
    function wake(){if(!frame&&loaded&&visible&&!frozen&&!document.hidden&&holder.dataset.state==='landed'&&(position!==target||cycle)){last=performance.now();frame=requestAnimationFrame(tick);}}
    function tick(now){
      frame=0;if(!loaded||!visible||frozen||document.hidden)return;
      var step=Math.min(.06,(now-last)/1000)/Math.max(.1,viewer.duration);last=now;
      position=target>position?Math.min(target,position+step):Math.max(target,position-step);paintMotion();
      if(position===1&&cycle){target=0;cycle=false;}
      if(position!==target)frame=requestAnimationFrame(tick);
    }
    function activate(value,once){
      if(!loaded||!visible||frozen||holder.dataset.state!=='landed')return;
      target=value;cycle=Boolean(once);holder.dataset.plays=String(++plays);
      if(reduced.matches){position=value;cycle=false;paintMotion();return;}
      wake();
    }
    api.play=function(){activate(1,true);};
    api.freeze=function(){frozen=true;stop();};
    api.getSettings=function(){return copy(preferences);};
    api.getItem=function(){return copy(preferences[api.profile]);};
    api.validateSettings=function(value){
      var result=copy(preferences);
      ['desktop','mobile'].forEach(function(profile){
        var item=value[profile]&&value[profile].portatarga;if(!item)return;
        if(Object.keys(ranges).some(function(k){return typeof item[k]!=='number'||!Number.isFinite(item[k]);}))throw new Error('Posizioni della targa non valide.');
        Object.keys(ranges).forEach(function(k){result[profile][k]=bounded(k,item[k]);});
      });
      return result;
    };
    function changed(){dirty=true;motionVersion++;if(lastLayout)api.resize(lastLayout);stage.dispatchEvent(new CustomEvent('imprint-layout-change'));}
    api.applySettings=function(value){preferences=copy(value);changed();};
    api.updateItem=function(values){Object.keys(ranges).forEach(function(k){if(typeof values[k]==='number'&&Number.isFinite(values[k]))preferences[api.profile][k]=bounded(k,values[k]);});changed();};
    api.resetItem=function(){preferences[api.profile]=defaults(api.profile);changed();};
    api.select=function(value){selected=Boolean(value);holder.dataset.selected=String(selected);holder.style.zIndex=String(editing&&selected?20:2);};
    api.setEditing=function(value){
      editing=Boolean(value);holder.dataset.editing=String(editing);stop();position=target=0;cycle=false;paintMotion();api.select(selected);
    };
    api.capture=function(){
      if(!dirty||!loaded)return Promise.resolve(bitmap);
      if(capturePending)return capturePending;
      var version=motionVersion;
      capturePending=framing.then(async function(){
        if(!loaded)return bitmap;
        var image=await createImageBitmap(await viewer.toBlob({mimeType:'image/png'}));
        if(version!==motionVersion){image.close();return bitmap;}
        if(bitmap!==poster)bitmap.close();bitmap=image;dirty=false;return bitmap;
      }).catch(function(){return bitmap;}).finally(function(){capturePending=null;});
      return capturePending;
    };
    api.resize=function(next){
      lastLayout=next;api.profile=next.width<600?'mobile':'desktop';
      var item=preferences[api.profile],baseWidth=Math.min(next.width*(next.width<600?.48:.29),320),baseHeight=baseWidth/aspect;
      var width=baseWidth*item.size/100,height=width/aspect;angle=item.angle;
      layout={width:width,height:height,x:next.width/2+next.productWidth*item.x/100,y:next.logoBottom-baseHeight*.35+next.productHeight*item.y/100};
      Object.assign(holder.style,{left:(layout.x-width/2)+'px',top:(layout.y-height/2)+'px',width:width+'px',height:height+'px'});
      holder.dataset.x=String(item.x);holder.dataset.y=String(item.y);holder.dataset.size=String(item.size);holder.dataset.angle=String(angle);
      dirty=true;stage.dispatchEvent(new CustomEvent('imprint-layout-resize'));
    };
    api.render=function(time,live,capturing){
      var p=Math.max(0,Math.min(1,(time-api.startMs)/api.durationMs));
      var state=time<api.startMs?'waiting':p<.46?'approaching':p<1?'impact':'landed';
      if(holder.dataset.state!==state){
        if(state==='waiting'){delete holder.dataset.arrivalMs;delete holder.dataset.impactMs;}
        if(state==='approaching')holder.dataset.arrivalMs=String(Math.round(time));
        if(state==='impact')holder.dataset.impactMs=String(Math.round(time));
      }
      if(holder.dataset.state!==state)holder.dataset.state=state;if(stage.dataset.plateState!==state)stage.dataset.plateState=state;
      var nextVisible=Boolean(live&&state!=='waiting');
      if(nextVisible!==visible){visible=nextVisible;frozen=!visible;if(!visible)stop();else wake();}
      if(visible&&frozen&&!capturing){frozen=false;wake();}
      var off=!visible||state!=='landed';
      if(holder.dataset.visible!==String(visible))holder.dataset.visible=String(visible);if(holder.inert!==off)holder.inert=off;if(hit.disabled!==off)hit.disabled=off;
      if(!layout||state==='waiting'){holder.style.opacity='0';return;}
      var scaleX=1,scaleY=1,x=0,y=0,tilt=angle,rotationX=0,blur=5,shadowY=5;
      if(p<.46){
        var flight=Math.pow(p/.46,2.6),distance=1-flight;
        scaleX=scaleY=1+2.25*distance;x=-layout.width*.08*distance;y=-layout.height*.85*distance;
        tilt=angle-14*distance;rotationX=28*distance;blur=5+23*distance;shadowY=5+17*distance;
      }else if(p<1){
        var q=(p-.46)/.54,bounce=Math.sin(q*Math.PI*3)*Math.exp(-q*6);
        scaleX=1+.09*bounce;scaleY=1-.16*bounce;y=4*bounce;tilt=angle+.8*bounce;
      }
      holder.style.opacity=String(Math.min(1,p/.10));
      holder.style.transform='perspective(720px) translate3d('+x+'px,'+y+'px,0) rotateX('+rotationX+'deg) rotateZ('+tilt+'deg) scale('+scaleX+','+scaleY+')';
      holder.style.filter='drop-shadow(0 '+shadowY+'px '+blur+'px rgba(0,30,48,.30))';
    };
    api.getBounds=function(){
      if(!layout)return{left:0,top:0,right:0,bottom:0};
      var a=Math.abs(angle)*Math.PI/180,w=(layout.width*Math.cos(a)+layout.height*Math.sin(a))*.5+14,h=(layout.height*Math.cos(a)+layout.width*Math.sin(a))*.5+14;
      return{left:layout.x-w,top:layout.y-h,right:layout.x+w,bottom:layout.y+h};
    };
    api.draw=function(context){
      if(!layout||!bitmap.width)return;
      context.save();context.translate(layout.x,layout.y);context.rotate(angle*Math.PI/180);context.filter='drop-shadow(0 5px 5px rgba(0,30,48,.30))';
      context.drawImage(bitmap,-layout.width/2,-layout.height/2,layout.width,layout.height);context.restore();
    };
    api.reset=function(){stop();position=target=0;cycle=false;paintMotion();api.render(0,false);};
    hit.style.clipPath=window.IMPRINT_MODEL_SHAPES.portatarga;
    hit.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse'&&!editing)activate(1,false);});
    hit.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse'&&!editing&&!cycle)activate(0,false);});
    hit.addEventListener('click',function(){if(!editing)api.play();});
    hit.addEventListener('pointerdown',function(e){
      if(!editing||e.button)return;e.preventDefault();down={x:e.clientX,y:e.clientY,item:api.getItem()};
      api.select(true);stage.dispatchEvent(new CustomEvent('imprint-gadget-select',{detail:'portatarga'}));hit.setPointerCapture(e.pointerId);
    });
    hit.addEventListener('pointermove',function(e){if(!down||!editing)return;e.preventDefault();api.updateItem({x:down.item.x+(e.clientX-down.x)/lastLayout.productWidth*100,y:down.item.y+(e.clientY-down.y)/lastLayout.productHeight*100});});
    function endDrag(e){down=null;if(hit.hasPointerCapture(e.pointerId))hit.releasePointerCapture(e.pointerId);}
    hit.addEventListener('pointerup',endDrag);hit.addEventListener('pointercancel',endDrag);
    hit.addEventListener('keydown',function(e){
      if(!editing||!/^Arrow/.test(e.key))return;e.preventDefault();var item=api.getItem(),step=e.shiftKey?2:.2;
      api.updateItem({x:item.x+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:item.y+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)});
    });
    async function onLoad(){
      framing=(async function(){
        viewer.autoRotate=false;viewer.animationName='Gira';viewer.pause();viewer.currentTime=0;
        if(window.IMPRINT_HAS_3D){
          await viewer.updateComplete;await viewer.updateFraming();
          viewer.minCameraOrbit='auto auto '+camera.radius*.2+'m';viewer.maxCameraOrbit='auto auto '+camera.radius*4+'m';
          viewer.minFieldOfView='1deg';viewer.maxFieldOfView='120deg';
          viewer.cameraTarget=camera.target.map(function(v){return v+'m';}).join(' ');
          viewer.cameraOrbit='0deg '+camera.polar+'deg '+camera.radius+'m';viewer.fieldOfView=camera.fov+'deg';
          await viewer.updateComplete;viewer.jumpCameraToGoal();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
        }
        loaded=true;holder.dataset.modelReady='true';holder.dataset.renderer=window.IMPRINT_HAS_3D?'model-viewer':'frames';paintMotion();
      })().catch(function(){viewer.hidden=true;holder.dataset.modelReady='false';holder.dataset.renderer='poster';});
      await framing;resolveModel();
      api.capture().then(function(){holder.dispatchEvent(new CustomEvent('imprint-plate-ready',{bubbles:true}));});
    }
    viewer.addEventListener('load',onLoad,{once:true});
    viewer.addEventListener('error',function(){viewer.hidden=true;holder.dataset.modelReady='false';holder.dataset.renderer='poster';resolveModel();});
    holder.dataset.renderer=window.IMPRINT_HAS_3D?'preparing':'frames';holder.dataset.animation='Gira';
    if(!window.IMPRINT_HAS_3D)window.ImprintFrameModels(holder);else if(viewer.loaded)onLoad();
    document.addEventListener('visibilitychange',function(){if(document.hidden)stop();else wake();});
    reduced.addEventListener('change',function(){if(reduced.matches){stop();position=target=0;cycle=false;paintMotion();}});
    api.reset();
  };

  // Older five-gadget JSON files stay valid; the plate shares their desktop/mobile storage.
  window.ImprintHeroLayout=function(gadgets,plate){
    var api=this;Object.defineProperty(api,'profile',{get:function(){return gadgets.profile;}});
    api.getSettings=function(){var value=gadgets.getSettings(),extra=plate.getSettings();['desktop','mobile'].forEach(function(p){value[p].portatarga=extra[p];});return value;};
    api.getItem=function(name){return name==='portatarga'?plate.getItem():gadgets.getItem(name);};
    api.updateItem=function(name,values){if(name==='portatarga')plate.updateItem(values);else gadgets.updateItem(name,values);};
    api.select=function(name){gadgets.select(name);plate.select(name==='portatarga');};
    api.resetItem=function(name){if(name==='portatarga')plate.resetItem();else gadgets.resetItem(name);};
    api.resetProfile=function(){gadgets.resetProfile();plate.resetItem();};
    api.replaceSettings=function(value){if(!value||value.version!==1||!value.desktop||!value.mobile)throw new Error('File posizioni non valido.');var extra=plate.validateSettings(value);gadgets.replaceSettings(value);plate.applySettings(extra);};
    api.playAnimation=function(name){if(name==='portatarga')plate.play();};
  };
})();
