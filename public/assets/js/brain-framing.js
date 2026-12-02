(function(){
  'use strict';
  // Fit from the renderer's real projected points, rather than assuming that a
  // requested field-of-view has already become its effective camera projection.
  window.ImprintBrainFitStep=function(head,effect,width,height,radius,reference){
    var span=Math.max.apply(null,head.map(function(p){return p.x;}))-Math.min.apply(null,head.map(function(p){return p.x;}));
    var ratio=span/(width*reference),effectRatio=0,depthSafe=true;
    effect.forEach(function(p){effectRatio=Math.max(effectRatio,Math.abs(p.x-width/2)/(width*.46),Math.abs(p.y-height/2)/(height*.46));if(p.z<-1||p.z>1)depthSafe=false;});
    var contained=effectRatio<=1&&depthSafe;
    var factor=Math.max(ratio,contained?0:effectRatio*1.04,depthSafe?0:2);
    return{radius:Math.max(.12,Math.min(10,radius*Math.max(.35,Math.min(3,factor)))),contained:contained,error:Math.abs(ratio-1),margin:1-effectRatio};
  };
  window.ImprintBrainFramer=function(viewer,metadata,onViewportScale){
    var api=this,preparing=null,pending=null,dirty=false,finished=false,headToHolderRatio=metadata.headWidthRatio*2;
    var groups={head:[],effect:[]};
    ['head','effect'].forEach(function(group){metadata[group].forEach(function(point,index){
      var marker=document.createElement('span'),name='hotspot-brain-frame-'+group+'-'+index;
      marker.slot=name;marker.dataset.position=point.map(function(v){return v+'m';}).join(' ');marker.dataset.normal='0m 0m 1m';marker.setAttribute('aria-hidden','true');
      Object.assign(marker.style,{width:'0',height:'0',opacity:'0',pointerEvents:'none'});viewer.appendChild(marker);groups[group].push(name);
    });});
    function frame(){return new Promise(function(resolve){requestAnimationFrame(resolve);});}
    async function settle(){await viewer.updateComplete;viewer.jumpCameraToGoal();await viewer.updateComplete;await frame();await frame();}
    function projected(group){return groups[group].map(function(name){var point=viewer.queryHotspot(name);return point&&point.canvasPosition;});}
    function measure(){
      var head=projected('head'),effect=projected('effect');
      if(head.concat(effect).some(function(p){return !p||!Number.isFinite(p.x)||!Number.isFinite(p.y);}))return null;
      var reference=headToHolderRatio*viewer.parentElement.clientWidth/viewer.clientWidth;
      return window.ImprintBrainFitStep(head,effect,viewer.clientWidth,viewer.clientHeight,viewer.getCameraOrbit().radius,reference);
    }
    async function prepare(){
      // Preserve the actual printed size already displayed by this device. Grow
      // the canvas around it to include the full animation, then fit the camera.
      await settle();
      var head=projected('head'),effect=projected('effect');
      for(var attempt=0;attempt<6&&head.concat(effect).some(function(p){return !p;});attempt++){await frame();head=projected('head');effect=projected('effect');}
      var viewportScale=2;
      if(head.concat(effect).every(function(p){return p&&Number.isFinite(p.x)&&Number.isFinite(p.y);})){
        var initialHeadRatio=(Math.max.apply(null,head.map(function(p){return p.x;}))-Math.min.apply(null,head.map(function(p){return p.x;})))/viewer.parentElement.clientWidth;
        headToHolderRatio=Math.max(.05,Math.min(2.2,initialHeadRatio));
        var extent=0;effect.forEach(function(p){extent=Math.max(extent,Math.abs(p.x-viewer.clientWidth/2)/(viewer.clientWidth*.44),Math.abs(p.y-viewer.clientHeight/2)/(viewer.clientHeight*.44));});
        viewportScale=Math.max(2,Math.min(8,Math.ceil(2*Math.max(1.15,extent*headToHolderRatio/initialHeadRatio*1.1)*10)/10));
      }
      Object.assign(viewer.style,{left:((1-viewportScale)*50)+'%',top:((1-viewportScale)*50)+'%',width:(viewportScale*100)+'%',height:(viewportScale*100)+'%'});
      viewer.dataset.viewportScale=String(viewportScale);viewer.dataset.brainBodyScale=headToHolderRatio.toFixed(5);onViewportScale(viewportScale);
      viewer.minCameraOrbit='auto auto 0.12m';viewer.maxCameraOrbit='auto auto 10m';
      viewer.minFieldOfView='0.1deg';viewer.maxFieldOfView='120deg';
      viewer.cameraTarget='0m 0m 0m';viewer.fieldOfView=metadata.referenceFov+'deg';
      // Include the expanded animation in model-viewer's framing bounds, too.
      viewer.currentTime=metadata.sampleTime;
      try{await viewer.updateComplete;await viewer.updateFraming();}finally{viewer.currentTime=0;}
      viewer.cameraOrbit='0rad '+(metadata.polar*Math.PI/180)+'rad '+metadata.referenceRadius.toFixed(8)+'m';
      await settle();
    }
    async function calibrate(){
      if(viewer.clientWidth<2||viewer.clientHeight<2)return;
      var result=null;
      for(var i=0;i<9;i++){
        await settle();result=measure();if(!result)continue;
        if(result.contained&&result.error<.02)break;
        viewer.cameraOrbit='0rad '+(metadata.polar*Math.PI/180)+'rad '+result.radius.toFixed(8)+'m';
      }
      await settle();result=measure();var automatic=false;
      if(!result||!result.contained){
        // Retain a true 3D result if a device cannot report annotation points.
        // The framing sphere was measured with the lightning fully expanded.
        viewer.cameraOrbit='0rad '+(metadata.polar*Math.PI/180)+'rad auto';await settle();
        viewer.cameraOrbit='0rad '+(metadata.polar*Math.PI/180)+'rad '+(viewer.getCameraOrbit().radius*1.10).toFixed(8)+'m';await settle();
        result=measure();automatic=true;
      }
      viewer.dataset.brainFraming=result&&result.contained?(automatic?'auto-contained':'contained'):'unverified';
      viewer.dataset.brainFramingError=result?result.error.toFixed(4):'unavailable';
      viewer.dataset.brainFramingMargin=result?result.margin.toFixed(4):'unavailable';
      viewer.dataset.effectiveFov=Number(viewer.getFieldOfView()).toFixed(3);
      viewer.dataset.cameraRadius=Number(viewer.getCameraOrbit().radius).toFixed(5);
      var headPoints=projected('head');
      if(headPoints.every(function(p){return p&&Number.isFinite(p.x);})){var actualWidth=Math.max.apply(null,headPoints.map(function(p){return p.x;}))-Math.min.apply(null,headPoints.map(function(p){return p.x;}));onViewportScale(Number(viewer.dataset.viewportScale),actualWidth/(viewer.parentElement.clientWidth*metadata.headWidthRatio*2));}
      finished=true;
    }
    api.fit=function(){
      dirty=true;if(pending)return pending;
      if(!preparing)preparing=prepare();
      pending=preparing.then(async function(){do{dirty=false;await calibrate();}while(dirty);}).catch(function(){viewer.dataset.brainFraming='unverified';}).finally(function(){pending=null;});
      return pending;
    };
    viewer.addEventListener('camera-change',function(){
      if(!finished||pending)return;var state=measure();if(state&&(!state.contained||state.error>.06&&viewer.dataset.brainFraming!=='auto-contained'))api.fit();
    });
  };
})();
