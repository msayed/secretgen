// Registers the service worker and keeps it current. External and same-origin, so the CSP needs no hash for it.
// The worker is generated with skipWaiting + clientsClaim (auto-update): a new build takes over at once,
// and an open page reloads so nobody keeps running a stale build of a security tool.
(function () {
  if (!('serviceWorker' in navigator)) return;
  var hadController = !!navigator.serviceWorker.controller;
  var reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController || reloading) {
      hadController = true; // first install: the page is already current
      return;
    }
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', function () {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(function (registration) {
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') registration.update().catch(function () {});
        });
      })
      .catch(function () {});
  });
})();
