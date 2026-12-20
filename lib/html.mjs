import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { USER_AGENT, downloadFile, runPool, safeName } from './util.mjs';

/* ------------------------------------------------------------------ */
/*  Shared styles and browser code                                     */
/* ------------------------------------------------------------------ */

const CSS = `
:root{--paper:#f6f1e8;--card:#fffdf9;--ink:#2a231c;--muted:#76695c;--line:#e3d8c6;--accent:#0e4a8a;--accent-2:#2563eb;--accent-soft:#eaf1fb;--ok:#15803d;--bad:#b91c1c;--ok-bg:#ecf7ef;--bad-bg:#fdf0ef;--gold:#b08a52;--radius:16px}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font-family:"Microsoft YaHei UI","PingFang SC","Noto Sans SC",system-ui,sans-serif;color:var(--ink);background:var(--paper);line-height:1.75;font-size:14.5px;-webkit-font-smoothing:antialiased;display:flex;flex-direction:column}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
button{font:inherit}
.skip{position:absolute;left:-9999px;top:0;background:#fff;color:#000;padding:8px 12px;z-index:200}
.skip:focus{left:8px}
.topbar{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 28px;background:#143a7b;color:#fff;position:relative;z-index:30}
.topbar .brand{font-size:15px;font-weight:700;letter-spacing:.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:16px;min-width:0}
.topbar .brand span{font-weight:400;opacity:.85}
.topbar .back{color:#fff;font-size:13px;white-space:nowrap;border:1px solid rgba(255,255,255,.28);padding:4px 12px;border-radius:999px}
.topbar .back:hover{text-decoration:none;background:rgba(255,255,255,.1)}
.page{flex:1;min-height:0;display:flex;width:100%;max-width:1440px;margin:0 auto;padding:0 24px;gap:26px}
.toc{width:212px;flex:none;overflow-y:auto;padding:34px 10px 40px 0;border-right:1px solid var(--line)}
.toc-title{font-size:11px;letter-spacing:.16em;color:var(--muted);padding:0 12px 10px}
.toc nav{display:flex;flex-direction:column;gap:2px}
.toc a{display:flex;align-items:baseline;gap:10px;padding:9px 12px 9px 14px;color:#5b5045;border-left:2px solid transparent;font-size:13.5px;line-height:1.45;transition:background .15s,color .15s}
.toc a:hover{text-decoration:none;background:rgba(20,58,123,.05);color:var(--accent)}
.toc a .num{font-size:11px;font-weight:700;color:#9b8f7e;min-width:18px;letter-spacing:.03em}
.toc a.active{border-left-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:700}
.toc a.active .num{color:var(--accent)}
.toc-foot{margin-top:22px;padding:12px 12px 0;border-top:1px solid var(--line);font-size:11.5px;color:var(--muted);line-height:1.7}
.content{flex:1;min-width:0;overflow-y:auto;position:relative;padding:34px 16px 100px 4px;scrollbar-width:thin;scrollbar-color:#c9bba6 transparent}
.content::-webkit-scrollbar{width:8px}
.content::-webkit-scrollbar-thumb{background:#c9bba6;border-radius:8px}
.content::-webkit-scrollbar-track{background:transparent}
.hero{padding:4px 0 26px;border-bottom:1px solid var(--line);margin-bottom:8px}
.kicker{font-size:11.5px;letter-spacing:.16em;color:var(--accent);font-weight:700;text-transform:uppercase}
.hero h1{font-family:"Noto Serif SC","Songti SC",SimSun,serif;font-size:clamp(28px,4vw,42px);line-height:1.25;margin:8px 0 10px;letter-spacing:.01em;font-weight:800}
.hero .sub{color:#5f5447;font-size:14.5px;margin:0 0 12px}
.hero .meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.pill{display:inline-flex;align-items:center;font-size:12px;padding:3px 10px;border-radius:999px;background:var(--card);border:1px solid var(--line);color:#5e5347}
.hero .stats{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:9px 14px;min-width:116px;box-shadow:0 1px 2px rgba(60,40,10,.04)}
.stat b{display:block;font-size:19px;line-height:1.3;color:var(--ink);font-weight:800}
.stat span{font-size:11.5px;color:var(--muted);letter-spacing:.06em}
section.sec{padding:26px 0 14px;scroll-margin-top:12px}
.sec-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:0 0 6px}
.sec-no{font-family:Georgia,serif;font-size:13px;color:var(--gold);font-weight:700;letter-spacing:.08em}
.sec-head h2{font-family:"Noto Serif SC","Songti SC",SimSun,serif;font-size:25px;margin:0;line-height:1.3;font-weight:800}
.sec-desc{color:var(--muted);font-size:13px;margin:0 0 16px}
.overview-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
a.ov{display:block;border:1px solid var(--line);background:var(--card);border-radius:14px;padding:15px 16px;color:inherit;text-decoration:none;transition:border-color .15s ease,transform .15s ease,box-shadow .15s ease}
a.ov:hover{border-color:#c7b38f;transform:translateY(-1px);box-shadow:0 4px 12px rgba(80,55,20,.08);text-decoration:none}
a.ov .t{font-size:15px;font-weight:700;margin:0 0 4px;color:var(--ink);display:flex;justify-content:space-between;gap:8px;align-items:baseline}
a.ov .t em{font-style:normal;font-size:11px;color:var(--accent);font-weight:600;white-space:nowrap}
a.ov .d{font-size:12.5px;color:var(--muted);line-height:1.65;margin:0}
.tips{margin-top:14px;font-size:13px;color:#5c5044;line-height:1.9;padding:14px 18px;background:#f9f4eb;border:1px dashed #d9c9b2;border-radius:12px}
.empty{border:1px dashed #cfc0aa;background:rgba(255,253,249,.55);border-radius:14px;color:#776957;padding:22px 20px;font-size:13.5px;text-align:center}
details.acc{background:var(--card);border:1px solid var(--line);border-radius:14px;margin-bottom:12px;overflow:hidden;box-shadow:0 1px 3px rgba(70,45,10,.03)}
details.acc>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:13px 16px;font-weight:700;user-select:none;flex-wrap:wrap}
details.acc>summary::-webkit-details-marker{display:none}
details.acc>summary:hover{background:#fcf8f1}
.sum-idx{font-family:Georgia,serif;color:var(--gold);font-size:13px;min-width:24px}
.sum-name{flex:1;min-width:140px;font-size:14.5px}
.sum-meta{font-size:11.5px;color:var(--muted);font-weight:400;letter-spacing:.02em}
.chev{width:18px;text-align:center;color:#a2917c;font-size:12px;transition:transform .2s ease}
details.acc[open] .chev{transform:rotate(180deg)}
.acc-body{padding:4px 16px 16px;border-top:1px solid #eee3d2}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:13px;padding-top:14px}
.thumb{display:flex;flex-direction:column;padding:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff;cursor:zoom-in;text-align:left;font:inherit;color:inherit;transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease}
.thumb:hover{transform:translateY(-2px);box-shadow:0 6px 16px rgba(70,45,10,.13);border-color:#cbb892}
.thumb img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:#f3ebdf}
.thumb-meta{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 9px;font-size:11px;color:var(--muted);background:#fffdf9}
.thumb-meta b{font-weight:600;color:#5d5042;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pres-label{font-size:12px;color:var(--muted);margin:14px 0 0;padding-top:2px}
.pres-label b{color:#54483b}
.issues{margin:10px 0 0;padding:9px 12px;border-radius:9px;background:#fdf6e7;border:1px solid #f0dfbd;color:#86602b;font-size:12px;line-height:1.7}
.issues summary{cursor:pointer;font-weight:600}
.issues ul{margin:6px 0 0;padding-left:18px}
.quiz-meta{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:0 0 10px;line-height:1.7}
.quiz-meta b{color:#4d4236}
.qgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.qcard{background:#fffefb;border:1px solid var(--line);border-radius:12px;padding:13px 13px 14px;min-width:0;display:flex;flex-direction:column}
.qcard.ok{border-left:3px solid var(--ok)}
.qcard.bad{border-left:3px solid var(--bad)}
.q-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--muted);margin-bottom:8px;flex-wrap:wrap}
.q-top .q-left{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.q-top b{color:#3e342a;font-size:13px}
.tag{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;background:#f1e9db;color:#6c5b46;font-weight:500}
.q-res{font-weight:700;font-size:11.5px;padding:1px 8px;border-radius:999px}
.q-res.ok{color:#166534;background:#e6f4ea}
.q-res.bad{color:#991b1b;background:#fdecec}
.q-res.mid{color:#77614a;background:#f1e9de}
.qshape{position:relative;width:100%;max-width:450px;margin:0 auto;background:#fff;overflow:hidden;border:1px solid #efe7da;border-radius:6px}
.qshape img{position:absolute;display:block;max-width:none}
.qshape .bullet{position:absolute;display:flex;align-items:center;justify-content:center;color:#333;line-height:1;font-family:Arial,"Microsoft YaHei UI",sans-serif;border:1.5px solid currentColor;border-radius:50%;font-size:11px;box-sizing:border-box;background:#fff}
.qshape.missing{display:flex;align-items:center;justify-content:center;min-height:160px;padding:20px;text-align:center;font-size:12.5px;color:var(--muted);background:#fbf7f0;border-style:dashed}
.q-answer{display:flex;flex-wrap:wrap;gap:5px 16px;font-size:12.5px;color:#54483b;margin-top:9px;background:#faf7f2;border:1px solid #efe6d8;border-radius:8px;padding:7px 10px;line-height:1.65}
.q-answer .mine b{color:var(--bad)}
.q-answer.ok .mine b{color:var(--ok)}
.q-answer .ans b{color:var(--ok)}
.blank-rows{margin-top:9px;background:#faf7f2;border:1px solid #efe6d8;border-radius:8px;padding:4px 10px}
.blank-row{display:flex;flex-wrap:wrap;gap:5px 10px;align-items:baseline;font-size:12.5px;padding:6px 0;border-bottom:1px dashed #e7dccb}
.blank-row:last-child{border-bottom:0}
.blank-row .bl{color:var(--muted);min-width:44px}
.blank-row .ok{color:var(--ok);font-weight:700}
.blank-row .bad{color:var(--bad);font-weight:700}
.blank-row .ref{color:var(--muted);font-size:12px}
.exam-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px 18px 18px;margin-bottom:14px;box-shadow:0 2px 8px rgba(80,55,20,.04)}
.exam-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.exam-head h3{font-size:18px;margin:0 0 4px;line-height:1.4}
.exam-meta{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);line-height:1.7}
.exam-meta b{color:#4c4135;font-weight:700}
.score-badge{font-weight:800;border-radius:999px;padding:4px 12px;font-size:12.5px;white-space:nowrap}
.score-badge.has{background:#e7f4ea;color:#15653a;border:1px solid #c9e5d2}
.score-badge.none{background:#f3ede3;color:#776754;border:1px solid #e4d8c6}
.exam-desc{font-size:13px;color:#5d5143;background:#faf5ec;border:1px solid #eee2cf;border-radius:10px;padding:10px 13px;white-space:pre-wrap;line-height:1.75;margin:12px 0 0}
.notice{font-size:12.5px;line-height:1.7;color:#805a20;background:#fdf6e8;border:1px solid #f0dfbd;border-radius:10px;padding:9px 12px;margin-top:12px}
.exam-probs{display:flex;flex-direction:column;gap:12px;margin-top:14px}
.prob{border:1px solid #e9decc;border-radius:11px;padding:12px 14px;background:#fffefb}
.prob-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-bottom:8px}
.prob-head b{color:#3e342a;font-size:13px}
.prob-body{font-size:14.5px;line-height:1.8;color:#2d261f;overflow-wrap:anywhere}
.prob-body img{max-width:100%;height:auto;border-radius:6px;max-height:460px;object-fit:contain;background:#fff}
.prob-body p{display:inline;margin:0}
.opts{list-style:none;padding:0;margin:9px 0 0;display:flex;flex-direction:column;gap:4px}
.opt{font-size:14px;line-height:1.7;display:flex;gap:8px;align-items:flex-start;padding:5px 9px;border-radius:8px;border:1px solid transparent}
.opt .ol{font-weight:700;min-width:18px;color:#6b5a44}
.opt .ov{flex:1;min-width:0;overflow-wrap:anywhere}
.opt img{max-width:100%;height:auto;vertical-align:middle}
.opt.correct{background:var(--ok-bg);border-color:#c6e6cf}
.opt.wrong{background:var(--bad-bg);border-color:#f3c8c4}
.opt.correct .ol{color:var(--ok)}
.opt.wrong .ol{color:var(--bad)}
.opt-bit{font-size:11px;font-weight:700;margin-left:6px;white-space:nowrap}
.opt.correct .opt-bit{color:var(--ok)}
.opt.wrong .opt-bit{color:var(--bad)}
.answer-bar{margin-top:10px;padding:8px 11px;border-radius:8px;background:#faf7f2;border:1px solid #efe6d8;font-size:12.5px;display:flex;flex-wrap:wrap;gap:5px 16px;align-items:center;line-height:1.7}
.answer-bar.tone-ok .mine b{color:var(--ok)}
.answer-bar .mine b{color:var(--bad)}
.answer-bar .ans b{color:var(--ok)}
.answer-bar .pts{margin-left:auto;font-weight:700;color:#5c5044;white-space:nowrap}
.subjective{margin-top:10px;border-top:1px dashed #ece1d0;padding-top:9px}
.sub-title{font-size:12px;color:var(--muted);font-weight:600;margin-bottom:6px}
.answer-imgs{display:flex;flex-wrap:wrap;gap:9px;margin-top:6px}
.answer-imgs a{display:block;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff;line-height:0}
.answer-imgs img{width:120px;height:96px;object-fit:cover;display:block}
.table-wrap{overflow-x:auto;margin-top:12px;border:1px solid #eadfce;border-radius:10px}
table.res{border-collapse:collapse;width:100%;font-size:12.5px;min-width:520px;background:#fffefb}
table.res th{background:#f7f1e7;color:#5b4e3e;font-weight:700;text-align:left;padding:8px 10px;border-bottom:1px solid #eadfce;white-space:nowrap}
table.res td{padding:7px 10px;border-bottom:1px solid #f0e8dc;vertical-align:top;overflow-wrap:anywhere}
table.res tr:last-child td{border-bottom:0}
.foot{margin-top:40px;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;line-height:1.8}
.lightbox{position:fixed;inset:0;z-index:100;background:rgba(18,16,14,.93);display:none;align-items:center;justify-content:center;flex-direction:column;padding:24px}
.lightbox.open{display:flex}
.lightbox img{max-width:94vw;max-height:82vh;object-fit:contain;background:#fff;border-radius:6px;box-shadow:0 10px 40px rgba(0,0,0,.4)}
.lb-cap{color:#f1e8da;font-size:13px;margin-top:12px;text-align:center;padding:0 60px}
.lb-count{color:rgba(255,255,255,.6);font-size:12px;margin-top:2px}
.lb-btn{position:absolute;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:50%;width:44px;height:44px;font-size:24px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}
.lb-btn:hover{background:rgba(255,255,255,.22)}
#lbClose{top:20px;right:24px;font-size:22px}
#lbPrev{left:20px;top:50%;transform:translateY(-50%)}
#lbNext{right:20px;top:50%;transform:translateY(-50%)}
@media (max-width:900px){
  body{font-size:14px}
  .topbar{height:52px;padding:0 16px}
  .page{display:block;overflow-y:auto;padding:0 16px;-webkit-overflow-scrolling:touch}
  .toc{width:auto;border-right:0;border-bottom:1px solid var(--line);margin:0 -16px;padding:8px 16px;overflow-x:auto;overflow-y:hidden;white-space:nowrap;position:sticky;top:0;z-index:20;background:rgba(246,241,232,.96);backdrop-filter:blur(8px);scrollbar-width:none}
  .toc::-webkit-scrollbar{display:none}
  .toc-title,.toc-foot{display:none}
  .toc nav{flex-direction:row;gap:6px;display:inline-flex}
  .toc a{border-left:0;border-bottom:2px solid transparent;padding:6px 9px;white-space:nowrap;border-radius:8px 8px 0 0}
  .toc a.active{border-left-color:transparent;border-bottom-color:var(--accent);background:var(--accent-soft)}
  .content{overflow:visible;padding:22px 0 70px}
  .qgrid{grid-template-columns:1fr}
  .exam-card{padding:13px 13px 15px}
  .lb-btn{width:38px;height:38px;font-size:20px}
  #lbPrev{left:8px}
  #lbNext{right:8px}
  .lb-cap{padding:0 12px}
}
@media print{
  .topbar,.toc,.lightbox,.issues{display:none!important}
  html,body{height:auto;background:#fff;display:block}
  .page{display:block;max-width:none;padding:0;overflow:visible}
  .content{overflow:visible;padding:0}
  .thumb{break-inside:avoid}
}
`;

