// 起動スクリプト。Three.js とモデルを読み込んでから game.js を起動し、
// 失敗したら原因を画面下に出す。操作説明ではなくエラー表示なので CLAUDE.md のルールの対象外。
(function () {
  var shown = false;
  function showErr(msg) {
    var el = document.getElementById('loadErr');
    if (!el) return;
    var ua = (navigator.userAgent.match(/(Chrome|CriOS|Version)\/[\d.]+/) || [''])[0];
    var wv = /; wv\)/.test(navigator.userAgent) ? ' WebView' : '';
    el.textContent = '⚠ ' + msg + ' [' + ua + wv + ']';
    el.style.display = 'block';
    shown = true;
  }
  window.__showErr = showErr;
  window.addEventListener('error', function (e) {
    if (e.target && e.target.tagName === 'SCRIPT') return; // スクリプト読み込み失敗は下で個別に扱う
    showErr(e.message || 'script error');
  });
  window.addEventListener('unhandledrejection', function (e) {
    showErr(String((e.reason && e.reason.message) || e.reason));
  });

  // WebGL が使えるか
  try {
    var c = document.createElement('canvas');
    if (!(c.getContext('webgl2') || c.getContext('webgl'))) showErr('WebGL が使えません');
  } catch (err) { showErr('WebGL: ' + err.message); }

  // スクリプトを順番に読み込む。ES モジュールは使わない（Claude の Android アプリの
  // WebView ではモジュールが読み込めないため）。Three.js は CDN を 2 つ試す。
  var THREE_URLS = [
    'https://cdn.jsdelivr.net/npm/three@0.159.0/build/three.min.js',
    'https://unpkg.com/three@0.159.0/build/three.min.js'
  ];
  function load(urls, i, done, fail) {
    var s = document.createElement('script');
    s.src = urls[i];
    s.async = false;
    s.onload = done;
    s.onerror = function () { if (i + 1 < urls.length) load(urls, i + 1, done, fail); else fail(); };
    document.body.appendChild(s);
  }
  load(THREE_URLS, 0, function () {
    // 古いファイルがキャッシュに残って、新しい index.html と食い違わないように毎回取り直す
    var v = '?v=' + Date.now();
    load(['src/models.js' + v], 0, function () {
      function startGame() {
        load(['src/game.js' + v], 0, function () {}, function () { showErr('game.js を読み込めません'); });
      }
      function useFallback(err) {
        console.warn('従来のキャラクターモデルを使用します', err);
        startGame();
      }
      load(['src/vendor/GLTFLoader.js' + v], 0, function () {
        if (location.protocol === 'file:') {
          // file:// では fetch が隣の GLB を読めないので、同じデータをスクリプトで読み込む。
          load(['glb/characters.file.js' + v], 0, function () {
            window.WSM.loadCreatures(window.WS_CHARACTER_GLBS).then(startGame, useFallback);
            delete window.WS_CHARACTER_GLBS;
          }, function () { useFallback('characters.file.js を読み込めません'); });
        } else {
          window.WSM.loadCreatures().then(startGame, useFallback);
        }
      }, function () { useFallback('GLTFLoader.js を読み込めません'); });
    }, function () { showErr('models.js を読み込めません'); });
  }, function () { showErr('Three.js を読み込めません'); });

  setTimeout(function () {
    if (!window.__ws && !shown) showErr('ゲームを読み込めませんでした（タイムアウト）');
  }, 10000);
})();
