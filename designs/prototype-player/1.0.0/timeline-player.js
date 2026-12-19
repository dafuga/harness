/* Timeline player: plays a branching, timed conversation and tells the host page which screen to show.
   No framework, no network. See README.md, FORMAT.md and SPEC.md. Global: TimelinePlayer. */
(() => {
'use strict';
const SPEEDS = [0.5, 0.75, 1, 1.5, 2, 3, 4];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const clock = s => { s = Math.max(0, Math.floor(s + 0.001)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
const guess = s => s.who ? Math.max(1.4, words(s.text).length / 2.7 + 0.5) : s.action ? 1.4 : 1.8;
const ICON = {
  play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', replay: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
  start: 'M6 5v14M19 5L9 12l10 7z', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', fork: 'M6 4v16M6 12c7 0 5-6 12-6M15 3l3 3-3 3', tap: 'M9 11V5a2 2 0 0 1 4 0v6l5 1.500a2 2 0 0 1 1 2.500l-2 6H10l-4-6 2-1z'};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

/* ---------- data: check, lay out one path on a clock, list every path ---------- */

// Follows `next` links from a segment; returns the segments in order plus how the run finishes.
function run(conv, id) {
  const segs = [], seen = new Set();
  for (;;) {
    const s = conv.segments[id];
    if (!s) throw new Error(`Unknown segment "${id}" in "${conv.id}"`);
    if (seen.has(id)) throw new Error(`Segments loop at "${id}" in "${conv.id}"`);
    seen.add(id); segs.push(s);
    if (!s.next) return {segs, choice: s.choice || null, end: s.choice ? null : s.end || {label: 'End'}};
    id = s.next;
  }
}

function validate(conv) {
  const out = [], used = new Set();
  if (!conv || !conv.segments) return ['No segments'];
  const first = conv.start || Object.keys(conv.segments)[0];
  const walk = (id, trail) => {
    if (trail.includes(id)) return void out.push(`Loop: ${[...trail, id].join(' > ')}`);
    const s = conv.segments[id];
    if (!s) return void out.push(`"${trail.at(-1) || 'start'}" points to missing segment "${id}"`);
    used.add(id);
    if (!(s.steps || []).length) out.push(`Segment "${id}" has no steps`);
    for (const x of s.steps || []) {
      if (x.who && !(conv.speakers || {})[x.who]) out.push(`Segment "${id}": unknown speaker "${x.who}"`);
      if (!x.text) out.push(`Segment "${id}": a step has no text`);
    }
    if (s.next) walk(s.next, [...trail, id]);
    const ids = (s.choice?.options || []).map(o => o.id);
    if (new Set(ids).size !== ids.length) out.push(`Segment "${id}": two options share an id`);
    for (const o of s.choice?.options || []) o.id && o.label ? walk(o.to, [...trail, id]) : out.push(`Segment "${id}": an option needs id, label and to`);
  };
  walk(first, []);
  if (!conv.segments[first]?.steps?.[0]?.state) out.push('The first step has no state');
  for (const id of Object.keys(conv.segments)) if (!used.has(id)) out.push(`Segment "${id}" is never reached`);
  return [...new Set(out)];
}

// Lays the chosen path on one clock. Video time runs with it, except during `hold` steps.
function layout(conv, picks) {
  const items = [], marks = [];
  let id = conv.start || Object.keys(conv.segments)[0], t = 0, v = 0, depth = 0, state = null, since = 0, overlays = [], data = {};
  for (;;) {
    const r = run(conv, id), steps = r.segs.flatMap(s => s.steps || []);
    steps.forEach((s, i) => {
      const v0 = s.at ?? v, nx = steps[i + 1];
      const dur = s.dur ?? (!s.hold && s.at != null && nx?.at > v0 ? nx.at - v0 : guess(s));
      if (s.state && s.state !== state) { state = s.state; since = t; }
      overlays = s.overlays ? s.overlays.map(o => typeof o === 'string' ? {id: o} : o)
        : overlays.filter(o => o.to == null).map(o => ({...o, from: undefined}));
      if (s.set) data = {...data, ...s.set};
      v = s.hold ? v0 : v0 + dur;
      items.push({step: s, i: items.length, t0: t, dur, v0, hold: !!s.hold, depth, state, since, overlays, data});
      t += dur;
    });
    if (!r.choice) return {items, marks, total: t, end: r.end, choice: null};
    const o = r.choice.options.find(x => x.id === picks[depth]);
    marks.push({t, depth, choice: r.choice, picked: o || null, after: items.length - 1});
    if (!o) return {items, marks, total: t, end: null, choice: r.choice};
    depth++; id = o.to;
  }
}

function tree(conv) {
  const walk = (id, path, label) => {
    const r = run(conv, id);
    return {path, key: path.join('/'), label, end: r.end, kids: (r.choice?.options || []).map(o => walk(o.to, [...path, o.id], o.label))};
  };
  return walk(conv.start || Object.keys(conv.segments)[0], [], conv.startLabel || 'Start');
}
const leaves = n => n.kids.length ? n.kids.flatMap(leaves) : [n];

/* ---------- the player ---------- */

function mount(el, input, opts = {}) {
  const list = Array.isArray(input) ? input : [input];
  for (const c of list) { const bad = validate(c); if (bad.length) console.warn(`TimelinePlayer: "${c.id}"`, bad); }
  let conv, L, T, picks = [], t = 0, high = 0, playing = false, speed = 1, raf = 0, last = 0, follow = 0, dead = false;
  let shown = -1, lastOv = '', tab = opts.tab || 'transcript';
  const heard = {}; // conversation id -> Set of path keys started; endings are stored with a trailing "."
  const L_ = {transcript: 'Transcript', paths: 'Paths', ...opts.labels};

  el.classList.add('tlp');
  el.innerHTML = `
  ${list.length > 1 ? `<div class="tlp-pick" role="group" aria-label="Sample conversation">${list.map(c => `<button type="button" data-tl="load" data-v="${esc(c.id)}"><b>${esc(c.title)}</b>${c.summary ? `<span>${esc(c.summary)}</span>` : ''}</button>`).join('')}</div>` : ''}
  <div class="tlp-body">
    <div class="tlp-stage"></div>
    <div class="tlp-tabs" role="group" aria-label="Show">${['transcript', 'paths'].map(k => `<button type="button" data-tl="tab" data-v="${k}">${esc(L_[k])}</button>`).join('')}</div>
    <section class="tlp-side tlp-transcript" aria-label="${esc(L_.transcript)}"><h3>${esc(L_.transcript)}</h3><ol class="tlp-lines" tabindex="0"></ol></section>
    <section class="tlp-side tlp-paths" aria-label="${esc(L_.paths)}"><h3>${esc(L_.paths)} <span class="tlp-count"></span></h3><div class="tlp-map"></div></section>
  </div>
  <div class="tlp-dock">
    <div class="tlp-ask" hidden></div>
    <div class="tlp-track"><div class="tlp-rail"><i class="tlp-fill"></i><span class="tlp-marks"></span></div><input type="range" min="0" step="0.05" value="0" aria-label="Timeline"></div>
    <div class="tlp-ctl">
      <button type="button" data-tl="start" aria-label="Jump to start" title="Jump to start (Home)">${svg('start')}</button>
      <button type="button" data-tl="back" aria-label="Previous step" title="Previous step (Left arrow)">${svg('back')}</button>
      <button type="button" data-tl="toggle" class="tlp-play"></button>
      <button type="button" data-tl="next" aria-label="Next step" title="Next step (Right arrow)">${svg('next')}</button>
      <span class="tlp-time"></span>
      <span class="tlp-where"></span>
      <label class="tlp-speed"><span>Speed</span><select aria-label="Speed">${SPEEDS.map(s => `<option value="${s}">${s}x</option>`).join('')}</select></label>
    </div>
  </div>
  <div class="tlp-sr" aria-live="polite"></div>`;
  const q = s => el.querySelector(s);
  const ui = {lines: q('.tlp-lines'), map: q('.tlp-map'), ask: q('.tlp-ask'), range: q('.tlp-track input'), fill: q('.tlp-fill'), marks: q('.tlp-marks'),
    play: q('.tlp-play'), time: q('.tlp-time'), where: q('.tlp-where'), speed: q('.tlp-speed select'), live: q('.tlp-sr'), stage: q('.tlp-stage'), count: q('.tlp-count')};
  if (opts.stage) ui.stage.append(opts.stage); else ui.stage.remove();
  el.classList.toggle('tlp-nostage', !opts.stage);

  const atEnd = () => t >= L.total - 0.001;
  const status = () => !atEnd() ? (playing ? 'playing' : 'paused') : L.choice ? 'choosing' : 'ended';
  const index = () => { let i = L.items.length - 1; while (i > 0 && L.items[i].t0 > t + 0.0005) i--; return i; };
  const visible = (it, into) => it.overlays.filter(o => into >= (o.from ?? 0) && (o.to == null || into < o.to));
  const say = m => { ui.live.textContent = m; };
  const mark = k => (heard[conv.id] ||= new Set()).add(k);

  function ctx() {
    const it = L.items[index()], into = Math.min(it.dur, t - it.t0), moving = playing && !atEnd();
    return {conversation: conv, step: it.step, index: it.i, state: it.state, stateTime: t - it.since, time: t, total: L.total,
      progress: it.dur ? into / it.dur : 1, overlays: visible(it, into), data: it.data, status: status(), playing: moving, speed,
      path: picks.slice(0, it.depth), choice: status() === 'choosing' ? L.choice : null, end: status() === 'ended' ? L.end : null,
      media: {time: it.hold ? it.v0 : it.v0 + into, hold: it.hold, playing: moving && !it.hold, duration: conv.media?.duration ?? null}};
  }

  function drawLines() {
    const n = Math.max(index(), L.items.findLastIndex(x => x.t0 <= high + 0.0005)), forks = new Map(L.marks.filter(m => m.picked).map(m => [m.after, m]));
    ui.lines.innerHTML = L.items.slice(0, n + 1).map(it => {
      const s = it.step, sp = conv.speakers?.[s.who], f = it.i < n && forks.get(it.i);
      const body = sp ? `<b style="${sp.color ? `color:${esc(sp.color)}` : ''}">${esc(sp.name)}</b><span class="tlp-text">${esc(s.text)}</span>${s.sub ? `<small>${esc(s.sub)}</small>` : ''}` : `${s.action ? svg('tap') : ''}<span class="tlp-text">${esc(s.text)}</span>`;
      return `<li><button type="button" class="${sp ? `tlp-say${sp.side === 'right' ? ' tlp-r' : ''}` : s.action ? 'tlp-act' : 'tlp-ev'}" data-tl="line" data-v="${it.i}">${body}</button></li>` +
        (f ? `<li class="tlp-fork">${svg('fork')}<span>${esc(f.picked.label)}</span><button type="button" data-tl="reopen" data-v="${f.depth}">Change</button></li>` : '');
    }).join('');
  }

  function drawMap() {
    const set = heard[conv.id] || new Set(), depth = status() === 'choosing' ? picks.length : L.items[index()].depth;
    const here = picks.slice(0, depth).join('/'), all = leaves(T);
    const node = n => {
      const on = n.key === here, along = n.key === '' || (picks.join('/') + '/').startsWith(n.key + '/'), was = set.has(n.key) || n.key === '';
      return `<li class="${along ? 'tlp-along' : ''}"><button type="button" data-tl="goto" data-v="${esc(n.key)}" class="${on ? 'tlp-here' : ''} ${was ? 'tlp-was' : ''}" ${on ? 'aria-current="true"' : ''}><i></i><span>${esc(n.label)}${n.end ? `<em class="tlp-tone-${esc(n.end.tone || 'plain')}">${esc(n.end.label)}</em>` : ''}</span></button>${n.kids.length ? `<ul>${n.kids.map(node).join('')}</ul>` : ''}</li>`;
    };
    ui.map.innerHTML = `<ul>${node(T)}</ul>`;
    ui.count.textContent = `${all.filter(n => set.has(n.key + '.')).length} of ${all.length} endings seen`;
    const h = ui.map.querySelector('.tlp-here');
    if (h) centre(ui.map, h);
  }

  function drawAsk() {
    const st = status();
    ui.ask.hidden = st !== 'choosing' && st !== 'ended';
    if (st === 'choosing') {
      const set = heard[conv.id] || new Set();
      ui.ask.innerHTML = `<p>${svg('fork')}<b>${esc(L.choice.prompt || 'What happens next?')}</b></p><div class="tlp-opts">${L.choice.options.map((o, i) => `<button type="button" data-tl="pick" data-v="${esc(o.id)}"><kbd>${i + 1}</kbd><span><b>${esc(o.label)}</b>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</span>${set.has([...picks, o.id].join('/')) ? '<em>Seen</em>' : ''}</button>`).join('')}</div>`;
    } else if (st === 'ended') {
      ui.ask.innerHTML = `<p><em class="tlp-tone-${esc(L.end.tone || 'plain')}">${esc(L.end.label)}</em>${L.end.note ? `<span>${esc(L.end.note)}</span>` : ''}</p>${L.marks.length ? `<div class="tlp-opts tlp-redo">${L.marks.map(m => `<button type="button" data-tl="reopen" data-v="${m.depth}">${svg('fork')}<span><small>Try another answer</small><b>${esc(m.choice.prompt || 'Decision ' + (m.depth + 1))}</b></span></button>`).join('')}</div>` : ''}`;
    }
  }

  // Scrolls only inside `box`, never the page.
  function centre(box, node) {
    const b = box.getBoundingClientRect(), n = node.getBoundingClientRect(), k = b.height / (box.offsetHeight || 1) || 1;
    const to = box.scrollTop + (n.top - b.top) / k - (box.clientHeight - n.height / k) / 2;
    box.scrollTo({top: to, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches || speed > 2 ? 'auto' : 'smooth'});
  }

  function frame() { // cheap, every animation frame
    const c = ctx(), pct = L.total ? t / L.total * 100 : 0;
    ui.fill.style.width = pct + '%'; ui.range.value = t;
    ui.range.setAttribute('aria-valuetext', `Step ${c.index + 1} of ${L.items.length}, ${clock(t)} of ${clock(L.total)}`);
    ui.time.textContent = `${clock(t)} / ${clock(L.total)}${L.choice ? '+' : ''}`;
    const line = ui.lines.querySelector('.tlp-now .tlp-text');
    if (line && c.step.who) {
      const w = words(c.step.text), k = c.playing ? Math.ceil(c.progress * w.length * 1.08) : w.length;
      if (line.dataset.k !== String(k)) { line.dataset.k = k; line.innerHTML = `${esc(w.slice(0, k).join(' '))} <span class="tlp-later">${esc(w.slice(k).join(' '))}</span>`; }
    }
    const ov = c.overlays.map(o => o.id).join('|') + '#' + c.index;
    if (ov !== lastOv) { lastOv = ov; opts.onOverlays?.(c.overlays, c); }
    const vid = opts.video;
    if (vid) {
      if (Math.abs(vid.currentTime - c.media.time) > 0.35) vid.currentTime = c.media.time;
      vid.playbackRate = speed;
      if (c.media.playing && vid.paused) vid.play()?.catch?.(() => {}); else if (!c.media.playing && !vid.paused) vid.pause();
    }
    opts.onTime?.(c.time, c);
  }

  // Redraws what changed. `full` after the path or conversation changes.
  let sig = '';
  function sync(full) {
    if (dead) return;
    if (full) {
      L = layout(conv, picks); t = Math.min(t, L.total); ui.range.max = L.total;
      ui.marks.innerHTML = L.marks.map(m => `<i style="left:${m.t / L.total * 100}%" title="${esc(m.choice.prompt)}"></i>`).join('');
    }
    const now = index(), s2 = [now, status(), picks.join('/'), conv.id].join('~');
    high = Math.max(high, t);
    if (atEnd() && !L.choice) mark(picks.join('/') + '.');
    if (full || s2 !== sig) {
      sig = s2; drawLines(); drawMap(); drawAsk();
      ui.lines.querySelectorAll('[data-tl=line]').forEach(b => { const k = +b.dataset.v; b.classList.toggle('tlp-now', k === now); b.classList.toggle('tlp-ahead', k > now); k === now ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); });
      const b = ui.lines.querySelector('.tlp-now'); if (b && performance.now() > follow) centre(ui.lines, b);
      const c = ctx();
      ui.where.textContent = c.path.length ? L.marks[c.path.length - 1].picked.label : T.label;
      opts.onState?.(c.state, c.step, c);
      if (!playing) say(status() === 'choosing' ? `Decision: ${L.choice.prompt}` : `${conv.speakers?.[c.step.who]?.name || ''} ${c.step.text}`);
      if (status() === 'ended') opts.onEnd?.(L.end, c);
    }
    const p = status() === 'ended' ? 'replay' : playing && status() === 'playing' ? 'pause' : 'play';
    if (ui.play.dataset.icon !== p) { ui.play.dataset.icon = p; ui.play.innerHTML = svg(p); ui.play.setAttribute('aria-label', {play: 'Play', pause: 'Pause', replay: 'Play again'}[p]); ui.play.title = {play: 'Play (Space)', pause: 'Pause (Space)', replay: 'Play again (Space)'}[p]; }
    ui.play.disabled = status() === 'choosing';
    q('[data-tl=next]').disabled = atEnd(); q('[data-tl=back]').disabled = t <= 0;
    el.dataset.status = status();
    frame();
  }

  function tick(now) {
    raf = 0; if (!playing || dead) return;
    if (!el.isConnected) return destroy();
    t = Math.min(L.total, t + Math.min(0.25, (now - last) / 1000) * speed); last = now;
    if (atEnd()) { t = L.total; playing = !!L.choice; sync(); return; } // a decision keeps "playing" so the pick carries on
    sync(); raf = requestAnimationFrame(tick);
  }
  const api = {
    play() { if (status() === 'ended') t = 0; playing = true; last = performance.now(); if (status() !== 'choosing' && !raf) raf = requestAnimationFrame(tick); sync(); },
    pause() { playing = false; cancelAnimationFrame(raf); raf = 0; sync(); },
    toggle() { playing && status() !== 'choosing' ? api.pause() : api.play(); },
    seek(s) { t = Math.max(0, Math.min(L.total, s)); if (!raf && playing && !atEnd()) { last = performance.now(); raf = requestAnimationFrame(tick); } sync(); },
    step(d) { playing = false; cancelAnimationFrame(raf); raf = 0; follow = 0; const i = index();
      t = d > 0 ? (L.items[i + 1]?.t0 ?? L.total) : atEnd() ? L.items.at(-1).t0 : L.items[Math.max(0, i - 1)].t0; sync(); },
    pick(id) { const ch = L.choice; if (status() !== 'choosing' || !ch) return; const o = ch.options.find(x => x.id === id); if (!o) return;
      const inside = ui.ask.contains(document.activeElement); picks = [...picks, id]; mark(picks.join('/')); L = layout(conv, picks); high = t; t += 0.001; follow = 0;
      opts.onChoice?.(o, ch); sync(true); if (inside) ui.play.focus({preventScroll: true}); if (playing) api.play(); },
    // Goes back to decision number `depth` (0 is the first) and offers its choices again.
    reopen(depth) { picks = picks.slice(0, depth); L = layout(conv, picks); t = L.total; high = t; playing = false; cancelAnimationFrame(raf); raf = 0; follow = 0; sync(true); },
    // Jumps to the start of a branch, given the option ids that lead there.
    goto(path) { picks = path.filter(Boolean); picks.forEach((_, i) => mark(picks.slice(0, i + 1).join('/'))); L = layout(conv, picks); t = picks.length ? L.items.find(x => x.depth === picks.length).t0 : 0; high = t; follow = 0; sync(true); if (playing) api.play(); },
    speed(s) { speed = SPEEDS.includes(+s) ? +s : 1; ui.speed.value = speed; sync(); },
    load(id) { playing = false; cancelAnimationFrame(raf); raf = 0; conv = list.find(c => c.id === id) || list[0]; T = tree(conv); picks = []; t = high = 0; L = layout(conv, picks); sig = lastOv = '';
      el.querySelectorAll('[data-tl=load]').forEach(b => { const on = b.dataset.v === conv.id; b.setAttribute('aria-pressed', on); if (on) b.parentNode.scrollLeft = b.offsetLeft - b.parentNode.offsetLeft - 12; }); opts.onLoad?.(conv); sync(true); },
    tab(k) { tab = k; el.dataset.tab = k; el.querySelectorAll('[data-tl=tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === k)); sig = ''; sync(); },
    context: ctx,
    getState: () => ({id: conv.id, path: [...picks], time: t, high, speed, tab, heard: Object.fromEntries(Object.entries(heard).map(([k, v]) => [k, [...v]]))}),
    setState(s) { if (!s) return; for (const k in s.heard || {}) heard[k] = new Set(s.heard[k]); if (s.id !== conv.id) api.load(s.id);
      picks = s.path || []; try { L = layout(conv, picks); } catch { picks = []; L = layout(conv, []); } t = Math.min(s.time || 0, L.total); high = s.high || t; api.speed(s.speed || 1); api.tab(s.tab || 'transcript'); sync(true); },
    destroy
  };
  function destroy() { dead = true; playing = false; cancelAnimationFrame(raf); if (opts.keys === 'page') document.removeEventListener('keydown', onKey); el.removeEventListener('keydown', onKey); el.removeEventListener('click', onClick); el.innerHTML = ''; el.classList.remove('tlp', 'tlp-nostage'); }

  const DO = {start: () => { follow = 0; api.seek(0); }, back: () => api.step(-1), next: () => api.step(1), toggle: api.toggle, load: api.load, tab: api.tab, pick: api.pick,
    reopen: v => api.reopen(+v), goto: v => api.goto(v.split('/')), line: v => { follow = 0; api.seek(L.items[+v].t0 + 0.001); }};
  function onClick(e) { const b = e.target.closest('[data-tl]'); if (b && el.contains(b) && !b.disabled) DO[b.dataset.tl]?.(b.dataset.v); }
  function onKey(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || dead) return;
    const tg = e.target, mine = tg === ui.range;
    if (!mine && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable || tg.closest?.('[role=dialog]')) return;
    const k = e.key, go = {ArrowRight: DO.next, ArrowLeft: DO.back, Home: DO.start, k: DO.toggle}[k];
    if (go) go();
    else if (k === ' ' && !tg.closest?.('button,a')) DO.toggle();
    else if (/^[1-9]$/.test(k) && status() === 'choosing' && L.choice.options[k - 1]) api.pick(L.choice.options[k - 1].id);
    else if (k === '<' || k === '>') api.speed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + (k === '>' ? 1 : -1)))]);
    else return;
    e.preventDefault();
  }
  el.addEventListener('click', onClick);
  (opts.keys === 'page' ? document : el).addEventListener('keydown', onKey);
  ui.range.addEventListener('input', () => { follow = 0; api.seek(+ui.range.value); });
  ui.speed.addEventListener('change', () => api.speed(ui.speed.value));
  for (const ev of ['wheel', 'touchmove']) ui.lines.addEventListener(ev, () => { follow = performance.now() + 4000; }, {passive: true});

  api.load(opts.start || list[0].id); api.speed(opts.speed || 1); api.tab(tab);
  if (opts.autoplay) api.play();
  return api;
}

// Reads the timelines a page declares in a JSON script tag with data-temporal-design="name". See SPEC.md.
// (Never write a closing script tag in this file: pages inline it.)
function read(name) {
  const n = document.querySelector(name ? `script[data-temporal-design="${name}"]` : 'script[data-temporal-design]');
  const d = n ? JSON.parse(n.textContent) : [];
  return Array.isArray(d) ? d : d.conversations || [d];
}

globalThis.TimelinePlayer = {mount, read, validate, layout, tree, version: '1.0.0'};
})();