const PAGE_JS = `
(function () {
  var content = document.getElementById('content');
  var pageEl = document.getElementById('page');
  var mq = window.matchMedia('(max-width:900px)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var raf = 0;
  var anim = null;
  var pinnedId = null;
  var lastActive = '';
  function mobile() { return mq.matches; }
  function scroller() { return mobile() ? pageEl : content; }
  function sections() { return Array.prototype.slice.call(document.querySelectorAll('#content section.sec')); }
  function update() {
    raf = 0;
    var sc = scroller();
    if (!sc) return;
    var list = sections();
    // 滚动发生在这个容器里：桌面端是 #content，移动端是 #page。
    // 用容器顶部而不是视口顶部计算，否则桌面端（容器在 topbar 下方）会滞后。
    var threshold = sc.getBoundingClientRect().top + (mobile() ? 128 : 24);
    var current = list.length ? list[0].id : '';
    for (var i = 0; i < list.length; i++) {
      if (list[i].getBoundingClientRect().top <= threshold) current = list[i].id;
      else break;
    }
    // 页面已经滚到底时，靠后的几个区块可能永远到不了顶部。
    // 如果是点击目录后滚到底，就保持点击项；否则高亮最后一个区块。
    var atBottom = sc.scrollHeight - sc.clientHeight <= 3 || sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
    if (!atBottom && !anim) pinnedId = null;
    if (atBottom && list.length) {
      current = (pinnedId && document.getElementById(pinnedId)) ? pinnedId : list[list.length - 1].id;
    }
    var links = document.querySelectorAll('.toc a');
    var activeLink = null;
    for (var j = 0; j < links.length; j++) {
      var on = links[j].getAttribute('href') === '#' + current;
      links[j].classList.toggle('active', on);
      if (on) links[j].setAttribute('aria-current', 'location');
      else links[j].removeAttribute('aria-current');
      if (on) activeLink = links[j];
    }
    if (mobile() && activeLink && current !== lastActive) {
      var toc = document.querySelector('.toc');
      if (toc) {
        var left = activeLink.offsetLeft - (toc.clientWidth - activeLink.offsetWidth) / 2;
        try { toc.scrollTo({ left: Math.max(0, left), behavior: reduce.matches ? 'auto' : 'smooth' }); } catch (err) { toc.scrollLeft = Math.max(0, left); }
      }
    }
    lastActive = current;
  }
  function onScroll() { if (!raf) raf = requestAnimationFrame(update); }
  function stopAnim() { if (anim) { anim.cancelled = true; if (anim.frame) cancelAnimationFrame(anim.frame); anim = null; } }
  function interrupt() { pinnedId = null; stopAnim(); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function targetTop(el) {
    var sc = scroller();
    return sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
  }
  function scrollToId(id, instant) {
    var el = document.getElementById(id);
    if (!el) return;
    var sc = scroller();
    var max = Math.max(0, sc.scrollHeight - sc.clientHeight);
    var to = Math.min(max, Math.max(0, targetTop(el)));
    pinnedId = (to >= max - 1) ? id : null;
    stopAnim();
    if (instant || reduce.matches) { sc.scrollTop = to; update(); return; }
    var from = sc.scrollTop;
    var delta = to - from;
    if (Math.abs(delta) < 2) { sc.scrollTop = to; update(); return; }
    var dur = Math.min(520, Math.max(240, Math.abs(delta) * 0.35));
    var start = performance.now();
    var my = { cancelled: false, frame: 0 };
    anim = my;
    function step(now) {
      if (my.cancelled) return;
      var p = Math.min(1, (now - start) / dur);
      sc.scrollTop = from + delta * ease(p);
      if (p < 1) my.frame = requestAnimationFrame(step);
      else { anim = null; update(); }
    }
    my.frame = requestAnimationFrame(step);
  }
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var href = a.getAttribute('href') || '';
      if (href === '#' || a.closest('.lightbox')) return;
      var id = href.slice(1);
      if (!document.getElementById(id)) return;
      e.preventDefault();
      stopAnim();
      try { history.replaceState(null, '', '#' + id); } catch (err) {}
      scrollToId(id, false);
    });
  });
  content.addEventListener('wheel', interrupt, { passive: true });
  pageEl.addEventListener('wheel', interrupt, { passive: true });
  content.addEventListener('touchstart', interrupt, { passive: true });
  pageEl.addEventListener('touchstart', interrupt, { passive: true });
  content.addEventListener('scroll', onScroll, { passive: true });
  pageEl.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  var lb = document.getElementById('lightbox');
  var lbImg = document.getElementById('lbImg');
  var lbCap = document.getElementById('lbCap');
  var lbCount = document.getElementById('lbCount');
  var imgs = [];
  var idx = 0;
  function showLightbox() {
    if (!imgs.length) return;
    var btn = imgs[idx];
    lbImg.src = btn.getAttribute('data-full') || '';
    lbImg.alt = btn.getAttribute('data-title') || '';
    lbCap.textContent = btn.getAttribute('data-title') || '';
    lbCount.textContent = (idx + 1) + ' / ' + imgs.length;
  }
  function openLightbox(btn) {
    imgs = Array.prototype.slice.call(document.querySelectorAll('.thumb'));
    idx = imgs.indexOf(btn);
    if (idx < 0) return;
    showLightbox();
    lb.classList.add('open');
    document.body.classList.add('lightbox-open');
  }
  function closeLightbox() {
    if (!lb.classList.contains('open')) return;
    lb.classList.remove('open');
    document.body.classList.remove('lightbox-open');
    lbImg.removeAttribute('src');
  }
  function step(delta) {
    if (!imgs.length) return;
    idx = (idx + delta + imgs.length) % imgs.length;
    showLightbox();
  }
  document.querySelectorAll('.thumb').forEach(function (btn) {
    btn.addEventListener('click', function () { openLightbox(btn); });
  });
  document.getElementById('lbClose').addEventListener('click', closeLightbox);
  document.getElementById('lbPrev').addEventListener('click', function (e) { e.stopPropagation(); step(-1); });
  document.getElementById('lbNext').addEventListener('click', function (e) { e.stopPropagation(); step(1); });
  lb.addEventListener('click', function (e) { if (e.target === lb) closeLightbox(); });
  var moveKeys = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '];
  document.addEventListener('keydown', function (e) {
    if (lb.classList.contains('open')) {
      if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      return;
    }
    if (moveKeys.indexOf(e.key) >= 0) interrupt();
  });
  window.addEventListener('load', function () {
    update();
    if (location.hash && location.hash.length > 1) {
      setTimeout(function () { scrollToId(location.hash.slice(1), true); }, 30);
    }
  });
  requestAnimationFrame(update);
})();
`;

