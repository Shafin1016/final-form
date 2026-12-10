/* Developer-only pages (move gallery, previews, standalone cutscenes): players who open one are sent home.
   Unlock a browser once by opening any of these pages with #dev=<key> (key in .env.dev-unlock, never committed).
   Cutscenes inside the game (an iframe) and local servers always play. This keeps players out; it is not real security. */
(function () {
  var KEY_HASH = 'c9ae58a170139c97e22016d9a393e51850dc7a937500713add9cff48ebc62cf4';
  var root = document.documentElement;
  if (window.top !== window || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  try { if (localStorage.getItem('ff_dev') === '1') return; } catch (e) {}
  root.style.visibility = 'hidden';
  var home = location.pathname.replace(/\/(cut\/)?[^\/]*$/, '/');
  var m = location.hash.match(/dev=([\w-]+)/);
  if (!m || !window.crypto || !crypto.subtle) { location.replace(home); return; }
  crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1])).then(function (buf) {
    var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    if (hex !== KEY_HASH) { location.replace(home); return; }
    try { localStorage.setItem('ff_dev', '1'); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.search);
    root.style.visibility = '';
  }, function () { location.replace(home); });
})();
