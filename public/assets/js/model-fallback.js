(function () {
  'use strict';
  // The frame renderer uses the same GLBs and animation timelines when WebGL is unavailable.
  window.ImprintFrameModels = function (layer) {
    var clips = {cervello:'Fulmini',borraccia:'Svita',notebook:'',scatola:'Apri',paperella:'Squish',gatto:'Gatto',portatarga:'Gira'};
    layer.querySelectorAll('model-viewer').forEach(function (viewer) {
      var name = viewer.parentElement.dataset.gadget;
      var assetVersion=window.IMPRINT_FRAME_VERSIONS[name];
      var canvas = document.createElement('canvas'), context = canvas.getContext('2d');
      var metadata, atlas, current = 0, orbit = 0, rotating = false, frame = 0, last = 0, down = null;
      canvas.className = 'model-frames'; canvas.setAttribute('aria-hidden','true'); viewer.prepend(canvas);
      viewer.dataset.renderer = 'frames';
      function draw() {
        if (!atlas || !metadata) return;
        var ratio = Math.min(devicePixelRatio || 1, 2);
        var w = Math.max(1, Math.round(viewer.clientWidth * ratio)), h = Math.max(1, Math.round(viewer.clientHeight * ratio));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        context.clearRect(0,0,w,h);
        var count = metadata.count, position = name === 'notebook' ? ((orbit % count) + count) % count : Math.max(0,Math.min(count-1,current / metadata.duration * (count-1)));
        var a = Math.floor(position), b = name === 'notebook' ? (a+1)%count : Math.min(count-1,a+1), mix = position-a;
        var scale = h / metadata.size[1], iw = metadata.size[0]*scale;
        function paint(index, opacity) {
          context.globalAlpha = opacity;
          context.drawImage(atlas, index%metadata.columns*metadata.size[0], Math.floor(index/metadata.columns)*metadata.size[1], metadata.size[0],metadata.size[1],(w-iw)/2,0,iw,h);
        }
        context.globalCompositeOperation = 'source-over'; paint(a,1-mix);
        if (mix>.001) { context.globalCompositeOperation = 'lighter'; paint(b,mix); }
        context.globalAlpha=1;context.globalCompositeOperation='source-over';
        viewer.dataset.frame = position.toFixed(2);
      }
      function tick(now) {
        frame=0;if(!rotating||document.hidden)return;
        if(last)orbit+=(now-last)/1000*18/360*metadata.count;
        last=now;draw();viewer.dispatchEvent(new CustomEvent('camera-change'));
        frame=requestAnimationFrame(tick);
      }
      Object.defineProperties(viewer, {
        loaded:{get:function(){return Boolean(atlas&&metadata);}},
        availableAnimations:{get:function(){return clips[name]?[clips[name]]:[];}},
        duration:{get:function(){return metadata?metadata.duration:0;}},
        currentTime:{get:function(){return current;},set:function(value){current=Number(value)||0;draw();}},
        autoRotate:{get:function(){return rotating;},set:function(value){rotating=Boolean(value)&&name==='notebook';cancelAnimationFrame(frame);frame=0;last=0;if(rotating&&metadata)frame=requestAnimationFrame(tick);}}
      });
      viewer.pause=function(){};
      viewer.resetTurntableRotation=function(angle){orbit=(Number(angle)||0)/Math.PI/2*(metadata?metadata.count:24);draw();viewer.dispatchEvent(new CustomEvent('camera-change'));};
      viewer.toBlob=function(){draw();return new Promise(function(resolve,reject){canvas.toBlob(function(blob){blob?resolve(blob):reject(new Error('Snapshot non disponibile'));},'image/png');});};
      viewer.rotateBy=function(angle){orbit+=angle/Math.PI/2*(metadata?metadata.count:24);draw();viewer.dispatchEvent(new CustomEvent('camera-change'));};
      new ResizeObserver(draw).observe(viewer);
      Promise.all([
        fetch('assets/model-frames/'+name+'.json?v='+assetVersion).then(function(response){if(!response.ok)throw new Error('Fotogrammi non disponibili');return response.json();}),
        new Promise(function(resolve,reject){var image=new Image();image.onload=function(){resolve(image);};image.onerror=reject;image.src='assets/model-frames/'+name+'.webp?v='+assetVersion;})
      ]).then(function(values){metadata=values[0];atlas=values[1];draw();viewer.dispatchEvent(new Event('load'));if(rotating)frame=requestAnimationFrame(tick);}).catch(function(){viewer.dispatchEvent(new CustomEvent('error',{detail:{type:'frame-load'}}));});
      document.addEventListener('visibilitychange',function(){last=0;if(document.hidden){cancelAnimationFrame(frame);frame=0;}else if(rotating&&metadata)frame=requestAnimationFrame(tick);});
    });
  };
})();