/* ------------------------------------------------------------------ */
/*  Small helpers                                                      */
/* ------------------------------------------------------------------ */

const IMG_SRC_RE = /<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1/gi;

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function listJson(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((name) => readJson(path.join(dir, name)))
    .filter(Boolean);
}

export function listSyncedCourses(outDir) {
  if (!fs.existsSync(outDir)) return [];
  const list = [];
  for (const entry of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const c = readJson(path.join(outDir, entry.name, 'course.json'));
    if (!c || !c.title) continue;
    list.push({ ...c, classroomId: String(c.classroomId ?? entry.name), _dir: entry.name });
  }
  list.sort((a, b) => (Number(b.term) || 0) - (Number(a.term) || 0) || String(a.title).localeCompare(String(b.title), 'zh-Hans-CN'));
  return list;
}

function loadBundle(outDir, course) {
  const dir = path.join(outDir, course._dir);
  const bundle = {
    dir,
    course,
    slides: listJson(path.join(dir, 'slides')),
    quizzes: listJson(path.join(dir, 'quizzes')),
    exams: listJson(path.join(dir, 'exams')),
  };
  bundle.slideCount = bundle.slides.reduce(
    (sum, rec) => sum + (rec.presentations || []).reduce((s, p) => s + (Number(p.slideCount) || 0), 0),
    0,
  );
  bundle.lectureCount = bundle.slides.filter(
    (rec) => (rec.presentations || []).some((p) => Number(p.slideCount) > 0 || (p.slides || []).length > 0),
  ).length;
  return bundle;
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function relHref(rel) {
  return String(rel).split('/').map((part) => encodeURIComponent(part)).join('/');
}

function normalizeUrl(url) {
  return String(url ?? '').trim().replace(/&amp;/g, '&');
}

function imageUrlsInHtml(html) {
  const out = [];
  const text = String(html ?? '');
  const re = new RegExp(IMG_SRC_RE.source, 'gi');
  let m;
  while ((m = re.exec(text))) {
    const u = normalizeUrl(m[2]);
    if (/^https?:\/\//i.test(u)) out.push(u);
  }
  return out;
}

function unwrap(resp) {
  if (resp == null) return { ok: false, data: null, errcode: null, errmsg: '没有数据', error: '' };
  const isObject = typeof resp === 'object' && !Array.isArray(resp);
  const isRaw = isObject && (Object.prototype.hasOwnProperty.call(resp, 'errcode') || Object.prototype.hasOwnProperty.call(resp, 'errmsg'));
  const wrapped = isObject && !isRaw && Object.prototype.hasOwnProperty.call(resp, 'ok') && ('body' in resp || 'status' in resp || 'text' in resp || 'error' in resp);
  let body = wrapped ? resp.body : resp;
  let httpOk = true;
  let transportError = '';
  if (wrapped) {
    httpOk = resp.ok !== false;
    transportError = String(resp.error || '');
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch {} }
  }
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const hasCode = Object.prototype.hasOwnProperty.call(body, 'errcode') || Object.prototype.hasOwnProperty.call(body, 'errmsg');
    const code = hasCode ? body.errcode : null;
    const codeOk = !hasCode || code == null || Number(code) === 0;
    const data = Object.prototype.hasOwnProperty.call(body, 'data') ? body.data : null;
    const ok = httpOk && codeOk && data != null;
    return {
      ok,
      data,
      errcode: code == null ? null : code,
      errmsg: String(body.errmsg || body.msg || ''),
      error: transportError || (wrapped && !httpOk ? String(resp.text || `HTTP ${resp.status || ''}`).slice(0, 200) : ''),
    };
  }
  if (typeof body === 'string' && body.trim()) {
    return { ok: false, data: null, errcode: null, errmsg: body.trim().slice(0, 200), error: transportError };
  }
  return { ok: false, data: null, errcode: null, errmsg: transportError || '数据为空', error: transportError };
}

