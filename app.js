{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const last = {}; const put = (id, h) => { if (last[id] !== h) { last[id] = h; $(id).innerHTML = h; return true; } };
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('renkei.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('renkei.' + k, JSON.stringify(v)); } catch { } } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 設定
const DEF = { sid: 'kaikai', step: 1, spd: 90, len: 'mid', pat: 'inf', first: 'p', rate: .8, flow: 'wait', voice: 'auto', omiai: 'm', scope: 'once', gap: 'catch', sort: 'scene' };
let set = { ...DEF, ...ls.get('set', {}) };
const OPT = {
  spd: ['速さ(1分あたり)', [[60, '60字'], [90, '90字'], [120, '120字'], [160, '160字']]],
  len: ['区切りの長さ', [['short', '短め'], ['mid', 'ふつう'], ['mix', 'まちまち']]],
  pat: ['あなたが遅れたとき', [['inf', 'ずっと待つ'], ['mid', '止まると進む'], ['hard', '4秒で進む']]],
  omiai: ['お見合いになったとき', [['p', '相方が打つ'], ['m', 'あなたが打つ'], ['r', 'ランダム']]],
  first: ['打つ順', [['m', 'あなたが先打ち'], ['p', 'あなたが後打ち']]],
  scope: ['先打ちが効く範囲', [['once', '最初だけ'], ['each', '話が途切れるたび']]],
  gap: ['話題の変わり目の間', [['catch', '追いつくのを待つ'], ['go', '待たずに進む']]],
  step: ['', [[1, 'ステップ1 分担を見る', '原稿と、分担の目安が見えます。つなぐ感覚をつかむ段階。'], [2, 'ステップ2 原稿だけ見る', '持ち場は、相方のモニターを見て自分で決めます。'], [3, 'ステップ3 音声だけ', '本番と同じ。耳と相方のモニターだけが頼りです。']]],
  rate: ['読み上げの速さ', [[.6, 'とてもゆっくり'], [.8, 'ゆっくり'], [1, 'ふつう'], [1.2, '速い']]],
  flow: ['読み上げの進み方', [['wait', '入力を待って進む'], ['go', '止まらず進む']]],
};
const seg = k => `<fieldset><legend>${OPT[k][0]}</legend><div class="seg${k === 'step' ? ' steps' : ''}">${OPT[k][1].map(([v, t, d]) => `<label><input type="radio" id="o-${k}-${v}" name="${k}" value="${v}"${set[k] === v ? ' checked' : ''}><span>${t}</span>${d ? `<small>${d}</small>` : ''}</label>`).join('')}</div></fieldset>`;
function drawSet() {
  $('setp').innerHTML = ['spd', 'len', 'pat', 'omiai'].map(seg).join('');
  $('setstep').innerHTML = seg('step');
  $('setm').innerHTML = ['first', 'scope', 'gap', 'rate', 'flow'].map(seg).join('') + '<div><label class="lab" for="voice">読み上げの声</label><div class="voice"><select id="voice"></select><button class="btn" id="try">試す</button></div></div>';
  drawVoices();
}
document.addEventListener('change', e => {
  const k = e.target.name;
  if (OPT[k]) { set[k] = OPT[k][1].find(o => String(o[0]) === e.target.value)[0]; ls.set('set', set); if (k === 'len' || k === 'first' || k === 'step') drawSample(); }
  if (e.target.id === 'voice') { set.voice = e.target.value; ls.set('set', set); }
});

// ---------- 課題
let mineT = ls.get('texts', []), runs = ls.get('runs', []);
const all = () => [...TEXTS, ...mineT.map(x => ({ ...x, kind: '自分の原稿', cat: '自分の原稿', own: 1 }))];
const cur = () => all().find(x => x.id === set.sid) || TEXTS[0];
const phrases = x => x.own ? RK.auto(x.body) : RK.parse(x.body);
// 場面で絞り込む。選ぶまでは、いま選んでいる課題の場面を開いておく
const CATS = ['すべて', '放送', '式典・講演', '授業・講義', '会議・窓口', '実況・対談', '自分の原稿'], LV = ['初級', '中級', '上級'];
const SORT = [['scene', '場面ごと'], ['easy', 'やさしい順'], ['hard', 'むずかしい順']];
let cat = null;
function drawTexts() {
  const A = all(), on = cat || cur().cat, own = on === '自分の原稿';
  $('cats').innerHTML = CATS.map(c => `<button data-c="${c}" aria-pressed="${c === on}">${c}<small>${c === 'すべて' ? A.length : A.filter(x => x.cat === c).length}</small></button>`).join('');
  // 並べ方:場面ごとは「すべて」のときだけ。自分の原稿には難易度がない
  const every = on === 'すべて', by = !every && set.sort !== 'hard' ? 'easy' : set.sort, lv = x => LV.indexOf(x.lv) * (by === 'hard' ? -1 : 1);
  $('sort').hidden = own;
  $('sort').innerHTML = '<span>並べ方</span>' + SORT.filter(o => every || o[0] !== 'scene').map(([k, t]) => `<button data-s="${k}" aria-pressed="${k === by}">${t}</button>`).join('');
  const place = (a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat);
  const L = A.filter(x => every || x.cat === on).sort((a, b) => by === 'scene' ? place(a, b) || lv(a) - lv(b) : !!a.own - !!b.own || lv(a) - lv(b) || place(a, b));
  const chip = x => `<button data-id="${esc(x.id)}" aria-pressed="${x.id === cur().id}">${esc(x.title)}<small>${esc(x.kind)}${x.lv ? ' ' + x.lv : ''}</small></button>`;
  const add = own || every ? '<button class="add" id="add">自分の原稿を<small>貼りつけて使う</small></button>' : '';
  $('texts').innerHTML = every && by !== 'scene'
    ? (by === 'hard' ? [...LV].reverse() : LV).map(v => { const G = L.filter(x => x.lv === v); return `<h2>${v}<small>${G.length}本</small></h2>` + G.map(chip).join(''); }).join('') + '<h2>自分の原稿</h2>' + L.filter(x => x.own).map(chip).join('') + add
    : L.map(chip).join('') + add;
  drawSample();
}
$('cats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  cat = b.dataset.c; drawTexts(); $('cats').querySelector('[aria-pressed=true]').focus();
};
$('sort').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  set.sort = b.dataset.s; ls.set('set', set); drawTexts(); $('sort').querySelector('[aria-pressed=true]').focus();
};
// ステップ2・3の練習中は、まだ打っていない先の分担を見せない
const ribbon = (S, open) => {
  const w = a => a.reduce((n, p) => n + p.n, 0), hide = !open && S.o && S.o.step > 1 && !S.over, segs = S.segs || RK.groups(S), vis = hide ? segs.filter(g => g.x || g.a === S.p.a) : segs;
  return vis.map(g => `<i class="${g.w}${g.x || open ? ' x' : ''}${g.x === 2 ? ' skip' : ''}" style="flex:${w(S.P.slice(g.a, g.b))}"></i>`).join('') + (hide ? `<i class="un" style="flex:${w(S.P) - vis.reduce((n, g) => n + w(S.P.slice(g.a, g.b)), 0)}"></i>` : '');
};
function drawSample() {
  const x = cur(), P = phrases(x), S = { P, segs: RK.gen(P, 0, set.first, set.len) };
  const n = P.reduce((a, p) => a + p.n, 0);
  $('sample').innerHTML = S.segs.slice(0, 5).map(g => `<span class="${g.w}">${esc(RK.text(S, g.a, g.b))}</span>`).join(' ') + (S.segs.length > 5 ? ' …' : '');
  $('snote').innerHTML = `「${esc(x.title)}」${n}字。青は相方、橙はあなたの分担の目安で、実際の区切りは打ち方で変わります。${x.own ? ' <button class="link" id="eown">この原稿を直す</button>' : '都道府県名は漢字、市や町などの地名はひらがな、人名などはカタカナで打ちます。人名や数字は架空のものです。'}`;
  $('rib0').innerHTML = ribbon(S, 1);
}
$('texts').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'add') return openEdit(null);
  set.sid = b.dataset.id; ls.set('set', set);
  for (const q of $('texts').querySelectorAll('[data-id]')) q.setAttribute('aria-pressed', q === b);
  drawSample();
};
$('snote').onclick = e => { if (e.target.id === 'eown') openEdit(cur()); };
let ed = null;
function openEdit(x, d) {
  ed = x; $('eh').textContent = x ? '原稿を直す' : '自分の原稿';
  $('etitle').value = d ? d.t : x ? x.title : ''; $('ebody').value = d ? d.b : x ? x.body : '';
  $('edel').hidden = !x; $('edel').textContent = '削除'; $('eerr').textContent = ''; $('edit').showModal();
}
$('ecancel').onclick = () => $('edit').close();
$('esave').onclick = () => {
  const body = $('ebody').value.trim(), P = RK.auto(body);
  if (P.reduce((n, p) => n + p.n, 0) < 20) { $('eerr').textContent = '20字以上の本文を入れてください。'; return; }
  const x = { id: ed ? ed.id : 'text-' + Date.now(), title: $('etitle').value.trim() || body.slice(0, 12), body, at: Date.now() };
  mineT = [...mineT.filter(q => q.id !== x.id), x].sort((a, b) => a.id < b.id ? -1 : 1);
  save('text', x); set.sid = x.id; cat = null; ls.set('set', set); $('edit').close(); drawTexts();
};
$('edel').onclick = () => {
  if ($('edel').textContent === '削除') { $('edel').textContent = 'もう一度押すと削除'; return; }
  mineT = mineT.filter(q => q.id !== ed.id); erase(ed.id); if (set.sid === ed.id) set.sid = DEF.sid; cat = '自分の原稿'; ls.set('set', set); $('edit').close(); drawTexts();
};

