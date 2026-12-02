(function () {
  'use strict';
  var trigger = document.getElementById('founder-trigger');
  if (!trigger) return;
  var touch = false, pinned = false;
  function show(open) {
    trigger.setAttribute('aria-expanded', String(open));
  }
  trigger.addEventListener('pointerenter', function (event) {
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') show(true);
  });
  trigger.addEventListener('pointerleave', function (event) {
    if (event.pointerType !== 'touch' && !pinned && !trigger.matches(':focus-visible')) show(false);
  });
  trigger.addEventListener('pointerdown', function (event) {
    touch = event.pointerType === 'touch';
  });
  trigger.addEventListener('focus', function () {
    if (trigger.matches(':focus-visible')) show(true);
  });
  trigger.addEventListener('blur', function () { pinned = false; show(false); });
  trigger.addEventListener('click', function (event) {
    if (touch || event.detail === 0) { pinned = !pinned; show(pinned); }
  });
  trigger.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { pinned = false; show(false); }
  });
  document.addEventListener('pointerdown', function (event) {
    if (!trigger.contains(event.target)) { pinned = false; show(false); }
  }, { passive: true });
})();
