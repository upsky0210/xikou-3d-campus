/* 封面先出來（學生 12-16 反映開啟 3D 校園要 30 秒左右）
 * 以前要等 3D 程式下載、校園蓋好、再現場拍一張封面，才看得到畫面；慢電腦光拍封面就要好幾秒。
 * 現在網頁一打開就秀事先拍好的封面圖（img/cover-wide.webp 寬螢幕、img/cover-tall.webp 手機直立），校園在後面繼續蓋。
 * 校園還沒蓋好就按了封面的按鈕：先顯示「準備中」，蓋好後 app.js 呼叫 __coverReady() 自動幫他按下去。
 * 圖和紙條位置在 js/cover-data.js，由 tools/make-cover.mjs 拍（改了建築外觀或封面紙條，記得重拍）。
 * 一般 script，比 app.js 早跑；用 ?room= ?go= ?pano= ?drill= 分享連結進來的不顯示封面（跟 app.js 一樣）。 */
(function () {
  var S = window.COVER_SHOT;
  var params = new URLSearchParams(location.search);
  if (!S || params.get('room') || params.get('go') || params.get('pano') || params.get('drill') || params.has('covershot')) return;
  var lang = params.get('lang');
  try { lang = lang || sessionStorage.getItem('campus-lang'); } catch (e) { /* 私密模式 */ }
  var EN = lang === 'en';
  var cv = document.getElementById('cover'), img = cv.querySelector('img'), box = cv.querySelector('.tags');

  // 用哪一張、圖放在畫面哪裡（等比例縮放整張放得下；寬螢幕靠右，左邊留給文字。背景跟圖的底色一樣，看不出邊）
  var place = { k: 0, x: 0, y: 0, s: null };
  function layout() {
    var W = innerWidth, H = innerHeight;
    if (!W || !H) return;
    var s = W / H > 1.15 ? S.wide : S.tall;
    if (img.getAttribute('src') !== s.img) img.src = s.img;
    var k = Math.min(W / s.w, H / s.h), dw = s.w * k, dh = s.h * k;
    place = { k: k, x: s === S.wide ? W - dw : (W - dw) / 2, y: (H - dh) / 2, s: s, dw: dw, dh: dh };
    img.style.cssText = 'left:' + place.x + 'px;top:' + place.y + 'px;width:' + dw + 'px;height:' + dh + 'px';
    var p = pos();
    box.querySelectorAll('.ctag').forEach(function (b) {
      var q = p[+b.dataset.i];
      if (q) { b.style.left = q[0].toFixed(2) + '%'; b.style.top = q[1].toFixed(2) + '%'; }
    });
  }
  // 紙條在畫面上的位置（%）：app.js 的 openCover 也用這個
  function pos() {
    return place.s.pos.map(function (q) {
      return [(place.x + q[0] / 100 * place.dw) / innerWidth * 100, (place.y + q[1] / 100 * place.dh) / innerHeight * 100];
    });
  }
  window.__coverPos = function () { layout(); return place.s ? pos() : null; };

  // 先把封面上的英文換好（app.js 之後的 applyStaticLang 會沿用 data-zh）
  if (EN) {
    cv.querySelectorAll('[data-en]').forEach(function (el) { if (el.dataset.zh === undefined) el.dataset.zh = el.innerHTML; el.innerHTML = el.dataset.en; });
    cv.querySelectorAll('[data-en-alt]').forEach(function (el) { if (el.dataset.zhAlt === undefined) el.dataset.zhAlt = el.getAttribute('alt') || ''; el.setAttribute('alt', el.dataset.enAlt); });
    cv.querySelectorAll('.langBtn').forEach(function (b) { b.textContent = '中文'; });
  }
  // 登入鈕：登入功能還沒載入好以前按了沒反應，先寫清楚；這台電腦上次有登入（campus-signed-in）就寫「登入中」，好了由 auth.js 換掉
  var lb = cv.querySelector('[data-act=login]'), was = false;
  try { was = !!localStorage.getItem('campus-signed-in'); } catch (e) { /* 私密模式 */ }
  lb.dataset.zh = was ? '⏳ 登入中，請稍等…' : '⏳ 登入準備中…';
  lb.dataset.en = was ? '⏳ Signing in, please wait…' : '⏳ Getting sign-in ready…';
  lb.innerHTML = EN ? lb.dataset.en : lb.dataset.zh;
  lb.disabled = true;
  cv.hidden = false;
  var loading = document.getElementById('loading');
  if (loading) loading.style.display = 'none';            // 先藏起來就好（boot.js 出錯時會自己拿掉、改顯示提示）
  layout();
  var sp = S.spots, T = function (zh, en) { return EN ? en : zh; }, p0 = pos();
  box.innerHTML = sp.map(function (s, i) {
    return '<button class="ctag" data-i="' + i + '" style="left:' + p0[i][0].toFixed(2) + '%;top:' + p0[i][1].toFixed(2) + '%;--acc:' + s.acc + ';--lift:' + (s.lift || 44) + 'px;--dx:' + (s.dx || 0) + 'px">'
      + '<b>' + T(s.title, s.en) + '</b><small>' + T(s.sub, s.title) + '</small></button>';
  }).join('');
  cv.querySelector('.list').innerHTML = sp.map(function (s, i) { return '<button data-i="' + i + '" style="--acc:' + s.acc + '">' + T(s.title, s.en) + '</button>'; }).join('');
  var timer = 0;
  addEventListener('resize', function () { if (cv.hidden) return; clearTimeout(timer); timer = setTimeout(layout, 100); });

  // 校園還沒好就按了按鈕：記下來，好了再按（製作資訊裡的連結照常）
  var pending = null, wait = null;
  cv.addEventListener('click', function (e) {
    if (window.__campusBooted) return;
    var b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation(); e.preventDefault();
    if (b.classList.contains('langBtn')) return;          // 換語言等校園好了再按
    // 記「哪一顆」而不是按鈕本身：app.js 好了會重做紙條按鈕
    pending = b.dataset.act ? '[data-act="' + b.dataset.act + '"]'
      : b.dataset.i !== undefined ? (b.closest('.tags') ? '.tags' : '.list') + ' [data-i="' + b.dataset.i + '"]'
      : b.classList.contains('go') ? '.guide .go' : null;
    if (!wait) {
      wait = document.createElement('p');
      wait.className = 'coverWait';
      cv.querySelector('.intro').appendChild(wait);
    }
    wait.textContent = T('⏳ 校園還在準備中，好了會自動帶你進去…', '⏳ The campus is still loading. You will go in automatically when it is ready…');
  }, true);
  window.__coverReady = function () {
    if (wait) wait.remove();
    var b = pending && cv.querySelector(pending); pending = null;
    if (b && !cv.hidden) b.click();
  };
})();