// ---------- 保存(この端末+使えるときは本人だけのデータ領域)
let col = null; const pend = new Set(ls.get('pend', []));
const keep = () => { ls.set('texts', mineT); ls.set('runs', runs.slice(-200)); ls.set('pend', [...pend]); };
async function push(kind, x) { try { await col.doc(x.id).set({ ...x, kind }); pend.delete(x.id); } catch { pend.add(x.id); } keep(); }
function save(kind, x) { pend.add(x.id); keep(); if (col) push(kind, x); }
function erase(id) { pend.delete(id); keep(); if (col) col.doc(id).delete().catch(() => { }); }
async function link() {
  try {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const c = db.collection('data/users/' + id);
    c.onSnapshot(s => {
      if (s.metadata.fromCache || s.metadata.hasPendingWrites) return;
      const d = s.docs.map(x => ({ ...x.data(), id: x.id }));
      const join = (kind, loc) => [...d.filter(x => x.kind === kind && !pend.has(x.id)), ...loc.filter(x => pend.has(x.id))].sort((a, b) => a.id < b.id ? -1 : 1);
      mineT = join('text', mineT); runs = join('run', runs); keep();
      if (!col) { col = c; (async () => { for (const x of [...mineT]) if (pend.has(x.id)) await push('text', x); for (const x of [...runs]) if (pend.has(x.id)) await push('run', x); })(); }
      if (view === 'home') drawTexts(); drawHist();
    }, () => { col = null; });
  } catch { }
}

