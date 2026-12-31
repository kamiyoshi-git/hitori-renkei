// 連係入力の進行役。画面や音声には触れず、状態(ただのオブジェクト)だけを扱う。
const RK = (() => {
  // ---- 文字の正規化:句読点・記号・全角半角の違いは採点しない
  const nk = s => s.normalize('NFKC').toLowerCase().replace(/[、。,.!?「」『』()・…\s]/g, '');
  const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);

  // 文節を「漢字でもかなでも正解」の単位に分ける。例 お忙しい中 → お[忙|いそが]しい[中|なか]
  function units(t, r) {
    const T = nk(t), R = r ? nk(r) : '';
    if (!R || R === T) return [[T]];
    const runs = T.match(/[ぁ-ゖァ-ヺー]+|[^ぁ-ゖァ-ヺー]+/g) || [];
    const kana = x => /^[ぁ-ゖァ-ヺー]/.test(x);
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = R.match(new RegExp('^' + runs.map(x => kana(x) ? esc(x) : '(.+?)').join('') + '$'));
    if (!m) return [[T, R]];
    let i = 1;
    return runs.map(x => kana(x) ? [x] : [x, m[i++]]);
  }
  const mora = (t, r) => r ? nk(r).replace(/[ゃゅょぁぃぅぇぉャュョァィゥェォ]/g, '').length
    : sum([...nk(t)], c => /[一-龠々]/.test(c) ? 1.9 : /[0-9]/.test(c) ? 2.5 : 1);
  const phrase = (t, r, z) => ({ t, r: r || '', u: units(t, r), n: nk(t).length, m: Math.max(1, mora(t, r)), z: z ? 1 : 0 });

  // 付属の原稿
  const parse = body => {
    const out = [];
    for (const l of body.trim().split('\n')) {
      const a = l.trim().split(/\s+/).filter(Boolean);
      if (!a.length) { if (out.length) out[out.length - 1].br = 1; continue; } // 空行=話題の変わり目
      a.forEach((x, i) => { const [t, r] = x.split('='); out.push(phrase(t, r, i === a.length - 1)); });
    }
    return out;
  };
  // 自分で貼りつけた原稿:ひらがなから漢字・カタカナへ変わる所を文節の切れ目とみなす
  function auto(text) {
    const out = [], lines = text.trim().replace(/\r/g, '').split('\n').flatMap(l => l.trim() ? l.replace(/([。!?!?][」』)]*)/g, '$1\n').split('\n').map(x => x.trim()).filter(Boolean) : ['']);
    for (const l of lines) {
      if (!l) { if (out.length) out[out.length - 1].br = 1; continue; }
      const raw = (l.match(/[「『(]*(?:[おご](?=[一-龠]))?[^ぁ-ん、。!?!?」』)「『(]*(?:(?![おご][一-龠])[ぁ-ん])*[、。!?!?」』)]*/g) || []).filter(x => x.trim());
      const a = [];
      for (const x of raw) {
        const p = a[a.length - 1];
        if (a.length && (!nk(x) || (nk(p).length < 3 && !/[、。」]$/.test(p)))) a[a.length - 1] += x; else a.push(x);
      }
      a.forEach((x, i) => out.push(phrase(x.trim(), '', i === a.length - 1)));
    }
    return out.filter((p, i) => { if (!p.n && p.br && i) out[i - 1].br = 1; return p.n; });
  }
  // 読み上げの単位(句読点まで)
  function clauses(P) {
    const C = []; let a = 0, n = 0;
    P.forEach((p, i) => { n += p.n; if (p.z || /[、。]$/.test(p.t) || n > 40) { C.push({ a, b: i + 1, br: a && P[a - 1].br ? 1 : 0 }); a = i + 1; n = 0; } });
    if (a < P.length) C.push({ a, b: P.length, br: a && P[a - 1].br ? 1 : 0 });
    return C;
  }

  // ---- 分担。w: 'p'=相方 'm'=自分
  const LEN = { short: [5, 9], mid: [9, 15], mix: [4, 20] };
  function gen(P, from, who, len) {
    const segs = [], [lo, hi] = LEN[len] || LEN.mid;
    let a = from;
    while (a < P.length) {
      const goal = lo + Math.random() * (hi - lo); let b = a, n = 0;
      while (b < P.length) {
        const p = P[b++]; n += p.n;
        if (p.z) break;
        let rest = 0; for (let i = b; i < P.length; i++) { rest += P[i].n; if (P[i].z) break; }
        if (rest <= (len === 'short' ? 3 : 5)) continue; // 文末だけの短い担当を残さない
        if (n >= goal || (/、$/.test(p.t) && n >= goal * .6)) break;
      }
      segs.push({ a, b, w: who }); a = b; who = who === 'p' ? 'm' : 'p';
    }
    return segs;
  }

  // ---- 打った文字が原稿のどこに当たるか
  const adv = (row, str, U) => {
    for (const c of str) {
      const n = [row[0] + 1];
      for (let j = 1; j <= U.length; j++) n[j] = Math.min(row[j] + 1, n[j - 1] + 1, row[j - 1] + (U[j - 1] === c ? 0 : 1));
      row = n;
    }
    return row;
  };
  const advP = (row, p, U) => {
    for (const u of p.u) { const rs = u.map(o => adv(row, o, U)); row = rs[0].map((_, j) => Math.min(...rs.map(r => r[j]))); }
    return row;
  };
  const start = U => [...Array(U.length + 1).keys()];
  function align(P, U, exp, lo, hi) {
    let best = null;
    for (let s = lo; s <= hi; s++) {
      let row = start(U);
      for (let e = s; e <= hi; e++) {
        row = advP(row, P[e], U);
        const c = row[U.length], score = c + .35 * Math.abs(s - exp);
        if (!best || score < best.score - 1e-9) best = { s, e, c, score };
        if (Math.min(...row) > (best ? best.score : 1e9)) break;
      }
    }
    return best;
  }
  const cost = (P, s, e, U) => { let row = start(U); for (let i = s; i <= e; i++) row = advP(row, P[i], U); return row[U.length]; };

  // ---- 進行。担当は文節ごとに持ち、先まで決めた分担はいつでも変わる「目安」
  // w:持ち主 'p'=相方 'm'=自分 / g:ひと続きの担当の番号 / x:0=まだ 1=確定 2=飛ばした / c:確定した人 / y:相方がお見合いで譲った所
  function create({ id, title, P, o }) {
    const N = P.length, z = v => Array(N).fill(v);
    const S = { v: 2, id, title, P, o, C: clauses(P), n: 0, w: z('m'), g: z(0), x: z(0), c: z(''), y: z(0), out: [], heard: -1, hAt: [], ci: 0, ce: 0, cu: null, brk: 0, t: 0,
      p: { st: 'idle', a: -1, b: -1, i: 0, c: 0, done: '', comp: '', bud: 0, cool: .5, hold: 0, d: 0, j: 1, to: '', om: '' },
      buf: 0, txt: '', at: null, lt: null, lh: -1, lastKey: 0, lastOut: 0, lastMine: 0, tried: 0, keyAt: null, waited: 0, lat: [], ms: 0, ch: 0, rep: 0, over: 0, end: 0 };
    plan(S, 0, o.first); return S;
  }
  const front = S => S.x.indexOf(0);
  const active = S => S.p.st !== 'idle' && S.p.a >= 0;
  const ge = (S, i) => { let b = i + 1; while (b < S.P.length && !S.x[b] && S.g[b] === S.g[i]) b++; return b; };
  const next = S => S.x.findIndex((x, i) => !x && S.w[i] === 'm');
  function groups(S) {
    const r = [];
    for (let i = 0; i < S.P.length; i++) {
      const l = r[r.length - 1];
      if (l && l.g === S.g[i] && l.w === S.w[i] && l.x === S.x[i]) l.b = i + 1; else r.push({ a: i, b: i + 1, w: S.w[i], g: S.g[i], x: S.x[i] });
    }
    return r;
  }
  // from から先の目安を引き直す。相方がすでに先で打っていれば、その手前までが自分
  function plan(S, from, who) {
    const put = (a, b, w) => { const g = ++S.n; for (let i = a; i < b; i++) if (!S.x[i]) { S.w[i] = w; S.g[i] = g; } };
    if (active(S) && S.p.a >= from) return put(from, S.p.a, 'm');
    for (const q of gen(S.P, from, who, S.o.len)) put(q.a, q.b, q.w);
  }
  const hear = (S, i) => { i = Math.min(i, S.P.length - 1); while (S.heard < i) S.hAt[++S.heard] = S.t; };

  // ---- 読み上げの進め方
  function gate(S) {
    const c = S.C[S.ci]; if (!c) return true;
    if (c.br) { // 話題の変わり目
      if (S.gk !== S.ci) { S.gk = S.ci; S.gl = S.o.gap === 'go' ? 4.6 + Math.random() * .8 : 2 + Math.random(); }
      return S.o.gap === 'go' ? S.t - S.ce >= S.gl : S.cu != null && S.t - S.cu >= S.gl;
    }
    const f = front(S); if (S.o.flow === 'go' || f < 0) return true;
    // いまの担当分と、自分の番なら続く相方の分までは必ず読む(読まないと互いに待ち合って止まる)
    let q = f; while (q < S.P.length && !S.x[q] && S.w[q] === 'm') q = ge(S, q);
    if (q < S.P.length && !S.x[q]) q = ge(S, q);
    if (c.a < q) return true;
    let n = 0; for (let i = f; i < c.a; i++) n += S.P[i].n;
    return n < 24;
  }
  // 句の音声が鳴り始めた:二人が追いついてから1.5秒以上空いていれば「話が途切れた」
  function speak(S) {
    if (S.cu == null || S.t - S.cu < 1.5 || S.heard < 0) return;
    S.brk++; if (S.o.scope === 'each' && S.heard + 1 < S.P.length) plan(S, S.heard + 1, S.o.first);
  }
  const said = S => { hear(S, S.C[S.ci].b - 1); S.ci++; S.ce = S.t; };

  // ---- 相方が、あなたの入力欄を見て動く
  // 打ちかけの文字 U が、文節 s から始まる文の書き出しとしてどれだけ合うか
  function prefix(P, U, s, hi) {
    let row = start(U), best = { c: U.length, e: s, into: 0, full: false };
    for (let e = s; e <= hi; e++) {
      let into = 0;
      P[e].u.forEach((u, k) => {
        const rs = u.map(o => { let r = row, m = 0; for (const ch of o) { r = adv(r, ch, U); m++; const c = r[U.length]; if (c < best.c) best = { c, e, into: into + m, full: k === P[e].u.length - 1 && m === o.length }; } return r; });
        row = rs[0].map((_, j) => Math.min(...rs.map(r => r[j]))); into += u[0].length;
      });
      if (Math.min(...row) > best.c) break;
    }
    return best;
  }
  function locate(S) {
    const P = S.P, raw = nk(S.txt), cutr = raw.replace(/[a-z]{1,3}$/, ''), U = cutr || raw; // 変換前のローマ字は除く
    if (U.length < 2) return null;
    const hi = Math.min(P.length - 1, Math.max(S.heard, 0) + 6), end = s => Math.min(P.length - 1, s + 16);
    const pack = (s, r) => ({ s, e: r.full || r.into >= 2 ? r.e : Math.max(s, r.e - 1) });
    if (S.at && !S.x[S.at.s]) { const r = prefix(P, U, S.at.s, end(S.at.s)); if (r.c <= U.length * .34) return pack(S.at.s, r); }
    let ex = next(S); if (ex < 0) ex = front(S); if (ex < 0) return null;
    const re = prefix(P, U, ex, end(ex));
    if (re.c <= Math.floor(U.length / 4)) return pack(ex, re);
    if (U.length < (/[^ぁ-ゖー]/.test(U) ? 2 : 3)) return null; // 漢字なら2文字、かなだけなら3文字で気づく
    let best = null;
    for (let s = front(S); s <= hi; s++) if (!S.x[s]) { const r = prefix(P, U, s, end(s)); if (!best || r.c < best.r.c || (r.c === best.r.c && Math.abs(s - ex) < Math.abs(best.s - ex))) best = { s, r }; }
    return best && best.r.c <= Math.floor(U.length / 6) && re.c - best.r.c >= 2 ? pack(best.s, best.r) : null;
  }
  function look(S) {
    if (!S.buf) { S.at = null; S.lt = null; return; }
    if (S.lt !== S.txt || S.lh !== S.heard) {
      S.lt = S.txt; S.lh = S.heard; const m = locate(S);
      if (m) m.t = S.at && S.at.s === m.s ? S.at.t : S.t;
      S.at = m;
    }
    if (S.at && S.x[S.at.s]) { S.at = null; S.lt = null; } else if (S.at && S.t - S.at.t >= .25) claim(S, S.at.s, S.at.e);
  }
  const erase = (p, to) => { p.done += p.comp; p.comp = ''; p.to = to; p.bud = 0; p.st = 'back'; };
  // 相方が自分の分をまるごと譲る
  function giveUp(S, face) {
    const p = S.p, a = p.a; p.a = p.b = -1; plan(S, a, 'm');
    if (face) for (let i = a, b = ge(S, a); i < b; i++) S.y[i] = 1;
    if (p.done || p.comp) erase(p, ''); else { p.st = 'idle'; p.cool = .3; }
  }
  // あなたの入力が s〜e にある。相方は重なりを消し、あなたが打ち始めた所の手前までを受け持つ
  function claim(S, s, e) {
    const p = S.p, P = S.P;
    if (active(S)) {
      if (s === p.a) { // お見合い
        if (p.om === 'p' || p.st === 'stare') return;
        if (!p.done && !p.comp) giveUp(S);
        else if (S.o.omiai === 'm') giveUp(S, 1);
        else { if (S.o.omiai === 'r') { p.st = 'stare'; p.d = .5 + Math.random() * .5; } p.om = 'p'; return; }
      } else if (s > p.a && s < p.b) { // 途中から先を打った → その手前までにする
        p.b = s; plan(S, s, 'm'); const to = text(S, p.a, s);
        if (p.st === 'back') { if (to.length < p.to.length) p.to = to; }
        else if (p.i > s || (p.i === s && p.comp)) erase(p, to);
        else if (p.i === s) { p.st = 'hold'; p.d = .2; p.hold = 0; } else p.st = 'type';
      } else if (s > p.b) { // もっと先から打った → 相方が間を埋める
        let ok = s - p.b <= 6 && S.heard >= s - 1 && p.st !== 'back' && p.st !== 'stare'; for (let i = p.b; i < s; i++) if (S.x[i] || S.y[i]) ok = false;
        if (ok) { for (let i = p.b; i < s; i++) { S.w[i] = 'p'; S.g[i] = S.g[p.a]; } p.b = s; p.st = 'type'; }
      } else if (s < p.a && e >= p.a) { // 相方の打ち出しまで打ち進んだ → 相方は頭を消す
        if (e + 1 < p.b && p.i > e + 1 && p.st !== 'back' && p.st !== 'stare') { p.done = text(S, e + 1, p.i); for (let i = p.a; i <= e; i++) if (!S.x[i]) S.w[i] = ''; p.a = e + 1; } else { const b0 = p.a; giveUp(S); const g = S.g[b0]; for (let i = b0; i < P.length && S.g[i] === g; i++) S.g[i] = S.g[s]; }
      }
    } else {
      const f = front(S);
      if (f >= 0 && s > f && s - f <= 8 && S.heard >= s - 1) {
        let no = false, yet = false; for (let i = f; i < s; i++) if (!S.x[i]) { if (S.y[i]) no = true; if (S.w[i] !== 'p') yet = true; }
        if (!no && yet) { const g = ++S.n; for (let i = f; i < s; i++) if (!S.x[i]) { S.w[i] = 'p'; S.g[i] = g; } }
      }
    }
    // s〜e を自分の担当にする
    const bad = i => !S.x[i] && S.w[i] !== 'm'; let k = s; while (k <= e && !bad(k)) k++;
    if (k > e) return;
    if (k === s) plan(S, s, 'm');
    let hit = false; for (let i = s; i <= e; i++) if (bad(i)) { S.w[i] = 'm'; S.g[i] = S.g[s]; hit = true; }
    const n = e + 1; if (!hit || n >= P.length || S.x[n] || (active(S) && S.p.a === n)) return;
    if (P[e].z) plan(S, n, 'p');
    else { plan(S, n, 'm'); const g = S.g[n]; for (let i = n; i < P.length && S.g[i] === g; i++) S.g[i] = S.g[s]; } // まだ打ちそうなので少し先まで空ける
  }

  // ---- 時間を進める
  function tick(S, dt) {
    if (S.over) return;
    S.t += dt; look(S);
    const p = S.p, P = S.P, N = P.length;
    const nextP = () => { const a = S.x.findIndex((x, i) => !x && S.w[i] === 'p'); return a < 0 ? null : { a, b: ge(S, a) }; };
    if (p.st === 'idle') {
      p.cool -= dt; const q = nextP();
      if (q && p.cool <= 0 && S.heard >= q.a) Object.assign(p, { a: q.a, b: q.b, st: 'type', i: q.a, c: 0, done: '', comp: '', bud: 0, om: '' });
    }
    if (p.st === 'stare') { // 様子をうかがってから、続けるか譲るかを決める
      p.d -= dt; if (p.d <= 0) { if (Math.random() < .5) { p.st = 'type'; p.bud = 0; } else giveUp(S, 1); }
    }
    if (p.st === 'type') {
      p.bud += dt;
      for (;;) {
        if (p.i >= p.b) { p.st = 'hold'; p.hold = 0; p.d = .3; break; }
        if (S.heard < p.i) { p.bud = 0; break; }
        const ph = P[p.i], k = ph.r ? hira(ph.r) : ph.t, per = ph.t.length * 60 / S.o.spd / (k.length + 1) * p.j;
        if (p.bud < per) break;
        p.bud -= per; p.j = .7 + Math.random() * .6;
        if (p.c < k.length) p.comp = k.slice(0, ++p.c);
        else { p.done += ph.t; p.comp = ''; p.c = 0; p.i++; }
      }
    }
    if (p.st === 'back') {
      p.bud += dt;
      while (p.bud >= .06 && p.done.length > p.to.length) { p.done = p.done.slice(0, -1); p.bud -= .06; }
      if (p.done.length <= p.to.length) {
        if (p.a >= 0) { p.done = p.to; p.i = p.b; p.c = 0; p.st = 'hold'; p.hold = 0; p.d = .2; } else { p.st = 'idle'; p.cool = .3 + Math.random() * .3; }
      }
    }
    const idle = since => S.t - Math.max(S.lastKey, since || 0);
    if (p.st === 'hold') {
      const j = S.x.findIndex((x, i) => i < p.a && !x);
      if (j < 0) {
        p.d -= dt;
        // あなたが打ちかけていて、どこを打つのかまだ分からないときは、確定を少し待つ(長くても1秒)
        const unsure = S.buf && p.d > -1 && (S.at ? S.t - S.at.t < .25 : S.t - S.lastKey < .6 && nk(S.txt).length < 4);
        if (p.d <= 0 && !unsure) {
          S.out.push({ w: 'p', x: p.done, s: p.a, e: p.b - 1, t: S.t }); S.lastOut = S.t; S.lt = null;
          for (let i = p.a; i < p.b; i++) if (!S.x[i]) { S.x[i] = 1; S.c[i] = 'p'; }
          Object.assign(p, { st: 'idle', a: -1, b: -1, done: '', comp: '', om: '', cool: .3 + Math.random() * .5 });
        }
      } else {
        S.waited += dt; p.hold += dt;
        const left = (j > 0 && S.c[j - 1] === 'm' && !S.y[j]) || S.tried; // 途中まで確定して、残りを打っていない
        if ((left && !S.buf && idle() > 3) || (S.o.pat === 'mid' && p.hold > 6 && idle() > 4) || (S.o.pat === 'hard' && p.hold > 4)) drop(S, j, p.a);
      }
    }
    // 相方に打つものがなく、自分の分だけが残っている(最後や、話題の変わり目の前)
    const f = front(S), q = p.st === 'idle' ? nextP() : null;
    if (p.st === 'idle' && f >= 0 && S.w[f] === 'm' && !(q && S.heard >= q.a) && S.heard >= ge(S, f) - 1) {
      const w = idle(Math.max(S.lastOut, S.hAt[ge(S, f) - 1] || 0));
      if ((S.tried && !S.buf && w > 3) || (S.o.pat === 'mid' && w > 10) || (S.o.pat === 'hard' && w > 7)) drop(S, f, ge(S, f));
    }
    // 二人とも、聞こえた分を確定し終えたか
    const h = front(S), rest = S.buf && idle() <= 5;
    if (S.heard >= 0 && (h < 0 || h > S.heard) && p.st === 'idle' && !rest) { if (S.cu == null) S.cu = S.t; } else S.cu = null;
    if (h < 0 && p.st === 'idle' && !rest) { S.end += dt; if (S.end > .9) S.over = 1; } else S.end = 0;
  }
  const drop = (S, a, b) => { for (let i = a; i < b; i++) if (!S.x[i]) { S.x[i] = 2; S.w[i] = 'm'; } S.tried = 0; };
  function key(S, val) {
    const on = val ? 1 : 0;
    if (on && !S.buf) S.keyAt = S.t;
    S.buf = on; S.txt = val; S.lastKey = S.t;
  }
  function commit(S, raw) {
    const U = nk(raw), P = S.P, N = P.length, nx = next(S), f = front(S);
    const ex = S.at && !S.x[S.at.s] ? S.at.s : nx >= 0 ? nx : f >= 0 ? f : N - 1, len = (a, b) => sum(P.slice(a, b), p => p.n);
    const rec = { w: 'm', x: raw, s: -1, e: -1, c: 0, n: 0, t: S.t };
    let a = null;
    if (U) {
      a = align(P, U, ex, Math.max(0, ex - 10), Math.min(N - 1, ex + 14));
      // 相方が待ちきれずに飛ばした所を、遅れて打ったのかもしれない。そちらのほうが合えば、そこを打ったとみなす
      if (!a || a.c) for (let i = 0; i < N; i++) if (S.x[i] === 2 && (!i || S.x[i - 1] !== 2)) {
        const b = align(P, U, i, i, Math.min(N - 1, i + 14)); if (b && (!a || b.c < a.c)) a = b;
      }
      if (a && a.c / U.length > .6) {
        const b = S.x[ex] || S.w[ex] !== 'm' ? -1 : ge(S, ex);
        a = b > 0 && (++S.tried > 1 || U.length >= .5 * len(ex, b)) ? { s: ex, e: b - 1, c: cost(P, ex, b - 1, U) } : null;
      }
    }
    if (S.keyAt != null) { S.ms += Math.max(.2, S.t - S.keyAt); S.ch += raw.length; }
    if (a) {
      Object.assign(rec, { s: a.s, e: a.e, c: a.c, n: len(a.s, a.e + 1) }); S.tried = 0;
      let first = -1; for (let i = a.s; i <= a.e; i++) if (!S.x[i]) { first = i; break; }
      if (first >= 0) {
        if (S.keyAt != null) S.lat.push(Math.max(0, S.keyAt - Math.max(S.hAt[a.s] ?? S.keyAt, S.lastMine)));
        claim(S, a.s, a.e);
        for (let i = 0; i < a.s; i++) if (!S.x[i] && S.w[i] === 'm' && !(active(S) && i >= S.p.a)) { S.x[i] = 2; } // 手前を飛ばした
        const g = ++S.n; for (let i = a.s; i <= a.e; i++) if (!S.x[i]) { S.x[i] = 1; S.c[i] = 'm'; S.w[i] = 'm'; S.g[i] = g; }
        const n = a.e + 1; if (n < N && !S.x[n] && S.w[n] === 'm' && !active(S)) plan(S, n, 'p'); // 短く区切った → 続きは相方
      }
    }
    S.out.push(rec);
    S.buf = 0; S.txt = ''; S.at = null; S.lt = null; S.keyAt = null; S.lastKey = S.t; S.lastMine = S.t;
    return rec;
  }
  // いま自分が打つ所
  const turn = S => { const a = S.at && !S.x[S.at.s] ? S.at.s : next(S); return a < 0 ? null : { a, b: ge(S, a) }; };
  const pass = S => { const g = turn(S); if (g) drop(S, g.a, g.b); S.buf = 0; S.txt = ''; S.at = null; S.keyAt = null; };

  // ---- 結果
  function report(S) {
    const P = S.P, by = P.map(() => ({ m: 0, p: 0 }));
    let hi = -1, inv = 0, prev = -1;
    for (const o of S.out) if (o.s >= 0) {
      for (let i = o.s; i <= o.e; i++) by[i][o.w] = 1;
      hi = Math.max(hi, o.e);
      if (o.s < prev) { inv++; o.inv = 1; }
      prev = Math.max(prev, o.s);
    }
    const end = S.x.every(x => x) ? P.length : hi + 1;
    const runs = f => { const r = []; for (let i = 0; i < end; i++) if (f(by[i])) { const l = r[r.length - 1]; if (l && l.e === i - 1) l.e = i; else r.push({ s: i, e: i }); } return r; };
    const gaps = runs(b => !b.m && !b.p), dups = runs(b => b.m && b.p);
    let tot = 0, ok = 0;
    for (const g of gaps) for (let i = g.s; i <= g.e; i++) tot += P[i].n;
    for (const o of S.out) if (o.w === 'm') { if (o.s < 0) tot += nk(o.x).length; else { tot += o.n; ok += Math.max(0, o.n - o.c); } }
    return { end, gaps, dups, inv, acc: tot ? ok / tot : 0, waited: S.waited, lat: S.lat.length ? sum(S.lat, x => x) / S.lat.length : null,
      cpm: S.ms ? S.ch / S.ms * 60 : 0, rep: S.rep, mine: S.out.filter(o => o.w === 'm').length };
  }
  // 1文字ずつの違い。k: '='一致 '+'余分・違う '-'抜けた
  function diff(P, s, e, raw) {
    const R = [...raw], idx = [], U = [];
    R.forEach((c, i) => { for (const n of nk(c)) { U.push(n); idx.push(i); } });
    const us = U.join('');
    const E = []; for (let i = s; i <= e; i++) for (const u of P[i].u) E.push(...(u[1] && !us.includes(u[0]) && us.includes(u[1]) ? u[1] : u[0]));
    const D = Array.from({ length: E.length + 1 }, (_, i) => Array.from({ length: U.length + 1 }, (_, j) => i ? (j ? 0 : i) : j));
    for (let i = 1; i <= E.length; i++) for (let j = 1; j <= U.length; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (E[i - 1] === U[j - 1] ? 0 : 1));
    const mark = {}, miss = {}; let i = E.length, j = U.length;
    while (i || j) {
      if (i && j && D[i][j] === D[i - 1][j - 1] + (E[i - 1] === U[j - 1] ? 0 : 1)) { if (E[i - 1] !== U[j - 1]) mark[idx[j - 1]] = 1; i--; j--; }
      else if (j && D[i][j] === D[i][j - 1] + 1) { mark[idx[j - 1]] = 1; j--; }
      else { const at = j ? idx[j - 1] + 1 : 0; miss[at] = E[i - 1] + (miss[at] || ''); i--; }
    }
    const out = []; const add = (k, x) => { const l = out[out.length - 1]; if (l && l.k === k) l.x += x; else out.push({ k, x }); };
    for (let q = 0; q <= R.length; q++) { if (miss[q]) add('-', miss[q]); if (q < R.length) add(mark[q] ? '+' : '=', R[q]); }
    return out;
  }
  const text = (S, a, b) => S.P.slice(a, b).map(p => p.t).join('');
  return { nk, parse, auto, clauses, gen, create, groups, front, turn, hear, gate, speak, said, tick, key, commit, pass, report, diff, text };
})();
if (typeof module !== 'undefined') module.exports = RK;
