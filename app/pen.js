/* PASSAGE 外挂层：Apple Pencil 划词高亮，手指照常滚动/翻页 */
(function () {
  var ifr = document.getElementById('app');
  var hud = document.getElementById('hud');
  var KEY = 'zyz-pen-highlights.v1';
  var d = null, mid = null, dragged = false, startRange = null, hudTimer = 0;

  function toast(msg) {
    if (!hud) return;
    hud.textContent = msg;
    hud.className = 'on';
    clearTimeout(hudTimer);
    hudTimer = setTimeout(function () { hud.className = ''; }, 1600);
  }

  function store() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-600))); } catch (e) { }
  }
  function pageKey() {
    try { return (d.location.hash || '') + '|' + (d.body.innerText || '').replace(/\s+/g, ' ').slice(0, 90); } catch (e) { return ''; }
  }

  /* 钻到最里面那个"有内容"的同源文档：wrapper -> 签名页(gate) -> 应用(srcdoc) */
  function deepest() {
    var doc = null;
    try { doc = ifr.contentDocument; } catch (e) { return null; }
    for (var i = 0; i < 4 && doc; i++) {
      var f = doc.querySelector('iframe');
      if (!f) break;
      var nd = null;
      try { nd = f.contentDocument || (f.contentWindow && f.contentWindow.document); } catch (e) { break; }
      if (!nd || !nd.body) break;
      if (nd.getElementsByTagName('*').length < 20) break;   /* 空壳/辅助 iframe，停在上一层 */
      doc = nd;
    }
    return doc;
  }

  function caretRange(x, y) {
    if (d.caretRangeFromPoint) return d.caretRangeFromPoint(x, y);
    if (d.caretPositionFromPoint) {
      var p = d.caretPositionFromPoint(x, y);
      if (!p) return null;
      var r = d.createRange();
      r.setStart(p.offsetNode, p.offset); r.collapse(true);
      return r;
    }
    return null;
  }

  function rectsOfSelection() {
    var sel = d.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    var range = sel.getRangeAt(0);
    var out = [], rects = range.getClientRects();
    var sy = (d.scrollingElement ? d.scrollingElement.scrollTop : d.documentElement.scrollTop) || 0;
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      if (r.width < 4 || r.height < 6) continue;
      out.push({ x: r.left, y: r.top + sy, w: r.width, h: r.height });
    }
    if (!out.length) return null;
    return { rects: out, text: sel.toString().slice(0, 200) };
  }

  function draw(item) {
    for (var i = 0; i < item.rects.length; i++) {
      var r = item.rects[i];
      var el = d.createElement('img');
      el.className = 'zyz-pen-hl';
      el.setAttribute('alt', '');
      el.style.left = r.x + 'px';
      el.style.top = r.y + 'px';
      el.style.width = r.w + 'px';
      el.style.height = r.h + 'px';
      d.body.appendChild(el);
    }
  }

  function restore() {
    var list = store(), k = pageKey(), n = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i].k === k) { try { draw(list[i]); n++; } catch (e) { } }
    }
    return n;
  }

  /* 笔点到的那个"词/字"的范围：一碰就有，不用拖 */
  function wordRangeAt(x, y) {
    var r = caretRange(x, y);
    if (!r) return null;
    var n = r.startContainer;
    if (!n || n.nodeType !== 3) return r;          /* 落在元素上，先按原始 caret 处理 */
    var t = n.nodeValue || '', i = r.startOffset;
    var isWord = function (ch) { return /[A-Za-z0-9'’\-]/.test(ch); };
    var s = i, e = i;
    if (!isWord(t.charAt(i)) && i > 0 && isWord(t.charAt(i - 1))) { s = i - 1; e = i; }
    while (s > 0 && isWord(t.charAt(s - 1))) s--;
    while (e < t.length && isWord(t.charAt(e))) e++;
    if (e <= s) {                                    /* 中文/标点：取光标前后各一个字 */
      s = Math.max(0, i - 1); e = Math.min(t.length, i + 1);
      if (e <= s) return r;
    }
    var rr = d.createRange();
    rr.setStart(n, s); rr.setEnd(n, e);
    return rr;
  }

  /* 只有在"做题界面"里才允许高亮：首页/练习列表不碰 */
  function inRunner() {
    if (!d) return false;
    var r = d.querySelector('section.runner');
    if (!r) return false;
    if (r.hasAttribute('hidden')) return false;
    var rect = r.getBoundingClientRect();
    return rect.height > 100 && rect.width > 100;
  }

  function onDown(e) {
    if (e.pointerType !== 'pen') return;            /* 手指：完全放行，交给原页面滚动/翻页 */
    if (!inRunner()) { toast('高亮只在做题页生效'); return; }
    var tg = e.target;
    if (tg && tg.closest && tg.closest('button,input,textarea,select,label,a,[role="button"],[contenteditable]')) return;  /* 按钮/选项：笔照常点 */
    dragged = false;
    var r = wordRangeAt(e.clientX, e.clientY);
    if (!r) return;
    startRange = r;
    var sel = d.getSelection();
    sel.removeAllRanges(); sel.addRange(r);         /* 一落笔就出选区，抬手才变黄 */
    e.preventDefault(); e.stopPropagation();
  }

  function onMove(e) {
    if (!startRange || e.pointerType !== 'pen') return;
    var r = caretRange(e.clientX, e.clientY);
    if (!r) return;
    var sel = d.getSelection(), range = d.createRange();
    try {
      range.setStart(startRange.startContainer, startRange.startOffset);
      range.setEnd(r.startContainer, r.startOffset);
      if (range.collapsed) {
        range.setStart(r.startContainer, r.startOffset);
        range.setEnd(startRange.startContainer, startRange.startOffset);
      }
      sel.removeAllRanges(); sel.addRange(range);
      dragged = true;
    } catch (err) { }
    e.preventDefault(); e.stopPropagation();
  }

  function onUp(e) {
    if (!startRange) return;
    startRange = null;
    var got = rectsOfSelection();
    if (got) {                                       /* 点一下也算，不再要求拖动 */
      var item = { k: pageKey(), t: Date.now(), text: got.text, rects: got.rects };
      var list = store(); list.push(item); save(list);
      draw(item);
      toast('已高亮');
      /* 吞掉紧接着的 click，防止笔一碰顺手把原文里的东西点开 */
      var killClick = function (ev) {
        ev.stopPropagation(); ev.preventDefault();
        d.removeEventListener('click', killClick, true);
      };
      d.addEventListener('click', killClick, true);
    }
    var sel = d.getSelection();
    if (sel) sel.removeAllRanges();
    if (dragged) { e.preventDefault(); e.stopPropagation(); }
    dragged = false;
  }

  function attach() {
    mid = null;
    try { mid = ifr.contentDocument; } catch (e) { mid = null; }
    if (!mid || !mid.body) return;
    var gate = mid.getElementById('zyz-integrity-gate');
    var view = gate && gate.getAttribute('data-zyz-integrity-view');
    if (view !== 'ready') return;
    var inner = deepest();
    if (!inner || !inner.body) return;
    if (inner === d && d.isConnected) return;
    d = inner;
    d.addEventListener('pointerdown', onDown, true);
    d.addEventListener('pointermove', onMove, true);
    d.addEventListener('pointerup', onUp, true);
    d.addEventListener('pointercancel', onUp, true);
    var st = d.createElement('style');
    st.textContent = 'img.zyz-pen-hl{position:absolute;pointer-events:none;z-index:2147483000;border-radius:2px;' +
      'background:rgba(255,205,60,.38);box-shadow:inset 0 -1px 0 rgba(255,170,40,.55)}' +
      '::selection{background:rgba(120,90,160,.22)}';
    (d.head || d.documentElement).appendChild(st);
    if (inRunner()) {
      var n = restore();
      if (n) toast('笔＝高亮（' + n + ' 处已高亮）');
    }
  }

  ifr.addEventListener('load', function () { setTimeout(attach, 500); });
  setTimeout(attach, 1200);
  setInterval(attach, 2500);            /* 页面切换/重渲染后自动重新接管 */

  window.zyzPen = {
    info: function () {
      return JSON.stringify({
        inner: !!d, mid: !!mid, elems: d ? d.getElementsByTagName("*").length : 0,
        view: mid ? (function () { var g = mid.getElementById('zyz-integrity-gate'); return g ? g.getAttribute('data-zyz-integrity-view') : null; })() : null,
        marks: d ? d.querySelectorAll('img.zyz-pen-hl').length : 0,
        saved: store().length,
        pointer: ('PointerEvent' in window)
      });
    },
    clear: function () {
      save([]);
      if (d) { var n = d.querySelectorAll('img.zyz-pen-hl'); for (var i = 0; i < n.length; i++) n[i].remove(); }
      toast('已清除全部高亮');
    }
  };
})();