// ---------- 声
let voices = [], tts = null, msm = 135; // msm: 1拍あたりの実測ミリ秒(速さ1のとき)
const synth = window.speechSynthesis;
function drawVoices() {
  voices = synth ? synth.getVoices().filter(v => /^ja/i.test(v.lang)) : [];
  const s = $('voice'); if (!s) return;
  s.innerHTML = `<option value="auto">おまかせ</option>` + voices.map(v => `<option value="b:${esc(v.voiceURI)}">${esc(v.name)}</option>`).join('') + (tts ? '<option value="claude">Claudeの声</option>' : '') + '<option value="none">音声なし(文字で流す)</option>';
  s.value = set.voice; if (s.selectedIndex < 0) s.value = 'auto';
}
if (synth) synth.addEventListener?.('voiceschanged', drawVoices);
const engine = () => set.voice === 'none' ? 's' : set.voice === 'claude' && tts ? 'c' : voices.length ? 'b' : tts ? 'c' : 's';
let talk = null, eng = 's';
// 1つの句を読む。true=読み終えた false=止めた 'err'=音が出せない
function say(text, mora, prog = () => { }) {
  return new Promise(res => {
    const est = mora * msm / set.rate, born = performance.now(); let t0 = 0, fin = 0;
    const end = v => { if (fin) return; fin = 1; clearInterval(iv); talk = null; if (v === true && eng !== 's' && t0) { const r = (performance.now() - t0) * set.rate / mora; if (r > 50 && r < 400) msm = msm * .7 + r * .3; } res(v); };
    const go = () => { if (!t0) t0 = performance.now(); };
    const iv = setInterval(() => {
      const n = performance.now();
      if (!t0) { if (n - born > (eng === 'c' ? 12000 : 4000)) { stop(); end('err'); } return; }
      prog(Math.min(1, (n - t0) / est));
      if (eng === 's' ? n - t0 >= est : n - t0 > est * 3 + 6000) end(true);
    }, 50);
    let off = null;
    const stop = () => { try { if (eng === 'b') synth.cancel(); if (eng === 'c') tts.stop(); } catch { } };
    talk = { cancel() { end(false); stop(); } };
    if (eng === 'b') {
      const u = talk.u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = set.rate;
      const v = voices.find(v => 'b:' + v.voiceURI === set.voice) || voices.find(v => v.default) || voices[0]; if (v) u.voice = v;
      u.onstart = go; u.onend = () => end(t0 ? true : 'err'); u.onerror = () => end('err'); synth.speak(u);
    } else if (eng === 'c') {
      try { off = tts.onState(s => { if (s.state === 'speaking' && !fin) go(); }); } catch { }
      const done = v => { try { off?.(); } catch { } end(v); };
      tts.speak(text, { language: 'ja', rate: Math.max(.7, Math.min(1.5, set.rate)) }).then(() => done(true), () => done('err'));
    } else go();
  });
}
async function speakOrFall(text, mora, prog) {
  const r = await say(text, mora, prog); if (r !== 'err') return r;
  eng = eng === 'b' && tts ? 'c' : 's';
  if (eng === 's') note('音声を再生できないため、読み上げを文字で流しています。');
  return speakOrFall(text, mora, prog);
}
document.addEventListener('click', async e => {
  if (e.target.id !== 'try') return;
  eng = engine(); $('gonote').textContent = eng === 's' ? '日本語の音声が見つかりません。読み上げは文字で流します。' : '再生しています…';
  talk?.cancel();
  if (eng !== 's') { const r = await say('この速さで読み上げます。', 12); $('gonote').textContent = r === 'err' ? 'この声は再生できませんでした。別の声を選んでください。' : ''; }
});