function fmtScore(value) {
  if (value == null || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function fmtDate(ms, withTime) {
  if (!ms) return '';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return withTime ? `${day} ${p(d.getHours())}:${p(d.getMinutes())}` : day;
}

function fmtDuration(seconds) {
  let s = Math.max(0, Math.round(Number(seconds) || 0));
  if (!s) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h} 小时 ${m} 分`;
  if (m) return `${m} 分 ${sec} 秒`;
  return `${sec} 秒`;
}

function fmtPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return `${Math.round(n * 100)}%`;
}

function answerText(value) {
  if (value == null || value === '') return '';
  if (Array.isArray(value)) return value.map((v) => answerText(v)).filter(Boolean).join('、');
  if (typeof value === 'object') {
    if (Array.isArray(value.pics)) {
      const text = value.content || value.text || '';
      return text ? `${text}（附 ${value.pics.length} 张图片）` : `图片作答（${value.pics.length} 张）`;
    }
    const keys = Object.keys(value).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
    return keys.map((k) => {
      const v = value[k];
      if (v == null || v === '') return '';
      if (Array.isArray(v)) return v.map((x) => answerText(x)).filter(Boolean).join('、');
      return String(v);
    }).filter(Boolean).join('；');
  }
  return String(value);
}

function problemTypeName(type) {
  return ({ 1: '单选题', 2: '多选题', 3: '判断题', 4: '填空题', 5: '主观题', 6: '简答题' }[Number(type)] || '题目');
}

function sanitizeHtml(input) {
  let s = String(input ?? '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(script|style|iframe|object|embed|form|link|meta|base)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  s = s.replace(/<(script|style|iframe|object|embed|form|link|meta|base)\b[^>]*\/?>/gi, '');
  s = s.replace(/<(?!\/?(?:div|span|p|br|hr|img|a|strong|b|em|i|u|sub|sup|table|thead|tbody|tr|td|th|ul|ol|li|code|pre|h[1-6]|blockquote|figure|figcaption|section|article|mark|small|del|ins)\b)[^>]*>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\sstyle\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\s(?:href|src)\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, '');
  return s;
}

function processHtml(html, ctx) {
  let s = sanitizeHtml(html);
  s = s.replace(IMG_SRC_RE, (match, quote, rawSrc) => {
    const local = ctx.images.get(normalizeUrl(rawSrc));
    if (!local) return match.replace(rawSrc, rawSrc);
    return match.replace(rawSrc, relHref(local));
  });
  return s;
}

function subsectionNotice(errors, label) {
  if (!errors || !errors.length) return '';
  const items = errors.slice(0, 12).map((e) => `<li>${esc(e)}</li>`).join('');
  return `<details class="issues"><summary>${esc(label || '同步时有提示')}（${errors.length}）</summary><ul>${items}</ul></details>`;
}

/* ------------------------------------------------------------------ */
/*  Images                                                             */
/* ------------------------------------------------------------------ */

function imageExt(url) {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if (/^\.(png|jpe?g|gif|webp|bmp|svg)$/.test(ext)) return ext === '.jpeg' ? '.jpg' : ext;
  } catch {}
  return '.png';
}

function imageFileName(url) {
  return crypto.createHash('sha1').update(url).digest('hex').slice(0, 16) + imageExt(url);
}

async function localizeCourseImages(outDir, course, bundle, log) {
  const tasks = new Map();
  const add = (raw, subdir) => {
    const url = normalizeUrl(raw);
    if (!/^https?:\/\//i.test(url) || tasks.has(url)) return;
    tasks.set(url, path.posix.join(subdir, imageFileName(url)));
  };
  for (const rec of bundle.quizzes) {
    const qdir = `quizzes/images/${safeName(String(rec.quizId ?? rec.leafId ?? 'quiz'), 40)}`;
    for (const raw of Object.values(rec.shapes || {})) {
      const shape = unwrap(raw).data;
      for (const item of (shape && shape.Shapes) || []) {
        if (item && item.URL) add(item.URL, qdir);
      }
    }
  }
  for (const rec of bundle.exams) {
    const edir = `exams/images/${safeName(String(rec.examId ?? rec.leafId ?? 'exam'), 40)}`;
    const sp = unwrap(rec.showPaper);
    for (const problem of (sp.data && sp.data.problems) || []) {
      for (const html of [problem.Body, ...((problem.Options || []).map((o) => (o && o.value) || ''))]) {
        for (const url of imageUrlsInHtml(html)) add(url, edir);
      }
    }
    const pr = unwrap(rec.problemResults);
    for (const r of (pr.data && pr.data.problem_results) || []) {
      const pics = r && r.result && typeof r.result === 'object' && Array.isArray(r.result.pics) ? r.result.pics : [];
      for (const pic of pics) if (pic && pic.fileUrl) add(pic.fileUrl, edir);
    }
  }
  const list = [...tasks.entries()].map(([url, rel]) => ({ url, rel }));
  let failed = 0;
  const failedUrls = new Set();
  await runPool(list, async (job) => {
    const dest = path.join(outDir, course._dir, job.rel);
    try {
      await downloadFile(job.url, dest, {
        force: false,
        headers: {
          'User-Agent': USER_AGENT,
          Referer: 'https://www.yuketang.cn/',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        retries: 2,
        timeoutMs: 30000,
        minBytes: 64,
      });
    } catch (error) {
      failed += 1;
      failedUrls.add(job.url);
      log?.(`    [HTML 图片] 下载失败：${String(error.message || error).slice(0, 120)}`);
    }
  }, 6);
  const map = new Map();
  for (const job of list) {
    const dest = path.join(outDir, course._dir, job.rel);
    if (!failedUrls.has(job.url) && fs.existsSync(dest)) map.set(job.url, path.posix.join(course._dir, job.rel));
  }
  return { map, total: list.length, failed };
}

/* ------------------------------------------------------------------ */
/*  Slides                                                             */
/* ------------------------------------------------------------------ */

function renderSlidesSection(bundle, ctx) {
  const { slides } = bundle;
  if (!slides.length) return `<div class="empty">这门课的雨课堂里没有课件（预习/讲授）内容。</div>`;
  const out = [];
  let sequence = 0;
  slides.forEach((rec, index) => {
    const presentations = (rec.presentations || []).filter((p) => Number(p.slideCount) > 0 || (p.slides || []).length > 0);
    const pages = presentations.reduce((sum, p) => sum + (Number(p.slideCount) || 0), 0);
    if (!presentations.length) {
      // 没拿到 PPT 的条目也列出来，但排在后面；一眼能看出是空的。
      sequence += 1;
      out.push(`<details class="acc"><summary><span class="sum-idx">${String(sequence).padStart(2, '0')}</span><span class="sum-name">${esc(rec.name)}</span><span class="sum-meta">无可用课件</span><span class="chev">▾</span></summary><div class="acc-body">${subsectionNotice(rec.errors, '未能读取该讲课件') || '<div class="empty" style="margin-top:12px">老师没有为这一讲上传 PPT。</div>'}</div></details>`);
      return;
    }
    sequence += 1;
    const n = sequence;
    const parts = [];
    presentations.forEach((pres, pi) => {
      const local = (pres.slides || []).filter((s) => s && s.file && fs.existsSync(path.join(bundle.dir, s.file)));
      if (presentations.length > 1) {
        parts.push(`<div class="pres-label"><b>课件 ${pi + 1} / ${presentations.length}</b> · ${Number(pres.slideCount) || local.length} 页</div>`);
      }
      if (local.length) {
        parts.push(`<div class="thumbs">${local.map((s) => {
          const href = relHref(path.posix.join(bundle.course._dir, s.file.replace(/\\/g, '/')));
          const title = `${rec.name} · 第 ${s.index} 页`;
          return `<button class="thumb" type="button" data-full="${href}" data-title="${esc(title)}" aria-label="放大查看：${esc(title)}"><img src="${href}" alt="${esc(title)}" loading="lazy" width="320" height="240"><span class="thumb-meta"><b>${esc(rec.name)}</b><span>P${esc(s.index)}</span></span></button>`;
        }).join('')}</div>`);
      } else {
        parts.push(`<div class="empty" style="margin-top:12px">这一讲只保存了目录信息，本机没有幻灯片图片。请重新同步（不要加 --no-images）以下载图片。</div>`);
      }
    });
    const allErrors = [...(rec.errors || []), ...presentations.flatMap((p) => p.errors || [])];
    const downloaded = presentations.reduce((sum, p) => sum + (p.slides || []).length, 0);
    const meta = `${pages} 页${downloaded && downloaded < pages ? ` · 已下载 ${downloaded}` : ''}${presentations.length > 1 ? ` · ${presentations.length} 个课件` : ''}`;
    out.push(`<details class="acc" id="lecture-${esc(rec.leafId || n)}"${index === 0 ? ' open' : ''}><summary><span class="sum-idx">${String(n).padStart(2, '0')}</span><span class="sum-name">${esc(rec.name)}</span><span class="sum-meta">${meta}</span><span class="chev">▾</span></summary><div class="acc-body">${parts.join('')}${subsectionNotice(allErrors, '这一讲有提示')}</div></details>`);
  });
  return out.join('');
}

/* ------------------------------------------------------------------ */
/*  Quizzes (课后测)                                                   */
/* ------------------------------------------------------------------ */

function renderShape(shape, ctx) {
  if (!shape) return `<div class="qshape missing">题目图形暂不可用（未获取到题面）</div>`;
  const W = Number(shape.Width) || 450;
  const H = Number(shape.Height) || 720;
  const pct = (v, total) => `${((Number(v) || 0) / total * 100).toFixed(3)}%`;
  const parts = [];
  const shapes = (shape.Shapes || []).slice().sort((a, b) => (Number(a.ZOrderPosition) || 0) - (Number(b.ZOrderPosition) || 0));
  for (const s of shapes) {
    if (!s || !s.URL) continue;
    const local = ctx.images.get(normalizeUrl(s.URL));
    const src = local ? relHref(local) : esc(s.URL);
    parts.push(`<img src="${src}" alt="" loading="lazy" style="left:${pct(s.Left, W)};top:${pct(s.Top, H)};width:${pct(s.Width, W)};height:${pct(s.Height, H)};z-index:${Number(s.ZOrderPosition) || 1}">`);
  }
  for (const b of shape.Bullets || []) {
    if (!b || b.Label == null) continue;
    parts.push(`<span class="bullet" style="left:${pct(b.Left, W)};top:${pct(b.Top, H)};width:${pct(b.Width, W)};height:${pct(b.Height, H)};z-index:60">${esc(b.Label)}</span>`);
  }
  if (!parts.length) return `<div class="qshape missing">题目图形暂不可用（这次同步没有拿到题面图片）</div>`;
  return `<div class="qshape" role="img" aria-label="题目图形" style="aspect-ratio:${W} / ${H}">${parts.join('')}</div>`;
}

function renderQuizQuestion(r, shape, index, ctx) {
  const type = shape && shape.Type;
  const typeLabel = type === 'MultipleChoice' ? '选择题' : type === 'FillBlank' ? '填空题' : type === 'ShortAnswer' ? '主观题' : (shape && shape.Type) || '题目';
  const correct = r.correct === true;
  const graded = r.grade != null || r.score != null;
  let state = 'mid', resText = '—';
  if (correct) { state = 'ok'; resText = '正确'; }
  else if (r.correct === false && graded) { state = 'bad'; resText = '错误'; }
  else if (r.correct === false) { state = 'mid'; resText = '已作答'; }
  const score = fmtScore(r.score);
  const full = shape && shape.Score != null ? fmtScore(shape.Score) : '';
  const top = `<div class="q-top"><div class="q-left"><b>第 ${index + 1} 题</b><span class="tag">${esc(typeLabel)}</span></div><div class="q-left">${score !== '' ? `<span>得分 ${score}${full !== '' ? ` / ${full}` : ''}</span>` : ''}<span class="q-res ${state}">${esc(resText)}</span></div></div>`;
  let answer;
  if (type === 'FillBlank' && shape && Array.isArray(shape.Blanks) && shape.Blanks.length) {
    const result = (r.result && typeof r.result === 'object' && !Array.isArray(r.result)) ? r.result : {};
    const correctBlanks = new Set((r.correct_blanks || []).map((n) => String(n)));
    const blanks = shape.Blanks.slice().sort((a, b) => Number(a.Num) - Number(b.Num));
    const rows = blanks.map((b) => {
      const key = String(b.Num);
      const mine = result[key] != null ? result[key] : '';
      const ok = correctBlanks.size ? correctBlanks.has(key) : (String(mine).trim().toLowerCase() === String((b.Answers || [])[0] || '').trim().toLowerCase());
      const ref = (b.Answers || []).join(' / ');
      return `<div class="blank-row"><span class="bl">第 ${esc(b.Num)} 空</span><span>你的答案：<span class="${ok ? 'ok' : 'bad'}">${esc(mine || '未作答')}${ok ? ' ✓' : ' ✗'}</span></span><span class="ref">参考答案：${esc(ref)}</span></div>`;
    }).join('');
    answer = `<div class="blank-rows">${rows}</div>`;
  } else {
    const mine = answerText(r.result);
    const ans = answerText(r.answer);
    answer = `<div class="q-answer ${correct ? 'ok' : ''}"><span class="mine">我的答案：<b>${esc(mine || '未作答')}</b></span><span class="ans">正确答案：<b>${esc(ans || '—')}</b></span></div>`;
  }
  return `<article class="qcard ${correct ? 'ok' : r.correct === false && graded ? 'bad' : ''}">${top}${renderShape(shape, ctx)}${answer}</article>`;
}

function renderQuizRecord(rec, index, ctx) {
  const pr = unwrap(rec.personalResult);
  const data = pr.ok ? pr.data : null;
  const title = (data && data.title) || rec.name || `课后测 ${index + 1}`;
  const problems = data ? [...(data.objective_result_list || []), ...(data.subjective_result_list || [])].sort((a, b) => (Number(a.problem_index) || 0) - (Number(b.problem_index) || 0)) : [];
  const full = data && data.full_score != null ? fmtScore(data.full_score) : '';
  const scoreText = data && data.score != null ? `得分 ${fmtScore(data.score)}${full !== '' ? ` / ${full}` : ''}` : '成绩暂未公布';
  const metaBits = [];
  if (data) {
    metaBits.push(`<span><b>${esc(scoreText)}</b></span>`);
    if (data.problem_count != null) metaBits.push(`<span>题数 <b>${esc(data.problem_count)}</b></span>`);
    if (data.incorrect_count != null) metaBits.push(`<span>错题 <b>${esc(data.incorrect_count)}</b></span>`);
    if (data.duration != null && Number(data.duration) > 0) metaBits.push(`<span>用时 <b>${esc(fmtDuration(data.duration))}</b></span>`);
    if (data.limit != null && Number(data.limit) > 0) metaBits.push(`<span>限时 <b>${esc(fmtDuration(data.limit))}</b></span>`);
    if (data.publish_time) metaBits.push(`<span>发布 <b>${esc(fmtDate(data.publish_time, true))}</b></span>`);
    if (data.deadline) metaBits.push(`<span>截止 <b>${esc(fmtDate(data.deadline, true))}</b></span>`);
  }
  let body;
  if (!pr.ok) {
    body = `<div class="empty">没有读取到这份课后测的成绩：${esc(pr.errmsg || pr.error || '接口没有返回内容')}</div>`;
  } else if (!problems.length) {
    body = `<div class="empty">这份课后测还没有作答记录。</div>`;
  } else {
    const cards = problems.map((r, i) => {
      const shapeRaw = rec.shapes ? rec.shapes[String(r.problem_id)] : null;
      const shape = unwrap(shapeRaw);
      const card = renderQuizQuestion(r, shape.ok ? shape.data : null, i, ctx);
      return shape.ok ? card : `${card.replace('</article>', `<div class="issues" style="margin-top:10px">题面读取失败：${esc(shape.errmsg || shape.error || '没有题面数据')}</div></article>`)}`;
    });
    body = `<div class="qgrid">${cards.join('')}</div>`;
  }
  const errors = rec.errors || [];
  return `<details class="acc quiz" id="quiz-${esc(rec.leafId || index)}"${index === 0 ? ' open' : ''}><summary><span class="sum-idx">${String(index + 1).padStart(2, '0')}</span><span class="sum-name">${esc(title)}</span><span class="sum-meta">${problems.length ? `${problems.length} 题` : ''}${data && data.incorrect_count ? ` · 错 ${esc(data.incorrect_count)} 题` : ''}</span><span class="chev">▾</span></summary><div class="acc-body"><div class="quiz-meta">${metaBits.join('')}</div>${body}${subsectionNotice(errors, '这份课后测有提示')}</div></details>`;
}

/* ------------------------------------------------------------------ */
/*  Exams                                                              */
/* ------------------------------------------------------------------ */

function renderOptionList(problem, r, ctx) {
  const options = Array.isArray(problem.Options) ? problem.Options.slice().sort((a, b) => String(a.key).localeCompare(String(b.key))) : [];
  if (!options.length) return '';
  const toSet = (value) => {
    const out = new Set();
    if (Array.isArray(value)) value.forEach((v) => out.add(String(v).trim().toUpperCase()));
    else if (typeof value === 'string' && value && value.length <= 4) value.split('').forEach((v) => out.add(v.trim().toUpperCase()));
    else if (value && typeof value === 'object') Object.values(value).forEach((v) => { if (v != null && String(v).length <= 4) out.add(String(v).trim().toUpperCase()); });
    return out;
  };
  const correctSet = toSet(problem.Answer);
  const mineSet = toSet(r && r.result);
  const rows = options.map((o) => {
    const key = String(o.key ?? '').trim();
    const up = key.toUpperCase();
    const isCorrect = correctSet.has(up);
    const isMine = mineSet.has(up);
    const bits = [];
    if (isCorrect) bits.push('<span class="opt-bit">✓ 正确答案</span>');
    if (isMine) bits.push(`<span class="opt-bit">${isCorrect ? '· 我的选择' : '✗ 我的选择'}</span>`);
    const cls = `${isCorrect ? ' correct' : ''}${isMine && !isCorrect ? ' wrong' : ''}`;
    return `<li class="opt${cls}"><span class="ol">${esc(key)}.</span><span class="ov">${processHtml(o.value, ctx)}${bits.join(' ')}</span></li>`;
  }).join('');
  return `<ul class="opts">${rows}</ul>`;
}

function renderExamProblem(problem, r, index, ctx) {
  const typeStr = String(problem.Type || '');
  const typeText = String(problem.TypeText || '');
  const isSubjective = /shortanswer|subjective|主观|简答|论述/i.test(typeStr) || /主观|简答|论述/.test(typeText);
  const correctAns = answerText(problem.Answer);
  const mineAns = r ? answerText(r.result) : '';
  const grade = r && r.grade != null ? Number(r.grade) : null;
  const graded = grade != null && Number.isFinite(grade) && grade >= 0;
  let stateClass = '';
  let badge = '<span class="q-res mid">未作答或未找到记录</span>';
  if (r) {
    if (r.correct === true) { stateClass = 'ok'; badge = '<span class="q-res ok">正确</span>'; }
    else if (graded && r.correct === false) { stateClass = 'bad'; badge = '<span class="q-res bad">错误</span>'; }
    else if (r.correct === false) { badge = '<span class="q-res mid">待批改</span>'; }
    else { badge = '<span class="q-res mid">已作答</span>'; }
  }
  const scoreBit = problem.Score != null ? `<span style="margin-left:auto">${esc(fmtScore(problem.Score))} 分</span>` : '';
  const head = `<div class="prob-head"><b>第 ${index + 1} 题</b><span class="tag">${esc(typeText || problemTypeName(problem.ProblemType) || '题目')}</span>${badge}${scoreBit}</div>`;
  const bodyHtml = processHtml(problem.Body, ctx);
  if (isSubjective) {
    const pics = r && r.result && typeof r.result === 'object' && Array.isArray(r.result.pics) ? r.result.pics : [];
    const text = r && r.result && typeof r.result === 'object' ? (r.result.content || r.result.text || '') : (typeof r.result === 'string' ? r.result : '');
    const imgHtml = pics.length ? `<div class="answer-imgs">${pics.map((pic) => {
      const url = normalizeUrl(pic.fileUrl || '');
      const local = ctx.images.get(url);
      const src = local ? relHref(local) : esc(url);
      return `<a href="${src}" target="_blank" rel="noopener" title="点击查看原图"><img src="${src}" alt="作答图片" loading="lazy"></a>`;
    }).join('')}</div>` : '';
    const textHtml = text ? `<div class="prob-body" style="white-space:pre-wrap">${esc(text)}</div>` : '';
    let scoreLine = '';
    if (r) scoreLine = `<div class="answer-bar ${r.correct === true ? 'tone-ok' : ''}"><span>本题得分：<b>${graded ? esc(fmtScore(grade)) : '待批改'}</b>${problem.Score != null ? ` / ${esc(fmtScore(problem.Score))}` : ''}</span>${pics.length ? `<span style="margin-left:auto;color:var(--muted)">${pics.length} 张作答图片</span>` : ''}</div>`;
    if (!pics.length && !textHtml) {
      return `<article class="prob">${head}<div class="prob-body">${bodyHtml}</div><div class="subjective"><div class="sub-title">我的作答</div><div class="exam-meta">${r ? '没有取得作答图片或文字（接口可能未开放查看）。' : '没有找到作答记录。'}</div>${scoreLine}</div></article>`;
    }
    return `<article class="prob">${head}<div class="prob-body">${bodyHtml}</div><div class="subjective"><div class="sub-title">我的作答</div>${textHtml}${imgHtml}</div>${scoreLine}</article>`;
  }
  let opts = renderOptionList(problem, r, ctx);
  let note = '';
  if (!r) note = '<div class="exam-meta" style="margin-top:6px">没有找到这道题的作答记录。</div>';
  const pts = r && graded ? `得分 ${esc(fmtScore(r.grade))}${problem.Score != null ? ` / ${esc(fmtScore(problem.Score))}` : ''}` : (problem.Score != null ? `${esc(fmtScore(problem.Score))} 分` : '');
  const answerBar = `<div class="answer-bar ${r && r.correct === true ? 'tone-ok' : ''}"><span class="mine">我的答案：<b>${esc(mineAns || (r ? '未作答' : '—'))}</b></span><span class="ans">正确答案：<b>${esc(correctAns || '—')}</b></span>${pts ? `<span class="pts">${pts}</span>` : ''}</div>`;
  return `<article class="prob${stateClass === 'ok' ? '' : ''}">${head}<div class="prob-body">${bodyHtml}</div>${opts}${answerBar}${note}</article>`;
}

function renderResultsTable(results) {
  if (!results || !results.length) return '';
  const rows = results.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(problemTypeName(r.problem_type))}</td><td>${esc(answerText(r.result) || '—')}</td><td>${esc(answerText(r.answer) || '—')}</td><td>${r.grade != null ? esc(fmtScore(r.grade)) : '—'}</td><td>${r.correct === true ? '正确' : r.correct === false ? '错误' : '—'}</td></tr>`).join('');
  return `<div class="table-wrap"><table class="res"><thead><tr><th>题号</th><th>题型</th><th>我的答案</th><th>正确答案</th><th>得分</th><th>对错</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderExamRecord(rec, index, ctx) {
  const cover = unwrap(rec.cover);
  const sp = unwrap(rec.showPaper);
  const pr = unwrap(rec.problemResults);
  const cd = cover.data || {};
  const title = cd.title || rec.name || `试卷 ${index + 1}`;
  const problems = (sp.data && Array.isArray(sp.data.problems)) ? sp.data.problems.slice().sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0)) : [];
  const results = (pr.data && pr.data.problem_results) || [];
  const total = cd.total_score;
  const resultObj = cd.result || {};
  let score = resultObj.score;
  if ((score == null || score === '') && pr.ok && pr.data && pr.data.grade != null) score = pr.data.grade;
  let badge;
  if (score != null && score !== '') badge = `<span class="score-badge has">得分 ${esc(fmtScore(score))}${total != null ? ` / ${esc(fmtScore(total))}` : ''}</span>`;
  else badge = '<span class="score-badge none">成绩暂未公布</span>';
  const meta = [];
  if (total != null) meta.push(`<span>满分 <b>${esc(fmtScore(total))}</b></span>`);
  if (cd.problem_count != null) meta.push(`<span>题量 <b>${esc(cd.problem_count)}</b></span>`);
  if (cd.start_time) meta.push(`<span>开始 <b>${esc(fmtDate(cd.start_time, true))}</b></span>`);
  if (cd.deadline) meta.push(`<span>截止 <b>${esc(fmtDate(cd.deadline, true))}</b></span>`);
  if (cd.limit != null && Number(cd.limit) > 0) meta.push(`<span>限时 <b>${esc(fmtDuration(cd.limit))}</b></span>`);
  if (pr.ok && pr.data && pr.data.duration != null && Number(pr.data.duration) > 0) meta.push(`<span>用时 <b>${esc(fmtDuration(pr.data.duration))}</b></span>`);
  const notices = [];
  if (!cover.ok && (cover.errmsg || cover.error)) notices.push(`试卷基本信息没有读取到：${cover.errmsg || cover.error}`);
  if (!sp.ok) {
    const why = sp.errmsg || sp.error || '接口没有返回题目数据';
    notices.push(`题目正文暂不可查看：${why}。${results.length ? '下面是已经获取到的答题结果。' : ''}`);
  } else if (!problems.length) {
    notices.push('试卷接口返回了空题目列表。');
  }
  if (!pr.ok && (pr.errmsg || pr.error)) {
    const why = pr.errmsg || pr.error;
    if (!(sp.ok && problems.length && !results.length && /尚未提交|未提交|未作答/.test(why))) notices.push(`作答记录：${why}`);
  }
  const items = problems.map((p, i) => {
    const key = String(p.ProblemID ?? p.problem_id ?? '');
    const r = results.find((x) => String(x.problem_id ?? x.problemId ?? '') === key) || null;
    return renderExamProblem(p, r, i, ctx);
  });
  let main;
  if (problems.length) main = `<div class="exam-probs">${items.join('')}</div>`;
  else if (results.length) main = `<div class="notice">题目正文未开放时，仍可以先用下面的答题结果核对答案。</div>${renderResultsTable(results)}`;
  else main = `<div class="empty" style="margin-top:12px">暂时没有可展示的题目或答题结果。</div>`;
  const desc = cd.description ? `<div class="exam-desc">${esc(cd.description)}</div>` : '';
  const noticeHtml = notices.map((n) => `<div class="notice">${esc(n)}</div>`).join('');
  const errors = rec.errors || [];
  return `<article class="exam-card" id="exam-${esc(rec.leafId || index)}"><div class="exam-head"><div><h3>${esc(title)}</h3><div class="exam-meta">${meta.join('')}</div></div>${badge}</div>${desc}${noticeHtml}${main}${subsectionNotice(errors, '这份试卷有同步提示')}</article>`;
}

/* ------------------------------------------------------------------ */
/*  Course page / index page                                           */
/* ------------------------------------------------------------------ */

function tableOfContents() {
  const items = [
    ['overview', '课程概览'],
    ['slides', '课件'],
    ['quizzes', '课后测'],
    ['exams', '试卷与作业'],
  ];
  return items.map(([id, label], i) => `<a href="#${id}" data-toc="${id}"><span class="num">${String(i + 1).padStart(2, '0')}</span><span>${label}</span></a>`).join('');
}

function coursePageHtml(bundle, ctx, stats) {
  const c = bundle.course;
  const slidesHtml = renderSlidesSection(bundle, ctx);
  const quizzesHtml = bundle.quizzes.length
    ? bundle.quizzes.map((rec, i) => renderQuizRecord(rec, i, ctx)).join('')
    : '<div class="empty">这门课的雨课堂里没有课后测/小测。</div>';
  const examsHtml = bundle.exams.length
    ? bundle.exams.map((rec, i) => renderExamRecord(rec, i, ctx)).join('')
    : '<div class="empty">这门课的雨课堂里没有试卷/作业。</div>';
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const generated = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
  const partialSlides = stats.downloaded > 0 && stats.downloaded < stats.slideCount;
  const slideNote = stats.downloaded > 0
    ? (partialSlides
      ? `本机已保存 ${stats.downloaded} / ${stats.slideCount} 张幻灯片图片，其余仅保存了目录信息，可重新运行同步补全；离线打开时只会显示已有图片。`
      : '点击缩略图可放大，支持 ← → 翻页、Esc 关闭；所有图片均保存在本输出目录，离线可看。')
    : '没有找到本地幻灯片图片：可能老师未上传 PPT，或同步时使用了只保存元数据的选项。';
  const quizMeta = bundle.quizzes.length ? `${stats.solvedQuizzes} / ${bundle.quizzes.length} 份有成绩记录` : '暂无';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)} · 雨课堂资料</title>
<style>${CSS}</style>
</head>
<body>
<a class="skip" href="#content">跳到正文</a>
<header class="topbar"><div class="brand">雨课堂资料 · <span>${esc(c.title)}</span></div><a class="back" href="index.html">← 全部课程</a></header>
<div class="page" id="page">
  <aside class="toc" aria-label="本页目录">
    <div class="toc-title">本页目录</div>
    <nav>${tableOfContents()}</nav>
    <div class="toc-foot">离线资料页<br>由 yuketang-reader 生成<br>原始 JSON 与图片保存在本目录 <span class="mono">${esc(c.classroomId)}/</span> 下</div>
  </aside>
  <main class="content" id="content" tabindex="-1">
    <header class="hero">
      <div class="kicker">雨课堂导出 · 课程资料</div>
      <h1>${esc(c.title)}</h1>
      <p class="sub">${esc(c.teacher || '')}${c.teacher && c.className ? ' · ' : ''}${esc(c.className || '')}</p>
      <div class="meta">
        <span class="pill">课堂ID ${esc(c.classroomId)}</span>
        ${c.term ? `<span class="pill">学期编号 ${esc(c.term)}</span>` : ''}
        <span class="pill">生成于 ${generated}</span>
      </div>
      <div class="stats">
        <div class="stat"><b>${stats.slideCount}</b><span>课件页数 · ${stats.lectureCount} 讲</span></div>
        <div class="stat"><b>${bundle.quizzes.length}</b><span>课后测 / 小测</span></div>
        <div class="stat"><b>${bundle.exams.length}</b><span>试卷 / 作业</span></div>
      </div>
    </header>

    <section class="sec" id="overview">
      <div class="sec-head"><span class="sec-no">01</span><h2>课程概览</h2></div>
      <p class="sec-desc">这一页把雨课堂里下载到的课件、课后测和试卷作业整理在一起；原始 JSON 仍在同目录保留，供程序继续使用。</p>
      <div class="overview-grid">
        <a class="ov" href="#slides"><p class="t">课件 <em>查看 →</em></p><p class="d">${bundle.lectureCount ? `${stats.lectureCount} 讲、共 ${stats.slideCount} 页。${slideNote}` : '没有可用的课件内容。'}</p></a>
        <a class="ov" href="#quizzes"><p class="t">课后测 / 小测 <em>查看 →</em></p><p class="d">${bundle.quizzes.length ? `共 ${bundle.quizzes.length} 份，${quizMeta}。每道题都标出我的答案和正确答案，错题会标红。` : '这门课没有课后测记录。'}</p></a>
        <a class="ov" href="#exams"><p class="t">试卷 / 作业 <em>查看 →</em></p><p class="d">${bundle.exams.length ? `共 ${bundle.exams.length} 份。${stats.examWithPaper} 份显示题目与答案，${stats.examNoPaper} 份暂未开放题目正文${stats.examWithResults ? `；${stats.examWithResults} 份有答题记录` : ''}。` : '这门课没有试卷/作业记录。'}</p></a>
      </div>
      <div class="tips">使用提示：① 在左侧目录点击章节可快速跳转；② 课件缩略图点击即可放大，支持键盘 ← → 与 Esc；③ 课后测与试卷的“正确答案”来自雨课堂接口，主观题未批改时会标为“待批改”；④ 成绩、答案等内容仅供个人复习参考，请以任课老师公布为准。</div>
    </section>

    <section class="sec" id="slides">
      <div class="sec-head"><span class="sec-no">02</span><h2>课件</h2></div>
      <p class="sec-desc">${stats.lectureCount ? `共 ${bundle.slides.length} 个条目、${stats.slideCount} 页；${stats.downloaded ? `已保存 ${stats.downloaded}${stats.downloaded < stats.slideCount ? ` / ${stats.slideCount}` : ''} 张幻灯片图片。` : '未下载幻灯片图片。'}` : '暂无可用课件。'}</p>
      ${slidesHtml}
    </section>

    <section class="sec" id="quizzes">
      <div class="sec-head"><span class="sec-no">03</span><h2>课后测 / 小测</h2></div>
      <p class="sec-desc">${bundle.quizzes.length ? '按发布时间顺序排列；点开每份可查看题目图形、我的作答与正确答案。' : '暂无课后测。'}</p>
      ${quizzesHtml}
    </section>

    <section class="sec" id="exams">
      <div class="sec-head"><span class="sec-no">04</span><h2>试卷 / 作业</h2></div>
      <p class="sec-desc">${bundle.exams.length ? '题目正文、选项、我的答案与正确答案按原试卷顺序整理；主观题显示作答图片与批改状态。' : '暂无试卷/作业。'}</p>
      ${examsHtml}
    </section>

    <footer class="foot">由 yuketang-reader 生成于 ${generated}。资料来自你在雨课堂中可访问的课程页面，仅供本人复习使用。原始数据目录：<span class="mono">${esc(c.classroomId)}/</span>。如页面与老师最新公布不一致，以老师为准。</footer>
  </main>
</div>
<div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="幻灯片大图">
  <button class="lb-btn" id="lbClose" type="button" aria-label="关闭">×</button>
  <button class="lb-btn" id="lbPrev" type="button" aria-label="上一页">‹</button>
  <img id="lbImg" alt="">
  <div class="lb-cap" id="lbCap"></div>
  <div class="lb-count" id="lbCount"></div>
  <button class="lb-btn" id="lbNext" type="button" aria-label="下一页">›</button>
</div>
<script>${PAGE_JS}</script>
</body>
</html>
`;
}

