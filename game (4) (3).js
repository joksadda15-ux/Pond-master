// FILE PATH: /game.js  (put directly in the main page of repo: pond master (game repo), no folder)
// Pond Master - game screens. All coins / purchases are decided by the server (api-client.js).
// This file only draws the game and sends the player's taps to the server.
// The pond itself (water, fish, food) is in pond.js, texts in i18n.js, sounds in sound.js.
(function () {
  'use strict';

  // Popups (language, settings, withdraw, deposit, promo, feed): open in the MIDDLE of the screen, game colours, feed packets.
  // Kept here (not in style.css) so it works at once, with no old cached style.css.
  (function () { var s = document.createElement('style'); s.id = 'pm-pop-css'; s.textContent = "\n.modal{align-items:center;justify-content:center;padding:18px;background:#0a2a0c99;animation:pmfade .18s ease-out}\n.sheet{--ink:#3a2a14;--mute:#7a6a48;--card:#fff8e2;--cardb:#d9b97a;width:100%;max-width:400px;max-height:86%;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding:18px 16px 16px;border-radius:26px;border:4px solid #c58a45;color:var(--ink);background:linear-gradient(#fff8e2,#f6e3b4);box-shadow:inset 0 3px 0 #fffbe9,0 6px 0 #8a5a22,0 18px 34px #0008;animation:pmpop .22s cubic-bezier(.2,1.2,.4,1)}\n.sheet h3{color:#2a6e12;text-align:center;text-shadow:0 2px 0 #fff9;margin:0 0 12px}\n.sheet .note{color:var(--mute)}\n@keyframes pmpop{from{transform:scale(.86);opacity:0}to{transform:scale(1);opacity:1}}\n@keyframes pmfade{from{opacity:0}to{opacity:1}}\n@media (prefers-reduced-motion:reduce){.modal,.sheet{animation:none}}\n.chips{gap:5px;margin-bottom:8px}\n.chip{background:linear-gradient(#fffdf2,#f3e2b6);border:3px solid #e2c88e;border-radius:16px;padding:5px 0 4px;box-shadow:0 3px 0 #c9a45f;gap:0;min-width:0}\n.chip .cbag{display:block;width:100%;height:46px}\n.chip .cbag svg{display:block;width:100%;height:100%}\n.chip b{font:400 15px var(--hf);color:#5a2e0a;margin-top:1px}\n.chip.on{border-color:#4aa81f;background:linear-gradient(#f2ffdc,#cdeea0);box-shadow:0 3px 0 #2f7a12,0 0 0 2px #b9ef86}\n.chip:active{transform:translateY(2px)}\n.fhint{color:#7a6a48;text-align:center}\n.fr{background:#fffbea;border-color:#e2c88e}\n"; document.head.appendChild(s); })();

  // Profile page styles live here so the page looks right even if style.css is old or cached
  (function () { var s = document.createElement('style'); s.id = 'pr-css'; s.textContent = "\n.pg.pr{min-height:100%;background:\n radial-gradient(ellipse 60px 22px at 14% 6%,#fff 0 98%,transparent),radial-gradient(ellipse 80px 26px at 22% 8%,#fff 0 98%,transparent),\n radial-gradient(ellipse 70px 22px at 88% 5%,#fff 0 98%,transparent),radial-gradient(ellipse 90px 26px at 78% 9%,#fff 0 98%,transparent),\n linear-gradient(#7fd0ff 0,#9adcff 70px,#27b6d6 130px,#1ea0c8 60%,#1a8fbe 100%)}\n.pr .prh{position:relative;padding:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 12px) 12px 6px;text-align:center}\n.pr .lf{position:absolute;top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 6px);width:70px;height:80px;z-index:0}\n.pr .lf.l{left:4px}.pr .lf.r{right:4px;transform:scaleX(-1)}\n.pr .sign{position:relative;z-index:1;display:block;width:76%;margin:0 auto;padding:6px 10px 10px;border-radius:20px;border:3px solid #7a4514;background:repeating-linear-gradient(90deg,#0000 0,#0000 46px,#5a2e0a33 46px,#5a2e0a33 48px),linear-gradient(#f0a850,#d98a32 50%,#b86a1e);box-shadow:inset 0 3px 0 #ffd79a99,inset 0 -3px 0 #8a4a10aa,0 4px 0 #5a2e0a,0 8px 10px #0004}\n.pr .sign h1{margin:0;font:400 36px/1.05 var(--hf);color:#3fa8ff;-webkit-text-stroke:7px #fff;paint-order:stroke fill;text-shadow:0 3px 0 #1b4a9c;letter-spacing:.5px}\n.pr .sign p{margin:0;font:400 19px/1.1 var(--hf);color:#ffd62e;-webkit-text-stroke:5px #6a3a12;paint-order:stroke fill}\n.pr .prb{padding:10px 12px 20px}\n.pr .cd.warn{margin-bottom:10px}\n.pr .pcard{display:flex;align-items:center;gap:10px;background:linear-gradient(#fff,#eaf3fb);border:3px solid #cfe4f7;border-radius:26px;padding:12px 12px;margin-bottom:10px;box-shadow:0 3px 0 #1a6a9a44}\n.pr .pl{position:relative;flex:none;width:84px;height:84px}\n.pr .pav{width:84px;height:84px;border-radius:50%;border:4px solid #f3b81a;background:radial-gradient(#9fe7ff,#3a9fe0);display:grid;place-items:center;overflow:hidden;position:relative;box-shadow:0 0 0 3px #ffe38a}\n.pr .pav span{font:400 40px var(--hf);color:#fff;text-shadow:0 2px 0 #0b4f9a}\n.pr .pav img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}\n.pr .pen{position:absolute;right:-2px;bottom:0;width:30px;height:30px;border-radius:50%;background:#2a86e8;border:3px solid #fff;display:grid;place-items:center;font-style:normal}\n.pr .pen svg{width:14px;height:14px}\n.pr .pm{flex:1;min-width:0;padding-right:8px;border-right:2px solid #c9d9ea;line-height:1.2}\n.pr .pn2{display:block;font:400 26px/1.1 var(--hf);color:#1b3fa0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.pr .vip{display:inline-flex;align-items:center;gap:4px;margin:3px 0 5px;background:linear-gradient(#4aa8ff,#2272d8);color:#fff;border-radius:999px;padding:2px 12px 2px 8px;font:800 14px Nunito}\n.pr .jn{display:flex;align-items:center;gap:6px;color:#1b3fa0;font:800 14px Nunito}\n.pr .jn svg{flex:none}\n.pr .pv{flex:none;width:88px;display:flex;flex-direction:column;align-items:center;text-align:center;color:#1f8a2a;font:400 17px/1.05 var(--hf)}\n.pr .pv b{font-weight:400;margin-top:3px}\n.pr .bal{display:flex;gap:10px;margin-bottom:10px}\n.pr .bx{flex:1;min-width:0;display:flex;align-items:center;gap:6px;border-radius:24px;padding:10px 8px;border:3px solid #fff;box-shadow:0 4px 0 #0003}\n.pr .bx>svg{flex:none;width:58px;height:58px}\n.pr .bx.gd{background:linear-gradient(#ffeb8a,#ffd24d 55%,#f7bd2a);border-color:#fff3b8}\n.pr .bx.pd{background:linear-gradient(#a8e4ff,#58bff5 55%,#2f9ae0);border-color:#d4f0ff}\n.pr .bx span{display:block;min-width:0;line-height:1.05;flex:1;text-align:center}\n.pr .bx small{display:block;font:400 18px var(--hf);color:#8a5a12}.pr .bx.pd small{color:#0f5a9a}\n.pr .bx b{display:block;font:400 40px/1 var(--hf);color:#4a2c08;overflow:hidden;text-overflow:ellipsis}.pr .bx.pd b{color:#0b2f6a}\n.pr .bx em{display:block;font:400 16px var(--hf);font-style:normal;color:#c26a0a}.pr .bx.pd em{color:#0f6ab8}\n.pr .acts{display:flex;gap:8px;margin-bottom:10px}\n.pr .ab{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:2px;border:3px solid #fff;border-radius:22px;padding:8px 3px;font:400 17px var(--hf);color:#fff;text-shadow:0 2px 0 #0007,0 0 4px #0005;cursor:pointer;box-shadow:0 5px 0 #0004}\n.pr .ab:active{transform:translateY(4px);box-shadow:0 1px 0 #0004}\n.pr .ab svg{width:30px;height:30px;flex:none}.pr .ab span{min-width:0;overflow:visible;white-space:nowrap}\n.pr .ab.pu{background:linear-gradient(#b184ff,#6a2fe0)}.pr .ab.gr{background:linear-gradient(#7ff040,#2fc01a)}.pr .ab.bl{background:linear-gradient(#59c3ff,#1e7fe0)}\n.pr .hbox{border-radius:24px;overflow:hidden;margin-bottom:10px;border:3px solid #2f9a2a;background:#fffaf0;box-shadow:0 4px 0 #0003}\n.pr .hhd{display:flex;align-items:center;gap:8px;background:linear-gradient(#37b52b,#1f8f1a);padding:6px 10px;color:#fff}\n.pr .hhd b{font:400 27px var(--hf);text-shadow:0 2px 0 #0a5a0a;flex:1}\n.pr .hhd button{border:0;background:linear-gradient(#4de03a,#22b81a);color:#fff;font:400 16px var(--hf);border-radius:999px;padding:4px 12px;cursor:pointer;box-shadow:0 2px 0 #0a5a0a;display:flex;align-items:center;gap:4px}\n.pr .hbd{padding:0 14px}\n.pr .hr{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:2px solid #efe6cf}.pr .hr:last-child{border:0}\n.pr .hi{flex:none;width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-style:normal}.pr .hi svg{width:34px;height:34px}\n.pr .hi.hdp{background:#dff0ff}.pr .hi.hwd{background:#e2f7d4}\n.pr .ht{flex:1;min-width:0;line-height:1.2}.pr .ht b{display:block;font:800 19px Nunito;color:#1b3fa0}.pr .ht small{display:block;color:#7a8a99;font:800 14px Nunito;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.pr .hv{flex:none;text-align:right;line-height:1.2}.pr .hv b{display:block;font:400 20px var(--hf)}.pr .pos{color:#1f9a2a}.pr .neg{color:#e03030}\n.pr .bdg2{display:inline-block;margin-top:2px;border-radius:999px;padding:1px 10px;font:800 12px Nunito;color:#fff}\n.pr .bdg2.ok{background:#2fb83a}.pr .bdg2.no{background:#e04040}.pr .bdg2.wt{background:#f0a30a}\n.pr .hnone{text-align:center;color:#7a8a99;padding:18px 0;font:800 15px Nunito}\n.pr .menu{background:linear-gradient(#fff,#eef4fb);border:3px solid #cfe4f7;border-radius:24px;padding:2px 14px;box-shadow:0 4px 0 #0003}\n.pr .menu button{display:flex;align-items:center;gap:12px;width:100%;background:none;border:0;border-bottom:2px solid #dfe8f2;padding:9px 0;cursor:pointer;font:400 22px var(--hf);color:#1b3fa0;text-align:left}\n.pr .menu button:last-child{border:0}.pr .menu button i{flex:none;width:40px;display:grid;place-items:center;font-style:normal}.pr .menu button span{flex:1}\n.pr .chs{margin-top:10px;background:linear-gradient(#fff,#eef4fb);border:3px solid #cfe4f7;border-radius:24px;padding:10px 12px 12px;box-shadow:0 4px 0 #0003}\n.pr .chs>b{display:block;font:400 22px var(--hf);color:#1b3fa0;margin:0 0 8px 2px}\n.pr .chb{display:flex;align-items:center;gap:10px;width:100%;border:0;border-radius:18px;padding:9px 12px;margin-bottom:8px;cursor:pointer;color:#fff;font:400 19px var(--hf);text-align:left;text-shadow:0 2px 0 #0005;box-shadow:0 4px 0 #0003}\n.pr .chb:last-child{margin-bottom:0}.pr .chb:active{transform:translateY(3px);box-shadow:0 1px 0 #0003}\n.pr .chb i{font-style:normal;font-size:26px;width:34px;text-align:center}.pr .chb span{flex:1}.pr .chb svg path{stroke:#fff}\n.pr .chb.k1{background:linear-gradient(#59c3ff,#1e7fe0)}.pr .chb.k2{background:linear-gradient(#7ff040,#2fc01a)}.pr .chb.k3{background:linear-gradient(#b184ff,#6a2fe0)}.pr .chb.k4{background:linear-gradient(#ffd45a,#f0a30a)}\n.note{color:var(--mute);font-size:14px}\n"; document.head.appendChild(s); })();

  // Shop page styles (Fish + Feed tabs) live here, same idea as the Profile / Tasks pages
  (function () { var s = document.createElement('style'); s.id = 'sh-css'; s.textContent = "\n.pg.sh{min-height:100%;position:relative;overflow:hidden;background:radial-gradient(ellipse 70px 24px at 12% 4%,#fffc 0 98%,#0000),radial-gradient(ellipse 90px 26px at 30% 7%,#fffc 0 98%,#0000),radial-gradient(ellipse 80px 24px at 70% 3%,#fffc 0 98%,#0000),linear-gradient(#5cc8ff 0,#35b2f0 150px,#1f93d6 45%,#177fb8 100%)}\n.sh .top{position:relative;height:auto;min-height:132px;padding:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 8px) 10px 30px}\n.sh .mas{position:absolute;left:6px;top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 14px);width:84px;z-index:2;filter:drop-shadow(0 3px 0 #0003)}\n.sh .mas img{width:100%;display:block;transform:rotate(-8deg)}\n.sh .mas i{position:absolute;left:-4px;right:-4px;bottom:-6px;height:16px;border-radius:50%;background:radial-gradient(#fffd,#fff0 70%)}\n.sh .sign{position:relative;z-index:1;width:56%;min-width:170px;box-sizing:border-box;margin:4px auto 0;text-align:center;padding:4px 8px 24px;border-radius:18px;border:3px solid #6a3a10;background:repeating-linear-gradient(90deg,#0000 0,#0000 40px,#5a2e0a33 40px,#5a2e0a33 42px),linear-gradient(#f2ad57,#d98a32 55%,#b8691d);box-shadow:inset 0 3px 0 #ffd79a99,inset 0 -3px 0 #8a4a10aa,0 4px 0 #5a2e0a,0 8px 10px #0004}\n.sh .sign h1{margin:0;font:400 38px/1.05 var(--hf);color:#fff;-webkit-text-stroke:7px #1b4a9c;paint-order:stroke fill;text-shadow:0 3px 0 #1b4a9c;letter-spacing:.5px}\n.sh .sign h1 b{font-weight:400;color:#ffd62e;-webkit-text-stroke:7px #1b4a9c}\n.sh .sign h1.two{font-size:32px}\n.sh .sign .rbn{position:absolute;left:-4%;right:-4%;bottom:-16px;padding:4px 6px;border-radius:14px;border:3px solid #6a3a10;background:linear-gradient(#c98a45,#a96a28);color:#fff3cf;font:400 12px/1.15 var(--hf);text-shadow:0 2px 0 #3a1f08;box-shadow:0 3px 0 #4a2a0c}\n.sh .lf{position:absolute;top:-12px;width:34px;height:34px}.sh .lf.l{left:6px}.sh .lf.r{right:6px;transform:scaleX(-1)}\n.sh .x{position:absolute;right:10px;top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 10px);z-index:3;width:42px;height:42px;border-radius:50%;border:3px solid #fff;background:radial-gradient(#ff6a5a,#d81f1f);box-shadow:0 3px 0 #7a0e0e;padding:0;cursor:pointer;display:grid;place-items:center}\n.sh .x svg{width:20px;height:20px}\n.sh .hs{position:absolute;right:6px;top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 58px);width:70px;z-index:1}\n.sh .cur{display:flex;gap:10px;padding:2px 12px 10px}\n.sh .cpl{flex:1;min-width:0;display:flex;align-items:center;gap:8px;background:linear-gradient(#24478a,#16306a);border:3px solid #0f2552;border-radius:999px;padding:4px 5px 4px 10px;color:#fff;box-shadow:0 3px 0 #0004,inset 0 2px 0 #ffffff26}\n.sh .cpl img{height:32px;width:auto;flex:none;filter:drop-shadow(0 2px 0 #0004)}\n.sh .cpl b{flex:1;min-width:0;font:400 23px var(--hf);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.sh .cpl b small{font:400 15px var(--hf);color:#bfe3ff;margin-right:6px}\n.sh .cpl button{flex:none;width:32px;height:32px;border-radius:50%;border:2px solid #fff;padding:0;cursor:pointer;font:400 24px/1 var(--hf);color:#fff;text-shadow:0 2px 0 #0005;background:linear-gradient(#ffc24a,#f0870a);box-shadow:0 2px 0 #0004}\n.sh .cpl.g2 button{background:linear-gradient(#7cf04a,#27b214)}\n.sh .stab{display:flex;gap:4px;margin:0 12px 12px;padding:4px;border-radius:999px;background:linear-gradient(#1b3f86,#12295f);border:3px solid #0f2552;box-shadow:0 3px 0 #0004;position:relative}\n.sh .stab button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;padding:9px 6px;background:none;color:#fff;font:400 22px var(--hf);text-shadow:0 2px 0 #0a1c44;cursor:pointer;position:relative}\n.sh .stab button svg{width:34px;height:24px;flex:none}\n.sh .stab button.on{background:linear-gradient(#ffe75a,#ffbe1a);color:#6a3a0a;text-shadow:0 2px 0 #fff8;box-shadow:inset 0 0 0 2px #fff3a8,0 2px 0 #b57a00}\n.sh .stab button.on::after{content:\"\";position:absolute;left:50%;bottom:-13px;margin-left:-9px;border:9px solid transparent;border-top-color:#ffbe1a;border-bottom:0}\n.sh .lst{padding:6px 12px 22px}\n.sh .sc{display:flex;flex-wrap:wrap;align-items:center;gap:10px;background:linear-gradient(#fff9e8,#fbefd0);border:3px solid #fff6d8;border-radius:26px;padding:10px 10px 10px 10px;margin-bottom:12px;box-shadow:0 4px 0 #0a4a7a66,0 0 0 2px #e6c986}\n.sh .tl{flex:none;width:92px;height:92px;border-radius:18px;border:3px solid #7fd6ff;display:grid;place-items:center;position:relative;overflow:hidden;background:radial-gradient(ellipse at 20% 100%,#3fb85a55 0 18%,#0000 19%),radial-gradient(ellipse at 85% 100%,#3fb85a55 0 16%,#0000 17%),linear-gradient(#52d2f2,#1f8fd8)}\n.sh .tl img{width:88%;position:relative;z-index:1;filter:drop-shadow(0 3px 2px #0a3a6a55)}\n.sh .tl.bg{background:linear-gradient(#fff,#f5ead0);border-color:#f0dcae}\n.sh .tl.bg svg{width:104%;height:104%}\n.sh .sm{flex:1;min-width:0;line-height:1.15}\n.sh .sm h3{margin:0 0 5px;font:400 23px/1.05 var(--hf);color:#14407a;overflow:hidden;text-overflow:ellipsis}\n.sh .pl2{display:inline-block;white-space:nowrap;background:linear-gradient(#d4f8b0,#b3ec86);color:#1d7a1d;border-radius:999px;padding:2px 12px;font:800 14px Nunito;border:2px solid #fff9}\n.sh .pl2.b{background:linear-gradient(#e1f0ff,#c6e0fa);color:#1d4f8f;display:inline-flex;align-items:center;gap:5px}\n.sh .pl2.b svg{width:17px;height:17px}\n.sh .pl2.s{background:#fff;color:#7a5a20;margin-left:4px}\n.sh .sv{margin-top:4px;color:#5c7893;font:800 16px Nunito}\n.sh .sr{flex:none;width:34%;max-width:140px;align-self:stretch;border-left:2px solid #e6d3a3;padding-left:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}\n.sh .sr .pr2{display:flex;align-items:center;gap:6px;font:400 26px var(--hf);color:#6b3a0c;white-space:nowrap}\n.sh .sr .pr2 img{height:30px;width:auto}\n.sh .bz{width:100%;display:flex;align-items:center;justify-content:center;gap:6px;border:3px solid #fff;border-radius:16px;padding:7px 8px;cursor:pointer;color:#fff;font:400 24px var(--hf);text-shadow:0 2px 0 #0b5a0b,0 0 4px #0b5a0b;background:linear-gradient(#86ee4a,#27b214);box-shadow:0 4px 0 #17700a}\n.sh .bz:active{transform:translateY(3px);box-shadow:0 1px 0 #17700a}\n.sh .bz svg{width:26px;height:26px;flex:none}\n.sh .bz[disabled]{filter:grayscale(.85);opacity:.7}\n.sh .qt{display:flex;align-items:center;gap:8px;margin-top:6px}\n.sh .qt button{width:32px;height:32px;border-radius:50%;border:2px solid #fff;background:linear-gradient(#5fc0ff,#1e86d8);color:#fff;font:400 22px/1 var(--hf);cursor:pointer;box-shadow:0 2px 0 #0a4a8a;padding:0}\n.sh .qt span{min-width:42px;text-align:center;background:#fff;color:#14407a;border-radius:999px;padding:3px 10px;font:400 19px var(--hf);border:2px solid #cfe4f7}\n.sh .sx{flex:1 1 100%;border-top:2px dashed #e6d3a3;padding-top:8px;color:#6f7f5a;font:800 13px Nunito}\n.sh .sx .row{display:flex;align-items:center;gap:8px;margin-top:6px}\n.sh .sx .wb{flex:none;border:3px solid #fff;border-radius:14px;padding:5px 12px;cursor:pointer;color:#fff;font:400 16px var(--hf);background:linear-gradient(#ffd45a,#f0a30a);text-shadow:0 2px 0 #b06f00;box-shadow:0 3px 0 #b06f00}\n.sh .sx .wb[disabled]{filter:grayscale(.85);opacity:.6}\n.sh .sr .wb{width:100%;border:3px solid #fff;border-radius:16px;padding:6px 4px;cursor:pointer;color:#fff;font:400 17px var(--hf);background:linear-gradient(#ffd45a,#f0a30a);text-shadow:0 2px 0 #b06f00;box-shadow:0 3px 0 #b06f00}\n.sh .sr .wb[disabled]{filter:grayscale(.85);opacity:.6}\n.sh .sr .wi{font:800 11px/1.15 Nunito,sans-serif;color:#6f7f5a;text-align:center}\n"; document.head.appendChild(s); })();

  // Refer Friends page styles live here (same idea as the Shop / Profile pages)
  (function () { var s = document.createElement('style'); s.id = 'rf-css'; s.textContent = "\n.pg.rf{min-height:100%;background:radial-gradient(ellipse 70px 22px at 10% 3%,#fffd 0 98%,#0000),radial-gradient(ellipse 90px 24px at 34% 6%,#fffd 0 98%,#0000),radial-gradient(ellipse 80px 22px at 82% 3%,#fffd 0 98%,#0000),linear-gradient(#59c3ff 0,#9ad9ff 150px,#8fdc6a 270px,#52bb3f 55%,#3aa338 100%);position:relative;overflow:hidden}\n.rf .top{position:relative;height:auto;min-height:150px;padding:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 8px) 10px 30px}\n.rf .mas{position:absolute;left:4px;top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 12px);width:92px;z-index:2;filter:drop-shadow(0 3px 0 #0003)}\n.rf .mas img{width:100%;display:block;transform:rotate(-8deg)}.rf .mas i{position:absolute;left:-6px;right:-6px;bottom:-6px;height:16px;border-radius:50%;background:radial-gradient(#fffd,#fff0 70%)}\n.rf .gf{position:absolute;right:6px;top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px) + 30px);width:78px;z-index:2;filter:drop-shadow(0 3px 0 #0003)}\n.rf .sign{position:relative;z-index:1;width:56%;min-width:170px;box-sizing:border-box;margin:8px auto 0;text-align:center;padding:2px 8px 26px;border-radius:18px;border:3px solid #6a3a10;background:repeating-linear-gradient(90deg,#0000 0,#0000 40px,#5a2e0a33 40px,#5a2e0a33 42px),linear-gradient(#f2ad57,#d98a32 55%,#b8691d);box-shadow:inset 0 3px 0 #ffd79a99,inset 0 -3px 0 #8a4a10aa,0 4px 0 #5a2e0a,0 8px 10px #0004}\n.rf .sign h1{margin:0;font:400 30px/1 var(--hf);color:#4aa8ff;-webkit-text-stroke:7px #fff;paint-order:stroke fill;text-shadow:0 3px 0 #1b4a9c}\n.rf .sign h1 b{display:block;font-weight:400;font-size:36px;color:#ffd62e;-webkit-text-stroke:7px #6a3a12;text-shadow:0 3px 0 #6a3a12}\n.rf .sign .rbn{position:absolute;left:-8%;right:-8%;bottom:-16px;padding:4px 6px;border-radius:14px;border:3px solid #6a3a10;background:linear-gradient(#c98a45,#a96a28);color:#fff3cf;font:400 12px/1.15 var(--hf);text-shadow:0 2px 0 #3a1f08;box-shadow:0 3px 0 #4a2a0c}\n.rf .lf{position:absolute;top:-12px;width:32px;height:32px}.rf .lf.l{left:4px}.rf .lf.r{right:4px;transform:scaleX(-1)}\n.rf .crn{position:absolute;left:8%;top:-22px;width:38px;transform:rotate(-14deg)}\n.rf .bd2{padding:0 12px 20px}\n.rf .rib{position:relative;z-index:1;width:64%;margin:0 auto -14px;text-align:center;padding:5px 8px;border-radius:14px;border:3px solid #6a3a10;background:linear-gradient(#c98a45,#9a5f22);color:#fff;font:400 19px var(--hf);text-shadow:0 2px 0 #3a1f08;box-shadow:0 3px 0 #4a2a0c}\n.rf .box{background:linear-gradient(#fff9e8,#fbefd0);border:3px solid #fff6d8;border-radius:24px;padding:10px;margin-bottom:10px;box-shadow:0 4px 0 #0a4a2a55,0 0 0 2px #e6c986}\n.rf .lk{display:flex;align-items:center;gap:8px;padding-top:12px}\n.rf .lkb{flex:1;min-width:0;display:flex;align-items:center;gap:8px;border:2px dashed #8fcdf0;border-radius:16px;background:#f3faff;padding:6px 8px}\n.rf .lkb i{flex:none;width:34px;height:34px;border-radius:50%;background:linear-gradient(#59c3ff,#1e7fe0);display:grid;place-items:center}.rf .lkb i svg{width:20px;height:20px}\n.rf .lkb span{flex:1;min-width:0;word-break:break-all;font:800 14px/1.2 Nunito;color:#14407a}\n.rf .cpb{flex:none;display:flex;align-items:center;gap:4px;border:3px solid #fff;border-radius:16px;padding:9px 12px;cursor:pointer;color:#fff;font:400 20px var(--hf);text-shadow:0 2px 0 #0a3f8f;background:linear-gradient(#59b8ff,#1e6fe0);box-shadow:0 4px 0 #0f4aa8}\n.rf .cpb:active,.rf .shb:active{transform:translateY(3px)}.rf .cpb svg{width:22px;height:22px}\n.rf .two{display:flex;gap:10px;margin-bottom:10px}\n.rf .tile2{flex:1;min-width:0;display:flex;align-items:center;gap:6px;border-radius:22px;padding:8px 10px;border:3px solid #f0b83a;background:linear-gradient(#fff6d6,#fde8a8);box-shadow:0 4px 0 #0a4a2a55}\n.rf .tile2.bl{border-color:#7fc4f0;background:linear-gradient(#e8f6ff,#c6e6fb)}\n.rf .tile2 img{height:52px;width:auto;flex:none}.rf .tile2 div{flex:1;text-align:center;line-height:1}\n.rf .tile2 b{display:block;font:400 38px var(--hf);color:#14233a}.rf .tile2 small{font:800 13px Nunito;color:#14407a}\n.rf .earn{display:flex;align-items:center;padding:8px 10px}\n.rf .earn>div{flex:1;min-width:0;display:flex;align-items:center;gap:8px}.rf .earn>div+div{border-left:2px solid #e6d3a3;padding-left:10px}\n.rf .earn svg{flex:none;width:56px;height:56px}\n.rf .earn span{flex:1;text-align:center;line-height:1.05;min-width:0}.rf .earn small{display:block;font:800 14px Nunito;color:#14407a}\n.rf .earn b{font:400 29px var(--hf);color:#b8560a}.rf .earn b em{font:400 20px var(--hf);font-style:normal}\n.rf .cm{margin:-2px 0 10px;text-align:center;font:800 13px Nunito;color:#fff;text-shadow:0 1px 0 #0a4a2a,0 0 3px #0a4a2a}\n.rf .shb{width:100%;display:flex;align-items:center;justify-content:center;gap:12px;border:3px solid #fff;border-radius:999px;padding:12px 10px;margin-bottom:14px;cursor:pointer;color:#fff;font:400 28px var(--hf);text-shadow:0 2px 0 #0b5a0b,0 0 5px #0b5a0b;background:linear-gradient(#86ee4a,#27b214);box-shadow:0 5px 0 #17700a,0 8px 10px #0003}\n.rf .shb svg{width:38px;height:38px;flex:none}\n.rf .rtab{display:inline-flex;align-items:center;gap:8px;margin-left:6px;padding:7px 26px 7px 12px;border-radius:16px 22px 0 0;background:linear-gradient(#37b52b,#1f8f1a);color:#fff;font:400 22px var(--hf);text-shadow:0 2px 0 #0a5a0a;border:3px solid #fff;border-bottom:0;position:relative;top:3px;z-index:1}\n.rf .rtab svg{width:26px;height:26px}.rf .rtab small{font:800 12px Nunito;opacity:.85;text-shadow:none}\n.rf .rl{background:linear-gradient(#fff9e8,#fbefd0);border:3px solid #fff6d8;border-radius:0 24px 24px 24px;padding:2px 12px;box-shadow:0 4px 0 #0a4a2a55,0 0 0 2px #e6c986}\n.rf .rr{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:2px solid #efdcae}.rf .rr:last-child{border:0}\n.rf .av{flex:none;width:54px;height:54px;border-radius:50%;border:3px solid #fff;display:grid;place-items:center;color:#fff;font:400 26px var(--hf);text-shadow:0 2px 0 #0004;box-shadow:0 0 0 2px #9bd6f5}\n.rf .rm{flex:1;min-width:0;line-height:1.2}.rf .rm b{display:block;font:800 19px Nunito;color:#14407a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rf .rm small{display:block;font:800 14px Nunito;color:#8a7a5a}\n.rf .rp{flex:none;display:flex;flex-direction:column;gap:4px;align-items:flex-end}\n.rf .gp{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:3px 8px 3px 12px;border:2px solid #fff;color:#fff;font:400 18px var(--hf);text-shadow:0 2px 0 #0b5a0b;background:linear-gradient(#4de03a,#1f9a1a);box-shadow:0 2px 0 #0a5a0a}\n.rf .gp img{height:22px;width:auto}.rf .gp.b{background:linear-gradient(#59b8ff,#1e6fe0);text-shadow:0 2px 0 #0a3f8f;box-shadow:0 2px 0 #0f4aa8;font-size:15px}\n.rf .none{text-align:center;padding:18px 6px;font:800 15px Nunito;color:#8a7a5a}\n"; document.head.appendChild(s); })();

  // Withdraw page + buy animation + "Congratulations" window styles live here (same idea as the other pages)
  (function () {
    var c = [
      '.sheet.wdx{max-width:440px;max-height:94%;padding:20px 18px 16px;border-radius:30px}',
      '.wdx .wdh{text-align:center;margin:-2px 0 12px}',
      '.wdx .wdi{width:84px;height:84px;margin:0 auto 6px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(#fff6c8,#ffd45a);border:4px solid #fff;box-shadow:0 0 0 3px #e9b44a,0 6px 0 #b8801f}',
      '.wdx .wdi svg{width:54px;height:54px}',
      '.wdx .wdh h3{margin:0;font:400 32px/1.05 var(--hf);color:#2a6e12;text-shadow:0 2px 0 #fff9}',
      '.wdx .wdh p{margin:6px 0 0;font:800 13px/1.3 Nunito,sans-serif;color:#7a6a48}',
      '.wdx .wdbal{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding:12px 14px;border-radius:24px;border:3px solid #d4f0ff;background:linear-gradient(#a8e4ff,#58bff5 55%,#2f9ae0);box-shadow:0 4px 0 #1b6aa8}',
      '.wdx .wdbal img{width:52px;height:52px;flex:none}',
      '.wdx .wdbal div{flex:1;min-width:0;line-height:1.1;text-align:center}',
      '.wdx .wdbal small{display:block;font:400 18px var(--hf);color:#0f5a9a}',
      '.wdx .wdbal b{display:block;font:400 40px/1.05 var(--hf);color:#0b2f6a;overflow:hidden;text-overflow:ellipsis}',
      '.wdx .wdbal em{display:block;font:400 17px var(--hf);font-style:normal;color:#0f6ab8}',
      '.wdx .wdl{display:block;margin:12px 4px 5px;font:400 19px var(--hf);color:#8a5a12}',
      '.wdx .wdr{display:flex;gap:8px;align-items:center}',
      '.wdx .inp{height:56px;padding:0 16px;font-size:17px;border-radius:18px;border:3px solid #e2c88e;background:#fff}',
      '.wdx .inp:focus{outline:0;border-color:#4aa81f;box-shadow:0 0 0 3px #b9ef8688}',
      '.wdx .wdp{flex:none;height:56px;padding:0 16px;border:3px solid #fff;border-radius:18px;cursor:pointer;color:#fff;font:400 19px var(--hf);text-shadow:0 2px 0 #0a3f8f;background:linear-gradient(#59b8ff,#1e6fe0);box-shadow:0 4px 0 #0f4aa8}',
      '.wdx .wdp:active,.wdx .wdq button:active{transform:translateY(3px)}',
      '.wdx .wdq{display:flex;gap:8px;margin-top:8px}',
      '.wdx .wdq button{flex:1;padding:9px 4px;border:3px solid #fff;border-radius:16px;cursor:pointer;color:#7a4a00;font:400 18px var(--hf);background:linear-gradient(#ffe27a,#f5a817);box-shadow:0 3px 0 #b06f00}',
      '.wdx .wdg{margin:14px 0 0;padding:11px 12px;border-radius:18px;text-align:center;background:#e9f9d8;border:2px dashed #7fcf4a;font:800 15px Nunito,sans-serif;color:#2a6e12}',
      '.wdx .wdg b{font:400 22px var(--hf)}',
      '.wdx .bt.wdgo{width:100%;margin-top:14px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:30px;padding:14px 10px;border-radius:24px;border:3px solid #fff;box-shadow:0 6px 0 #b06f00}',
      '.wdx .bt.wdgo svg{width:38px;height:38px;flex:none}',
      '.wdx .wdn{margin-top:10px;text-align:center;font:800 12.5px/1.35 Nunito,sans-serif;color:#7a6a48}',
      '.wdx .wdw{margin:0 0 12px;padding:9px 12px;border-radius:14px;background:#fff1c9;border:2px solid #f0c75a;font:800 13px Nunito,sans-serif;color:#7a4a00;text-align:center}',
      /* buy successful: small pop in the middle of the screen */
      '.bfx{position:absolute;inset:0;z-index:70;display:grid;place-items:center;pointer-events:none}',
      '.bfc{position:relative;min-width:210px;padding:16px 26px 14px;border-radius:28px;text-align:center;background:linear-gradient(#fffdf0,#f6e3b4);border:4px solid #c58a45;box-shadow:inset 0 3px 0 #fffbe9,0 6px 0 #8a5a22,0 18px 30px #0007;animation:bfpop 1.45s cubic-bezier(.2,1.3,.4,1) both}',
      '.bfb{width:78px;height:78px;margin:0 auto -6px;animation:bfhop .6s .15s ease-out both}.bfb svg{width:100%;height:100%;display:block}',
      '.bfk{position:absolute;left:50%;top:-22px;width:46px;height:46px;margin-left:-23px;filter:drop-shadow(0 3px 0 #1b6a0e);animation:bfck .45s .1s cubic-bezier(.2,1.6,.4,1) both}.bfk svg{width:100%;height:100%;display:block}',
      '.bfc b{display:block;margin-top:6px;font:400 25px/1.05 var(--hf);color:#2a6e12;text-shadow:0 2px 0 #fff9}',
      '.bfc span{display:block;margin-top:3px;font:800 15px Nunito,sans-serif;color:#7a5a20}',
      '.bfs{position:absolute;font-size:22px;animation:bfst 1.1s ease-out both}',
      '@keyframes bfpop{0%{transform:scale(.4) translateY(30px);opacity:0}18%{transform:scale(1.08) translateY(0);opacity:1}28%{transform:scale(1)}80%{transform:scale(1);opacity:1}100%{transform:scale(.9) translateY(-34px);opacity:0}}',
      '@keyframes bfhop{0%{transform:scale(.3) rotate(-20deg)}60%{transform:scale(1.15) rotate(6deg)}100%{transform:scale(1) rotate(0)}}',
      '@keyframes bfck{from{transform:scale(0) rotate(-90deg)}to{transform:scale(1) rotate(0)}}',
      '@keyframes bfst{0%{transform:translateY(0) scale(.3);opacity:0}30%{opacity:1}100%{transform:translateY(-70px) scale(1.1);opacity:0}}',
      /* new fish: big Congratulations window */
      '.modal.cgm{z-index:60;align-items:center;justify-content:center;padding:18px;background:#0a2a0ccc}',
      '.cgc{position:relative;width:100%;max-width:380px}',
      '.cgf{position:absolute;inset:-60px -18px;overflow:hidden;pointer-events:none}',
      '.cgf i{position:absolute;top:-16px;width:10px;height:16px;border-radius:3px;animation:cgfall linear infinite}',
      '.cgs{position:relative;overflow:hidden;text-align:center;padding:26px 18px 20px;border-radius:32px;border:5px solid #c58a45;background:linear-gradient(#fffbe9,#f6e3b4);box-shadow:inset 0 3px 0 #fffbe9,0 7px 0 #8a5a22,0 20px 40px #000a;animation:cgin .5s cubic-bezier(.2,1.3,.4,1) both}',
      '.cgr{position:absolute;left:50%;top:70px;width:420px;height:420px;margin:-210px 0 0 -210px;border-radius:50%;background:repeating-conic-gradient(#ffe27a55 0 12deg,#0000 12deg 30deg);animation:cgspin 14s linear infinite;pointer-events:none}',
      '.cgfish{position:relative;width:150px;height:150px;margin:0 auto 4px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(#9fe7ff,#3a9fe0);border:5px solid #fff;box-shadow:0 0 0 4px #f3b81a,0 8px 0 #0b4f9a55;animation:cgbob 1.6s ease-in-out infinite alternate}',
      '.cgfish img{width:118px;height:auto;display:block;filter:drop-shadow(0 4px 2px #0a3a6a66)}',
      '.cgs h2{position:relative;margin:10px 0 4px;font:400 36px/1.05 var(--hf);color:#ffd62e;-webkit-text-stroke:7px #6a3a12;paint-order:stroke fill;text-shadow:0 3px 0 #6a3a12}',
      '.cgs p{position:relative;margin:4px 0 8px;font:400 24px/1.15 var(--hf);color:#1b3fa0}',
      '.cgown{position:relative;display:inline-block;margin-bottom:14px;padding:3px 14px;border-radius:999px;background:linear-gradient(#d4f8b0,#b3ec86);color:#1d7a1d;font:800 14px Nunito,sans-serif;border:2px solid #fff9}',
      '.cgs .bt{position:relative;width:100%;font-size:28px;padding:13px;border-radius:22px;border:3px solid #fff}',
      '@keyframes cgin{from{transform:scale(.5) translateY(40px);opacity:0}to{transform:scale(1);opacity:1}}',
      '@keyframes cgspin{to{transform:rotate(360deg)}}',
      '@keyframes cgbob{from{transform:translateY(0) rotate(-3deg)}to{transform:translateY(-8px) rotate(3deg)}}',
      '@keyframes cgfall{0%{transform:translateY(0) rotate(0);opacity:1}100%{transform:translateY(560px) rotate(540deg);opacity:.9}}',
      '.cgem{font-size:84px;line-height:1;animation:cgbob 1.6s ease-in-out infinite alternate,cgpop .7s cubic-bezier(.2,1.6,.4,1) both}',
      '.cgrw{position:relative;margin:2px 0 10px;font:400 42px/1.05 var(--hf);color:#2a6e12;-webkit-text-stroke:6px #fff;paint-order:stroke fill;text-shadow:0 3px 0 #fff9;animation:cgpop .7s .15s cubic-bezier(.2,1.6,.4,1) both}',
      '@keyframes cgpop{from{transform:scale(0)}to{transform:scale(1)}}',
      '@media (prefers-reduced-motion:reduce){.cgem,.cgrw,.bfc,.bfb,.bfk,.bfs,.cgs,.cgr,.cgfish,.cgf i{animation:none}}'
    ].join('\n');
    var el = document.createElement('style'); el.id = 'fx-css'; el.textContent = c; document.head.appendChild(el);
  })();

  // Tasks page styles live here too (same idea as the Profile page above)
  (function () {
    var c = [
      '.tkp{--tk-top:var(--tk-js,calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px)));height:100%;display:flex;flex-direction:column;overflow:hidden;position:relative;background:linear-gradient(#9adcff 0,#4fb6f6 170px,#2093e6 460px,#1573cb 100%)}',
      '.tkh{position:relative;flex:none;height:calc(150px + var(--tk-top));overflow:hidden;background:radial-gradient(ellipse 60px 20px at 12% 22%,#fff 0 98%,transparent),radial-gradient(ellipse 80px 24px at 24% 30%,#fff 0 98%,transparent),radial-gradient(ellipse 70px 20px at 88% 16%,#fff 0 98%,transparent),radial-gradient(ellipse 90px 24px at 76% 26%,#fff 0 98%,transparent)}',
      '.tkh::after{content:"";position:absolute;left:-12%;right:-12%;bottom:-34px;height:78px;border-radius:50%;background:radial-gradient(#7fdc55,#3f9a27 70%);box-shadow:0 -4px 0 #a6ee7a}',
      '.tfish{position:absolute;left:0;top:calc(34px + var(--tk-top));width:24%;z-index:2;animation:tfl 2.8s ease-in-out infinite alternate}',
      '.tfish img{width:100%;display:block;filter:drop-shadow(0 4px 2px #0a4a8a55)}',
      '.tspl{position:absolute;left:8%;right:8%;bottom:-10px;height:16px;border-radius:50%;background:radial-gradient(#fff,#a6e4ff 60%,transparent 70%);opacity:.9}',
      '@keyframes tfl{from{transform:translateY(0) rotate(-3deg)}to{transform:translateY(-7px) rotate(3deg)}}',
      '.tsign{position:absolute;left:53%;top:calc(14px + var(--tk-top));width:54%;transform:translateX(-50%);text-align:center;z-index:3}',
      '.tsign em{position:absolute;left:14%;top:-20px;font-style:normal;font-size:28px;transform:rotate(-14deg);filter:drop-shadow(0 2px 0 #7a4a00)}',
      '.tpl{background:repeating-linear-gradient(0deg,#0000 0,#0000 22px,#7a4a2288 22px,#7a4a2288 24px),linear-gradient(#cf9553,#a46b35 60%,#8e5a2a);border:3px solid #5a3412;border-radius:16px;padding:6px 6px 3px;box-shadow:0 4px 0 #3d220b,inset 0 2px 0 #e9bb82}',
      '.tpl h1{margin:0;font:400 31px/.9 var(--hf);color:#fff;-webkit-text-stroke:6px #1b4a9c;paint-order:stroke fill}',
      '.tpl h1 span{display:block}.tpl h1 .y{font-size:40px;color:#ffd62e;-webkit-text-stroke:6px #8a4300}',
      '.trib{margin:-3px 4px 0;padding:4px 6px;border-radius:14px;background:linear-gradient(#b87b45,#7d4724);border:2px solid #4b2a0f;color:#fff6dc;font:800 11.5px/1.15 Nunito,sans-serif;text-shadow:0 1px 0 #3a1f08,0 0 3px #3a1f08;box-shadow:0 3px 0 #3d220b}',
      '.thouse{position:absolute;right:2%;top:calc(50px + var(--tk-top));font-size:56px;line-height:1;z-index:2;filter:drop-shadow(0 4px 2px #0a4a8a44)}',
      '.ttree{position:absolute;right:-6px;top:calc(16px + var(--tk-top));font-size:52px;line-height:1;z-index:1}',
      '.tkb{position:relative;z-index:4;padding:0 10px;flex:1;min-height:0;display:flex;flex-direction:column}',
      '.tkt{flex:none;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:-4px}',
      '.tt{position:relative;border:2px solid #fff;border-radius:18px;padding:7px 1px 6px;background:linear-gradient(#f6fbff,#cde6fa);box-shadow:0 3px 0 #1a6fb8aa;display:flex;flex-direction:column;align-items:center;gap:2px;font:800 11.5px Nunito,sans-serif;color:#1a3f7a;cursor:pointer;min-width:0}',
      '.tt i{font-style:normal;font-size:28px;line-height:1.15}.tt span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.tt.on{background:linear-gradient(#63c0ff,#1d7fdc);color:#fff;border-color:#ffc21a;box-shadow:0 0 0 2px #ffe27a,0 3px 0 #0b4f94;text-shadow:0 1px 0 #0b3f7a}',
      '.tt.on::after{content:"";position:absolute;left:50%;bottom:-11px;transform:translateX(-50%);border:8px solid transparent;border-top-color:#ffc21a;border-bottom:0}',
      '.tt.add{background:linear-gradient(#e3ffc4,#93e25c);color:#1d5a0c;border-color:#fff}',
      '.tt.add i{width:31px;height:31px;margin:1px 0;border-radius:50%;background:linear-gradient(#66dc43,#1f9a14);color:#fff;font:400 25px/31px var(--hf);box-shadow:0 2px 0 #167a0c}',
      '.tkl{flex:1;min-height:0;margin-top:16px;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:2px 0 8px;scrollbar-width:none}.tkl::-webkit-scrollbar{display:none}',
      '.tfoot{position:relative;height:74px;margin-top:4px;overflow:hidden}',
      '.tfoot .lp{position:absolute;border-radius:50%;background:radial-gradient(#7fe05a,#3fa326);box-shadow:0 2px 0 #1f7a1a,inset 0 2px 0 #b6f58f}',
      '.tfoot .l1{left:30%;top:22px;width:62px;height:24px}.tfoot .l2{left:60%;top:40px;width:46px;height:18px}',
      '.tfoot .lt{position:absolute;left:3%;bottom:2px;font-size:44px;line-height:1;filter:drop-shadow(0 3px 0 #0a4a8a44)}',
      '.tfoot .fe{position:absolute;right:0;bottom:0;width:76px;height:44px;background:linear-gradient(90deg,#0000 0 6px,#b37a40 6px 16px,#0000 16px 30px,#b37a40 30px 40px,#0000 40px 54px,#b37a40 54px 64px,#0000 64px),linear-gradient(#0000 0 12px,#c98b4c 12px 20px,#0000 20px 28px,#c98b4c 28px 36px,#0000 36px);border-radius:6px;opacity:.95}',
      '.tr{display:flex;align-items:center;gap:10px;padding:10px 12px 10px 10px;margin-bottom:11px;border-radius:26px;background:linear-gradient(#fcfeff,#e2eefb);border:3px solid #c9e2f8;box-shadow:0 4px 0 #0d5fae88,inset 0 0 0 2px #fff;color:#14336e}',
      '.tic{width:58px;height:58px;flex:none;border-radius:50%;display:grid;place-items:center;background:radial-gradient(#f7fcff,#cfe6fa);box-shadow:inset 0 0 0 2px #fff}',
      '.tic img{width:46px;display:block}.tic svg{width:52px;height:52px;display:block}.tic.e{font-size:31px;line-height:1}',
      '.tic.lg2{overflow:hidden;background:#fff}.tic.lg2 img{width:100%;height:100%;object-fit:cover;border-radius:50%}',
      '.ttx{flex:1;min-width:0}.ttx b{display:block;font:800 17px/1.15 Nunito,sans-serif;color:#14336e;overflow-wrap:anywhere}',
      '.ttx small{display:block;margin-top:3px;font:800 13px Nunito,sans-serif;color:#5a7aa5}',
      '.rw{display:inline-flex;align-items:center;gap:4px;margin-top:5px;padding:2px 12px 2px 4px;border-radius:999px;background:#fff0ae;border:2px solid #fbe08a;color:#8a5208;font:800 15px/1.2 Nunito,sans-serif}.rw img{width:24px;height:24px}',
      '.tag{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:999px;background:#d5e8b6;color:#2d6b14;font:800 11px Nunito,sans-serif;vertical-align:middle}',
      '.gb{flex:none;min-width:92px;height:52px;padding:0 12px;border-radius:20px;border:2px solid #d6ffbd;background:linear-gradient(#a2f26e,#38bb1e 55%,#27a312);box-shadow:0 4px 0 #1b7a0d,inset 0 2px 0 #ffffff77;color:#fff;font:400 25px var(--hf);text-shadow:0 2px 0 #1b6a0e;-webkit-text-stroke:.6px #1b6a0e;display:flex;align-items:center;justify-content:center;gap:1px;cursor:pointer}',
      '.gb:active{transform:translateY(3px);box-shadow:0 1px 0 #1b7a0d}.gb svg{width:20px;height:20px;flex:none}',
      '.gb.y{border-color:#fff0b0;background:linear-gradient(#ffe27a,#f5a817 60%,#ea930b);box-shadow:0 4px 0 #b06f00,inset 0 2px 0 #fff8;text-shadow:0 2px 0 #b06f00;-webkit-text-stroke:.6px #b06f00;font-size:21px}',
      '.gb.c{border-color:#fff;background:linear-gradient(#eef6ff,#bcd8f2);box-shadow:0 4px 0 #8fb2d4;color:#2a5a8a;font:800 15px Nunito,sans-serif;text-shadow:none;-webkit-text-stroke:0}',
      '.gb.dn{border-color:#f4f6f8;background:linear-gradient(#e9edf1,#c1c9d1);box-shadow:0 4px 0 #99a4af;color:#566472;font:800 16px Nunito,sans-serif;text-shadow:none;-webkit-text-stroke:0;gap:6px;cursor:default}',
      '.gb.dn:active{transform:none;box-shadow:0 4px 0 #99a4af}.gb.dn svg{width:26px;height:26px}',
      '.tlg{margin-bottom:11px;padding:10px 12px 12px;border-radius:26px;background:linear-gradient(#fcfeff,#e2eefb);border:3px solid #c9e2f8;box-shadow:0 4px 0 #0d5fae88,inset 0 0 0 2px #fff;color:#14336e}',
      '.tlg .tl1{display:flex;align-items:center;gap:10px}.tlg .tl1 .ttx b{font-size:19px}',
      '.tdays{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px}',
      '.td{text-align:center;border-radius:12px;background:#e6f1fc;border:2px solid #cfe5f9;color:#41618c;font:800 10px Nunito,sans-serif;padding:4px 0}.td b{display:block;margin-top:1px;font:800 14px Nunito,sans-serif}',
      '.td.on{background:#4cc22e;color:#fff;border-color:#2f9a1a}.td.l{background:#fff0ae;border-color:#f3c75a;color:#8a5208}',
      '.tmsg{margin-bottom:11px;padding:14px;border-radius:22px;text-align:center;color:#fff;font:800 15px Nunito,sans-serif;background:#ffffff33;border:2px solid #ffffff55;text-shadow:0 1px 2px #0b3f7a99}',
      '.tcard{margin-bottom:11px;padding:12px;border-radius:26px;background:linear-gradient(#fcfeff,#e2eefb);border:3px solid #c9e2f8;box-shadow:0 4px 0 #0d5fae88,inset 0 0 0 2px #fff;color:#14336e}',
      '.tkl>.note{color:#fff;text-shadow:0 1px 2px #0b3f7a99;text-align:center;margin:0 4px 11px}',
      '.tcard .bt.c{background:linear-gradient(#eef6ff,#bcd8f2);color:#2a5a8a;box-shadow:0 4px 0 #8fb2d4}',
      '.note{font-size:13px;color:var(--mute);margin:4px 2px 8px;font-weight:700}',
      '.tcard .note{color:#5a7aa5}.tcard .ofr{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:8px 0;border-bottom:1px solid #cfe5f9}.tcard .ofr:last-of-type{border:0}',
      '.bt.w{min-width:84px}.tx{flex:1;min-width:0}.tx b{display:block}.tx small{display:block;color:var(--gold);font-size:14px}',
      '.lab{display:block;font-size:13px;color:var(--mute);margin:8px 0 3px}',
      '.pk{display:flex;align-items:center;gap:8px;width:100%;border:2px solid var(--cardb);background:#fff9;border-radius:14px;padding:9px 12px;margin-bottom:6px;font:800 15px Nunito,sans-serif;color:var(--ink);cursor:pointer;text-align:left}.pk.on{border-color:var(--g2);background:#d8efc0}',
      '.pk>span{flex:1;min-width:0;line-height:1.2}.pk small{display:block;font:800 11.5px Nunito,sans-serif;color:var(--mute)}.pk .pt{flex:none;padding:2px 8px;border-radius:999px;background:#ffe27a;color:#7a4a00;font:800 11px Nunito,sans-serif}.pk .pt.g{background:#bff09a;color:#1d5a0c}.pk>b{flex:none}.how{margin:10px 0 6px;padding:8px 10px;border-radius:12px;background:#fff8;border:2px dashed var(--cardb);font:800 12.5px/1.35 Nunito,sans-serif}.ab h4{margin:12px 0 3px;font:400 18px var(--hf);color:#2a6e12}.ab p{margin:0;font:800 13.5px/1.4 Nunito,sans-serif;color:var(--ink)}.ab .warn2{margin-top:12px;padding:8px 10px;border-radius:12px;background:#fff1c9;border:2px solid #f0c75a}',
      '.cp{display:flex;gap:8px;align-items:center;background:#fff8;border:2px solid var(--cardb);border-radius:14px;padding:6px 6px 6px 10px}.cp span{flex:1;word-break:break-all;font-size:14px}',
      '.prog{height:8px;border-radius:8px;background:#0001;margin-top:5px;overflow:hidden}.prog i{display:block;height:100%;background:var(--g2)}',
      '@media (prefers-reduced-motion:reduce){.tfish{animation:none}}'
    ].join('\n');
    var el = document.createElement('style'); el.id = 'tk-css'; el.textContent = c; document.head.appendChild(el);
  })();
  var CFG0 = window.PM_CONFIG || {};
  var TG = window.Telegram && window.Telegram.WebApp;
  // Telegram draws its Close / menu buttons over the top of the game: keep the Tasks header below them
  function safeTop() {
    try {
      var a = (TG.safeAreaInset && TG.safeAreaInset.top) || 0, b = (TG.contentSafeAreaInset && TG.contentSafeAreaInset.top) || 0;
      var m = a + b || Number(CFG0.TASK_TOP) || 0; // Telegram's value, or the manual one from site-config.js
      if (m > 0) document.documentElement.style.setProperty('--tk-js', m + 'px');
    } catch (e) { /* old Telegram: the CSS variables are used instead */ }
  }
  if (TG && TG.onEvent) ['safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged', 'viewportChanged'].forEach(function (ev) { try { TG.onEvent(ev, safeTop); } catch (e) { /* ignore */ } });
  safeTop();
  var t = I18N.t;
  try {
    if (TG) {
      TG.ready();
      TG.expand();
      if (TG.setHeaderColor) TG.setHeaderColor('#2a6e12');
      if (TG.setBackgroundColor) TG.setBackgroundColor('#2a6e12');
      if (TG.disableVerticalSwipes) TG.disableVerticalSwipes();
    }
  } catch (e) { /* old Telegram version */ }

  // pictures for each fish id (new fish: add a line here + on the server)
  var ASSET = {
    clown: { h: S.ch, f: [S.c1, S.c2, S.c3, S.c4], bg: '#fde4d0', s: 1 },
    tang: { h: S.th, f: [S.t1, S.t2, S.t3, S.t4], bg: '#d8ecff', s: 1 },
    // s = size in the pond (1 = normal). More frames = smoother swimming.
    turtle: { h: S.tuh, f: [S.tu1, S.tu2, S.tu3, S.tu4], bg: '#dff3cf', s: 1.1 },
    koi: { h: S.koh, f: [S.ko1, S.ko2, S.ko3, S.ko4], bg: '#ffe6e2', s: 1.05 },
    puffer: { h: S.puh, f: [S.pu1, S.pu2, S.pu3, S.pu4], bg: '#fff1c8', s: 1 },
    angel: { h: S.anh, f: [S.an1, S.an2, S.an3, S.an4], bg: '#ece4ff', s: 1 }
  };
  var TABS = [['pond', '🌊', 'pond'], ['fish', '🐟', 'fish'], ['task', '📅', 'tasks'], ['friends', '🎁', 'friends'], ['profile', '👤', 'profile']];
  var TASK_ICON = { news: '📣', feed: '🐟', three: '🌊', inv1: '🎁', inv3: '👥' };
  var FATAL_CODES = { expired: 1, unauthorized: 1, banned: 1, no_telegram: 1 };
  var IC = {
    globe: '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>',
    on: '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 9c1.4 1.7 1.4 4.3 0 6M19 6.5c3 3.3 3 7.7 0 11"/></svg>',
    off: '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></svg>',
    food: '<svg viewBox="0 0 40 40" width="34" height="34"><path d="M10 14 Q8 34 14 36 H26 Q32 34 30 14Z" fill="#c98a3c" stroke="#7a4a14" stroke-width="2.4"/><path d="M8 14 Q20 6 32 14 Q20 20 8 14Z" fill="#e7b25f" stroke="#7a4a14" stroke-width="2.4"/><circle cx="16" cy="27" r="3" fill="#7a4a14"/><circle cx="24" cy="25" r="2.4" fill="#7a4a14"/><circle cx="21" cy="31" r="2" fill="#7a4a14"/></svg>'
  };

  var st = null; // player state (always a copy of what the server sent)
  var CFG = null; // game settings from the server (prices, rewards)
  var ME = { name: 'Guest', username: '', id: 0 };
  var FISH = [];
  var offset = 0; // server time - phone time
  var hiddenAt = 0;

  var $ = function (s) { return document.querySelector(s); };
  var by = function (id) { return FISH.find(function (f) { return f.id === id; }); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var now = function () { return Date.now() + offset; };
  var today = function () { return new Date(now()).toISOString().slice(0, 10); };
  var num = function (n) { return Number(n).toLocaleString('en'); };
  var fname = function (f) { return t('f_' + f.id) === 'f_' + f.id ? f.n : t('f_' + f.id); };

  var FEEDS = [];
  var feedBy = function (id) { return FEEDS.find(function (f) { return f.id === id; }); };
  var FEED_UI = {
    normal: { bg: '#efe0c8', e: '🌾', col: '#9a5f2a' }, silver: { bg: '#e6eaee', e: '🥈', col: '#c3ccd4' },
    platinum: { bg: '#dfeefc', e: '💠', col: '#6fc3f0' }, diamond: { bg: '#dff7fb', e: '💎', col: '#4fe0e8' },
    crystal: { bg: '#f1e4ff', e: '🔮', col: '#b883ff' }, legend: { bg: '#ffe9b8', e: '👑', col: '#ffc233' }
  };
  var usd = function (g) { var v = g / CFG.goldPerUsd; return '$' + (v < 0.1 ? v.toFixed(3) : v.toFixed(2)); };
  var pnum = function (n) { return Number(n).toLocaleString('en'); };
  var pend = function () { return st.fishes.reduce(function (a, f) { return a + (f.rw > 0 && f.until <= now() ? f.rw : 0); }, 0); };
  var readyAt = function (f) { return f.at ? f.at + CFG.cooldownMs : 0; };
  var hungry = function (f) { return now() >= readyAt(f); };
  var happy = function (f) { return now() - Math.max(f.at, f.b || 0) <= CFG.happyMs; };
  var stock = function (id) { return st.feed[id] || 0; };
  var todayN = function (map, id) { return st.day === today() ? (map[id] || 0) : 0; };
  var mmss = function (ms) { var s2 = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s2 / 60); return m + ':' + ('0' + (s2 % 60)).slice(-2); };
  var owned = function (id) { return st.fishes.filter(function (f) { return f.id === id; }).length; };
  var totalFeed = function () { return Object.keys(st.feed).reduce(function (a, k) { return a + (st.feed[k] || 0); }, 0); };

  var hd = function (ti, s) { return '<div class="hd"><i class="cl c1"></i><i class="cl c2"></i><h1>' + esc(ti) + '</h1><p>' + esc(s) + '</p></div>'; };
  var coin = function (n) { return '<span class="price"><i class="cn"></i>' + num(n) + '</span>'; };
  var tg = function (a, id, extra) { return 'data-a="' + a + '"' + (id !== undefined ? ' data-id="' + esc(id) + '"' : '') + (extra || ''); };

  var IC_SND = function () { return Snd.isOn() ? IC.on : IC.off; };

  function taskReady(id) {
    if (id === 'feed') return st.fed >= 3;
    if (id === 'three') return st.fishes.length >= 3;
    if (id === 'inv1') return st.friends >= 1;
    if (id === 'inv3') return st.friends >= 3;
    return false;
  }
  function refLink() {
    return 'https://t.me/' + CFG0.BOT + '/' + CFG0.APP + '?startapp=' + ME.id;
  }

  // ---------- server answers ----------
  function setState(r) {
    st = r.state;
    if (typeof r.now === 'number') offset = r.now - Date.now();
  }

  function buildFish() {
    window.PM_FISH_NAMES = {};
    FISH = CFG.catalog.map(function (c) {
      var a = ASSET[c.id] || ASSET.clown;
      window.PM_FISH_NAMES[c.id] = c.n;
      a.f.forEach(function (u) { var im = new Image(); im.src = u; }); // load all swim frames early
      return { id: c.id, n: c.n, p: c.p, h: a.h, f: a.f, bg: a.bg, s: a.s || 1 };
    });
    FEEDS = CFG.feeds;
  }

  // random id of this phone/browser, kept in its storage. The server only keeps a hash of it (max 2 accounts per device).
  function getDev() {
    function rnd() { var a = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
    try {
      var v = localStorage.getItem('pm_dev');
      if (v && /^[a-f0-9]{32}$/.test(v)) return v;
      v = rnd(); localStorage.setItem('pm_dev', v); return v;
    } catch (e) { return rnd(); }
  }
  // Phone fingerprint: built from the phone's own hardware/screen/GPU, so it is the SAME for every Telegram account opened on this phone
  // (the random id above can differ between Telegram accounts). The server only keeps a hash of it.
  function getFp() {
    try {
      var gl = '', c = document.createElement('canvas'), g = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (g) { var e = g.getExtension('WEBGL_debug_renderer_info'); gl = e ? g.getParameter(e.UNMASKED_VENDOR_WEBGL) + '/' + g.getParameter(e.UNMASKED_RENDERER_WEBGL) : String(g.getParameter(g.RENDERER)); }
      var sw = Math.max(screen.width, screen.height), sh = Math.min(screen.width, screen.height);
      var raw = [sw, sh, screen.colorDepth, Math.round((window.devicePixelRatio || 1) * 100), navigator.hardwareConcurrency || 0, navigator.deviceMemory || 0, navigator.maxTouchPoints || 0, navigator.platform || '', (Intl.DateTimeFormat().resolvedOptions().timeZone) || '', gl].join('|');
      var h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
      for (var i = 0; i < raw.length; i++) {
        var ch = raw.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); h3 = Math.imul(h3 ^ ch, 2246822507); h4 = Math.imul(h4 ^ ch, 3266489909);
      }
      return [h1, h2, h3, h4].map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
    } catch (e) { return ''; }
  }
  // Cloudflare Turnstile "Quick check" window (only new players see it; the server asks for it)
  var tsLoad = null;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(true);
    if (tsLoad) return tsLoad;
    tsLoad = new Promise(function (resolve) {
      var sc = document.createElement('script');
      sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      sc.async = true;
      sc.onload = function () { resolve(!!window.turnstile); };
      sc.onerror = function () { tsLoad = null; resolve(false); };
      document.head.appendChild(sc);
    });
    return tsLoad;
  }
  function askVerify() {
    var key = CFG0W().TURNSTILE_SITE_KEY;
    return new Promise(function (resolve, reject) {
      if (!key) return reject(Object.assign(new Error('Check is not set up'), { code: 'verify_off' }));
      var d = document.createElement('div');
      d.className = 'modal';
      d.style.alignItems = 'center';
      d.innerHTML = '<div class="sheet" style="border-radius:26px;margin:0 16px;text-align:center"><div style="font:400 54px var(--hf)">🐠</div><h3>' + esc(t('vf_t')) + '</h3><p style="margin:6px 0 14px">' + esc(t('vf_m')) + '</p><div id="tsbox" style="display:flex;justify-content:center;min-height:70px"></div><p id="tserr" style="color:#c0392b;font-weight:800;min-height:20px;margin:8px 0 0"></p></div>';
      document.getElementById('app').appendChild(d);
      loadTurnstile().then(function (ok) {
        if (!ok) { d.remove(); return reject(Object.assign(new Error('Check could not load'), { code: 'verify_off' })); }
        var wid = window.turnstile.render(d.querySelector('#tsbox'), {
          sitekey: key,
          theme: 'light',
          callback: function (token) { d.remove(); resolve(token); },
          'error-callback': function () { var e = d.querySelector('#tserr'); if (e) e.textContent = t('vf_err'); try { window.turnstile.reset(wid); } catch (x) { /* ignore */ } },
          'expired-callback': function () { try { window.turnstile.reset(wid); } catch (x) { /* ignore */ } }
        });
      });
    });
  }
  // login; a NEW player is asked for the Cloudflare check first (existing players never see it)
  async function loginChecked() {
    var ts = '';
    for (var i = 0; i < 5; i++) {
      try { return await login(ts); } catch (e) {
        if (e.code !== 'verify') throw e;
        ts = await askVerify();
      }
    }
    throw Object.assign(new Error(t('vf_err')), { code: 'verify_fail' });
  }

  async function login(ts) {
    var r = await Api.post('/api/login', { dev: getDev(), fp: getFp(), ts: ts || '' }, { timeout: 45000, retries: 1 });
    CFG = r.config;
    ME = r.me;
    buildFish();
    setState(r);
  }

  function fatal(title, msg, button) {
    clearInterval(G.t2);
    Pond.unmount();
    $('#bar').innerHTML = '';
    $('#view').innerHTML = '<div class="fatal"><div class="big">🐠</div><h2>' + esc(title) + '</h2><p>' + esc(msg) + '</p>' + button + '</div>';
  }
  function fatalOpenTelegram(msg) {
    fatal(t('opentg'), msg || t('opentgmsg'),
      '<a class="bt y" href="https://t.me/' + esc(CFG0.BOT) + '/' + esc(CFG0.APP) + '">' + esc(t('openbtn')) + '</a>');
  }
  function fatalRetry(msg) {
    fatal(t('conn'), msg, '<button class="bt" data-a="retry">' + esc(t('retry')) + '</button>');
  }

  // send one action to the server, then draw the new state
  async function act(path, body, after) {
    if (G.busy) return;
    G.busy = true;
    document.body.classList.add('busy');
    var stop = false;
    try {
      var r = await Api.post('/api/' + path, body);
      setState(r);
      if (r.message && path !== 'buy' && path !== 'buyfeed' && path !== 'promo') G.toast(I18N.msg(r.message).replace(/^\+(\d[\d,]*) coins$/, function (m, n) { return t('rew', { n: n }); }).replace(/^\+(\d[\d,]*) POND$/, function (m, n) { return '+' + n + ' $POND'; }));
      if (after) after(r);
    } catch (e) {
      if (e.code === 'no_player') {
        try { await login(); } catch (e2) { /* shown on next tap */ }
      } else if (FATAL_CODES[e.code]) {
        stop = true;
        if (e.code === 'no_telegram' || e.code === 'unauthorized') fatalOpenTelegram(e.message);
        else fatal(t('reopen'), e.message, '');
      } else {
        G.toast(I18N.msg(e.message) || 'Something went wrong');
      }
    } finally {
      G.busy = false;
      document.body.classList.remove('busy');
    }
    if (!stop) draw();
  }

  function copyText(v) {
    try { navigator.clipboard.writeText(v); return; } catch (e) { /* try the old way */ }
    try {
      var ta = document.createElement('textarea');
      ta.value = v; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    } catch (e) { /* ignore */ }
  }

  function markDone(id) {
    CATS.forEach(function (c) { ((G.tl[c] || {}).items || []).forEach(function (x) { if (x.id === id) x.done = true; }); });
  }
  function claimTask(x, extra) {
    act('taskdone', Object.assign({ id: x.id }, extra), function () { markDone(x.id); delete G.tpend[x.id]; Snd.play('coin'); }).then(function () { loadTasks(G.tcat); });
  }
  var TGR_MSG = { none: 'part_none', limit: 'part_limit', unavailable: 'part_unavail', too_early: 'part_early', no_tasks_shown: 'part_early', not_completed: 'part_notdone' };
  function tgrassAnswer(r) {
    G.tgr = r;
    if (r.status !== 'offers' && r.status !== 'not_completed') G.tgr = Object.assign({}, r, { offers: null });
    if (TGR_MSG[r.status]) G.toast(t(TGR_MSG[r.status]));
    draw(true);
  }

  // ---------- button actions (called from data-a="...") ----------
  // popup (no reward) ads: the admin can switch them off / change the timing (Admin bot > Ads Settings)
  function popupOn(k) { var u = (CFG.adUi || {})[k]; return !!(CFG0W().ADSGRAM_INT_BLOCK && window.Ads && Ads.interstitial && (!u || u.on !== false)); }
  // Pond page: first popup after `first` seconds on the Pond page, then one every `every` seconds while the player stays there
  var pondAd = { since: 0, due: 0 };
  function pondAdTick() {
    if (!st || !CFG || !popupOn('pond')) { pondAd.since = 0; return; }
    if (G.tab !== 'pond' || document.hidden) { pondAd.since = 0; return; } // left the Pond: the timer starts again on return
    if (G.adBusy || G.busy || document.querySelector('.modal')) return;    // never over a window or another ad: just wait
    var u = (CFG.adUi || {}).pond || {}, now = Date.now();
    if (!pondAd.since) { pondAd.since = now; pondAd.due = now + (u.first || 30) * 1000; return; }
    if (now < pondAd.due) return;
    G.adBusy = true;
    Ads.interstitial().then(function () {}, function () {}).then(function () {
      G.adBusy = false;
      pondAd.due = Date.now() + (u.every || 60) * 1000;
    });
  }
  setInterval(pondAdTick, 1000);

  var G = {
    tab: 'pond', shop: 'fish', sel: '', q: {}, t2: 0, busy: false, adBusy: false, depOpen: false, sig: '',
    tcat: 'daily', tsub: '', tl: {}, tpend: {}, tgr: null, mine: null, order: null, cf: { vt: 'link', pkg: 100, title: '', url: '', channel: '', bot: '' },
    go: function (b) {
      G.tab = b.dataset.id; G.tsub = ''; drawBar(); draw(true);
      if (G.tab === 'task') loadTasks(G.tcat);
    },
    // ----- tasks page -----
    tcatset: function (b) { G.tcat = b.dataset.id; G.tsub = ''; draw(true); var c = G.tl[G.tcat]; if (!c || !c.items || Date.now() - (c.at || 0) > 15000) loadTasks(G.tcat); },
    tkgo: async function (b) {
      var id = b.dataset.id, x = findTask(id);
      if (!x || x.done || G.busy) return;
      var p = G.tpend[id];
      if (x.vt === 'api') {
        if (!p) { G.tpend[id] = { open: 1 }; openLink(x.link); return draw(true); }
        return claimTask(x, {});
      }
      if (!p) {
        var r = await call('taskstart', { id: id });
        if (!r) return;
        G.tpend[id] = { t: r.t, sig: r.sig, at: Date.now(), wait: r.wait };
        openLink(x.link);
        return draw(true);
      }
      var left = Math.ceil((p.at + p.wait * 1000 - Date.now()) / 1000);
      if (left > 0) return G.toast(t('tk_wait', { n: left }));
      claimTask(x, { t: p.t, sig: p.sig });
    },
    // "Add Task" button. Placeholder for now: set ADD_TASK: true in site-config.js to open the Create Task (Gram payment) page.
    tkopen: function () {
      if (!CFG0.ADD_TASK) return G.toast(t('addsoon'));
      G.tsub = 'create'; draw(true); loadMine();
    },
    tkback: function () { saveForm(); G.tsub = ''; draw(true); loadTasks(G.tcat); },
    tkvt: function (b) { saveForm(); G.cf.vt = b.dataset.id; draw(true); },
    tkpack: function (b) { saveForm(); G.cf.pkg = Number(b.dataset.id); draw(true); },
    tkverify: async function () {
      saveForm();
      var r = await call('tkverify', { channel: G.cf.channel });
      if (!r) return;
      G.cf.bot = chanKey(r.channel);
      G.toast(t('cr_botok'));
      draw(true);
    },
    tkcreate: async function () {
      saveForm();
      var c = G.cf;
      if (!c.title.trim() || (c.vt === 'link' ? !c.url.trim() : !c.channel.trim())) return G.toast(t('cr_fill'));
      var r = await call('tkpkg', { title: c.title, vt: c.vt, url: c.url, channel: c.channel, pkg: c.pkg });
      if (!r) return;
      G.order = r.order;
      draw(true);
    },
    tkwallet: function () {
      var o = G.order;
      if (!o) return;
      // a normal https link works everywhere (the old ton:// link showed "not found" inside Telegram)
      var l = 'https://app.tonkeeper.com/transfer/' + encodeURIComponent(o.address) + '?amount=' + encodeURIComponent(o.nano) + '&text=' + encodeURIComponent(o.memo);
      try { if (TG && TG.openLink) return TG.openLink(l, { try_instant_view: false }); } catch (e) { /* fall through */ }
      window.open(l, '_blank', 'noopener');
    },
    tkcheck: async function () {
      var r = await call('tkcheck', {});
      if (!r) return;
      if (r.paid) return tkDone();
      G.toast(t('cr_notyet'));
    },
    tkcancel: async function () {
      var r = await call('tkcancel', {});
      if (!r) return;
      if (r.paid) return tkDone();
      G.order = null;
      draw(true);
    },
    tgshow: async function () {
      var r = await call('tgrass', { action: 'offers' });
      if (!r) return;
      tgrassAnswer(r);
    },
    tgcheck: async function () {
      var r = await call('tgrass', { action: 'check' });
      if (!r) return;
      if (r.state) setState(r);
      if (r.status === 'paid') { Snd.play('coin'); G.toast(I18N.msg(r.message).replace(/^\+(\d[\d,]*) coins$/, function (m, n) { return t('rew', { n: n }); })); G.tgr = Object.assign({}, r, { offers: null }); return draw(true); }
      tgrassAnswer(r);
    },
    tgopen: function (b) { var o = G.tgr && G.tgr.offers && G.tgr.offers[Number(b.dataset.id)]; if (o) openLink(o.link); },
    tgru: function () { openLink('https://t.me/setlanguage/ru'); },
    toast: function (m) {
      var d = document.createElement('div');
      d.className = 'toast';
      d.textContent = m;
      $('#app').append(d);
      setTimeout(function () { d.remove(); }, 1900);
    },
    qty: function (b) {
      var id = 'f_' + b.dataset.id;
      G.q[id] = Math.max(1, Math.min(10, (G.q[id] || 1) + Number(b.dataset.d)));
      draw(true);
    },
    shoptab: function (b) { G.shop = b.dataset.id; draw(true); },
    buy: function (b) {
      var f = by(b.dataset.id);
      if (f && st.coins < f.p) return G.toast(t('m_nocoins'));
      var fid = b.dataset.id;
      act('buy', { id: fid, qty: 1 }, function () { Snd.play('coin'); showCongrats(fid); });
    },
    buyfeed: function (b) { // buying with gold is instant: no ad
      var id = b.dataset.id, n = G.q['f_' + id] || 1, f = feedBy(id);
      if (G.busy || G.adBusy) return;
      if (st.coins < f.p * n) return G.toast(t('m_nocoins'));
      act('buyfeed', { id: id, qty: n }, function () { G.q['f_' + id] = 1; Snd.play('coin'); buyFx(id, n); });
    },
    // Free feed (feed shop): 1 ad = 1 feed. Every feed shows an ADSGRAM ad: first the rewarded block, and if it has no ad (answers within 2.5 s)
    // the Adsgram popup (int) block is tried. If the player skips an ad, nothing else is shown.
    adwatch: async function (b) {
      var id = b.dataset.id;
      if (G.busy || G.adBusy) return;
      G.adBusy = true;
      try {
        await Api.post('/api/adstart', { id: id });
        var order = ['reward', 'popup'];
        var ok = false;
        for (var i = 0; i < order.length && !ok; i++) {
          var t0 = Date.now();
          ok = order[i] === 'reward' ? await Ads.watch('adsgram') : await Ads.interstitial();
          if (!ok && Date.now() - t0 > 2500) break; // it was shown and skipped: do not show another one
        }
        G.adBusy = false;
        if (!ok) return G.toast(t('adfail'));
        act('adview', { id: id }, function () { Snd.play('coin'); });
      } catch (e) {
        G.toast(I18N.msg(e.message) || 'Something went wrong');
      }
      G.adBusy = false;
    },
    // Daily reward ads: Adsgram (10/day, 10 gold) and Giga Pub (15/day, 5 gold). The server checks the daily limit and the watch time.
    adtwatch: async function (b) {
      var id = b.dataset.id, c = (CFG.adTasks || {})[id];
      if (!c || G.busy || G.adBusy) return;
      if (todayN(st.adk || {}, id) >= c.max) return G.toast(t('adt_done'));
      G.adBusy = true;
      try {
        await Api.post('/api/adtstart', { id: id });
        var ok = await Ads.watch(id);
        G.adBusy = false;
        if (!ok) return G.toast(Ads.reason ? t('adx_' + Ads.reason) : t('adfail'));
        act('adtview', { id: id }, function () { Snd.play('coin'); });
      } catch (e) {
        G.toast(I18N.msg(e.message) || 'Something went wrong');
      }
      G.adBusy = false;
    },
    // Giga Pub smart link: 1st tap opens the link, after SL_WAIT_MS the same button becomes "Claim"
    adtlink: async function (b) {
      var id = b.dataset.id, c = (CFG.adTasks || {})[id], url = CFG0W().GIGA_LINK;
      if (!c || !url || G.busy || G.adBusy) return;
      if (todayN(st.adk || {}, id) >= c.max) return G.toast(t('adt_done'));
      if (G.sl) {
        if (G.sl.until - Date.now() > 0) return G.toast(t('adt_sl_wait'));
        G.sl = null;
        return act('adtview', { id: id }, function () { Snd.play('coin'); });
      }
      G.adBusy = true;
      try {
        await Api.post('/api/adtstart', { id: id });
        G.sl = { until: Date.now() + SL_WAIT_MS };
        try { if (window.Telegram.WebApp.openLink) window.Telegram.WebApp.openLink(url); else window.open(url, '_blank'); } catch (e) { window.open(url, '_blank'); }
        draw(true);
      } catch (e) {
        G.toast(I18N.msg(e.message) || 'Something went wrong');
      }
      G.adBusy = false;
    },
    adtsp: function () { Api.post('/api/adtstart', { id: 'adtask' }).catch(function () { /* limit reached */ }); },
    // 7-day login bonus popup: claim today's gold
    dlclaim: function () { G.shut(); act('daily', {}, function () { Snd.play('coin'); }); },
    // pagination: client-side lists ("hist:2" = list "hist", page 3) and the server-side Tasks list (page number only)
    pgset: function (b) { var a = String(b.dataset.id).split(':'); PG[a[0]] = Number(a[1]) || 0; draw(true); },
    tpage: function (b) { var c = G.tl[G.tcat] = G.tl[G.tcat] || {}; c.page = Math.max(0, Number(b.dataset.id) || 0); loadTasks(G.tcat); },
    collect: function () {
      if (!pend()) return G.toast(t('m_nothing'));
      act('collect', {}, function () { Snd.play('coin'); });
    },
    // open the feeding sheet
    feed: function () {
      if (!st.fishes.length) return G.toast(t('empty'));
      if (!G.sel || !feedBy(G.sel)) G.sel = (FEEDS.find(function (f) { return stock(f.id) > 0; }) || FEEDS[0]).id;
      var d = document.createElement('div');
      d.className = 'modal'; d.id = 'fsheet';
      d.setAttribute('data-a', 'shut');
      d.innerHTML = '<div class="sheet" data-a="keep">' + sheetHTML() + '</div>';
      $('#app').append(d);
    },
    pick: function (b) { G.sel = b.dataset.id; refreshSheet(); },
    feedfish: function (b) {
      var i = Number(b.dataset.id), sel = G.sel;
      act('feedfish', { fish: i, id: sel }, function () { Pond.feedFish(i, (FEED_UI[sel] || {}).col); Snd.play('eat'); });
    },
    // gear button: sound (language is in the Profile menu)
    settings: function () {
      var d = document.createElement('div');
      d.className = 'modal'; d.setAttribute('data-a', 'shut');
      d.innerHTML = '<div class="sheet" data-a="keep"><h3>⚙️</h3>' +
        '<button class="bt sm c" style="width:100%" ' + tg('snd') + '>' + IC_SND() + ' ' + esc(t('sound')) + '</button>' +
        '<button class="bt sm c" style="width:100%;margin-top:10px" data-a="shut">' + esc(t('close')) + '</button></div>';
      $('#app').append(d);
    },
    news: function () {
      var url = CFG0.NEWS || ('https://t.me/' + CFG0.BOT);
      try { if (window.Telegram.WebApp.openTelegramLink) return window.Telegram.WebApp.openTelegramLink(url); } catch (e) { /* ignore */ }
      window.open(url, '_blank');
    },
    toshop: function () { G.shut(); G.shop = 'feed'; G.go({ dataset: { id: 'fish' } }); },
    withdraw: function () {
      var a = ($('#wa').value || '').trim(), n = Math.floor(Number($('#wn').value));
      if (!a) return G.toast(t('wdaddr'));
      if (!(n >= CFG.minWithdraw)) return G.toast(t('wdmin', { n: pnum(CFG.minWithdraw) }));
      if (n > st.pnd) return G.toast(t('m_nopond'));
      act('withdraw', { address: a, amount: n }, function () { G.shut(); });
    },
    wall: function () { $('#wn').value = Math.floor(st.pnd); wdCalc(); },
    wdmin: function () { $('#wn').value = CFG.minWithdraw; wdCalc(); },
    wdhalf: function () { $('#wn').value = Math.floor(st.pnd / 2); wdCalc(); },
    wdpaste: function () {
      var fill = function (v) { var a = $('#wa'); if (a && v) a.value = String(v).trim(); };
      try { if (navigator.clipboard && navigator.clipboard.readText) return navigator.clipboard.readText().then(fill, function () { G.toast(t('wd_pastefail')); }); } catch (e) { /* fall through */ }
      G.toast(t('wd_pastefail'));
    },
    daily: function () { if (st.lastDay !== today()) act('daily', {}, function () { Snd.play('coin'); }); },
    task: function (b) {
      var id = b.dataset.id;
      if (st.done[id]) return;
      if (id === 'news') { // open the channel, wait a few seconds, then claim
        var p = G.tpend.news;
        if (!p) {
          G.tpend.news = { at: Date.now(), wait: 5 };
          openLink(newsLink());
          return draw(true);
        }
        var left = Math.ceil((p.at + p.wait * 1000 - Date.now()) / 1000);
        if (left > 0) return G.toast(t('tk_wait', { n: left }));
        return act('task', { id: id }, function () { delete G.tpend.news; Snd.play('coin'); });
      }
      if (taskReady(id)) act('task', { id: id }, function () { Snd.play('coin'); });
      else G.go({ dataset: { id: id === 'feed' ? 'pond' : id === 'three' ? 'fish' : 'friends' } });
    },
    // Promo code: an Adsgram ad plays first (rewarded block, then the popup block). If the ad was shown and skipped, the code is not used.
    // If there is no ad to show right now (answers within 2.5 s) the code still works, so nobody loses a code because of ad stock.
    promo: async function (btn) {
      var inp = $('#pc');
      var v = ((inp && inp.value) || '').trim();
      if (!v) return G.toast(t('code'));
      if (G.busy || G.adBusy) return; // second tap while claiming: ignored on purpose (button already shows "Claiming...")
      G.adBusy = true;
      // the button shows what is happening, so the player never taps 2-3 times wondering if it worked
      var old = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.classList.add('wt'); btn.textContent = t('pc_wait'); }
      var ok = false, shown = false;
      try {
        var order = ['reward', 'popup'];
        for (var i = 0; i < order.length && !ok; i++) {
          var t0 = Date.now();
          ok = order[i] === 'reward' ? await Ads.watch('adsgram') : await Ads.interstitial();
          if (!ok && Date.now() - t0 > 2500) { shown = true; break; }
        }
      } catch (e) { /* no ad: go on */ }
      G.adBusy = false;
      var restore = function () { if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('wt'); btn.textContent = old; } };
      if (!ok && shown) { restore(); return G.toast(t('adfail')); }
      var failed = true;
      await act('promo', { code: v }, function (r) {
        failed = false;
        Snd.play('coin');
        G.shut();
        var m = /^\+(\d[\d,]*) (coins|POND)$/.exec(String(r.message || ''));
        showPromoCongrats(m ? m[2] === 'POND' ? 'pond' : 'gold' : '', m ? m[1] : '');
      });
      if (failed) restore();
    },
    copy: function () { copyText(refLink()); G.toast(t('copied')); },
    copyv: function (b) { copyText(b.dataset.v); G.toast(t('copied2')); },
    share: function () {
      var u = 'https://t.me/share/url?url=' + encodeURIComponent(refLink()) + '&text=' + encodeURIComponent(t('sharetext'));
      try { TG && TG.openTelegramLink ? TG.openTelegramLink(u) : window.open(u, '_blank', 'noopener'); } catch (e) { /* ignore */ }
    },
    snd: function (b) {
      var on = Snd.toggle();
      b.innerHTML = IC_SND();
      G.toast(on ? t('sndon') : t('sndoff'));
    },
    lang: function () {
      var d = document.createElement('div');
      d.className = 'modal';
      d.setAttribute('data-a', 'shut');
      d.innerHTML = '<div class="sheet" data-a="keep"><h3>' + esc(t('lang')) + '</h3>' + I18N.LANGS.map(function (l) {
        return '<button class="lg' + (l[0] === I18N.get() ? ' on' : '') + '" ' + tg('setlang', l[0]) + '><b>' + l[2] + '</b>' + esc(l[1]) + '</button>';
      }).join('') + '</div>';
      $('#app').append(d);
    },
    keep: function () { /* tapping inside the sheet does nothing */ },
    shut: function () { var m = $('.modal'); if (m) m.remove(); },
    setlang: function (b) {
      I18N.set(b.dataset.id);
      G.shut();
      drawBar();
      draw(true);
    },
    // ----- profile page: Promo / Withdraw / Deposit open as sheets -----
    sheet: function (b) { openSheet(b.dataset.id); },
    toref: function () { G.shut(); G.go({ dataset: { id: 'friends' } }); },
    support: function () {
      var url = CFG0.SUPPORT || ('https://t.me/' + CFG0.BOT);
      try { if (TG && TG.openTelegramLink) return TG.openTelegramLink(url); } catch (e) { /* ignore */ }
      window.open(url, '_blank');
    },
    about: function () { openSheet('about'); },
    privacy: function () { // Privacy Policy page (privacy.html lives next to index.html)
      var url = (CFG0.PRIVACY && /^https?:/.test(CFG0.PRIVACY)) ? CFG0.PRIVACY : new URL('privacy.html', location.href).href;
      try { if (TG && TG.openLink) return TG.openLink(url); } catch (e) { /* ignore */ }
      window.open(url, '_blank');
    },
    ch: function (b) {
      var url = (CFG0.LINKS || {})[b.dataset.id];
      if (!url) return;
      try { if (TG && TG.openTelegramLink) return TG.openTelegramLink(url); } catch (e) { /* ignore */ }
      window.open(url, '_blank');
    },
    retry: function () { boot(); }
  };

  // a task logo link that does not load: show the normal icon instead of a broken picture
  document.addEventListener('error', function (e) {
    var i = e.target;
    if (i && i.tagName === 'IMG' && i.parentNode && i.parentNode.classList && i.parentNode.classList.contains('lg2')) { i.parentNode.className = 'tic e'; i.parentNode.textContent = '⭐'; }
  }, true);
  document.addEventListener('pointerdown', function () { Snd.unlock(); }, { once: true });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-a]');
    if (!b || b.disabled) return;
    var a = b.dataset.a;
    if (a !== 'keep' && a !== 'shut' && a !== 'feed' && a !== 'collect' && a !== 'snd') Snd.play('click');
    if (a === 'keep') return;
    if (Object.prototype.hasOwnProperty.call(G, a) && typeof G[a] === 'function') G[a](b);
  });

  // Adsgram Task component events (reward when the sponsor task is done)
  document.addEventListener('reward', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'ADSGRAM-TASK' || G.busy) return;
    act('adtview', { id: 'adtask' }, function () { Snd.play('coin'); });
  }, true);
  document.addEventListener('onBannerNotFound', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'ADSGRAM-TASK') return;
    var box = el.parentNode; if (box) { el.remove(); box.insertAdjacentHTML('beforeend', '<div class="adsp-done">' + esc(t('adt_sp_none')) + '</div>'); }
  }, true);

  // ---------- Pagination ----------
  // PG keeps the current page of each list (0 = first page). pgSlice cuts one page out of a list, pgBar draws the Prev / Next bar.
  var PG = {};
  function pgSlice(key, list, per) {
    var pages = Math.max(1, Math.ceil(list.length / per));
    var p = Math.min(Math.max(0, PG[key] || 0), pages - 1);
    PG[key] = p;
    return { items: list.slice(p * per, p * per + per), p: p, pages: pages };
  }
  // action = 'pgset' (id = "key:page") or 'tpage' (id = page, for the Tasks list that the server cuts into pages)
  function pgBar(action, prefix, p, pages) {
    if (pages <= 1) return '';
    return '<div class="pgn"><button ' + (p > 0 ? tg(action, prefix + (p - 1)) : 'disabled') + ' aria-label="prev">‹</button>' +
      '<span>' + esc(t('pg_of', { a: p + 1, b: pages })) + '</span>' +
      '<button ' + (p < pages - 1 ? tg(action, prefix + (p + 1)) : 'disabled') + ' aria-label="next">›</button></div>';
  }

  // ---------- 7-day login bonus popup ----------
  // Shown when the game opens (once per day) if today's gold is not taken yet. The server decides the real reward (lib-game.js daily()).
  function loginDay() {
    var y = new Date(now() - 86400000).toISOString().slice(0, 10);
    return st.lastDay === y ? (st.streak % 7) + 1 : 1;
  }
  function showLoginBonus() {
    var R = CFG.daily || [], cur = loginDay();
    G.shut();
    var d = document.createElement('div');
    d.className = 'modal'; d.id = 'dlm'; d.setAttribute('data-a', 'shut');
    d.innerHTML = '<div class="sheet dl" data-a="keep"><div class="dl-i">🎁</div><h3>' + esc(t('dl_title')) + '</h3><p>' + esc(t('dl_sub')) + '</p>' +
      '<div class="dl-g">' + R.map(function (r, i) {
        var k = i + 1;
        return '<div class="dl-d' + (k === 7 ? ' big' : '') + (k < cur ? ' got' : k === cur ? ' now' : '') + '"><small>' + esc(t('day', { n: k })) + '</small><span>' + (k < cur ? '✓' : '🪙') + '</span><b>' + num(r) + '</b></div>';
      }).join('') + '</div>' +
      '<div class="dl-t">' + esc(t('dl_today', { n: num(R[cur - 1] || 0) })) + '</div>' +
      '<button class="bt y" style="width:100%" data-a="dlclaim">' + esc(t('dl_claim')) + '</button>' +
      '<button class="bt sm c" style="width:100%;margin-top:8px" data-a="shut">' + esc(t('dl_later')) + '</button></div>';
    $('#app').append(d);
  }
  function afterDraw() {
    if (!st || st.locked || !CFG || !Array.isArray(CFG.daily) || CFG.daily.length !== 7) return;
    if ($('.modal') || G.dlDay === today()) return; // never cover another popup; ask only once a day
    G.dlDay = today();
    if (st.lastDay !== today()) showLoginBonus();
  }
  // extra CSS: Add Task page in the game theme, login bonus popup, pager, special ad
  (function () {
    var c = document.createElement('style'); c.id = 'pm2-css';
    c.textContent = '.pg.cr{--ink:#3a2a14;--mute:#7a6a48;--card:#fff8e2;--cardb:#d9b97a;min-height:100%;background:radial-gradient(ellipse 70px 24px at 12% 4%,#fffc 0 98%,#0000),radial-gradient(ellipse 90px 26px at 78% 6%,#fffc 0 98%,#0000),linear-gradient(#59c3ff 0,#9ad9ff 150px,#8fd3ff 300px,#cfeeff 100%);color:var(--ink)}' +
      '.pg.cr .bd>b{display:block;margin:6px 4px 0;color:#fff;text-shadow:0 2px 0 #0b4f8f,0 0 6px #0b4f8f88}' +
      '.pg.cr .cd{border:3px solid #fff6d8;border-radius:24px;background:linear-gradient(#fff9e8,#fbefd0);box-shadow:0 4px 0 #0a4a2a33,0 0 0 2px #e6c986}' +
      '.pg.cr .inp{background:#fff;border:2px solid #e0c68a;color:#3a2a14}.pg.cr .inp::placeholder{color:#a8976f}' +
      '.pg.cr .seg{background:#fff6dc;border-color:#e0c68a}.pg.cr .seg button.on{background:linear-gradient(#7be04a,#2fa817);box-shadow:0 3px 0 #1f7a10;text-shadow:0 2px 0 #1f7a10}' +
      '.pg.cr .pk{background:#fff;border-color:#e0c68a}.pg.cr .pk.on{border-color:#3fb02a;background:#e4f7cf}.pg.cr .pk small{color:#7a6a48}' +
      '.pg.cr .how{background:#fff8dc;border-color:#e0c68a;color:#5a4a28}.pg.cr .note{color:#7a6a48}' +
      '.pg.cr .tk .ic{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:#fff;font-size:22px}' +
      '.sheet.dl{text-align:center}.sheet.dl h3{margin:2px 0 4px;font:400 26px var(--hf);color:#2c7a12}.sheet.dl p{margin:0 0 12px;font:800 14px/1.4 Nunito,sans-serif;color:#5a4a28}' +
      '.dl-i{font-size:60px;line-height:1;animation:dlbob 1.6s ease-in-out infinite}@keyframes dlbob{50%{transform:translateY(-6px)}}.dl-g{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px}' +
      '.dl-d{border:2px solid #e0c68a;border-radius:14px;background:#fff;padding:6px 2px 5px;display:flex;flex-direction:column;align-items:center;gap:1px;font:800 12px Nunito,sans-serif;color:#7a6a48}.dl-d span{font-size:22px;line-height:1.2}.dl-d b{font:400 20px var(--hf);color:#b8560a}' +
      '.dl-d.big{grid-column:span 2;background:linear-gradient(#fff6d6,#fde8a8);border-color:#f0b83a}.dl-d.got{background:#e4f7cf;border-color:#6fc24a;color:#2c7a12}.dl-d.got span,.dl-d.got b{color:#2c7a12}' +
      '.dl-d.now{background:linear-gradient(#fff3b8,#ffd24d);border-color:#f0a30a;box-shadow:0 0 0 3px #ffe38a;transform:scale(1.05)}.dl-t{margin-bottom:12px;font:800 15px Nunito,sans-serif;color:#2c7a12}' +
      '.pgn{display:flex;align-items:center;justify-content:center;gap:12px;margin:8px 0 14px}.pgn span{min-width:96px;text-align:center;padding:6px 12px;border-radius:999px;background:#fff;color:#14407a;font:800 14px Nunito,sans-serif;box-shadow:0 2px 0 #0003}' +
      '.pgn button{width:38px;height:38px;border-radius:50%;border:3px solid #fff;background:linear-gradient(#5fc0ff,#1e86d8);color:#fff;font:400 24px/1 var(--hf);box-shadow:0 3px 0 #0a4a8a;cursor:pointer;padding:0}.pgn button:active{transform:translateY(2px)}.pgn button[disabled]{filter:grayscale(1);opacity:.45;box-shadow:none;cursor:default}' +
      '.adsp{background:linear-gradient(#fff,#eef6ff);border:3px solid #fff;border-radius:26px;box-shadow:0 4px 0 #0b4f8f44;padding:12px 14px;margin-bottom:12px}' +
      '.adsp-h{display:flex;align-items:center;gap:12px}.adsp-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}.adsp-t b{font:800 18px Nunito,sans-serif;color:#16356e}.adsp-t em{font-style:normal;font:800 14px Nunito,sans-serif;color:#5a7aa5}' +
      '.adsp adsgram-task{display:block;margin-top:10px;--adsgram-task-font-size:15px;--adsgram-task-button-width:120px}' +
      '.adk-b{border:0;border-radius:14px;padding:9px 12px;color:#fff;font:400 18px var(--hf);background:linear-gradient(#7be04a,#2fa817);box-shadow:0 4px 0 #1f7a10;cursor:pointer}.adk-r{font:800 14px Nunito,sans-serif;color:#b06f00}.adk-d{font:400 22px var(--hf);color:#2fa817}' +
      '.adsp-done{margin-top:10px;text-align:center;font:800 14px Nunito,sans-serif;color:#5a7aa5}';
    document.head.appendChild(c);
  })();

  // ---------- screens ----------
  var NAV = { pond: 'ui-n_pond.png', fish: 'ui-n_fish.png', task: 'ui-n_task.png', friends: 'ui-n_friends.png', profile: 'ui-n_profile.svg' };
  // red number on the Tasks icon: daily reward + tasks that can be claimed now
  function taskBadge() {
    var n = 0;
    (CFG.tasks || []).forEach(function (x) { if ((x.id === 'inv1' || x.id === 'inv3') && !st.done[x.id] && taskReady(x.id)) n++; });
    return n;
  }
  function drawBar() {
    var b = taskBadge();
    $('#bar').innerHTML = TABS.map(function (x) {
      return '<button class="' + (x[0] === G.tab ? 'on' : '') + '" ' + tg('go', x[0]) + '><span class="ni"><img alt="" src="' + NAV[x[0]] + '">' +
        (x[0] === 'friends' && b ? '<i class="bdg">' + b + '</i>' : '') + '</span>' + esc(t(x[2])) + '</button>';
    }).join('');
  }

  function pondV() {
    var hung = st.fishes.filter(hungry).length;
    var pill = function (icon, id, val, label) {
      return '<div class="hp"><img alt="" src="' + icon + '"><span><b id="' + id + '">' + val + '</b><small>' + esc(String(label).toLowerCase()) + '</small></span></div>';
    };
    return '<div class="scene"><div class="sp"><div id="pw" class="pw"></div>' +
      '<button class="hit gear" ' + tg('settings') + ' aria-label="settings"></button>' +
      '<button class="hit tgb" ' + tg('news') + ' aria-label="telegram"></button>' +
      '<div class="hud3">' + pill('ui-i_gold.png', 'hc', num(st.coins), t('gold')) + pill('ui-i_pond.png', 'hp', pnum(st.pnd), '$POND') +
      pill('ui-i_fish.png', 'hf', st.fishes.length + ' / ' + CFG.maxFish, t('fish')) + '</div>' +
      (st.fishes.length ? '' : '<div class="empty">' + esc(t('empty')) + '</div>') +
      '<div class="cb"><button class="fdb" ' + tg('feed') + ' aria-label="feed"><img alt="" src="ui-i_feed.png"><span>' + esc(t('feed')) + '</span></button>' +
      '<div class="hg"><b id="hr">' + hung + '</b><small>' + esc(t('hungry')) + '</small></div>' +
      '<button class="col" ' + tg('collect') + '><span>' + esc(t('collect')) + '</span><em><img alt="" src="ui-i_pond.png"><i id="cp">+' + pnum(pend()) + '</i></em></button></div></div></div>';
  }

  // ---------- shop page (Fish tab + Feed tab) ----------
  var FEED_BAG = {
    normal: ['#2f86e8', '#1a4f9c', '#ffd24d'], silver: ['#9fb0c0', '#5d7186', '#ffffff'], platinum: ['#9a5cf0', '#5a2aa8', '#ffd24d'],
    diamond: ['#ef5a36', '#a5260f', '#ffd24d'], crystal: ['#35b955', '#1a7430', '#ffd24d'], legend: ['#ffb42a', '#b36a00', '#ffffff']
  };
  var bag = function (id) {
    var c = FEED_BAG[id] || FEED_BAG.normal;
    return '<svg viewBox="0 0 100 104" aria-hidden="true"><path d="M20 16h50l5 70q0 7-7 7H22q-7 0-7-7z" fill="' + c[0] + '" stroke="' + c[1] + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M20 16h50l-1.5 12-9-5-9 5-9-5-9 5-9-5z" fill="' + c[1] + '"/><circle cx="43" cy="55" r="17" fill="#ffffffcc" stroke="' + c[1] + '" stroke-width="2"/>' +
      '<ellipse cx="42" cy="55" rx="9" ry="6.5" fill="' + c[2] + '" stroke="' + c[1] + '" stroke-width="1.6"/><path d="M50 55l8-6v12z" fill="' + c[2] + '" stroke="' + c[1] + '" stroke-width="1.6" stroke-linejoin="round"/><circle cx="38" cy="53" r="1.8" fill="#222"/>' +
      '<path d="M28 8l5 5 5-7 5 7 5-5-2 9H30z" fill="#ffd24d" stroke="#b36a00" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M44 80q0 20 20 20t20-20z" fill="' + c[0] + '" stroke="' + c[1] + '" stroke-width="3"/><ellipse cx="64" cy="80" rx="22" ry="8" fill="#8b4a1b" stroke="' + c[1] + '" stroke-width="3"/>' +
      '<circle cx="55" cy="78" r="3.2" fill="#5a2a0a"/><circle cx="65" cy="76" r="3.2" fill="#6e3a12"/><circle cx="74" cy="79" r="3.2" fill="#5a2a0a"/><circle cx="60" cy="83" r="2.8" fill="#6e3a12"/><circle cx="70" cy="83" r="2.8" fill="#5a2a0a"/></svg>';
  };
  var SH = {
    cart: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 5h5l3 15h14l3-10H9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="13" cy="26" r="2.6" fill="#fff"/><circle cx="23" cy="26" r="2.6" fill="#fff"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="#1d4f8f" stroke-width="2.4"/><path d="M12 7v5l3.5 2" fill="none" stroke="#1d4f8f" stroke-width="2.4" stroke-linecap="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/></svg>',
    leaf: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 34C4 16 16 6 36 6c0 18-10 30-30 30z" fill="#4cc23a" stroke="#1f7a1a" stroke-width="2.5" stroke-linejoin="round"/><path d="M6 34C14 22 22 16 32 10" fill="none" stroke="#1f7a1a" stroke-width="2.2" stroke-linecap="round"/></svg>',
    fishT: '<svg viewBox="0 0 40 28" aria-hidden="true"><ellipse cx="17" cy="14" rx="13" ry="9" fill="#6aa8ff" stroke="#1b4a9c" stroke-width="2.2"/><path d="M28 14l10-8v16z" fill="#4a86e8" stroke="#1b4a9c" stroke-width="2.2" stroke-linejoin="round"/><circle cx="11" cy="12" r="2.6" fill="#fff" stroke="#1b4a9c" stroke-width="1.4"/><circle cx="10.5" cy="12" r="1.2" fill="#14233a"/></svg>',
    wheat: '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M20 30V10" stroke="#d9a21a" stroke-width="2.6" stroke-linecap="round"/><g fill="#f5c542" stroke="#a3730c" stroke-width="1.8"><ellipse cx="20" cy="6" rx="3.6" ry="5.4"/><ellipse cx="13" cy="12" rx="3.2" ry="5" transform="rotate(-35 13 12)"/><ellipse cx="27" cy="12" rx="3.2" ry="5" transform="rotate(35 27 12)"/><ellipse cx="13.5" cy="20" rx="3.2" ry="5" transform="rotate(-35 13.5 20)"/><ellipse cx="26.5" cy="20" rx="3.2" ry="5" transform="rotate(35 26.5 20)"/></g></svg>',
    house: '<svg viewBox="0 0 80 64" aria-hidden="true"><path d="M6 60h68V30H6z" fill="#e8c28a" stroke="#6a3a10" stroke-width="2.5"/><path d="M0 32L40 6l40 26z" fill="#c4642a" stroke="#6a3a10" stroke-width="2.5" stroke-linejoin="round"/><rect x="33" y="40" width="14" height="20" rx="2" fill="#7a4a22" stroke="#4a2810" stroke-width="2"/><rect x="12" y="38" width="12" height="11" fill="#9fdcff" stroke="#4a2810" stroke-width="2"/><rect x="56" y="38" width="12" height="11" fill="#9fdcff" stroke="#4a2810" stroke-width="2"/></svg>'
  };

  function fishV() {
    var isFeed = G.shop === 'feed';
    var ttl = isFeed ? t('feedshopt') : t('shop'), sub = isFeed ? t('feedshopsub') : t('shopsub');
    var words = String(ttl).split(' '), h1 = words.length > 1 ? '<h1 class="two">' + esc(words[0]) + '<br><b>' + esc(words.slice(1).join(' ')) + '</b></h1>' : '<h1>' + esc(ttl) + '</h1>';
    var topH = '<div class="top"><div class="mas"><img alt="" src="' + by('clown').h + '"><i></i></div>' +
      '<div class="sign"><span class="lf l">' + SH.leaf + '</span><span class="lf r">' + SH.leaf + '</span>' + h1 + '<div class="rbn">' + esc(sub) + '</div></div>' +
      '<div class="hs">' + SH.house + '</div>' +
      '<button class="x" ' + tg('go', 'pond') + ' aria-label="close">' + SH.x + '</button></div>';
    var cur = '<div class="cur"><div class="cpl"><img alt="" src="ui-i_gold.png"><b>' + num(st.coins) + '</b><button ' + tg('go', 'profile') + ' aria-label="+">+</button></div>' +
      '<div class="cpl g2"><img alt="" src="ui-i_pond.png"><b><small>$POND</small>' + pnum(st.pnd) + '</b><button ' + tg('go', 'profile') + ' aria-label="+">+</button></div></div>';
    var seg = '<div class="stab"><button class="' + (isFeed ? '' : 'on') + '" ' + tg('shoptab', 'fish') + '>' + SH.fishT + esc(t('fish')) + '</button><button class="' + (isFeed ? 'on' : '') + '" ' + tg('shoptab', 'feed') + '>' + SH.wheat + esc(t('feedshop')) + '</button></div>';
    var list = !isFeed ? FISH.map(function (f) {
      var lim = (CFG.fishMax && CFG.fishMax[f.id] !== undefined) ? CFG.fishMax[f.id] : CFG.perType, have = owned(f.id), full = have >= lim;
      return '<div class="sc"><div class="tl"><img alt="" src="' + f.h + '"></div><div class="sm"><h3>' + esc(fname(f)) + '</h3>' +
        '<span class="pl2">' + esc(t('own2', { a: have, b: lim })) + '</span><div class="sv">' + usd(f.p) + '</div></div>' +
        '<div class="sr"><div class="pr2"><img alt="" src="ui-i_gold.png">' + num(f.p) + '</div><button class="bz" ' + (full ? 'disabled ' : '') + tg('buy', f.id) + '>' + (full ? esc(t('maxed')) : SH.cart + esc(t('buy'))) + '</button></div></div>';
    }).join('') : FEEDS.map(function (f) {
      var q = G.q['f_' + f.id] || 1;
      var bought = todayN(st.bought, f.id), left = f.buyMax - bought;
      var ad = '';
      if (f.ads) { // "Watch ad" sits right under Buy: 1 ad = 1 free feed (the admin can change the daily limit)
        var views = todayN(st.ads, f.id), prog = st.day === today() ? (st.adp[f.id] || 0) : 0;
        ad = '<button class="wb" ' + (views >= f.adMax ? 'disabled ' : '') + tg('adwatch', f.id) + '>▶ ' + esc(t('watch')) + '</button><span class="wi">' + esc(t('adinfo', { a: prog, b: f.ads, c: views, d: f.adMax })) + '</span>';
      }
      return '<div class="sc"><div class="tl bg">' + bag(f.id) + '</div><div class="sm"><h3>' + esc(t('fd_' + f.id)) + '</h3>' +
        '<span class="pl2 b">' + SH.clock + f.min + '–' + f.max + ' $POND</span><span class="pl2 s">×' + stock(f.id) + '</span>' +
        '<div class="qt"><button ' + tg('qty', f.id, ' data-d="-1"') + '>−</button><span>×' + q + '</span><button ' + tg('qty', f.id, ' data-d="1"') + '>+</button></div></div>' +
        '<div class="sr"><div class="pr2"><img alt="" src="ui-i_gold.png">' + num(f.p * q) + '</div><button class="bz" ' + (left < q ? 'disabled ' : '') + tg('buyfeed', f.id) + '>' + SH.cart + esc(t('buy')) + '</button>' + ad + '</div>' +
        '<div class="sx">' + esc(t('boughtd', { a: bought, b: f.buyMax })) + (f.ads ? '' : ' · ' + esc(t('noads'))) + '</div></div>';
    }).join('');
    return '<div class="pg sh">' + topH + cur + seg + '<div class="lst">' + list + '</div></div>';
  }

  // the feeding sheet: choose a feed, then tap a hungry fish
  function sheetHTML() {
    var sel = feedBy(G.sel);
    var chips = FEEDS.map(function (f) {
      var u = FEED_UI[f.id] || FEED_UI.normal;
      // feed packet (same bag picture as the Fish > Feed shop) + how many you have
      return '<button class="chip' + (f.id === G.sel ? ' on' : '') + (stock(f.id) ? '' : ' zero') + '" ' + tg('pick', f.id) + ' aria-label="' + esc(t('fd_' + f.id)) + '"><span class="cbag">' + bag(f.id) + '</span><b>×' + stock(f.id) + '</b></button>';
    }).join('');
    var nowT = now();
    var rows = st.fishes.map(function (fi, i) {
      var f = by(fi.id), stt, can = false;
      if (fi.until > nowT) stt = '⏳ ' + t('eating') + ' ' + mmss(fi.until - nowT);
      else if (!hungry(fi)) stt = '⏱ ' + t('nextin') + ' ' + mmss(readyAt(fi) - nowT);
      else { stt = '✅ ' + t('ready'); can = true; }
      var ok = can && stock(G.sel) > 0;
      return '<div class="fr"><div class="tile s" style="background:' + f.bg + '"><img alt="" src="' + f.h + '"></div><div style="flex:1;min-width:0"><b>' + esc(fname(f)) + ' ' + (happy(fi) ? '😊' : '😟') + '</b><small>' + esc(stt) + '</small></div>' +
        '<button class="bt sm' + (ok ? '' : ' c') + '" ' + (ok ? '' : 'disabled ') + tg('feedfish', i) + '>' + esc(t('feed')) + '</button></div>';
    }).join('');
    return '<h3>' + esc(t('feedt')) + '</h3><div class="chips">' + chips + '</div>' +
      '<div class="fhint">' + esc(t('fd_' + G.sel)) + ' · ' + sel.min + '–' + sel.max + ' $POND' + (stock(G.sel) ? '' : ' · <a data-a="toshop">' + esc(t('getfeed')) + '</a>') + '</div>' +
      '<div class="flist">' + rows + '</div>' +
      '<button class="bt sm c" style="width:100%;margin-top:8px" data-a="shut">' + esc(t('close')) + '</button>';
  }
  function refreshSheet() {
    var m = $('#fsheet'); if (!m) return;
    var sh = m.firstChild, sc = sh.querySelector('.flist'), top = sc ? sc.scrollTop : 0;
    sh.innerHTML = sheetHTML();
    sc = sh.querySelector('.flist'); if (sc) sc.scrollTop = top;
  }

  // ================= TASKS PAGE =================
  // Create Task button on top, then 4 categories: Daily / Exclusive / Partner / Earn.
  var CAT_ICON = { daily: '📅', exclusive: '💎', partner: '🤝', earn: '💰' };
  var CAT_KEY = { daily: 'c_daily', exclusive: 'c_excl', partner: 'c_part', earn: 'c_earn' };
  var CATS = ['daily', 'exclusive', 'partner', 'earn'];

  function openLink(url) {
    try {
      if (/^https?:\/\/t\.me\//i.test(url) && TG && TG.openTelegramLink) return TG.openTelegramLink(url);
      if (TG && TG.openLink) return TG.openLink(url);
    } catch (e) { /* use the browser */ }
    window.open(url, '_blank', 'noopener');
  }
  // one request that is NOT a game action (no state change expected): shows errors as a toast
  async function call(path, body) {
    if (G.busy) return null;
    G.busy = true;
    document.body.classList.add('busy');
    try {
      var r = await Api.post('/api/' + path, body || {});
      if (typeof r.now === 'number') offset = r.now - Date.now();
      return r;
    } catch (e) {
      if (e.code === 'no_telegram' || e.code === 'unauthorized') fatalOpenTelegram(e.message);
      else if (FATAL_CODES[e.code]) fatal(t('reopen'), e.message, '');
      else G.toast(I18N.msg(e.message) || 'Something went wrong');
      return null;
    } finally {
      G.busy = false;
      document.body.classList.remove('busy');
    }
  }
  async function loadTasks(cat) {
    cat = cat || G.tcat;
    var c = G.tl[cat] = G.tl[cat] || {};
    if (c.loading) return;
    c.loading = true;
    try {
      var r = await Api.post('/api/tasks', { cat: cat, page: c.page || 0 });
      c.items = r.tasks || [];
      c.page = r.page || 0;
      c.pages = r.pages || 1;
      c.err = false;
    } catch (e) {
      c.items = c.items || [];
      c.err = true;
    }
    c.loading = false;
    c.at = Date.now();
    var ae = document.activeElement;
    if (G.tab === 'task' && G.tcat === cat && !G.tsub && !(ae && ae.tagName === 'INPUT' && ae.value)) draw(true);
  }
  function findTask(id) {
    for (var i = 0; i < CATS.length; i++) {
      var l = (G.tl[CATS[i]] || {}).items || [];
      for (var j = 0; j < l.length; j++) if (l[j].id === id) return l[j];
    }
    return null;
  }

  // ---------- new Tasks page look ----------
  var SVG_TG = '<svg viewBox="0 0 64 64"><defs><linearGradient id="tgg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4cc3ff"/><stop offset="1" stop-color="#1b86e0"/></linearGradient></defs><circle cx="32" cy="32" r="30" fill="url(#tgg)" stroke="#fff" stroke-width="3"/><path d="M15 31.5l30-11.7c1.4-.5 2.6.3 2.1 2.4l-5.1 24c-.4 1.7-1.4 2.1-2.8 1.3l-7.7-5.7-3.7 3.6c-.4.4-.8.8-1.6.8l.6-7.9 14.3-12.9c.6-.6-.1-.9-1-.3l-17.7 11.1-7.6-2.4c-1.6-.5-1.7-1.6.3-2.4z" fill="#fff"/></svg>';
  var SVG_SHARE = '<svg viewBox="0 0 64 64"><defs><linearGradient id="shg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4cc3ff"/><stop offset="1" stop-color="#1b86e0"/></linearGradient></defs><circle cx="32" cy="32" r="30" fill="url(#shg)" stroke="#fff" stroke-width="3"/><g stroke="#fff" stroke-width="3.4" stroke-linecap="round"><path d="M24 33l16-9M24 31l16 9"/></g><g fill="#fff"><circle cx="21" cy="32" r="6"/><circle cx="43" cy="22" r="6"/><circle cx="43" cy="42" r="6"/></g></svg>';
  var SVG_CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
  var SVG_CHECK = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#566472"/><path d="M6.6 12.4l3.7 3.6 7.1-7.6" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // icon of each built-in daily task (the 5 bonus tasks you can set up in the admin bot)
  var BI_ICON = {
    news: '<div class="tic">' + SVG_TG + '</div>',
    feed: '<div class="tic"><img alt="" src="ui-i_fish.png"></div>',
    three: '<div class="tic e">🎣</div>',
    inv1: '<div class="tic e">🎁</div>',
    inv3: '<div class="tic">' + SVG_SHARE + '</div>'
  };
  function newsLink() {
    var k = (CFG.tasks || []).filter(function (x) { return x.id === 'news'; })[0];
    return (k && k.link) || CFG0.NEWS || (CFG0.LINKS && CFG0.LINKS.official) || ('https://t.me/' + CFG0.BOT);
  }
  var bGo = function (a, id) { return '<button class="gb" ' + tg(a, id) + '>' + esc(t('go')) + SVG_CHEV + '</button>'; };
  var bClaim = function (a, id) { return '<button class="gb y" ' + tg(a, id) + '>' + esc(t('claim')) + '</button>'; };
  var bDone = function () { return '<button class="gb dn" disabled>' + SVG_CHECK + esc(t('done')) + '</button>'; };
  var bWait = function (a, id, until) { return '<button class="gb c wt" data-until="' + until + '" ' + tg(a, id) + '>' + esc(t('tk_wait', { n: Math.max(1, Math.ceil((until - Date.now()) / 1000)) })) + '</button>'; };
  function trow(icon, title, sub, btn) {
    return '<div class="tr">' + icon + '<div class="ttx"><b>' + title + '</b>' + sub + '</div>' + btn + '</div>';
  }
  var rewardPill = function (n) { return '<span class="rw"><img alt="" src="ui-i_gold.png">' + esc(t('rew', { n: num(n) })) + '</span>'; };

  // a task made in the admin bot (Tasks) or bought by a player
  function taskRow(x, cat) {
    var p = G.tpend[x.id], btn;
    if (x.done) btn = bDone();
    else if (x.vt === 'api') btn = p ? '<button class="gb y" style="font-size:17px" ' + tg('tkgo', x.id) + '>' + esc(t('tk_check')) + '</button>' : bGo('tkgo', x.id).replace(esc(t('go')), esc(t('tk_join')));
    else if (!p) btn = bGo('tkgo', x.id);
    else {
      var until = p.at + p.wait * 1000;
      btn = until - Date.now() > 0 ? bWait('tkgo', x.id, until) : bClaim('tkgo', x.id);
    }
    // logo picked by the admin (Telegram photo or image link); without one the old icon is shown
    var icon = x.logo ? '<div class="tic lg2"><img alt="" loading="lazy" referrerpolicy="no-referrer" src="' + esc(x.logo) + '"></div>' :
      x.vt === 'api' ? '<div class="tic">' + SVG_TG + '</div>' : '<div class="tic e">' + (CAT_ICON[cat] || '⭐') + '</div>';
    return trow(icon, esc(x.title) + (x.mine ? '<span class="tag">' + esc(t('tk_mine')) + '</span>' : ''), rewardPill(x.reward) + (x.daily && cat !== 'daily' ? ' <span style="color:#5a7aa5;font-size:14px">↻</span>' : ''), btn);
  }
  function taskList(cat) {
    var c = G.tl[cat];
    if (!c || (!c.items && c.loading)) return '<div class="tmsg">' + esc(t('tk_load')) + '</div>';
    if (!c.items || !c.items.length) return cat === 'daily' ? '' : '<div class="tmsg">' + esc(t('tk_none')) + '</div>';
    return c.items.map(function (x) { return taskRow(x, cat); }).join('') + pgBar('tpage', '', c.page || 0, c.pages || 1);
  }

  // the 7-day login bonus (rewards come from the admin bot)
  function loginCard() {
    var R = CFG.daily, ok = st.lastDay === today(), dn = ok ? st.streak : loginDay() - 1;
    return '<div class="tlg"><div class="tl1"><div class="tic e">📅</div><div class="ttx"><b>' + esc(t('dlogin')) + '</b><small>' + esc(ok ? t('claimed') : t('claimnow')) + '</small></div>' + (ok ? bDone() : bClaim('daily')) + '</div>' +
      '<div class="tdays">' + R.map(function (r, i) { return '<div class="td ' + (i < dn ? 'on' : i === 6 ? 'l' : '') + '">' + esc(t('day', { n: i + 1 })) + '<b>' + (i < dn ? '✓' : r) + '</b></div>'; }).join('') + '</div></div>';
  }
  // the 5 built-in daily tasks: not finished first, finished last (rewards / on-off come from the admin bot)
  function builtinTasks() {
    var list = (CFG.tasks || []).filter(function (k) { return !st.done[k.id]; }).concat((CFG.tasks || []).filter(function (k) { return st.done[k.id]; }));
    return list.map(function (k) {
      var btn, p = G.tpend[k.id];
      if (st.done[k.id]) btn = bDone();
      else if (k.id === 'news') btn = !p ? bGo('task', k.id) : (p.at + p.wait * 1000 - Date.now() > 0 ? bWait('task', k.id, p.at + p.wait * 1000) : bClaim('task', k.id));
      else btn = taskReady(k.id) ? bClaim('task', k.id) : bGo('task', k.id);
      return trow(BI_ICON[k.id] || '<div class="tic e">⭐</div>', esc(t('t_' + k.id)), rewardPill(k.reward), btn);
    }).join('');
  }

  // Daily tab: 7-day login bonus + reward-ad tasks (the old built-in tasks were removed; invite rewards live on the Friends page)
  var AD_ORDER = ['adsgram', 'giga', 'adexium', 'gigalink'], AD_ICON = { adsgram: '🎬', giga: '📺', adexium: '📡', gigalink: '🔗' };
  var SL_WAIT_MS = 15000; // smart link: the player must stay away this long before the reward can be claimed
  var CFG0W = function () { return window.PM_CONFIG || {}; };
  function adTaskRows() {
    var T = CFG.adTasks || {};
    return AD_ORDER.filter(function (k) { return T[k] && (k !== 'gigalink' || CFG0W().GIGA_LINK); }).map(function (k) {
      var c = T[k], n = todayN(st.adk || {}, k), full = n >= c.max;
      if (k === 'gigalink') {
        var sl = G.sl, btn = full ? bDone() : !sl ? '<button class="gb" ' + tg('adtlink', k) + '>▶ ' + esc(t('adt_open')) + '</button>'
          : sl.until - Date.now() > 0 ? bWait('adtlink', k, sl.until) : bClaim('adtlink', k);
        return trow('<div class="tic e">' + AD_ICON[k] + '</div>', esc(t('adt_' + k)),
          rewardPill(c.reward) + ' <span style="color:#5a7aa5;font:800 14px Nunito,sans-serif">' + esc(t('adt_left', { a: n, b: c.max })) + '</span>', btn);
      }
      return trow('<div class="tic e">' + AD_ICON[k] + '</div>', esc(t('adt_' + k)),
        rewardPill(c.reward) + ' <span style="color:#5a7aa5;font:800 14px Nunito,sans-serif">' + esc(t('adt_left', { a: n, b: c.max })) + '</span>',
        full ? bDone() : '<button class="gb" ' + tg('adtwatch', k) + '>▶ ' + esc(t('watch')) + '</button>');
    }).join('');
  }
  // Special Adsgram task (<adsgram-task>, block id task-xxx in site-config.js ADSGRAM_TASK_BLOCK)
  function specialAdRow() {
    var blk = CFG0W().ADSGRAM_TASK_BLOCK, c = (CFG.adTasks || {}).adtask;
    if (!blk || !c) return '';
    var n = todayN(st.adk || {}, 'adtask'), full = n >= c.max;
    return '<div class="adsp"><div class="adsp-h"><div class="tic e">🎯</div><div class="adsp-t"><b>' + esc(t('adt_adtask')) + '</b>' +
      '<span>' + rewardPill(c.reward) + ' <em>' + esc(t('adt_left', { a: n, b: c.max })) + '</em></span></div></div>' +
      (full ? '<div class="adsp-done">✓ ' + esc(t('adt_sp_done')) + '</div>'
        : '<adsgram-task data-block-id="' + esc(String(blk)) + '" class="adk"><span slot="reward" class="adk-r">+' + c.reward + ' 🪙</span>' +
          '<button slot="button" class="adk-b" data-a="adtsp">' + esc(t('adt_sp_go')) + '</button><span slot="done" class="adk-d">✓</span></adsgram-task>') + '</div>';
  }
  // order: login bonus, Adsgram sponsor task, Adsgram reward ad, Giga Pub, Adexium, Giga Pub smart link, then the other daily tasks
  function dailyV() { return loginCard() + specialAdRow() + adTaskRows() + taskList('daily'); }

  // Invite rewards (moved here from the Tasks page): 1 friend = 50 coins, 3 friends = 200 coins
  function inviteTasks() {
    var list = (CFG.tasks || []).filter(function (k) { return k.id === 'inv1' || k.id === 'inv3'; });
    list = list.filter(function (k) { return !st.done[k.id]; }).concat(list.filter(function (k) { return st.done[k.id]; }));
    if (!list.length) return '';
    return '<div class="box">' + list.map(function (k) {
      var btn = st.done[k.id] ? bDone() : taskReady(k.id) ? bClaim('task', k.id) : bGo('share');
      return trow(BI_ICON[k.id], esc(t('t_' + k.id)), rewardPill(k.reward), btn);
    }).join('') + '</div>';
  }

  function partnerV() {
    var c = CFG.tk && CFG.tk.tgrass, h = '';
    if (c) {
      var g = G.tgr || {};
      h += '<div class="tcard"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><b style="font:400 22px var(--hf)">⭐ ' + esc(t('part_t')) + '</b><div class="note" style="margin:2px 0 8px">' + esc(t('part_sub', { a: c.min, b: c.max })) + '</div></div>' + (g.limit ? '<span class="tag">' + esc(t('part_used', { u: g.used, l: g.limit })) + '</span>' : '') + '</div>';
      if (g.offers && g.offers.length) {
        h += g.offers.map(function (o, i) { return '<div class="ofr"><span>' + (o.type === 'channel' ? '📣 ' : '🤖 ') + esc(o.title || o.link.replace(/^https?:\/\//, '')) + '</span><button class="bt sm c" ' + tg('tgopen', i) + '>' + esc(t('part_open')) + '</button></div>'; }).join('') +
          '<button class="bt sm y" style="width:100%;margin-top:10px" ' + tg('tgcheck') + '>' + esc(t('tk_check')) + '</button>';
      } else h += '<button class="bt sm y" style="width:100%" ' + tg('tgshow') + '>' + esc(t('part_start')) + '</button>';
      if (g.ru === false) h += '<div class="note" style="margin:10px 0 6px">' + esc(t('part_ru')) + '</div><button class="bt sm c" style="width:100%" ' + tg('tgru') + '>' + esc(t('part_ruBtn')) + '</button>';
      h += '</div>';
    }
    return h + taskList('partner');
  }

  function earnV() {
    return '<div class="note">' + esc(t('earn_sub')) + '</div>' + taskList('earn') +
      (CFG.adsOn ? trow('<div class="tic e">🎬</div>', esc(t('earn_ads')), '<small>' + esc(t('earn_ads2')) + '</small>', bGo('toshop')) : '');
  }

  function tkHead() {
    return '<div class="tkh"><div class="ttree">🌳</div><div class="tfish"><img alt="" src="' + S.ch + '"><i class="tspl"></i></div>' +
      '<div class="tsign"><em>👑</em><div class="tpl"><h1><span>Pond</span><span class="y">Master</span></h1></div><div class="trib">' + esc(t('dsub')) + '</div></div><div class="thouse">🏡</div></div>';
  }

  function taskV() {
    if (G.tsub === 'create') return createV();
    var body = G.tcat === 'daily' ? dailyV() : G.tcat === 'partner' ? partnerV() : G.tcat === 'earn' ? earnV() : taskList('exclusive');
    return '<div class="pg tkp">' + tkHead() + '<div class="tkb">' +
      '<div class="tkt">' + CATS.map(function (c) { return '<button class="tt' + (c === G.tcat ? ' on' : '') + '" ' + tg('tcatset', c) + '><i>' + CAT_ICON[c] + '</i><span>' + esc(t(CAT_KEY[c])) + '</span></button>'; }).join('') +
      '<button class="tt add" ' + tg('tkopen') + '><i>+</i><span>' + esc(t('addtask')) + '</span></button></div>' +
      '<div class="tkl">' + body + '<div class="tfoot"><span class="lt">🪷</span><i class="lp l1"></i><i class="lp l2"></i><i class="fe"></i></div></div></div></div>';
  }

  // ----- Create Task -----
  function saveForm() {
    var a = $('#ctt'), b = $('#ctu'), c = $('#ctc');
    if (a) G.cf.title = a.value;
    if (b) G.cf.url = b.value;
    if (c) G.cf.channel = c.value;
  }
  var chanKey = function (v) { return String(v || '').trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '').toLowerCase(); };

  function formV() {
    var c = G.cf, tk = CFG.tk || {}, ok = c.vt === 'api' && c.bot && c.bot === chanKey(c.channel);
    if (!tk.create) return '<div class="cd note" style="text-align:center">' + esc(t('part_unavail')) + '</div>';
    return '<div class="cd"><span class="lab">' + esc(t('cr_name')) + '</span><input id="ctt" class="inp" maxlength="60" value="' + esc(c.title) + '">' +
      '<span class="lab">' + esc(t('cr_type')) + '</span><div class="seg"><button class="' + (c.vt === 'link' ? 'on' : '') + '" ' + tg('tkvt', 'link') + '>🔗 ' + esc(t('cr_link')) + '</button><button class="' + (c.vt === 'api' ? 'on' : '') + '" ' + tg('tkvt', 'api') + '>📣 ' + esc(t('cr_chan')) + '</button></div>' +
      (c.vt === 'link'
        ? '<input id="ctu" class="inp" inputmode="url" autocapitalize="off" placeholder="' + esc(t('cr_url')) + '" value="' + esc(c.url) + '">'
        : '<input id="ctc" class="inp" autocapitalize="off" placeholder="' + esc(t('cr_chinp')) + '" value="' + esc(c.channel) + '"><div class="note" style="margin:8px 0 6px">' + esc(t('cr_bot')) + '</div><button class="bt sm' + (ok ? '' : ' c') + '" ' + tg('tkverify') + '>' + esc(ok ? t('cr_botok') : t('cr_verify')) + '</button>') +
      '<span class="lab">' + esc(t('cr_pack')) + '</span>' +
      tk.packs.map(function (p, i) {
        var base = tk.packs[0].ton / tk.packs[0].count, per = p.ton / p.count, save = Math.round((1 - per / base) * 100);
        var tag = i === tk.packs.length - 1 ? '<i class="pt g">' + esc(t('cr_best')) + '</i>' : save > 0 ? '<i class="pt">' + esc(t('cr_save', { n: save })) + '</i>' : '';
        return '<button class="pk' + (c.pkg === p.count ? ' on' : '') + '" ' + tg('tkpack', p.count) + '><span>' + esc(t('cr_users', { n: num(p.count) })) + '<small>' + esc(t('cr_per', { n: Number(per.toFixed(5)) })) + '</small></span>' + tag + '<b>' + esc(t('cr_ton', { n: p.ton })) + '</b></button>';
      }).join('') +
      '<div class="how">' + esc(t('cr_how')) + '</div>' +
      '<div class="note" style="margin:6px 0 10px">' + esc(t('cr_each', { n: tk.reward })) + '</div>' +
      '<button class="bt y" style="width:100%" ' + tg('tkcreate') + '>' + esc(t('cr_go')) + '</button></div>';
  }
  function copyRow(v, shown) { return '<div class="cp"><span>' + esc(shown || v) + '</span><button class="bt sm c" ' + tg('copyv', undefined, ' data-v="' + esc(v) + '"') + '>⧉</button></div>'; }
  function payV() {
    var o = G.order, ton = String(o.nano / 1e9);
    return '<div class="cd"><b style="font:400 22px var(--hf)">' + esc(o.title) + '</b><div class="note">' + esc(t('cr_users', { n: num(o.count) })) + '</div>' +
      '<span class="lab">' + esc(t('cr_pay')) + '</span>' + copyRow(ton, ton + ' Gram') +
      '<span class="lab">' + esc(t('cr_addr')) + '</span>' + copyRow(o.address) +
      '<span class="lab">' + esc(t('cr_memo')) + '</span>' + copyRow(o.memo) +
      '<div class="cd warn" style="margin:8px 0">' + esc(t('cr_warn')) + '</div>' +
      '<button class="bt" style="width:100%;margin-bottom:8px" ' + tg('tkwallet') + '>' + esc(t('cr_wallet')) + '</button>' +
      '<button class="bt y" style="width:100%;margin-bottom:8px" ' + tg('tkcheck') + '>' + esc(t('cr_paid')) + '</button>' +
      '<button class="bt sm c" style="width:100%" ' + tg('tkcancel') + '>' + esc(t('cr_cancel')) + '</button></div>';
  }
  function myV() {
    var m = G.mine && G.mine.mine;
    if (!m) return '';
    var pm = pgSlice('mine', m, 5);
    return '<b style="font:400 22px var(--hf)">' + esc(t('cr_my')) + '</b><div class="cd" style="margin-top:8px">' + (m.length ? pm.items.map(function (x) {
      var pc = x.max ? Math.min(100, Math.round(100 * x.done / x.max)) : 0;
      return '<div class="tk"><div class="ic">' + (x.vt === 'api' ? '📣' : '🔗') + '</div><div class="tx"><b>' + esc(x.title) + '</b><small>' + esc(t('cr_prog', { a: num(x.done), b: num(x.max) })) + (x.on ? '' : ' · ' + esc(t('cr_ended'))) + '</small><div class="prog"><i style="width:' + pc + '%"></i></div></div></div>';
    }).join('') + pgBar('pgset', 'mine:', pm.p, pm.pages) : '<div class="note" style="text-align:center;margin:0">' + esc(t('cr_none')) + '</div>') + '</div>';
  }
  function createV() {
    return '<div class="pg cr">' + hd(t('cr_title'), t('cr_sub')) + '<div class="bd"><button class="bt sm c" style="margin-bottom:10px" ' + tg('tkback') + '>← ' + esc(t('cr_back')) + '</button>' +
      (G.order ? payV() : formV()) + myV() + '</div></div>';
  }
  async function loadMine() {
    try {
      var r = await Api.post('/api/tkmine', {});
      G.mine = r;
      G.order = r.order;
      if (G.tab === 'task' && G.tsub === 'create') draw(true);
    } catch (e) { /* the form still works */ }
  }
  function tkDone() {
    G.order = null; G.tl = {}; G.cf.title = ''; G.cf.url = ''; G.cf.channel = ''; G.cf.bot = '';
    Snd.play('coin');
    G.toast(t('cr_ok'));
    loadMine();
  }

  // ---------- Refer Friends page ----------
  var RFI = {
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="12" height="15" rx="2.5" fill="#fff" stroke="#fff" stroke-width="1.5"/><rect x="9" y="3" width="8" height="4" rx="1.5" fill="#8fd0ff" stroke="#fff" stroke-width="1.5"/></svg>',
    share: '<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="#fff" stroke="#fff" stroke-width="2"><circle cx="8" cy="16" r="4.2"/><circle cx="24" cy="7" r="4.2"/><circle cx="24" cy="25" r="4.2"/><path d="M11 14.5l10-5.5M11 17.5l10 5.5" fill="none" stroke-width="2.6"/></g></svg>',
    bag: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 10l4 8h16l4-8-6 3-6-5-6 5z" fill="#c98a1c" stroke="#7a4a08" stroke-width="2.2" stroke-linejoin="round"/><path d="M24 18C8 28 6 40 10 50q4 8 22 8t22-8c4-10 2-22-14-32z" fill="#f5b81a" stroke="#7a4a08" stroke-width="2.6" stroke-linejoin="round"/><text x="32" y="47" text-anchor="middle" font-family="Lilita One,Arial,sans-serif" font-size="26" fill="#8a5a08" stroke="#fff3b0" stroke-width="1">$</text></svg>',
    ppl: '<svg viewBox="0 0 64 56" aria-hidden="true"><g stroke="#1a2a4a" stroke-width="1.8"><circle cx="16" cy="18" r="7" fill="#ffd9b0"/><path d="M4 48q0-18 12-18t12 18z" fill="#3b86e8"/><circle cx="48" cy="18" r="7" fill="#ffd9b0"/><path d="M36 48q0-18 12-18t12 18z" fill="#f08a3a"/><circle cx="32" cy="14" r="8" fill="#ffd9b0"/><path d="M18 52q0-22 14-22t14 22z" fill="#3fbf4a"/></g></svg>',
    gift: '<svg viewBox="0 0 80 80" aria-hidden="true"><path d="M14 36h52v36H14z" fill="#ffc233" stroke="#b36a00" stroke-width="3"/><path d="M10 26h60v14H10z" fill="#ffd45a" stroke="#b36a00" stroke-width="3"/><path d="M34 26h12v46H34z" fill="#e8302c" stroke="#8a1010" stroke-width="2.5"/><path d="M40 26C30 8 14 14 22 24zM40 26C50 8 66 14 58 24z" fill="#e8302c" stroke="#8a1010" stroke-width="2.5" stroke-linejoin="round"/></svg>',
    crown: '<svg viewBox="0 0 40 30" aria-hidden="true"><path d="M4 26L2 8l10 8 8-12 8 12 10-8-2 18z" fill="#ffd24d" stroke="#b36a00" stroke-width="2.4" stroke-linejoin="round"/></svg>'
  };
  function agoText(ts) {
    var m = Math.floor(Math.max(0, now() - ts) / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
    if (m < 2) return t('d_now');
    if (h < 1) return t('d_min', { n: m });
    if (d < 1) return t('d_hour', { n: h });
    return t('d_day', { n: d });
  }
  var AV_COL = ['#3b9be8', '#e8683b', '#8a5ae0', '#2fb04a', '#e8a21c', '#d6479a', '#19a8b8'];
  function avatar(e) {
    var ch = Array.from(String(e.n || '?').trim())[0] || '?';
    return '<div class="av" style="background:' + AV_COL[Math.abs(Number(e.id) || 0) % AV_COL.length] + '">' + esc(ch.toUpperCase()) + '</div>';
  }
  function friendsV() {
    var pf = pgSlice('refs', Array.isArray(st.refs) ? st.refs : [], 5), refs = pf.items;
    var coinI = '<img alt="" src="ui-i_gold.png">';
    var rows = refs.map(function (e) {
      return '<div class="rr">' + avatar(e) + '<div class="rm"><b>' + esc(e.n || 'Player') + '</b><small>' + esc(t('rf_join', { d: agoText(e.t) })) + '</small></div>' +
        '<div class="rp"><span class="gp">+' + num(e.a || 0) + coinI + '</span>' + (e.c > 0 ? '<span class="gp b">+' + num(e.c) + coinI + '</span>' : '') + '</div></div>';
    }).join('');
    var topH = '<div class="top"><div class="mas"><img alt="" src="' + S.ch + '"><i></i></div><div class="gf">' + RFI.gift + '</div>' +
      '<div class="sign"><span class="lf l">' + SH.leaf + '</span><span class="lf r">' + SH.leaf + '</span><span class="crn">' + RFI.crown + '</span>' +
      '<h1>' + esc(String(t('ftitle')).split(' ')[0]) + '<b>' + esc(String(t('ftitle')).split(' ').slice(1).join(' ')) + '</b></h1><div class="rbn">' + esc(t('fsub')) + '</div></div></div>';
    return '<div class="pg rf">' + topH + '<div class="bd2">' +
      '<div class="rib">' + esc(t('rf_link')) + '</div>' +
      '<div class="box"><div class="lk"><div class="lkb"><i>' + RFI.link + '</i><span>' + esc(refLink()) + '</span></div><button class="cpb" ' + tg('copy') + '>' + RFI.copy + esc(t('rf_copy')) + '</button></div></div>' +
      '<div class="two"><div class="tile2">' + coinI + '<div><b>' + num(CFG.referral.coins) + '</b><small>' + esc(t('cpf')) + '</small></div></div>' +
      '<div class="tile2 bl"><img alt="" src="' + S.ch + '"><div><b>+1</b><small>' + esc(t('free')) + '</small></div></div></div>' +
      inviteTasks() +
      '<div class="box earn"><div>' + RFI.bag + '<span><small>' + esc(t('rf_earn')) + '</small><b>' + num(st.refEarn || 0) + ' <em>' + esc(t('rf_coins')) + '</em></b></span></div>' +
      '<div>' + RFI.ppl + '<span><small>' + esc(t('rf_total')) + '</small><b>' + num(st.friends || 0) + '</b></span></div></div>' +
      (CFG.referral.pct ? '<div class="cm">💰 ' + esc(t('rf_com', { p: CFG.referral.pct })) + '</div>' : '') +
      '<button class="shb" ' + tg('share') + '>' + RFI.share + esc(t('share')) + '</button>' +
      '<div class="rtab">' + RFI.ppl + esc(t('refs')) + ' <small>' + esc(t('rf_last')) + '</small></div>' +
      '<div class="rl">' + (rows || '<div class="none">' + esc(t('rf_none')) + '</div>') + '</div>' + pgBar('pgset', 'refs:', pf.p, pf.pages) + '</div></div>';
  }

  // ---------- Profile page (replaces the old Wallet page) ----------
  var HIST_MAX = 15; // the server keeps the same number, older records are removed by the server (TTL)
  var PIC = {
    promo: '<svg viewBox="0 0 40 40" width="40" height="40"><rect x="6" y="17" width="28" height="19" rx="3" fill="#ff5a6e" stroke="#a82238" stroke-width="2"/><rect x="4" y="12" width="32" height="8" rx="3" fill="#ff8a96" stroke="#a82238" stroke-width="2"/><rect x="18" y="12" width="5" height="24" fill="#ffd45a" stroke="#b06f00" stroke-width="1.5"/><path d="M20 12 Q12 2 9 8 Q8 13 20 12 Q32 13 31 8 Q28 2 20 12Z" fill="#ffd45a" stroke="#b06f00" stroke-width="2"/></svg>',
    wd: '<svg viewBox="0 0 40 40" width="40" height="40"><rect x="4" y="12" width="30" height="22" rx="5" fill="#c98a3c" stroke="#6a3f10" stroke-width="2.4"/><rect x="8" y="6" width="22" height="12" rx="2" fill="#6fd24a" stroke="#2a7a12" stroke-width="2"/><circle cx="19" cy="12" r="3.2" fill="#e8ffd0" stroke="#2a7a12" stroke-width="1.5"/><rect x="24" y="19" width="13" height="9" rx="4" fill="#e7b25f" stroke="#6a3f10" stroke-width="2.2"/><circle cx="29" cy="23.5" r="1.8" fill="#6a3f10"/></svg>',
    dep: '<svg viewBox="0 0 40 40" width="40" height="40"><path d="M14 4h12v12h6L20 28 8 16h6z" fill="#3fb0ff" stroke="#0b4f9a" stroke-width="2.4" stroke-linejoin="round"/><path d="M4 26h32v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#ffc233" stroke="#b06f00" stroke-width="2.4"/><path d="M4 26h32" stroke="#b06f00" stroke-width="2.4"/></svg>',
    hist: '<svg viewBox="0 0 40 40" width="36" height="36"><circle cx="21" cy="21" r="14" fill="#fff6c8" stroke="#e6a70a" stroke-width="3"/><path d="M21 12v10l7 4" stroke="#b06f00" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M4 14l2 8 7-4" stroke="#e6a70a" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ref: '<svg viewBox="0 0 40 40" width="38" height="38"><path d="M20 3l5 11 12 1.4-9 8 2.7 11.8L20 28.8 9.3 35.2 12 23.4 3 15.4 15 14z" fill="#ffc233" stroke="#c77f00" stroke-width="2.4" stroke-linejoin="round"/></svg>',
    set: '<svg viewBox="0 0 40 40" width="38" height="38"><path d="M17 3h6l1 5 3 1.5 4.5-2.6 4.2 4.2-2.6 4.5L34 18v4l-5 1-1.5 3 2.6 4.5-4.2 4.2-4.5-2.6L18 34l-1 3h-4l-1-5-3-1.5-4.5 2.6-4.2-4.2 2.6-4.5L2 23v-6l5-1 1.5-3-2.6-4.5L10 4.2l4.5 2.6z" transform="translate(1 0) scale(.95)" fill="#3fa0ff" stroke="#0b4f9a" stroke-width="2.2" stroke-linejoin="round"/><circle cx="20" cy="20" r="6" fill="#e8f4ff" stroke="#0b4f9a" stroke-width="2.2"/></svg>',
    sup: '<svg viewBox="0 0 40 40" width="38" height="38"><path d="M7 24v-5a13 13 0 0 1 26 0v5" fill="none" stroke="#1b78d6" stroke-width="4" stroke-linecap="round"/><rect x="4" y="22" width="8" height="12" rx="4" fill="#3fa0ff" stroke="#0b4f9a" stroke-width="2.2"/><rect x="28" y="22" width="8" height="12" rx="4" fill="#3fa0ff" stroke="#0b4f9a" stroke-width="2.2"/><path d="M32 34q0 4-8 4" fill="none" stroke="#1b78d6" stroke-width="3" stroke-linecap="round"/></svg>',
    abt: '<svg viewBox="0 0 40 40" width="38" height="38"><circle cx="20" cy="20" r="16" fill="#4cc23a" stroke="#1f7a1a" stroke-width="2.6"/><circle cx="20" cy="12.5" r="2.4" fill="#fff"/><rect x="17.6" y="17" width="4.8" height="13" rx="2.4" fill="#fff"/></svg>',
    ok: '<svg viewBox="0 0 40 44" width="44" height="48"><path d="M20 2l16 6v12c0 11-7 19-16 22C11 39 4 31 4 20V8z" fill="#2fbf3a" stroke="#136b1a" stroke-width="2.6" stroke-linejoin="round"/><path d="M12 22l6 6 11-13" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="5" width="18" height="16" rx="3" fill="#4cc23a" stroke="#1f7a1a" stroke-width="1.8"/><rect x="3" y="5" width="18" height="5" rx="2" fill="#2f9a2a"/><path d="M8 3v4M16 3v4" stroke="#1f7a1a" stroke-width="2" stroke-linecap="round"/><g fill="#e8ffd0"><circle cx="8" cy="14" r="1.2"/><circle cx="12" cy="14" r="1.2"/><circle cx="16" cy="14" r="1.2"/><circle cx="8" cy="18" r="1.2"/><circle cx="12" cy="18" r="1.2"/></g></svg>',
    crown: '<svg viewBox="0 0 24 20" width="18" height="15"><path d="M2 17L1 5l6 5 5-8 5 8 6-5-1 12z" fill="#ffc233" stroke="#b06f00" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 20h4L19 9l-4-4L4 16z" fill="#fff" stroke="#fff" stroke-width="1" stroke-linejoin="round"/></svg>',
    coins: '<svg viewBox="0 0 64 64"><g stroke="#a86a00" stroke-width="2.4"><ellipse cx="24" cy="50" rx="18" ry="7" fill="#f5b81a"/><path d="M6 44v6c0 4 8 7 18 7s18-3 18-7v-6z" fill="#f0a30a"/><ellipse cx="24" cy="44" rx="18" ry="7" fill="#ffd24d"/><ellipse cx="42" cy="32" rx="16" ry="6.5" fill="#f5b81a"/><path d="M26 26v6c0 3.6 7 6.5 16 6.5s16-2.900 16-6.500v-6z" fill="#f0a30a"/><ellipse cx="42" cy="26" rx="16" ry="6.5" fill="#ffd24d"/><ellipse cx="28" cy="16" rx="15" ry="6" fill="#f5b81a"/><path d="M13 10v6c0 3.300 6.700 6 15 6s15-2.700 15-6v-6z" fill="#f0a30a"/><ellipse cx="28" cy="10" rx="15" ry="6" fill="#ffe27a"/></g></svg>',
    gem: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#1e8fe8" stroke="#0b4f9a" stroke-width="3"/><circle cx="32" cy="32" r="22" fill="#4fc3ff"/><ellipse cx="24" cy="21" rx="10" ry="6" fill="#d9f4ff" transform="rotate(-30 24 21)"/><circle cx="42" cy="44" r="5" fill="#8fe0ff" opacity=".8"/></svg>',
    leaf: '<svg viewBox="0 0 70 80"><g stroke="#1f6a14" stroke-width="2.5" stroke-linejoin="round"><path d="M6 70C0 40 14 14 44 6c4 30-8 54-38 64z" fill="#3fb02a"/><path d="M6 70C20 46 30 30 44 6" fill="none" stroke="#a6f08a"/><path d="M34 74c-6-22 2-44 26-56 6 24-4 46-26 56z" fill="#59c93a"/></g></svg>',
    chev: '<svg viewBox="0 0 12 20" width="12" height="18"><path d="M2 2l8 8-8 8" fill="none" stroke="#1b4a9c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  function joinedText() {
    var j = Number(ME.joined) || 0;
    if (!j) return '';
    var d = Math.floor((now() - j) / 86400000);
    return d <= 0 ? t('pr_today') : t('pr_ago', { n: d });
  }
  function avatarHTML() {
    var u = null;
    try { u = TG && TG.initDataUnsafe && TG.initDataUnsafe.user; } catch (e) { /* ignore */ }
    var init = esc(String(ME.name || 'G').trim().charAt(0).toUpperCase() || 'G');
    return '<div class="pav">' + (u && u.photo_url ? '<img alt="" src="' + esc(u.photo_url) + '" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '<span>' + init + '</span></div>';
  }

  // deposits + withdrawals mixed, newest first, last 15 only
  function historyItems() {
    var list = [];
    (st.wd || []).forEach(function (w) { list.push({ k: 'wd', t: w.t, w: w }); });
    (st.deps || []).forEach(function (d) { list.push({ k: 'dep', t: d.t, d: d }); });
    list.sort(function (a, b) { return b.t - a.t; });
    return list.slice(0, HIST_MAX);
  }
  function histRow(x) {
    var time = new Date(x.t).toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ' + new Date(x.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (x.k === 'dep') {
      return '<div class="hr"><i class="hi hdp">' + PIC.dep + '</i><div class="ht"><b>' + esc(t('dep')) + '</b><small>' + esc(time) + ' · ' + esc(String(x.d.ton)) + ' Gram</small></div>' +
        '<div class="hv"><b class="pos">+' + num(x.d.gold) + ' ' + esc(t('gold')) + '</b><span class="bdg2 ok">' + esc(t('wd_paid')) + '</span></div></div>';
    }
    var w = x.w, s = w.st === 'paid' ? 'ok' : w.st === 'rejected' ? 'no' : 'wt';
    var label = w.st === 'pending' || w.st === 'paying' || w.st === 'unclear' ? (w.st === 'pending' ? t('wd_pending') : t('wd_' + w.st)) : t('wd_' + w.st);
    return '<div class="hr"><i class="hi hwd">' + PIC.wd + '</i><div class="ht"><b>' + esc(t('wdbtn')) + '</b><small>' + esc(time) + ' · ' + esc(w.addr.slice(0, 5) + '…' + w.addr.slice(-4)) + '</small></div>' +
      '<div class="hv"><b class="neg">-' + pnum(w.amt) + ' $POND</b><span class="bdg2 ' + s + '">' + esc(label) + '</span></div></div>';
  }

  var CHANNELS = [['support', '🛟', 'k1'], ['payout', '💸', 'k2'], ['promo', '🎁', 'k3'], ['official', '📣', 'k4']];
  function profileV() {
    var ton = st.pnd / CFG.pondPerTon;
    var name = ME.name || 'Guest';
    return '<div class="pg pr">' +
      '<div class="prh"><i class="lf l">' + PIC.leaf + '</i><i class="lf r">' + PIC.leaf + '</i><div class="sign"><h1>' + esc(t('pr_title')) + '</h1><p>' + esc(t('pr_sub')) + '</p></div></div><div class="prb">' +
      (st.locked ? '<div class="cd warn">' + esc(t('lockedb')) + '</div>' : '') +
      (CFG.withdrawOn === false ? '<div class="cd warn">' + esc(t('m_wdpaused')) + '</div>' : '') +
      // user card
      '<div class="pcard"><div class="pl">' + avatarHTML() + '<i class="pen">' + PIC.edit + '</i></div>' +
      '<div class="pm"><b class="pn2">' + esc(name) + '</b>' +
      '<span class="vip">' + (ME.vip ? PIC.crown + ' ' + esc(t('pr_vip')) : esc(t('pr_member'))) + '</span>' +
      '<div class="jn">' + PIC.cal + '<span>' + esc(joinedText()) + '</span></div></div>' +
      '<div class="pv">' + PIC.ok + '<b>' + esc(st.locked ? t('pr_review') : t('pr_verified')) + '</b></div></div>' +
      // balances
      '<div class="bal"><div class="bx gd">' + PIC.coins + '<span><small>' + esc(t('gold')) + '</small><b>' + num(st.coins) + '</b><em>' + usd(st.coins) + '</em></span></div>' +
      '<div class="bx pd">' + PIC.gem + '<span><small>$POND</small><b>' + pnum(st.pnd) + '</b><em>≈ ' + ton.toFixed(4) + ' Gram</em></span></div></div>' +
      // promo | withdraw
      '<div class="acts"><button class="ab pu" ' + tg('sheet', 'promo') + '>' + PIC.promo + '<span>' + esc(t('pr_promo')) + '</span></button>' +
      '<button class="ab gr" ' + tg('sheet', 'withdraw') + '>' + PIC.wd + '<span>' + esc(t('wdbtn')) + '</span></button>' +
      '</div>' +
      // menu
      '<div class="menu">' +
      '<button ' + tg('toref') + '><i>' + PIC.ref + '</i><span>' + esc(t('pr_ref')) + '</span>' + PIC.chev + '</button>' +
      '<button ' + tg('sheet', 'history') + '><i>' + PIC.hist + '</i><span>' + esc(t('hist')) + '</span>' + PIC.chev + '</button>' +
      '<button ' + tg('settings') + '><i>' + PIC.set + '</i><span>' + esc(t('pr_settings')) + '</span>' + PIC.chev + '</button>' +
      '<button ' + tg('support') + '><i>' + PIC.sup + '</i><span>' + esc(t('pr_support')) + '</span>' + PIC.chev + '</button>' +
      '<button ' + tg('lang') + '><i style="color:#1b3fa0">' + IC.globe.replace('width="25" height="25"', 'width="32" height="32"') + '</i><span>' + esc(t('lang')) + '</span>' + PIC.chev + '</button>' +
      '<button ' + tg('about') + '><i>' + PIC.abt + '</i><span>' + esc(t('pr_about')) + '</span>' + PIC.chev + '</button>' +
      '<button ' + tg('privacy') + '><i>' + PIC.abt + '</i><span>' + esc(t('pr_privacy')) + '</span>' + PIC.chev + '</button></div>' +
      '<div class="chs"><b>' + esc(t('pr_channels')) + '</b>' + CHANNELS.map(function (c) {
        return '<button class="chb ' + c[2] + '" ' + tg('ch', c[0]) + '><i>' + c[1] + '</i><span>' + esc(t('ch_' + c[0])) + '</span>' + PIC.chev + '</button>';
      }).join('') + '</div>' +
      '</div></div>';
  }

  // bottom sheets opened from the profile buttons
  function sheetBody(kind) {
    if (kind === 'promo') {
      return '<h3>🎁 ' + esc(t('promo')) + '</h3><div class="note" style="margin-bottom:10px">' + esc(t('promosub')) + '</div>' +
        '<div class="row"><input id="pc" class="inp" maxlength="32" autocomplete="off" autocapitalize="characters" placeholder="' + esc(t('code')) + '"><button class="bt sm" ' + tg('promo') + '>' + esc(t('claim')) + '</button></div>';
    }
    if (kind === 'history') {
      var hi = historyItems();
      return '<h3>' + esc(t('hist')) + '</h3><div class="pr"><div class="hbox"><div class="hbd">' +
        (hi.length ? hi.map(histRow).join('') : '<div class="hnone">' + esc(t('pr_nohist')) + '</div>') + '</div></div></div>';
    }
    if (kind === 'withdraw') {
      var pn = Math.floor(st.pnd);
      return '<div class="wdh"><div class="wdi">' + PIC.wd + '</div><h3>' + esc(t('wdtitle')) + '</h3><p>' + esc(t('wdsub', { a: pnum(CFG.minWithdraw), b: pnum(CFG.pondPerTon) })) + '</p></div>' +
        (CFG.withdrawOn === false ? '<div class="wdw">' + esc(t('m_wdpaused')) + '</div>' : '') +
        '<div class="wdbal"><img alt="" src="ui-i_pond.png"><div><small>' + esc(t('wd_bal')) + '</small><b>' + pnum(pn) + '</b><em>' + esc(t('wd_gram', { n: (st.pnd / CFG.pondPerTon).toFixed(4) })) + '</em></div></div>' +
        '<label class="wdl" for="wa">' + esc(t('wd_addr_l')) + '</label>' +
        '<div class="wdr"><input id="wa" class="inp" maxlength="70" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(t('wdaddr')) + '"><button class="wdp" ' + tg('wdpaste') + '>' + esc(t('wd_paste')) + '</button></div>' +
        '<label class="wdl" for="wn">' + esc(t('wd_amt_l')) + '</label>' +
        '<input id="wn" class="inp" type="number" inputmode="numeric" min="' + CFG.minWithdraw + '" placeholder="' + esc(t('wdamt')) + '">' +
        '<div class="wdq"><button ' + tg('wdmin') + '>' + esc(t('wd_min')) + '</button><button ' + tg('wdhalf') + '>50%</button><button ' + tg('wall') + '>MAX</button></div>' +
        '<div class="wdg" id="wget"></div>' +
        '<button class="bt y wdgo" ' + tg('withdraw') + '>' + PIC.wd + '<span>' + esc(t('wdbtn')) + '</span></button>' +
        '<div class="wdn">' + esc(t('wd_note')) + '</div>';
    }
    // about
    return aboutV();
  }
  // About Pond Master: short sections so nobody is confused about gold, $POND, tasks and risk
  function aboutV() {
    var tk = CFG.tk || {}, pk = tk.packs || [], a = pk[0], z = pk[pk.length - 1];
    var sec = function (h, p) { return '<h4>' + esc(t(h)) + '</h4><p>' + p + '</p>'; };
    return '<h3>🐟 Pond Master</h3><div class="ab">' +
      sec('ab_h1', esc(t('ab_p1'))) +
      sec('ab_h2', esc(t('ab_p2'))) +
      sec('ab_h3', esc(t('ab_p3', { pond: pnum(CFG.pondPerTon), min: pnum(CFG.minWithdraw) }))) +
      sec('ab_h4', esc(t('ab_p4'))) +
      (a && z ? sec('ab_h5', esc(t('ab_p5', { a: num(a.count), p: a.ton, b: num(z.count), q: z.ton, r: tk.reward || '' }))) : '') +
      '<div class="warn2"><h4 style="margin-top:0">' + esc(t('ab_h6')) + '</h4><p>' + esc(t('ab_p6')) + '</p></div></div>';
  }
  function openSheet(kind) {
    G.shut();
    var d = document.createElement('div');
    d.className = 'modal'; d.setAttribute('data-a', 'shut');
    d.innerHTML = '<div class="sheet' + (kind === 'withdraw' ? ' wdx' : '') + '" data-a="keep" style="overflow-y:auto">' + sheetBody(kind) +
      '<button class="bt sm c" style="width:100%;margin-top:12px" data-a="shut">' + esc(t('close')) + '</button></div>';
    $('#app').append(d);
    if (kind === 'withdraw') {
      var wn = d.querySelector('#wn');
      if (wn) wn.addEventListener('input', wdCalc);
      wdCalc();
    }
  }

  // Withdraw page: "You will receive ≈ x Gram" follows what the player types
  function wdCalc() {
    var el = $('#wget'), inp = $('#wn');
    if (!el || !inp) return;
    var n = Math.max(0, Math.floor(Number(inp.value)) || 0);
    el.innerHTML = esc(t('wd_get', { n: '\u0001' })).replace('\u0001', '<b>' + (n / CFG.pondPerTon).toFixed(4) + '</b>');
  }

  // Feed bought: small "Buy successful" pop in the middle of the screen (about 1.4 s, never blocks a tap)
  function buyFx(id, n) {
    var d = document.createElement('div');
    d.className = 'bfx';
    var sp = '';
    ['⭐:-26%:12%:0s', '✨:112%:8%:.12s', '⭐:-18%:78%:.2s', '✨:108%:70%:.3s', '💫:50%:-34%:.08s'].forEach(function (x) {
      var p = x.split(':');
      sp += '<span class="bfs" style="left:' + p[1] + ';top:' + p[2] + ';animation-delay:' + p[3] + '">' + p[0] + '</span>';
    });
    d.innerHTML = '<div class="bfc"><div class="bfk"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#2fb83a" stroke="#fff" stroke-width="1.6"/><path d="M6.5 12.5l3.6 3.6 7.4-7.6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      '<div class="bfb">' + bag(id) + '</div><b>' + esc(t('buyok')) + '</b><span>' + esc(t('fd_' + id)) + ' ×' + n + '</span>' + sp + '</div>';
    $('#app').append(d);
    setTimeout(function () { d.remove(); }, 1500);
  }

  // Promo code claimed: big "Congratulations" window with confetti and the reward. Tap anywhere or the button to close it.
  function showPromoCongrats(kind, amt) {
    var cols = ['#ffd62e', '#ff6a5a', '#4aa8ff', '#7ff040', '#b184ff', '#ff9ad5'], conf = '';
    for (var k = 0; k < 32; k++) {
      conf += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + cols[k % cols.length] + ';animation-delay:' + (Math.random() * 1.2).toFixed(2) + 's;animation-duration:' + (2 + Math.random() * 1.6).toFixed(2) + 's"></i>';
    }
    var isPond = kind === 'pond';
    var icon = isPond ? '🫧' : '🪙';
    var line = amt ? esc(t(isPond ? 'pc_pond' : 'pc_gold', { n: amt })) : esc(t('pc_any'));
    var d = document.createElement('div');
    d.className = 'modal cgm';
    d.setAttribute('data-a', 'shut');
    d.innerHTML = '<div class="cgc"><div class="cgf">' + conf + '</div><div class="cgs" data-a="keep"><div class="cgr"></div>' +
      '<div class="cgfish cgem">' + icon + '</div>' +
      '<h2>🎉 ' + esc(t('cg_title')) + '</h2>' +
      '<p style="font-size:20px">' + esc(t('pc_sub')) + '</p>' +
      '<div class="cgrw">' + line + '</div>' +
      '<span class="cgown">✅ ' + esc(t('pc_note')) + '</span>' +
      '<button class="bt y" data-a="shut">' + esc(t('cg_btn')) + '</button></div></div>';
    $('#app').append(d);
  }

  // Fish bought: big "Congratulations" window with confetti. Tap anywhere or the button to close it.
  function showCongrats(id) {
    var f = by(id);
    if (!f) return;
    var lim = (CFG.fishMax && CFG.fishMax[id] !== undefined) ? CFG.fishMax[id] : CFG.perType;
    var cols = ['#ffd62e', '#ff6a5a', '#4aa8ff', '#7ff040', '#b184ff', '#ff9ad5'], conf = '';
    for (var k = 0; k < 28; k++) {
      conf += '<i style="left:' + Math.round(Math.random() * 100) + '%;background:' + cols[k % cols.length] + ';animation-delay:' + (Math.random() * 1.2).toFixed(2) + 's;animation-duration:' + (2 + Math.random() * 1.6).toFixed(2) + 's"></i>';
    }
    var d = document.createElement('div');
    d.className = 'modal cgm';
    d.setAttribute('data-a', 'shut');
    d.innerHTML = '<div class="cgc"><div class="cgf">' + conf + '</div><div class="cgs" data-a="keep"><div class="cgr"></div>' +
      '<div class="cgfish"><img alt="" src="' + f.h + '"></div>' +
      '<h2>🎉 ' + esc(t('cg_title')) + '</h2><p>' + esc(t('cg_sub', { n: fname(f) })) + '</p>' +
      '<span class="cgown">' + esc(t('own2', { a: owned(id), b: lim })) + '</span>' +
      '<button class="bt y" data-a="shut">' + esc(t('cg_btn')) + '</button></div></div>';
    $('#app').append(d);
  }

  function tick() {
    var wb = document.querySelectorAll('[data-until]');
    for (var i = 0; i < wb.length; i++) {
      var left = Math.ceil((Number(wb[i].dataset.until) - Date.now()) / 1000);
      if (left > 0) wb[i].textContent = t('tk_wait', { n: left });
      else { wb[i].textContent = t('claim'); wb[i].classList.remove('c', 'wt'); wb[i].classList.add('y'); wb[i].removeAttribute('data-until'); }
    }
    var c = $('#cp'); if (c) c.textContent = '+' + pnum(pend());
    var r = $('#hr'); if (r) r.textContent = st.fishes.filter(hungry).length;
    refreshSheet();
  }
  function refreshHud() {
    var a = $('#hc'), b = $('#hf'), p = $('#hp');
    if (a) a.textContent = num(st.coins);
    if (p) p.textContent = pnum(st.pnd);
    if (b) b.textContent = st.fishes.length + ' / ' + CFG.maxFish;
    tick();
  }

  function draw(force) { draw0(force); afterDraw(); }
  function draw0(force) {
    clearInterval(G.t2);
    if (!st) return;
    var sig = st.fishes.map(function (f) { return f.id; }).join(',');
    // the pond keeps swimming: when only numbers changed, just update the numbers
    if (!force && G.tab === 'pond' && Pond.active() && $('#pw') && sig === G.sig) {
      refreshHud();
      G.t2 = setInterval(tick, 1000);
      return;
    }
    Pond.unmount();
    var view = { pond: pondV, fish: fishV, task: taskV, friends: friendsV, profile: profileV }[G.tab];
    $('#view').innerHTML = view();
    if (G.tab !== 'pond') {
      if (G.tab === 'task' && $('#view [data-until]')) G.t2 = setInterval(tick, 1000); // countdown on "Wait 8s" buttons
      return;
    }
    G.sig = sig;
    Pond.mount($('#pw'), st.fishes.map(function (fi) { var f = by(fi.id); return { id: fi.id, f: f.f, s: f.s }; }), { photo: true });
    if (window.Water) Water.attach($('#pw').parentNode);
    G.t2 = setInterval(tick, 1000);
  }

  var LOAD_HTML = document.getElementById('view').innerHTML; // loading screen from index.html

  async function boot() {
    if (!$('#view .load')) $('#view').innerHTML = LOAD_HTML;
    var ls = $('#view .load .ldls'); if (ls) ls.textContent = t('loading');
    if (!Api.hasTelegram()) return fatalOpenTelegram();
    try {
      await loginChecked();
    } catch (e) {
      if (e.code === 'no_telegram' || e.code === 'unauthorized') return fatalOpenTelegram(e.message);
      if (e.code === 'expired' || e.code === 'banned') return fatal(t('reopen'), e.message, '');
      if (e.code === 'multi') return fatal(t('multi_t'), t('multi_m'), '');
      return fatalRetry(e.message);
    }
    drawBar();
    draw(true);
  }

  // when the player comes back to the game, refresh from the server (other device, referrals...)
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (st && !G.busy && Date.now() - hiddenAt > 30000) {
      login().then(function () { draw(); }).catch(function () { /* keep playing with what we have */ });
    }
  });

  boot();
})();