// ---------- 練習
let S = null, RUN = 0, paused = false, view = 'home', rep = null, clock = null, tm = 0;
function show(v) {
  view = v; for (const x of ['home', 'run', 'result']) $(x).hidden = x !== v;
  $('more').hidden = $('top').hidden = v === 'run'; document.body.classList.toggle('run', v === 'run');
  if (v !== 'run') scrollTo(0, 0);
}
const note = t => { $('warn').textContent = t; $('warn').hidden = !t; };
function begin(re) {
  const x = cur(); RUN++; talk?.cancel(); eng = engine(); rep = null; paused = false;
  if (re) { S = re; } else { const P = phrases(x); S = RK.create({ id: x.id, title: x.title, P, o: { step: set.step, spd: set.spd, len: set.len, pat: set.pat, first: set.first, flow: set.flow, omiai: set.omiai, scope: set.scope, gap: set.gap } }); $('typed').value = ''; }
  for (const k in last) delete last[k];
  show('run'); note(eng === 's' && set.voice !== 'none' ? '日本語の音声が見つからないため、読み上げを文字で流しています。' : '');
  const st = S.o.step; $('spane').hidden = st === 3; $('stage').classList.toggle('solo', st === 3); $('ear').hidden = st !== 3;
  $('slab').textContent = st === 1 ? '原稿と分担の目安(橙があなた)' : '原稿'; $('tick').textContent = '';
  $('typed').focus(); tm = performance.now(); clearInterval(clock); clock = setInterval(loop, 50); draw();
  speech(RUN);
}
function loop() {
  const n = performance.now(), dt = Math.min(.25, (n - tm) / 1000); tm = n;
  if (paused || !S) return;
  RK.tick(S, dt); draw(); if (S.over) finish();
}
async function speech(run) {
  await sleep(500);
  while (run === RUN) {
    if (paused) { await sleep(80); continue; }
    if (rep) { const r = rep; rep = null; ear(r.t); await speakOrFall(r.t, r.m); ear(''); continue; }
    if (S.ci >= S.C.length || !RK.gate(S)) { await sleep(60); continue; }
    let lit = 0; const c = S.C[S.ci], ps = S.P.slice(c.a, c.b), m = ps.reduce((n, p) => n + p.m, 0); ear(RK.text(S, c.a, c.b));
    const r = await speakOrFall(RK.text(S, c.a, c.b), m, f => { if (run === RUN && !lit) { lit = 1; RK.speak(S); } let q = 0, i = c.a; for (const p of ps) { q += p.m; if (q / m > f || i === c.b - 1) break; i++; } if (run === RUN && i > c.a) RK.hear(S, i - 1); });
    if (run !== RUN) return; ear('');
    if (r === true) { RK.said(S); await sleep(ps[ps.length - 1].z ? 380 : 130); }
  }
}
function ear(t) { $('ear').classList.toggle('on', !!t); $('tick').textContent = t ? (eng === 's' && S.o.step === 3 ? t : '読み上げ中') : S && S.ci >= S.C.length ? '読み上げは終わりました' : '次の読み上げを待っています'; }
const nl = (S, i) => S.P[i] && S.P[i].z ? S.P[i].br ? '<br><i class="br"></i>' : '<br>' : '';
function draw() {
  const P = S.P, g = RK.turn(S), p = S.p, st = S.o.step;
  if (st < 3) {
    const c = S.C[S.ci], say = i => c && talk && i >= c.a && i < c.b;
    const h = st === 1 ? RK.groups(S).map(q => { let t = ''; for (let j = q.a; j < q.b; j++) t += say(j) ? `<span class="say">${esc(P[j].t)}</span>` : esc(P[j].t); return `<span class="g ${q.w}${q.x ? ' x' : ''}${g && q.a === g.a ? ' cur' : ''}">${t}</span>${nl(S, q.b - 1)}`; }).join('')
      : P.map((q, i) => `<span class="${i <= S.heard ? 'h' : 'f'}${say(i) ? ' say' : ''}">${esc(q.t)}</span>${nl(S, i)}`).join('');
    if (put('script', h)) { const b = $('script'), el = b.querySelector(st === 1 ? '.cur' : '.say') || [...b.querySelectorAll('.h')].pop(); if (el) b.scrollTop = el.offsetTop - b.clientHeight / 2 + 14; }
  }
  if (put('out', S.out.map(o => `<span class="${o.w}">${esc(o.x)}</span>${o.s >= 0 ? nl(S, o.e) : ''}`).join(''))) $('outs').scrollTop = 1e6;
  put('rib', ribbon(S));
  put('ptext', esc(p.done) + (p.comp ? `<u>${esc(p.comp)}</u>` : '')); $('ptext').classList.toggle('hold', p.st === 'hold');
  const wait = p.st === 'hold' && S.x.some((x, i) => i < p.a && !x);
  put('pst', p.st === 'type' || p.st === 'back' || p.st === 'stare' ? '入力中' : wait ? '打ち終わり。あなたの確定を待っています' : p.st === 'hold' ? '確定します' : S.over ? '' : '聞いています');
  const sig = $('sig'), before = g && S.x.some((x, i) => i < g.a && !x);
  sig.className = st < 3 && g ? (before ? 'ng' : 'ok') : '';
  put('sig', st === 3 ? '' : !g ? '残りは相方が打ちます' : before ? '先に打って、確定は相方のあと' : '確定できます');
}
const inp = $('typed'); let comp = false;
inp.addEventListener('compositionstart', () => comp = true); inp.addEventListener('compositionend', () => setTimeout(() => comp = false, 0));
inp.addEventListener('input', e => {
  if (!S) return;
  if (!comp && !e.isComposing && inp.value.includes('\n')) { // 改行は入れない。改行キーなら確定とみなす(スマートフォンの一部)
    inp.value = inp.value.replace(/\n/g, ''); RK.key(S, inp.value); if (/Break|Paragraph/.test(e.inputType || '')) commit(); return;
  }
  RK.key(S, inp.value);
});
const busy = e => e.isComposing || comp || e.keyCode === 229;
function commit() { const v = inp.value.trim(); if (!v || !S || paused || S.over) return; inp.value = ''; RK.commit(S, v); draw(); }
const again = () => { const g = RK.turn(S); if (!g || S.heard < 0) return; const b = Math.min(g.b, S.heard + 1), a = Math.min(g.a, b - 1), q = S.P.slice(Math.max(0, a), b); rep = { t: q.map(p => p.t).join(''), m: q.reduce((n, p) => n + p.m, 0) }; S.rep++; talk?.cancel(); };
const skip = () => { inp.value = ''; RK.pass(S); draw(); };
function pause(on) { if (view !== 'run' || paused === on) return; paused = on; if (on) { talk?.cancel(); if (!$('pause').open) $('pause').showModal(); } else { $('pause').close(); tm = performance.now(); inp.focus(); } }
document.addEventListener('keydown', e => {
  if (view !== 'run' || paused || busy(e)) return;
  if (e.key === 'Enter' && e.target === inp) { e.preventDefault(); if (!e.repeat) commit(); }
  else if (e.key === 'F2') { e.preventDefault(); again(); }
  else if (e.key === 'F4' && !e.altKey) { e.preventDefault(); skip(); }
  else if (e.key === 'Escape') { e.preventDefault(); pause(true); }
});
$('send').onclick = () => { commit(); inp.focus(); }; $('again').onclick = () => { again(); inp.focus(); }; $('skip').onclick = () => { skip(); inp.focus(); };
$('hold').onclick = () => pause(true); $('resume').onclick = () => pause(false); $('pause').addEventListener('close', () => pause(false));
$('quit').onclick = () => finish(true); $('go').onclick = $('go0').onclick = () => begin(); $('retry').onclick = () => begin();
$('back').onclick = () => { drawSet(); drawTexts(); show('home'); };