function indexPageHtml(courses, generated) {
  const totalSlides = courses.reduce((s, c) => s + c.slideCount, 0);
  const totalQuizzes = courses.reduce((s, c) => s + c.quizCount, 0);
  const totalExams = courses.reduce((s, c) => s + c.examCount, 0);
  const cards = courses.map((c) => {
    const date = c.syncedAt ? fmtDate(c.syncedAt, true) : '';
    const bits = [];
    bits.push(`课件 <b>${c.lectureCount}</b> 讲 / <b>${c.slideCount}</b> 页`);
    if (c.quizCount) bits.push(`课后测 <b>${c.quizCount}</b> 份`);
    if (c.examCount) bits.push(`试卷/作业 <b>${c.examCount}</b> 份`);
    return `<a class="ccard" href="${relHref(c.file)}"><div class="cc-top"><span class="badge">${esc(c.termLabel || (c.term ? `学期 ${c.term}` : '雨课堂'))}</span>${date ? `<span class="date">同步于 ${esc(date)}</span>` : ''}</div><h2>${esc(c.title)}</h2><p class="who">${esc(c.teacher || '')}${c.teacher && c.className ? ' · ' : ''}${esc(c.className || '')}</p><p class="sum">${bits.join(' · ')}</p><span class="open">打开这门课 →</span></a>`;
  }).join('\n');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>雨课堂资料 · 我的课程</title>
<style>
:root{--paper:#f6f1e8;--card:#fffdf9;--ink:#2a231c;--muted:#76695c;--line:#e3d8c6;--accent:#0e4a8a}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:"Microsoft YaHei UI","PingFang SC","Noto Sans SC",system-ui,sans-serif;line-height:1.7;font-size:14.5px}
a{color:inherit;text-decoration:none}
.wrap{max-width:1080px;margin:0 auto;padding:0 22px 60px}
.hero{background:#143a7b;color:#fff;padding:42px 0 34px;margin-bottom:26px}
.hero .in{max-width:1080px;margin:0 auto;padding:0 22px}
.hero h1{font-family:"Noto Serif SC","Songti SC",SimSun,serif;font-size:clamp(28px,4vw,40px);margin:0 0 8px;letter-spacing:.02em}
.hero p{margin:0;color:#d6e3ff;font-size:14px}
.hero .stats{display:flex;gap:22px;flex-wrap:wrap;margin-top:20px;color:#fff;font-size:13px}
.hero .stats b{font-size:18px;margin-right:4px}
.hint{font-size:12.5px;color:var(--muted);margin:0 0 14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
.ccard{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px 20px 16px;box-shadow:0 2px 8px rgba(80,55,20,.04);transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease}
.ccard:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(80,55,20,.10);border-color:#c7b38f}
.cc-top{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:9px}
.badge{font-size:11px;color:#6c5b46;background:#f1e9db;border-radius:999px;padding:1px 9px}
.date{font-size:11px;color:var(--muted)}
.ccard h2{font-family:"Noto Serif SC","Songti SC",SimSun,serif;font-size:21px;margin:0 0 4px;line-height:1.35}
.who{color:var(--muted);font-size:13px;margin:0 0 12px;min-height:22px}
.sum{font-size:12.5px;color:#5e5041;margin:0 0 14px;line-height:1.8}
.sum b{color:var(--ink)}
.open{margin-top:auto;font-size:13px;font-weight:700;color:var(--accent);letter-spacing:.02em}
.empty{background:var(--card);border:1px dashed #cfc0aa;border-radius:16px;padding:36px 24px;text-align:center;font-size:14px;color:#776957;line-height:1.9}
.foot{margin-top:30px;color:var(--muted);font-size:12px;line-height:1.8}
@media (max-width:600px){.hero{padding:32px 0 26px}.wrap,.hero .in{padding-left:16px;padding-right:16px}.grid{grid-template-columns:1fr}}
</style>
</head>
<body>
<div class="hero"><div class="in"><h1>我的雨课堂资料</h1><p>课件、课后测、试卷与作业 · 点开课程即可离线查看</p><div class="stats"><span><b>${courses.length}</b>门课程</span><span><b>${totalSlides}</b>页课件</span><span><b>${totalQuizzes}</b>份课后测</span><span><b>${totalExams}</b>份试卷/作业</span></div></div></div>
<div class="wrap">
<p class="hint">本页由 yuketang-reader 根据你下载到本机的数据自动生成，生成时间 ${generated}。所有页面都是离线文件，不需要联网；把整个文件夹一起移动即可。</p>
${courses.length ? `<div class="grid">${cards}</div>` : `<div class="empty">还没有生成课程页面。<br>请先运行 <code>node cli.mjs sync --course …</code> 或使用启动器下载课程，然后再刷新本页。</div>`}
<div class="foot">每个课程的原始 JSON 和图片保存在同目录的“课堂ID”子文件夹中，供程序继续使用。资料版权归原权利人所有，仅用于本人课程复习。</div>
</div>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/*  Public entry                                                       */
/* ------------------------------------------------------------------ */

export async function buildSite(outDir, { only = null, log } = {}) {
  const root = path.resolve(outDir);
  const courses = listSyncedCourses(root);
  if (!courses.length) throw new Error(`没有在 ${root} 里找到已同步的课程数据（缺少 course.json）。`);
  const used = new Map();
  for (const c of courses) {
    const base = safeName(String(c.title || c.classroomId).trim(), 44) || c.classroomId;
    let name = `${base}.html`;
    if (used.has(name) && used.get(name) !== c.classroomId) name = `${base}_${c.classroomId}.html`;
    used.set(name, c.classroomId);
    c._file = name;
  }
  const metas = [];
  let built = 0;
  for (const c of courses) {
    const bundle = loadBundle(root, c);
    const downloaded = bundle.slides.reduce((sum, rec) => sum + (rec.presentations || []).reduce((s, p) => s + ((p.slides || []).filter((x) => x.file && fs.existsSync(path.join(bundle.dir, x.file))).length), 0), 0);
    const solvedQuizzes = bundle.quizzes.filter((rec) => { const p = unwrap(rec.personalResult); return p.ok && p.data && (Number(p.data.problem_count) > 0 || (p.data.objective_result_list || []).length > 0); }).length;
    const examWithPaper = bundle.exams.filter((rec) => { const p = unwrap(rec.showPaper); return p.ok && Array.isArray(p.data.problems) && p.data.problems.length > 0; }).length;
    const examNoPaper = bundle.exams.length - examWithPaper;
    const examWithResults = bundle.exams.filter((rec) => { const p = unwrap(rec.problemResults); return p.ok && p.data && Array.isArray(p.data.problem_results) && p.data.problem_results.length > 0; }).length;
    const stats = {
      classroomId: c.classroomId,
      title: c.title,
      teacher: c.teacher || '',
      className: c.className || '',
      term: c.term ?? null,
      file: c._file,
      slideCount: bundle.slideCount,
      lectureCount: bundle.lectureCount,
      downloaded,
      quizCount: bundle.quizzes.length,
      solvedQuizzes,
      examCount: bundle.exams.length,
      examWithPaper,
      examNoPaper,
      examWithResults,
    };
    let syncedAt = null;
    try { syncedAt = fs.statSync(path.join(bundle.dir, 'course.json')).mtimeMs; } catch {}
    stats.syncedAt = syncedAt;
    const shouldBuild = !only || only.has(c.classroomId);
    if (shouldBuild) {
      const images = await localizeCourseImages(root, c, bundle, log);
      const ctx = { images: images.map };
      const html = coursePageHtml(bundle, ctx, stats);
      fs.writeFileSync(path.join(root, c._file), html, 'utf8');
      built += 1;
      log?.(`  [HTML] ${c.title} → ${c._file}（课件 ${stats.slideCount} 页 · 课后测 ${stats.quizCount} · 试卷/作业 ${stats.examCount}${images.total ? ` · 图片 ${images.total - images.failed}/${images.total}` : ''}）`);
    }
    metas.push(stats);
  }
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const generated = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
  const indexHtml = indexPageHtml(metas, generated);
  fs.writeFileSync(path.join(root, 'index.html'), indexHtml, 'utf8');
  log?.(`  [HTML] 目录页 → index.html（${metas.length} 门课程）`);
  return { index: path.join(root, 'index.html'), courses: metas, built };
}
