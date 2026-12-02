(function () {
  'use strict';
  var collage = document.getElementById('social-collage');
  if (!collage) return;
  var entries = Array.from(collage.querySelectorAll('.social-model'));
  entries.forEach(function (holder) {
    var viewer = holder.querySelector('model-viewer');
    var link = holder.querySelector('.social-link');
    var shape = window.IMPRINT_MODEL_SHAPES[holder.dataset.socialModel];
    if (link && shape) link.style.clipPath = shape;
    async function loaded() {
      if (holder.dataset.loaded === 'true' || holder.dataset.preparing === 'true') return;
      holder.dataset.preparing = 'true';
      try {
        viewer.autoRotate = false;
        if (viewer.availableAnimations && viewer.availableAnimations.length) {
          viewer.animationName = viewer.availableAnimations[0];
          viewer.pause(); viewer.currentTime = 0;
        }
        if (holder.dataset.socialModel === 'cervello' && window.IMPRINT_HAS_3D) {
          // Fit this decorative instance to its actual rest-pose dimensions.
          // The entrance brain keeps its separate lightning-aware framing.
          await viewer.updateComplete;
          await viewer.updateFraming();
          var dimensions = viewer.getDimensions();
          var diagonal = Math.hypot(dimensions.x, dimensions.y, dimensions.z);
          if (!Number.isFinite(diagonal) || diagonal <= 0) throw new Error('Invalid brain bounds');
          var radius = diagonal * .5 / Math.sin(Math.PI / 12) * 1.08;
          viewer.minCameraOrbit = 'auto auto ' + (radius * .25) + 'm';
          viewer.maxCameraOrbit = 'auto auto ' + (radius * 4) + 'm';
          viewer.minFieldOfView = '1deg'; viewer.maxFieldOfView = '120deg';
          viewer.fieldOfView = '30deg';
          viewer.cameraTarget = 'auto auto auto';
          viewer.cameraOrbit = '0deg 84deg ' + radius + 'm';
          await viewer.updateComplete;
          viewer.jumpCameraToGoal();
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          viewer.dataset.socialFraming = 'bounds-fit';
          viewer.dataset.socialCameraRadius = viewer.getCameraOrbit().radius.toFixed(5);
          viewer.dataset.socialFieldOfView = Number(viewer.getFieldOfView()).toFixed(3);
        }
        holder.dataset.loaded = 'true';
        collage.dataset.modelsLoaded = String(entries.filter(function (entry) { return entry.dataset.loaded === 'true'; }).length);
      } catch (error) {
        viewer.hidden = true;
        holder.dataset.loaded = 'false';
        holder.dataset.framing = 'poster';
      } finally {
        delete holder.dataset.preparing;
      }
    }
    viewer.addEventListener('load', loaded);
    viewer.addEventListener('error', function () { viewer.hidden = true; holder.dataset.loaded = 'false'; });
    if (viewer.loaded) loaded();
  });
  if (!window.IMPRINT_HAS_3D) window.ImprintFrameModels(collage);
  function visibility() {
    var rect = collage.getBoundingClientRect();
    collage.dataset.visible = String(!document.hidden && rect.bottom > -100 && rect.top < innerHeight + 100);
  }
  new IntersectionObserver(visibility, { rootMargin: '100px 0px' }).observe(collage);
  document.addEventListener('visibilitychange', visibility);
  visibility();
})();