// ---------- 結果
function finish(cut) {
  RUN++; talk?.cancel(); clearInterval(clock);
  if (!S.out.some(o => o.w === 'm')) { drawSet(); drawTexts(); show('home'); return; }
  const r = RK.report(S);
  if (!S.saved) {
    S.saved = 1; const x = { id: 'run-' + Date.now(), at: Date.now(), title: S.title, step: S.o.step, spd: S.o.spd, acc: Math.round(r.acc * 1000) / 10, gap: r.gaps.length, dup: r.dups.length, inv: r.inv, cut: cut === true };
    runs = [...runs, x]; save('run', x);
  }
  drawResult(); drawHist(); show('result');
}
let nx = null;
function drawResult() {
  const r = RK.report(S), P = S.P, o = S.o;
  const bad = [r.gaps.length && `抜け${r.gaps.length}か所`, r.dups.length && `かぶり${r.dups.length}か所`, r.inv && `順番の逆転${r.inv}回`].filter(Boolean);
  $('rh').textContent = (S.over ? '' : '途中まで。') + (bad.length ? bad.join('、') + 'がありました' : r.acc >= .95 ? '抜けもかぶりもなく、つながりました' : 'つなぎはできています。あとは打ち間違いです');
  // 画面に出た順に、抜けは本来の位置へ差しこむ
  const dup = i => r.dups.some(d => i >= d.s && i <= d.e), left = [...r.gaps]; let h = '', far = -1;
  for (const q of S.out) {
    while (left.length && q.s >= 0 && left[0].s < q.s) { const g = left.shift(); h += `<span class="gap">抜け:${esc(RK.text(S, g.s, g.e + 1))}</span>${nl(S, g.e)}`; }
    const d = q.s >= 0 && q.w === 'm' && dup(q.s) | dup(q.e);
    h += `<span class="${q.w}${q.inv ? ' inv' : ''}">${d ? `<span class="dup">${esc(q.x)}</span>` : esc(q.x)}</span>${q.s >= 0 ? nl(S, q.e) : ''}`; far = Math.max(far, q.e);
  }
  h += left.map(g => `<span class="gap">抜け:${esc(RK.text(S, g.s, g.e + 1))}</span>`).join('');
  $('seen').innerHTML = h; $('rib2').innerHTML = ribbon(S, !S.over ? 0 : 1);
  $('nums').innerHTML = [[Math.round(r.acc * 100), '%', '原文との一致率'], [r.gaps.length, 'か所', '抜け'], [r.dups.length, 'か所', 'かぶり'], [r.inv, '回', '順番の逆転'], [r.waited.toFixed(1), '秒', '相方を待たせた時間'], [r.lat == null ? '–' : r.lat.toFixed(1), '秒', '聞いてから打ち始めるまで'], [Math.round(r.cpm), '字/分', '打っている間の速さ']].map(([n, u, t]) => `<div><b>${n}<small>${u}</small></b><span>${t}</span></div>`).join('');
  // 助言は一番大きな課題をひとつだけ
  const n = Math.max(1, r.mine); nx = null; let a;
  if (r.inv >= Math.max(1, n * .15)) a = '相方より先に確定した所があります。打つのは先でかまいません。打ち終えたら手を止め、相方の行が字幕に出てからEnterを押してください。';
  else if (r.dups.length >= Math.max(1, n * .15)) a = '相方と同じ所を打っています。相方のモニターに自分と同じ文字が出たら、続けるか譲るかを早めに決めてください。相方が確定した行をもう一度打たないことも大切です。';
  else if (r.gaps.length) { a = '打ち残した所があります。相方の行の最後の言葉を確かめ、そのすぐ次から打ってください。聞き取れなかったときはF2で聞き直せます。'; if (o.spd > 60 && r.gaps.length > 2) nx = ['相方を遅くして練習', { spd: [160, 120, 90, 60].find(v => v < o.spd) }]; }
  else if (r.acc < .9) { a = '分担はできています。違っていた字を下の一覧で確かめ、同じ課題をもう一度やってみてください。'; }
  else if (r.waited > n * 2) { a = '相方を待たせる時間が長めです。相方が打っている間に、次の自分の持ち場を打ち始めてください。'; }
  else if (o.step < 3) { a = o.step === 1 ? 'つなぎは安定しています。次は分担の表示を消し、相方のモニターだけで持ち場を見つけてください。' : 'モニターを見てつなげています。次は原稿も消して、耳だけで続きを打ってください。'; nx = ['ステップ' + (o.step + 1) + 'へ進む', { step: o.step + 1 }]; }
  else if (o.flow === 'wait') { a = '音声だけでもつながっています。次は、読み上げが止まらない設定で、覚えておいて打つ練習をしてください。'; nx = ['止まらない読み上げで', { flow: 'go' }]; }
  else if (o.spd < 160) { a = '十分につながっています。相方を速くして、テンポを上げてください。'; nx = ['相方を速くする', { spd: [90, 120, 160].find(v => v > o.spd) }]; }
  else a = 'この設定では安定しています。「区切りの長さ」をまちまちにするか、自分の原稿で練習してみてください。';
  $('adv').textContent = a; $('next').hidden = !nx; if (nx) $('next').textContent = nx[0];
  const segs = RK.groups(S); $('lines').innerHTML = segs.filter(g => g.a < r.end).map(g => {
    const src = esc(RK.text(S, g.a, g.b));
    if (g.w === 'p') return `<div class="p"><span class="who">相方</span><span>${src}</span><span></span></div>`;
    const q = S.out.filter(x => x.w === 'm' && x.s >= g.a && x.s < g.b);
    return `<div class="m"><span class="who">あなた</span><span>${src}</span><span>${q.length ? q.map(x => RK.diff(P, x.s, x.e, x.x).map(d => d.k === '=' ? esc(d.x) : d.k === '+' ? `<u>${esc(d.x)}</u>` : `<s>${esc(d.x)}</s>`).join('')).join(' ') : '<em>入力なし</em>'}</span></div>`;
  }).join('') + S.out.filter(x => x.w === 'm' && (x.s < 0 || !segs.some(g => g.w === 'm' && x.s >= g.a && x.s < g.b))).map(x => `<div class="m"><span class="who">あなた</span><span><em>${x.s < 0 ? '原文に合う所なし' : '相方の持ち場'}</em></span><span>${esc(x.x)}</span></div>`).join('');
}
$('next').onclick = () => { Object.assign(set, nx[1]); ls.set('set', set); begin(); };

// ---------- 記録
function drawHist() {
  if (!runs.length) { $('hist').innerHTML = '<p style="margin-top:12px;max-width:34em">練習を終えると、一致率、抜け、かぶり、順番の逆転がここに残ります。まずは「開会のあいさつ」をステップ1で。</p>'; return; }
  const r = [...runs].reverse(), f = r.filter(x => !x.cut).slice(0, 5), z = n => String(n).padStart(2, '0');
  const day = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${z(d.getMinutes())}`; };
  $('hist').innerHTML = `<p style="margin-top:8px">${runs.length}回練習しました。${f.length ? `最近${f.length}回の一致率は平均${Math.round(f.reduce((n, x) => n + x.acc, 0) / f.length)}%。` : ''}</p>
  <table class="stack"><thead><tr><th>日時</th><th>課題</th><th class="n">一致率</th><th class="n">抜け</th><th class="n">かぶり</th><th class="n">逆転</th></tr></thead><tbody>${r.slice(0, 12).map(x => `<tr><td data-l="日時">${day(x.at)}</td><td data-l="課題"><span>${esc(x.title)} ステップ${esc(x.step)}${x.cut ? '(途中まで)' : ''}</span></td><td class="n" data-l="一致率">${esc(x.acc)}%</td><td class="n" data-l="抜け">${esc(x.gap)}</td><td class="n" data-l="かぶり">${esc(x.dup)}</td><td class="n" data-l="逆転">${esc(x.inv)}</td></tr>`).join('')}</tbody></table>`;
}
$('top').onclick = e => { if (e.target.matches('a[href="#home"]') && view === 'result') $('back').click(); };

// ---------- 起動(ページが更新されても、途中の練習と下書きを戻す)
function boot(d) {
  drawSet(); drawTexts(); drawHist();
  if (d && d.S && d.S.v === 2) { S = d.S; if (d.view === 'result') { drawResult(); show('result'); } else if (d.view === 'run') { begin(S); inp.value = d.buf || ''; pause(true); } }
  if (d && d.ed) openEdit(mineT.find(x => x.id === d.ed.id) || null, d.ed);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ view, S: view === 'home' ? null : S, buf: inp.value, ed: $('edit').open ? { id: ed?.id, t: $('etitle').value, b: $('ebody').value } : null }));
hot?.ready ? hot.ready(boot) : boot(hot?.data ?? {});
link();
if (window.claude?.use) claude.use('tts').then(t => { if (t) { tts = t; if (view === 'home') drawVoices(); } }, () => { });
}
