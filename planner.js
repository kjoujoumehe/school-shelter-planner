// School shelter planner. Loaded by app.js after sign-in.
// The school list, the yellow line and the plans come from the server, never from this public site.
// The rules of a plan are in engine.js, the map in map.js, the files to download in export.js.
{
'use strict';
const S = window.SHELTER;
const MAY = S.user.role !== 'viewer';
const ADMIN = S.user.role === 'admin';
const PLAN_KEY = 'shelter-plan2-' + S.user.id;
const TOLD_KEY = 'shelter-told-' + S.user.id;

/* ---------- small helpers ---------- */
const $ = id => document.getElementById(id);
const f = n => Math.round(n).toLocaleString('en-US');
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pl = (n, word, many) => f(n) + ' ' + (n === 1 ? word : many || word + 's');
const people = n => pl(n, 'person', 'people');
const ar = s => `<span lang="ar" dir="rtl">${esc(s.n)}</span> (${s.id})`;
const when = d => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const students = s => (s.am || 0) + (s.pm || 0);
const naturally = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

// the ministry's eight Regional Education Offices (REO). The school list still has Tyre and Jezzine under X, and Akkar under N
const AREA = { B: 'Beirut', M: 'Mount Lebanon', N: 'North', A: 'Akkar', K: 'Bekaa', H: 'Baalbek-Hermel', S: 'South', X: 'Nabatieh' };
const IN_SOUTH = ['Saida', 'Tyre', 'Jezzine'];
const AVAIL = { ok: 'Available', new: 'Renovated, protect', occ: 'Occupied now', off: 'Do not use' };
const DAMAGE = { 2: 'Moderate', 3: 'Severe', 4: 'Destroyed or severe' };
const ROLE = { green: 'Can become a shelter', orange: 'Shelter', blue: 'Teaching school', grey: 'Not available', war: 'War area' };
const GREY = { occ: 'Occupied now.', off: 'Marked do not use.', closed: 'Merged or closed.', nodata: 'No students and no building data.' };
const levelName = lv => (/^[0-3]$/.test(lv) ? 'Level P' + lv : lv === 'W' ? 'War zone' : 'No level');
const swatch = cls => `<i class="sw ${cls}" aria-hidden="true"></i>`;
// the symbol of a school, the same as on the map. A war area is shown by its stripes, never by a red school
const mark = (role, size = 26) => (role === 'war' ? swatch('war') : ClusterMap.symbol(role, size));

function reason(C, s) {
  const why = C.why[s.id];
  if (C.role[s.id] === 'grey') return GREY[why] || '';
  return {
    ministry: 'The ministry chose it to receive students or to teach.',
    new: 'Renovated, so it is never a shelter.',
    norating: 'It has no shelter level, so it always teaches.',
    level: `Level P${s.lv} is not open for shelters.`,
    nograde: 'Its grades are missing in the list, so its students cannot be moved and it cannot receive others.',
    big: 'No other building can take its students.',
    needed: 'Needed to seat every student in the worst case.'
  }[why] || '';
}

/* ---------- messages ---------- */
let toastTimer;
function toast(text, bad) {
  $('toast').textContent = text;
  $('toast').className = bad ? 'bad on' : 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').className = ''), 6000);
}
// read by screen readers, not shown
function say(text) {
  $('say').textContent = '';
  setTimeout(() => ($('say').textContent = text), 60);
}
// redraw a part of the page and keep the keyboard on the same control
function redraw(box, html) {
  const at = document.activeElement;
  const key = at && box.contains(at) && at !== box ? at.dataset.k || at.id : '';
  box.innerHTML = html;
  if (!key) return;
  const next = box.querySelector(`[data-k="${CSS.escape(key)}"],#${CSS.escape(key)}`);
  if (next) next.focus({ preventScroll: true });
  else if (box.tabIndex === -1) box.focus({ preventScroll: true });
}

// for a button that throws work away: the first press asks, a second one within 4 seconds does it
function unask(b) {
  clearTimeout(+b.dataset.timer);
  if (b.dataset.was) b.textContent = b.dataset.was;
  delete b.dataset.was;
}
function pressedAgain(b, question) {
  if (b.dataset.was) {
    unask(b);
    return true;
  }
  b.dataset.was = b.textContent;
  b.textContent = question;
  b.dataset.timer = setTimeout(unask, 4000, b);
  say(question);
  return false;
}

/* ---------- what the server says ---------- */
let D = [];
const by = {};
let ground = null;                  // villages and sea for the maps
let villageByCode = new Map();
let villagesOf = new Map();         // cluster name -> village codes
let stat = {};                      // availability by school id, war areas, levels
let plans = [], draft = null, locked = [], edit = null, ready = false;
let listed = [];                    // every activated plan of the server, in its order: {id, plan or null when unreadable}
const hasCluster = name => Object.hasOwn(world.clusters, name);
let saved = [...(S.guide.yl || [])].sort(); // war villages on the server
let redEdit = null, red0 = null;    // war changes the administrator has not saved
let world = null, worldKey = '';

const levels = () => stat.levels || ['3'];
const three = () => stat.three || []; // open levels that may also use 2 + 2 + 2
const levelsText = () => Engine.levelsText(levels(), three());

// a village is marked by its code; a school with no map position counts when all others of its caza are marked
function warIds(list) {
  const red = new Set(list);
  const ids = new Set(D.filter(s => s.vi && red.has(s.vi)).map(s => s.id));
  const caza = {};
  for (const s of D) if (s.vi) caza[s.c] = (caza[s.c] ?? true) && red.has(s.vi);
  for (const s of D) if (!s.vi && caza[s.c]) ids.add(s.id);
  return ids;
}
const rawStatus = s => stat[s.id] || s.off || 'ok';
function statusWith(list) {
  const war = warIds(list);
  return s => (war.has(s.id) ? 'war' : rawStatus(s));
}
const buildWorld = (done, opt = {}) =>
  Engine.build(D, { levels: opt.levels || levels(), three: opt.levels ? opt.three : three(), status: statusWith(opt.war || saved), done });

// the world is worked out again only when something it depends on changed
function refreshWorld() {
  const key = JSON.stringify([stat, saved, plans.map(p => p.id)]);
  if (key === worldKey) return false;
  world = buildWorld(plans);   // build first: if it ever throws, the old key stays and the page keeps the last good world
  worldKey = key;
  return true;
}
const clusterOf = s => s.k || 'No cluster';

// each village belongs to one cluster: the one with most schools in it, then the lowest name
function assignVillages() {
  const count = new Map();
  for (const s of D) {
    if (!s.vi) continue;
    const m = count.get(s.vi) || count.set(s.vi, new Map()).get(s.vi);
    m.set(clusterOf(s), (m.get(clusterOf(s)) || 0) + 1);
  }
  villagesOf = new Map();
  for (const [code, m] of count) {
    const [name] = [...m].sort((a, b) => b[1] - a[1] || naturally(a[0], b[0]))[0];
    (villagesOf.get(name) || villagesOf.set(name, []).get(name)).push(code);
  }
}
const villageName = code => villageByCode.get(code)?.n || 'Unnamed village';
const villageFull = code => {
  const v = villageByCode.get(code);
  return v ? `${v.n || 'Unnamed village'}, ${v.cz}` : 'Unnamed village';
};

/* ---------- the plan being made: activated clusters and chosen schools ---------- */
let mine = { clusters: [], picks: [] };
const tidyPlan = p => ({
  clusters: Array.isArray(p?.clusters) ? p.clusters.filter(x => typeof x === 'string') : [],
  picks: Array.isArray(p?.picks) ? p.picks.filter(Number.isInteger) : []
});
try { if (MAY) mine = tidyPlan(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}')); } catch {}
const save = () => { if (MAY) try { localStorage.setItem(PLAN_KEY, JSON.stringify(mine)); } catch {} };

// Schools that lost their host get a new one when their cluster is part of the plan.
// The engine seats them when a school of the cluster is named: with nothing chosen there, one of them is named.
function withAnchors(w, p) {
  const ids = [...p.picks];
  for (const name of p.clusters) {
    if (ids.some(id => by[id] && clusterOf(by[id]) === name)) continue;
    const lost = w.homeless.find(g => clusterOf(by[g.id]) === name);
    if (lost) ids.push(lost.id);
  }
  return ids;
}
const recordOf = (w, p) => Engine.record(w, withAnchors(w, p), { war: saved });
const isEmpty = rec => !rec.moves.length && !rec.stu.length;

// after a change of the situation: drop what can no longer be chosen
let lostText = '';
function cleanPlan() {
  lostText = '';
  let clusters = mine.clusters.filter(hasCluster);
  const kept = [], done = [];
  for (const id of mine.picks) {
    const s = by[id];
    if (!s || !clusters.includes(clusterOf(s))) continue;
    const role = world.clusters[clusterOf(s)].role[id];
    if (role === 'orange') done.push(id); // activated since it was chosen: nothing to tell
    else if (role === 'green' && !Engine.place(world, [...kept, id]).fail.includes(id)) kept.push(id);
  }
  const lost = mine.picks.length - kept.length - done.length;
  // a cluster whose chosen schools are all activated leaves the plan
  const used = new Set(kept.map(id => clusterOf(by[id])));
  const finished = new Set(done.map(id => clusterOf(by[id])).filter(name => !used.has(name)));
  clusters = clusters.filter(name => !finished.has(name));
  mine = { clusters, picks: kept };
  save();
  if (lost) toast(lostText = `${pl(lost, 'school was', 'schools were')} taken out of your plan: the situation changed and ${lost === 1 ? 'it' : 'they'} can no longer be chosen.`, true);
}

/* ---------- where everyone would be with the plan ---------- */
let R = null;  // Engine.place result for the plan being made
let fresh = 0; // the school just chosen: its arrow moves for a moment
const place = () => (R = Engine.place(world, withAnchors(world, mine)));

// schools that share a building once the plan is made
function inBuilding(h) {
  if (R.count[h]) return R.count[h];
  const slots = new Set(students(by[h]) ? [0] : []);
  for (const q of Object.values(world.placed)) if (q.h === h) slots.add(q.slot);
  return slots.size ? Math.min(3, Math.max(slots.size, Math.max(...slots) + 1)) : 0;
}
const daysText = (h, slot) => {
  const n = Math.min(3, Math.max(inBuilding(h), slot + 1));
  return Engine.DAYS[n][slot];
};
const daysChange = h => (R.was[h] && R.count[h] && R.was[h] !== R.count[h]
  ? `Its days change from ${Engine.WAY[R.was[h]]} to ${Engine.WAY[R.count[h]]}.` : '');

function addPick(id) {
  const s = by[id];
  mine.picks.push(id);
  const after = Engine.place(world, withAnchors(world, mine));
  if (after.fail.includes(id)) {
    mine.picks.pop();
    return toast('This school cannot be moved now: the others could not all be seated afterwards.', true);
  }
  fresh = id;
  save();
  render();
  const m = after.moves.find(q => q.s === id);
  say(`${s.n} is now a shelter for ${people(Engine.beds(s))}.` + (m ? ` Its ${pl(m.n, 'student moves', 'students move')} to ${by[m.h].n}.` : ''));
}
function removePick(id) {
  mine.picks = mine.picks.filter(x => x !== id);
  fresh = 0;
  save();
  render();
  say(`${by[id].n} is no longer a shelter in your plan.`);
}
function activate(name, on) {
  mine.clusters = mine.clusters.filter(x => x !== name);
  if (on) mine.clusters.push(name);
  else mine.picks = mine.picks.filter(id => clusterOf(by[id]) !== name);
  fresh = 0;
  save();
  render();
  say(on ? `Cluster ${name} is active. Choose the schools that become shelters.` : `Cluster ${name} is no longer in your plan.`);
}
// one click on a school, from the map or the list
function toggle(id) {
  const s = by[id], name = clusterOf(s), C = world.clusters[name];
  if (mine.picks.includes(id)) return removePick(id);
  if (C.role[id] === 'green') {
    if (mine.clusters.includes(name)) return addPick(id);
    return toast(`Press Activate cluster first, then choose the schools of ${name}.`);
  }
  say(`${s.n}. ${ROLE[C.role[id]]}. ${C.role[id] === 'orange' ? 'It is already a shelter in an activated plan.' : reason(C, s)}`);
}

/* ---------- the level strip, shown on every page ---------- */
function levelBar() {
  const open = levels(), more = three();
  redraw($('levels'),
    `<p><b>Shelter levels</b></p>
     <ul>${Engine.LEVELS.map(l => `<li class="${open.includes(l) ? 'on' : ''}">P${l}${open.includes(l) ? ': 3 + 3' + (more.includes(l) ? ' and 2 + 2 + 2' : '') : ' closed'}</li>`).join('')}</ul>
     ${ADMIN ? '<button type="button" id="lvbtn" data-k="lvbtn" aria-label="Change levels">Change<span class="long"> levels</span></button>' : ''}`);
}

const ADVICE = {
  1: 'The ministry’s advice: level P1 is not to be used, unless extremely urgent.',
  0: 'The ministry’s advice: level P0 is not to be used as a shelter.'
};
let shown = { levels: [], three: [] }; // what was open when the dialog was built
let step = null;                       // the change waiting for a confirmation: {levels, three, lv, what}
const inOrder = list => Engine.LEVELS.filter(l => list.includes(l));

// what a change does to the schools that can be chosen, in words
function effect(next) {
  const count = w => Object.values(w.clusters).reduce((t, C) => [t[0] + C.green.length, t[1] + C.peopleMax], [0, 0]);
  const now = count(world), then = count(buildWorld(plans, next));
  const schools = then[0] - now[0], beds = then[1] - now[1];
  return `Schools that can still become a shelter: ${f(now[0])} now, ${f(then[0])} after this. ` +
    (schools > 0 ? `That is room for ${f(beds)} more people.` : 'It adds no school now.');
}
function openLevels() {
  shown = { levels: [...levels()], three: [...three()] };
  step = null;
  const open = shown.levels, next = Engine.LEVELS[open.length], last = open.length > 1 ? open[open.length - 1] : '';
  $('le').textContent = '';
  $('lt').textContent = 'Change shelter levels';
  $('lbody').innerHTML = `<p>Each level opens in 3 + 3 first: two schools share a building. Then you can also open 2 + 2 + 2: three schools share it.</p>
    <ul class="lvl">${open.map(l => {
      const on = shown.three.includes(l);
      return `<li><span><b>Level P${l}</b><small>${on ? '3 + 3 and 2 + 2 + 2 are open' : '3 + 3 is open'}</small></span><span class="btn">
        ${on ? `<button type="button" data-less="${l}" aria-label="Close 2 + 2 + 2 for level P${l}">Close 2 + 2 + 2</button>` : `<button type="button" class="go" data-more="${l}" aria-label="Open 2 + 2 + 2 for level P${l}">Open 2 + 2 + 2</button>`}
        ${l === last ? `<button type="button" data-close="${l}">Close level P${l}</button>` : ''}</span></li>`;
    }).join('')}
    ${next ? `<li><span><b>Level P${next}</b><small>Closed</small></span><span class="btn"><button type="button" data-open="${next}" aria-label="Open level P${next} in 3 + 3">Open in 3 + 3</button></span></li>` : ''}</ul>
    <p class="m">Levels open in the order P3, P2, P1, P0 and close in the opposite order. Closing closes no shelter that is already active.</p>
    <div class="btn"><button type="button" data-cancel="1">Cancel</button></div>`;
  if (!$('ld').open) $('ld').showModal();
  $('lbody').querySelector('[data-cancel]').focus();
}
// every opening is confirmed; a level with a warning from the ministry twice
function confirmLevels(second) {
  const advice = ADVICE[step.lv];
  $('lt').textContent = `${second ? 'Confirm: open' : 'Open'} ${step.what}${second ? '' : '?'}`;
  $('lbody').innerHTML = `${advice ? `<p class="warn">${advice}</p>` : ''}
    ${second ? '<label class="tick"><input type="checkbox" id="lok"> I understand</label>' : `<p>${effect(step)}</p>${step.three.length > shown.three.length ? '<p>In new plans three schools may then share a building, two days each.</p>' : '<p>In new plans its schools can be chosen as shelters. Two schools may share a building, three days each.</p>'}`}
    <div class="btn"><button type="button" data-cancel="1">Keep it closed</button>${advice && !second ? '<button type="button" data-step="2">Continue</button>'
      : `<button type="button" class="go" data-confirm="1"${second ? ' disabled' : ''}>Open</button>`}</div>`;
  $('lbody').querySelector(second ? '#lok' : '[data-cancel]').focus();
}
async function setLevels(next) {
  hold('ld', true);
  try {
    const r = await S.api('/levels', { levels: next.levels, three: next.three, from: shown.levels, fromThree: shown.three });
    $('ld').close();
    await show(r.state);
    $('lvbtn')?.focus();
    toast(levelsText() + '.');
  } catch (x) {
    hold('ld', false);
    if (x.code === 'levels_changed') {
      $('ld').close();
      toast(S.say(x), true);
      return syncNow();
    }
    failed(x, 'The levels were not changed. Try again.', 'ld', 'le');
  }
}
$('levels').onclick = e => { if (e.target.closest('#lvbtn')) openLevels(); };
$('lbody').onchange = e => { if (e.target.id === 'lok') $('lbody').querySelector('[data-confirm]').disabled = !e.target.checked; };
$('lbody').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.cancel) return $('ld').close();
  if (d.open) step = { levels: [...shown.levels, d.open], three: shown.three, lv: d.open, what: `level P${d.open} in 3 + 3` };
  if (d.more) step = { levels: shown.levels, three: inOrder([...shown.three, d.more]), lv: d.more, what: `2 + 2 + 2 for level P${d.more}` };
  if (d.open || d.more) return confirmLevels(false);
  if (d.step) return confirmLevels(true);
  if (d.confirm) return setLevels(step);
  if ((d.less || d.close) && !pressedAgain(b, 'Close? Press again')) return;
  if (d.less) return setLevels({ levels: shown.levels, three: shown.three.filter(l => l !== d.less) });
  if (d.close) return setLevels({ levels: shown.levels.slice(0, -1), three: shown.three.filter(l => l !== d.close) });
};
/* ---------- plan page: map ---------- */
let map = null, sel = '';

function schoolTip(C, s, role, chosen) {
  const lines = [`<b>${ar(s)}</b>`, chosen ? 'Shelter in your plan' : ROLE[role]];
  if (role === 'blue' || role === 'grey') lines.push(esc(reason(C, s)));
  lines.push(`${levelName(s.lv)}, ${pl(students(s), 'student')}, ${s.cap ? pl(s.cap, 'place') : 'places not recorded'}`);
  if (role === 'green' || role === 'orange') lines.push(`Can house ${people(Engine.beds(s))}`);
  if (!s.x) lines.push('Its place on the map is missing.');
  return lines.join('<br>');
}

function mapState() {
  const picked = new Set(mine.picks);
  const clusters = Object.values(world.clusters).map(C => ({
    name: C.name, villages: villagesOf.get(C.name) || [], schools: C.schools.map(s => s.id),
    active: C.active || mine.clusters.includes(C.name), selected: C.name === sel
  }));
  const schools = [];
  for (const C of Object.values(world.clusters)) {
    const on = mine.clusters.includes(C.name);
    for (const s of C.schools) {
      const role = C.role[s.id], chosen = picked.has(s.id);
      schools.push({
        id: s.id, x: s.x, y: s.y, cluster: C.name, role: chosen ? 'orange' : role,
        label: `${s.n} (${s.id}). ${chosen ? 'Shelter in your plan. Press to undo' : ROLE[role]}.`,
        tip: schoolTip(C, s, role, chosen),
        can: chosen || (role === 'green' && on)
      });
    }
  }
  const arrows = R.moves.map(m => ({ from: m.s, to: m.h, fresh: m.s === fresh }));
  const moving = new Set(R.moves.map(m => m.s));
  for (const id in world.placed) if (!moving.has(+id)) arrows.push({ from: +id, to: world.placed[id].h, fresh: false });
  return { mode: 'clusters', clusters, schools, arrows, war: new Set(saved), note: innerWidth < 600 ? '' : levelsText(), dim: true };
}

function select(name, move = true) {
  sel = hasCluster(name) ? name : '';
  fresh = 0;
  renderPlan();
  if (map) map.fit(sel ? { cluster: sel } : 'all');
  if (!sel) return;
  const n = world.clusters[sel].green.length;
  say(`Cluster ${sel}. ${n ? pl(n, 'school') + ' can become a shelter' : 'No school left to choose'}.`);
  if (move && innerWidth < 900 && !$('v-plan').hidden) $('panel').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

function legend() {
  const item = (icon, text) => `<li>${icon}<span>${text}</span></li>`;
  $('legend').innerHTML =
    ['green', 'orange', 'blue', 'grey'].map(r => item(mark(r, 30), ROLE[r])).join('') +
    item(swatch('war'), 'War area') + item(swatch('clu'), 'Cluster') + item(swatch('act'), 'Active cluster') +
    item(swatch('yl'), 'Yellow line, approximate');
}

/* ---------- plan page: panel ---------- */
function chooser() {
  const groups = Object.entries(AREA).map(([a, label]) => {
    const names = Object.values(world.clusters).filter(C => C.region === a).map(C => C.name).sort(naturally);
    const options = names.map(n => {
      const note = mine.clusters.includes(n) ? ' (in your plan)' : world.clusters[n].active ? ' (has shelters)' : '';
      return `<option value="${esc(n)}"${n === sel ? ' selected' : ''}>${esc(n)}${note}</option>`;
    }).join('');
    return `<optgroup label="${label}">${options}</optgroup>`;
  }).join('');
  return `<label class="pick" for="cpick">Choose a cluster<select id="cpick" data-k="cpick"><option value="">All of Lebanon</option>${groups}</select></label>`;
}

const figures = list => `<dl class="nums">${list.map(([n, t]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join('')}</dl>`;

function overview() {
  const all = Object.values(world.clusters);
  const sum = key => all.reduce((t, C) => t + C[key], 0);
  const lost = [...new Set(world.homeless.map(g => clusterOf(by[g.id])))];
  const chips = list => `<div class="chips">${list.map(n => `<button type="button" data-k="go${esc(n)}" data-go="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
  return `${figures([[f(sum('peopleMax')), 'people the schools can house at most'], [f(sum('people')), 'people in shelters now'],
      [f(sum('students')), 'students now'], [f(sum('left')), 'more students it can take']])}
    ${lost.length ? `<div class="note"><p class="warn">Some schools need a new place. Open these clusters:</p>${chips(lost)}</div>` : ''}
    ${mine.clusters.length ? `<h3>Clusters in your plan</h3>${chips(mine.clusters)}` :
      '<p class="m">Choose a cluster on the map or in the list. Then activate it and choose the schools that become shelters.</p>'}`;
}

function moveItem(m) {
  const s = by[m.s], h = by[m.h];
  const n = Math.min(3, Math.max(inBuilding(m.h), m.slot + 1));
  const who = m.n === 1 ? 'Its 1 student moves' : `All ${f(m.n)} students move`;
  return `<li><p><b>${ar(s)}</b></p>
    <p>${m.again ? 'Moves again. ' : ''}${who} to ${ar(h)}${m.km == null ? '' : `, ${m.km.toFixed(1)} km`}</p>
    <p class="m">${Engine.WAY[n]}: in school ${daysText(m.h, m.slot)}${m.pm ? `, ${f(m.am)} in the morning and ${f(m.pm)} in the afternoon` : ''}</p>
    ${m.desk ? '<p class="warn">Secondary students go to a school without secondary classes. Check the desks first.</p>' : ''}</li>`;
}

// the schools a teaching building takes in, and its new days
function hosted(h) {
  const guests = R.moves.filter(m => m.h === h).map(m => ({ id: m.s, slot: m.slot }));
  for (const id in world.placed) {
    const q = world.placed[id];
    if (q.h === h && !guests.some(g => g.id === +id)) guests.push({ id: +id, slot: q.slot });
  }
  if (!guests.length) return '';
  const change = daysChange(h);
  return (students(by[h]) ? `<small>Its own students: ${daysText(h, 0)}</small>` : '') +
    guests.sort((a, b) => a.slot - b.slot).map(g => `<small>Also teaches ${ar(by[g.id])}: ${daysText(h, g.slot)}</small>`).join('') +
    (change ? `<small class="warn">${change}</small>` : '');
}

// a school whose own students, in its larger shift, are more than its places
const tooFull = s => s.cap > 0 && Math.max(s.am || 0, s.pm || 0) > s.cap;

// schools that no building can take now, but that would have a place if 2 + 2 + 2 were open for every open level
function helped(C) {
  if (!C.problem.length || levels().every(l => three().includes(l))) return [];
  const then = Engine.build(C.schools, { levels: levels(), three: levels(), status: statusWith(saved), done: plans }).clusters[C.name];
  return C.problem.filter(id => !then.problem.includes(id));
}

function clusterPanel(C) {
  const on = mine.clusters.includes(C.name);
  const here = id => by[id] && clusterOf(by[id]) === C.name;
  const picked = mine.picks.filter(here);
  const list = role => C.schools.filter(s => C.role[s.id] === role);
  const moves = R.moves.filter(m => here(m.s));
  const homeless = world.homeless.filter(g => here(g.id));
  const waiting = homeless.filter(g => !moves.some(m => m.s === g.id));
  const stuck = [...new Set([...C.problem.filter(id => !homeless.some(g => g.id === id)), ...(on ? waiting.filter(g => !C.problem.includes(g.id)).map(g => g.id) : [])])];
  const chosenBeds = picked.reduce((t, id) => t + Engine.beds(by[id]), 0);
  const left = R.left[C.name] ?? C.left;

  const used = list('orange').length;
  const counts = [pl(used, 'shelter'), `${list('blue').length} teaching`, `${list('grey').length} not available`, `${list('war').length} in a war area`];
  const noneLeft = `<p><b>${used ? 'All possible shelters of this cluster are in use' : 'No school of this cluster can become a shelter now'}</b></p>
    <p class="m">${counts.join(', ')}.</p>`;
  let mode;
  if (on) {
    const shared = C.teach.map(inBuilding);
    const two = shared.filter(n => n === 2).length, three = shared.filter(n => n === 3).length;
    const title = [two && `${pl(two, 'building')} in 3 + 3`, three && `${pl(three, 'building')} in 2 + 2 + 2`].filter(Boolean).join(', ') || 'No building is shared yet';
    mode = `<div class="mode"><p><b>${title}</b></p>
      <p class="m">In 3 + 3 two schools use a building on different days. In 2 + 2 + 2 three schools do. Two schools are never there on the same day.</p>
      ${C.green.length ? '' : noneLeft}
      ${stuck.length || waiting.length ? '' : '<p>Every school that has to move has a place.</p>'}
      <button type="button" data-k="act" data-act="0">Undo activation</button></div>`;
  } else {
    const n = C.green.length;
    mode = `<div class="mode">${n ? `<p><b>${pl(n, 'school')} can become ${n === 1 ? 'a shelter' : 'shelters'}</b></p>
      <p class="m">${list('blue').length} must stay for teaching, ${list('grey').length} not available.</p>
      <button type="button" class="go wide" data-k="act" data-act="1">Activate cluster</button>` : noneLeft}</div>`;
  }

  const needPlace = homeless.length ? `<div class="note"><p class="warn">These schools need a new place</p>
      <p class="m">Their place in another building is no longer there: that building is not available, or its days were given to another school.</p>
      <ul>${homeless.map(g => `<li>${ar(by[g.id])}</li>`).join('')}</ul>
      ${homeless.every(g => C.problem.includes(g.id)) ? '<p class="warn">No building in this cluster can take them now.</p>'
        : on ? `${waiting.length ? `<p class="warn">No building in this cluster can take: ${waiting.map(g => ar(by[g.id])).join(', ')}.</p>` : ''}<p>${waiting.length ? 'The others move: see' : 'Their new place is under'} Who moves where.</p><button type="button" data-k="find" data-act="0">Undo</button>`
        : '<button type="button" class="go wide" data-k="find" data-act="1">Find a new place</button>'}${helped(C).length ? `<p><b>Opening 2 + 2 + 2 would give a place to: ${helped(C).map(id => ar(by[id])).join(', ')}.</b>${ADMIN ? '' : ' Ask an administrator to open it.'}</p>` : ''}</div>` : '';
  const notes = [];
  if (C.stay) notes.push(`<p>${pl(C.stay, 'student')} of occupied, closed or unused schools stay where they are.</p>`);
  const full = list('blue').filter(tooFull);
  if (full.length) notes.push(`<p class="warn">${pl(full.length, 'teaching school already has', 'teaching schools already have')} more students of ${full.length === 1 ? 'its' : 'their'} own than places. Check ${full.length === 1 ? 'it' : 'them'} on site: see Must stay for teaching.</p>`);
  if (stuck.length) notes.push(`<p class="warn">No suitable seat for: ${stuck.map(id => ar(by[id])).join(', ')}.</p>`);
  // schools that already share a building get new days when one more joins
  const changed = Object.keys(R.was).filter(h => here(+h) && R.was[h] > 1 && R.count[h] !== R.was[h]);
  for (const h of changed) notes.push(`<p class="warn">${ar(by[h])}: ${daysChange(h)} Tell the schools already there.</p>`);

  const green = list('green').map(s => {
    const chosen = picked.includes(s.id);
    const about = `Shelter for ${people(Engine.beds(s))}, ${students(s) ? pl(students(s), 'student') : 'no students'}`;
    const body = `${mark(chosen ? 'orange' : 'green')}<span><b>${ar(s)}</b><small>${about}</small></span>`;
    return on
      ? `<li><button type="button" class="sch" data-k="s${s.id}" data-school="${s.id}" aria-pressed="${chosen}">${body}<em>${chosen ? 'Chosen' : 'Choose'}</em></button></li>`
      : `<li><div class="sch">${body}</div></li>`;
  }).join('');

  const row = (s, text, extra = '') => `<li><div class="sch">${mark(C.role[s.id])}<span><b>${ar(s)}</b><small>${esc(text)}</small>${extra}</span></div></li>`;
  const open = list('orange').map(s => {
    const q = world.shelters[s.id];
    return row(s, `Houses ${people(q ? q.people : Engine.beds(s))}, activated plan`);
  }).join('');
  const old = Object.keys(world.placed).filter(id => here(+id) && !moves.some(m => m.s === +id));

  return `<div class="ph"><h2>Cluster ${esc(C.name)}</h2><button type="button" data-k="all" data-go="">Clear cluster</button></div>
    ${figures([[f(C.peopleMax), 'people it can house at most'], [f(C.people + chosenBeds), used ? 'people in shelters, activated and chosen' : 'people in chosen shelters'],
      [f(C.students), 'students now'], [f(left), 'more students it can take']])}
    ${needPlace}
    ${mode}
    ${notes.length ? `<div class="note">${notes.join('')}</div>` : ''}
    ${green ? `<h3>${on ? 'Choose the shelters' : 'Can become a shelter'}</h3><ul class="list">${green}</ul>` : ''}
    ${moves.length ? `<h3>Who moves where</h3><ul class="moves">${moves.map(moveItem).join('')}</ul>` : ''}
    ${open ? `<h3>Shelters now</h3><ul class="list">${open}</ul>` : ''}
    ${old.length ? `<h3>Moved by activated plans</h3><ul class="moves">${old.map(id => {
      const q = world.placed[id];
      return `<li><p><b>${ar(by[id])}</b></p><p class="m">In ${ar(by[q.h])}, ${daysText(q.h, q.slot)}</p></li>`;
    }).join('')}</ul>` : ''}
    <h3>Must stay for teaching</h3><ul class="list">${list('blue').map(s => row(s, reason(C, s), hosted(s.id) + (tooFull(s) ? `<small class="warn">Its own students: ${f(Math.max(s.am || 0, s.pm || 0))} in one shift, for ${pl(s.cap, 'place')}.</small>` : ''))).join('') || '<li class="m">None.</li>'}</ul>
    ${list('grey').length ? `<h3>Not available</h3><ul class="list">${list('grey').map(s => row(s, reason(C, s))).join('')}</ul>` : ''}
    ${list('war').length ? `<h3>War area</h3><ul class="list">${list('war').map(s => row(s, 'Out of the plan. Its students are not counted.')).join('')}</ul>` : ''}`;
}

$('panel').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.go !== undefined) {
    select(d.go);
    return $('cpick').focus({ preventScroll: true });
  }
  if (d.act !== undefined) {
    const chosen = mine.picks.some(id => by[id] && clusterOf(by[id]) === sel);
    if (d.act === '0' && chosen && !pressedAgain(b, `${b.textContent}? Press again`)) return;
    return activate(sel, d.act === '1');
  }
  if (d.school) toggle(+d.school);
};
$('panel').onchange = e => { if (e.target.id === 'cpick') select(e.target.value); };

/* ---------- plan page: the bar that holds the whole plan ---------- */
function planBar(rec) {
  const none = isEmpty(rec);
  $('planbar').hidden = !mine.clusters.length && !edit;
  $('pbtext').innerHTML = `<span class="long">Your plan: ${pl(mine.clusters.length, 'cluster')}, </span>${pl(rec.moves.length, 'shelter')}, ${people(rec.people)}`;
  $('pbnote').textContent = !MAY ? 'View only: nothing you choose here is saved.'
    : none && !mine.picks.length && world.homeless.length ? ''
    : none ? 'Choose a green school to make it a shelter.'
    : draft && !edit ? isSaved() ? 'This plan is saved, not activated yet.' : 'Another plan is already saved. You can activate this one, but not save it for later.' : '';
  $('keep').disabled = none || !!draft;
  $('act').disabled = none;
  $('keep').hidden = !!edit;
  $('act').hidden = !!edit;
  $('upd').hidden = !edit;
  $('upd').disabled = none || saving;
  for (const b of document.querySelectorAll('#planbar [data-dl]')) {
    b.hidden = !window.Exports || !MAY;
    b.disabled = none;
  }
  $('editing').hidden = !edit;
  $('ename').textContent = edit ? edit.name : '';
  $('dnote').hidden = !MAY || !draft || !!edit;
  $('dnote').innerHTML = draft ? `A plan by <b>${esc(draft.by)}</b> is saved and not activated yet. <a href="#draft">See it</a>` : '';
}

$('wipe').onclick = () => {
  if (!pressedAgain($('wipe'), 'Clear? Press again')) return;
  mine = { clusters: [], picks: [] };
  fresh = 0;
  save();
  render();
  say('Your plan is empty.');
  $('panel').focus();
};
$('more').onclick = () => {
  const open = $('planbar').classList.toggle('open');
  $('more').setAttribute('aria-expanded', open);
  $('more').textContent = open ? 'Less' : 'More';
};
// nothing stays hidden behind the bar that sticks to the bottom
new ResizeObserver(() => {
  const h = $('planbar').offsetHeight;
  document.documentElement.style.scrollPaddingBottom = h ? h + 12 + 'px' : '';
}).observe($('planbar'));
document.addEventListener('focusin', e => {
  const bar = $('planbar'), at = e.target;
  if (!bar.offsetHeight || bar.contains(at) || $('map').contains(at) || !at.matches(':focus-visible')) return;
  const under = at.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
  if (under > 0) scrollBy(0, under + 12);
});

function renderPlan() {
  if (!world) return;
  place();
  redraw($('panel'), chooser() + (sel ? clusterPanel(world.clusters[sel]) : overview()));
  planBar(recordOf(world, mine));
  if (map) map.set(mapState());
}

/* ---------- clusters page ---------- */
const CCOL = [['name', 'Cluster'], ['students', 'Students'], ['teach', 'Teaching'], ['can', 'Can be shelters'], ['open', 'Active shelters'],
  ['peopleMax', 'People it can house'], ['people', 'People housed now'], ['left', 'More students it can take']];
let csort = { k: 'name', d: 1 };
const clusterRows = () => Object.values(world.clusters).map(C => ({
  name: C.name, region: C.region, students: C.students, teach: C.teach.length, can: C.green.length, open: C.open.length,
  peopleMax: C.peopleMax, people: C.people, left: C.left
}));
const rowCells = (row, first) => `<td>${first}</td>` +
  CCOL.slice(1).map(([k, t]) => `<td class="num" data-l="${t}"><span>${f(row[k])}</span></td>`).join('');
const sortHead = (cols, now) => cols.map(([k, t], i) => {
  const at = now.k === k;
  return `<th class="${i ? 'num' : ''}" aria-sort="${at ? (now.d > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-k="h-${k}" data-sort="${k}">${t}<span aria-hidden="true">${at ? (now.d > 0 ? ' ▲' : ' ▼') : ''}</span></button></th>`;
}).join('');

function clusterTable() {
  if (!world) return;
  const all = clusterRows(), area = $('ca').value;
  const total = list => Object.fromEntries(CCOL.slice(1).map(([k]) => [k, list.reduce((t, r) => t + r[k], 0)]));
  redraw($('ct-th'), sortHead(CCOL, csort));
  $('tt-th').innerHTML = CCOL.map(([, t], i) => `<th class="${i ? 'num' : ''}">${i ? t : 'REO'}</th>`).join('');
  $('tt-tb').innerHTML = Object.entries(AREA).map(([a, label]) =>
    `<tr>${rowCells(total(all.filter(r => r.region === a)), label)}</tr>`).join('') + `<tr class="tot">${rowCells(total(all), 'All of Lebanon')}</tr>`;
  const rows = all.filter(r => !area || r.region === area).sort((a, b) =>
    (csort.k === 'name' ? naturally(a.name, b.name) : a[csort.k] - b[csort.k]) * csort.d || naturally(a.name, b.name));
  $('cn').textContent = pl(rows.length, 'cluster');
  redraw($('ct-tb'), rows.map(r =>
    `<tr>${rowCells(r, `<button type="button" class="link" data-k="m-${esc(r.name)}" data-go="${esc(r.name)}" aria-label="Show ${esc(r.name)} on the map">${esc(r.name)}</button>`)}</tr>`).join(''));
}
$('ct-th').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = b.dataset.sort;
  csort = csort.k === k ? { k, d: -csort.d } : { k, d: k === 'name' ? 1 : -1 };
  clusterTable();
};
$('ct-tb').onclick = e => {
  const b = e.target.closest('button[data-go]');
  if (!b) return;
  const name = b.dataset.go;
  location.hash = 'plan';
  setTimeout(() => { select(name); $('cpick').focus({ preventScroll: true }); }, 80);
};
$('ca').onchange = clusterTable;

/* ---------- war areas page ---------- */
let wmap = null, warFit = false;
const redList = () => redEdit || saved;
const isRed = code => redList().includes(code);

function warText(list) {
  if (!ground) return pl(list.length, 'village');
  const red = new Set(list), groups = {};
  for (const v of ground.villages) if (v.cz && red.has(v.i)) (groups[v.cz] ??= []).push(v.n || 'unnamed village');
  const whole = c => ground.villages.filter(v => v.cz === c).length;
  return Object.entries(groups).map(([c, n]) => (n.length === whole(c) ? `all of ${c}` : `${n.length > 6 ? n.length + ' villages' : n.join(', ')} in ${c}`)).join('; ') || 'none';
}

// people who were in a shelter when its village became a war area
function heldList() {
  const red = warIds(saved);
  const out = new Map(world.lost.map(e => [e.id, { id: e.id, n: e.people }]));
  for (const s of D) {
    if (red.has(s.id) && !out.has(s.id) && rawStatus(s) === 'occ' && s.hk) out.set(s.id, { id: s.id, n: s.hk, est: true });
  }
  return [...out.values()];
}
const heldRow = e => {
  const s = by[e.id];
  return `<li><b>${ar(s)}</b> in ${esc(villageByCode.has(s.vi) ? villageFull(s.vi) : s.c)}: <b>${e.est ? 'about ' : ''}${people(e.n)}</b></li>`;
};

function setWar(list, message, at = 'pmsg') {
  if (!ADMIN) return;
  const next = [...new Set(list)].sort();
  if (!redEdit) red0 = saved;
  redEdit = next.join() === saved.join() ? null : next;
  $('pmsg').textContent = $('wh').textContent = '';
  renderWar();
  if (message) $(at).textContent = message;
}

// how many schools share building h in days, in a given situation
function parts(w, h) {
  const slots = [...(students(by[h]) ? [0] : []), ...Object.values(w.placed).filter(q => q.h === h).map(q => q.slot)];
  return slots.length ? Math.min(3, Math.max(new Set(slots).size, Math.max(...slots) + 1)) : 0;
}
// teaching buildings that stay and get other days between two situations, in words
function newDays(was, next) {
  const hosts = [...new Set([...Object.values(was.placed), ...Object.values(next.placed)].map(q => q.h))].sort((a, b) => a - b);
  return hosts.filter(h => was.clusters[clusterOf(by[h])].role[h] === 'blue' && next.clusters[clusterOf(by[h])].role[h] === 'blue' && parts(was, h) !== parts(next, h))
    .map(h => `${by[h].n} (${h}), from ${Engine.WAY[parts(was, h)]} to ${Engine.WAY[parts(next, h)]}`);
}
let sumKey = '', sumText = '', sumDays = [];
function warSummary() {
  if (!redEdit) return '';
  const key = redEdit.join() + '|' + worldKey;
  if (key === sumKey) return sumText;
  const was = warIds(saved), is = warIds(redEdit);
  const shut = D.filter(s => s.lv !== 'W' && is.has(s.id) && !was.has(s.id));
  const back = D.filter(s => s.lv !== 'W' && was.has(s.id) && !is.has(s.id)).length;
  // the situation after saving, worked out like everywhere else
  const next = buildWorld(plans, { war: redEdit });
  const counted = (w, s) => w.clusters[clusterOf(s)].role[s.id] !== 'war';
  const sum = list => list.reduce((t, s) => t + students(s), 0);
  const gone = sum(D.filter(s => counted(world, s) && !counted(next, s))), again = sum(D.filter(s => !counted(world, s) && counted(next, s)));
  const inside = shut.reduce((t, s) => t + (world.shelters[s.id] ? world.shelters[s.id].people : rawStatus(s) === 'occ' ? s.hk || 0 : 0), 0);
  const had = new Set(world.homeless.map(g => g.id)), lostNow = next.homeless.filter(g => !had.has(g.id)).map(g => by[g.id]);
  const none = lostNow.filter(s => next.clusters[clusterOf(s)].problem.includes(s.id));
  sumDays = newDays(world, next);
  sumKey = key;
  const say = [];
  if (shut.length || !back) say.push(`Saving closes ${pl(shut.length, 'school')}, with ${people(inside)} in shelters there. ${pl(gone, 'student is', 'students are')} no longer counted. If they had moved to another building, their places there become free.`);
  if (back) say.push(`Saving reopens ${pl(back, 'school')}. ${pl(again, 'student is', 'students are')} counted again.`);
  if (lostNow.length) say.push(`${pl(lostNow.length, 'school needs', 'schools need')} a new place, with ${pl(sum(lostNow), 'student')}.` +
    (none.length ? ` No building can take ${none.length === lostNow.length ? 'them' : f(none.length) + ' of them'} now${none.length === lostNow.length ? '' : `, with ${pl(sum(none), 'student')}`}.` : ''));
  if (sumDays.length) say.push(`${pl(sumDays.length, 'building gets', 'buildings get')} other days. Tell the schools there: ${sumDays.join('; ')}.`);
  if (inside) say.push('The site does not move people in shelters: they choose where to go.');
  sumText = say.join(' ');  return sumText;
}

function warMapState() {
  const red = warIds(redList());
  const schools = [];
  for (const C of Object.values(world.clusters)) {
    for (const s of C.schools) {
      const role = red.has(s.id) || s.lv === 'W' ? 'war' : C.role[s.id] === 'war' ? 'blue' : C.role[s.id];
      schools.push({ id: s.id, x: s.x, y: s.y, cluster: C.name, role, label: `${s.n} (${s.id}). ${ROLE[role]}.`, tip: `<b>${ar(s)}</b><br>${ROLE[role]}`, can: false });
    }
  }
  return { mode: 'villages', clusters: [], schools, arrows: [], war: new Set(redList()), note: innerWidth < 600 ? '' : levelsText(), dim: false };
}

function renderWar() {
  if (!world || $('v-war').hidden) return;
  const red = new Set(redList()), was = new Set(saved);
  const add = [...red].filter(x => !was.has(x)), del = [...was].filter(x => !red.has(x));
  const n = add.length + del.length;
  redraw($('pch'), [
    ...add.map(c => `<button type="button" data-k="v${esc(c)}" data-v="${esc(c)}" aria-label="Do not mark ${esc(villageName(c))}">${esc(villageName(c))} ×</button>`),
    ...del.map(c => `<button type="button" data-k="b${esc(c)}" data-b="${esc(c)}" aria-label="Keep ${esc(villageName(c))} red">${esc(villageName(c))}, no longer red ×</button>`)
  ].slice(0, 12).join('') + (n > 12 ? `<span class="m">and ${f(n - 12)} more</span>` : ''));
  $('wbar').hidden = !ADMIN;
  $('wsave').disabled = $('wx').disabled = !n;
  $('wn').textContent = n ? `You changed ${pl(n, 'village')}. Nothing is saved yet.` : 'No change yet. Tap a village on the map, search for it, or choose a whole caza.';
  $('wsum').textContent = warSummary();
  $('rnow').textContent = `Red now: ${warText(saved)}.`;
  const held = heldList();
  $('rheld').hidden = !held.length;
  $('rhl').innerHTML = held.map(heldRow).join('');
  if (wmap) {
    wmap.set(warMapState());
    if (!warFit) {
      warFit = true;
      wmap.fit(saved.length ? { villages: saved } : 'all');
    }
  }
}

const named = v => `${v.n || 'Unnamed village'}, ${v.cz}`;
function tapVillage(code) {
  const v = villageByCode.get(code);
  if (!v) return;
  if (!ADMIN) {
    $('wh').textContent = `${named(v)}${isRed(code) ? ' is in the war area' : ' is not in the war area'}. Only an administrator can change the war areas.`;
    return;
  }
  const on = isRed(code);
  setWar(on ? redList().filter(x => x !== code) : [...redList(), code], on ? `${named(v)} unmarked.` : `${named(v)} marked as war area. About ${f(v.r)} residents.`, 'wh');
}
$('pq').oninput = e => {
  const q = e.target.value.trim().toLowerCase();
  const v = ground?.villages.find(v => v.n && named(v).toLowerCase() === q);
  if (!v) return;
  e.target.value = '';
  wmap.fit({ villages: [v.i] });
  if (ADMIN && isRed(v.i)) {
    $('pmsg').innerHTML = `<b>${esc(named(v))}</b> is already a war area. <button type="button" id="unred" data-c="${esc(v.i)}">Unmark it</button>`;
    $('unred').focus();
  } else if (ADMIN) setWar([...redList(), v.i], `${named(v)} marked as war area. About ${f(v.r)} residents.`);
  else $('pmsg').textContent = `${named(v)}${isRed(v.i) ? ' is in the war area' : ' is not in the war area'}.`;
};
$('pmsg').onclick = e => {
  if (e.target.id !== 'unred') return;
  const v = villageByCode.get(e.target.dataset.c);
  setWar(redList().filter(x => x !== v.i), `${named(v)} unmarked. Press Save war areas to keep it.`);
  $('wsave').focus();
};
$('pq').onkeydown = e => {
  if (e.key !== 'Enter' || !ground) return;
  e.preventDefault();
  const q = e.target.value.trim().toLowerCase();
  if (!q) return;
  const found = ground.villages.filter(v => v.n && v.n.toLowerCase().startsWith(q));
  if (found.length === 1) {
    e.target.value = named(found[0]);
    $('pq').oninput(e);
  } else {
    $('pmsg').textContent = found.length ? `${found.length} villages start with "${e.target.value}". Choose one from the list.`
      : /[\u0600-\u06ff]/.test(q) ? 'Village names here are in English letters.' : `No village starts with "${e.target.value}".`;
  }
};
$('pc').onchange = e => {
  const c = e.target.value;
  if (!c || !ground) return;
  const codes = ground.villages.filter(v => v.cz === c).map(v => v.i);
  wmap.fit({ villages: codes });
  if (ADMIN) setWar([...redList(), ...codes], `All of ${c} marked as war area.`);
};
$('pch').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.v) setWar(redList().filter(x => x !== b.dataset.v), 'Village removed.');
  else setWar([...redList(), b.dataset.b], 'Village stays red.');
  ($('wsave').disabled ? $('pq') : $('wsave')).focus();
};
$('wx').onclick = () => {
  redEdit = null;
  $('pc').value = '';
  renderWar();
  $('pmsg').textContent = 'Your changes were removed.';
  $('pq').focus();
};
$('wsave').onclick = async () => {
  if (!redEdit) return;
  const war = [...redEdit];
  warSummary();
  const days = sumDays;
  hold('wbar', true);
  try {
    const r = await S.api('/war', { war, from: saved });
    redEdit = null;
    $('pc').value = '';
    hold('wbar', false);
    await show(r.state);
    renderWar();
    $('pmsg').textContent = 'Saved. Everyone now sees these war areas.' + (days.length ? ' Tell the schools in these buildings that their days changed: ' + days.join('; ') + '.' : '');
    toast('War areas saved.');
  } catch (x) {
    hold('wbar', false);
    if (x.code === 'war_changed') {
      await syncNow(); // the unsaved changes are kept on top of the new war areas
      renderWar();
      $('pmsg').textContent = S.say(x);
      return toast(S.say(x), true);
    }
    renderWar();
    failed(x, 'The war areas were not saved. Try again.');
  }
};

// the pop-up: once for each shelter and person using the site; again if the village is unmarked and marked later
let told = [];
try {
  const l = JSON.parse(localStorage.getItem(TOLD_KEY) || '[]');
  if (Array.isArray(l)) told = l;
} catch {}
const setTold = l => {
  told = l;
  try { localStorage.setItem(TOLD_KEY, JSON.stringify(l)); } catch {}
};
function tell() {
  if (!ready || !world || document.querySelector('dialog[open]')) return;
  const key = e => e.id + ':' + e.n;
  const list = heldList(), news = list.filter(e => !told.includes(key(e))), ids = list.map(key).sort();
  if (!news.length) {
    if (ids.join() !== told.join()) setTold(ids);
    return;
  }
  const sum = news.reduce((t, e) => t + e.n, 0);
  $('hs').textContent = `We had ${news.some(e => e.est) ? 'about ' : ''}${people(sum)} in ${pl(news.length, 'shelter')} in this area.`;
  $('hl').innerHTML = news.map(heldRow).join('');
  $('hx').onclick = () => { setTold(ids); $('hd').close(); };
  $('hd').onclose = () => setTold(ids);
  $('hd').showModal();
  $('hx').focus();
}

/* ---------- schools page ---------- */
const SCOL = [['n', 'School'], ['a', 'District'], ['lv', 'Level'], ['st', 'Students'], ['cap', 'Places per shift'], ['rm', 'Classrooms'],
  ['hk', 'Housed in May 2026'], ['w', 'Works and damage'], ['now', 'Role now'], ['av', 'Availability']];
const SNUM = ['st', 'cap', 'rm', 'hk'];
const PAGE = 20;
let sort = { k: 'st', d: -1 }, page = 0;
const roleOf = s => world.clusters[clusterOf(s)].role[s.id];

function schoolRow(s) {
  const C = world.clusters[clusterOf(s)], role = C.role[s.id];
  const shelter = world.shelters[s.id];
  const village = villageByCode.get(s.vi)?.n;
  const none = '<span class="m">No data</span>';
  const small = t => `<span class="m vil">${t}</span>`;
  const why = role === 'blue' || role === 'grey' ? reason(C, s) : shelter ? `Houses ${people(shelter.people)}.` : role === 'war' ? 'Out of the plan.' : '';
  const cell = [
    ar(s) + (village ? small(esc(village)) : ''),
    esc(s.c) + small(`Cluster ${esc(clusterOf(s))}`),
    levelName(s.lv),
    f(students(s)) + (s.pm ? small(`${f(s.pm)} afternoon`) : ''),
    s.cap ? f(s.cap) : none,
    s.rm ? s.rm + (s.est ? small('estimate') : '') : none,
    s.hk ? f(s.hk) + small(s.hf ? 'full' : 'had room') : '<span class="m">No record</span>',
    `<span class="wk">${s.w ? esc(s.w) : '<span class="m">None recorded</span>'}</span>${s.dm ? small(`${DAMAGE[s.dm]} damage`) : ''}`,
    `<span class="role">${mark(role, 22)}<b>${ROLE[role]}</b></span>${why ? `<span class="m vil wk">${esc(why)}</span>` : ''}`,
    `<select id="s${s.id}" data-id="${s.id}" aria-label="Availability of school ${s.id}"${ADMIN ? '' : ' disabled'}>${Object.entries(AVAIL).map(([k, v]) => `<option value="${k}"${rawStatus(s) === k ? ' selected' : ''}>${v}</option>`).join('')}</select>`
  ];
  return `<tr>${cell.map((c, i) => `<td class="${SNUM.includes(SCOL[i][0]) ? 'num' : ''}" data-l="${SCOL[i][1]}"><span>${c}</span></td>`).join('')}</tr>`;
}

function schoolTable() {
  if (!world) return;
  const q = $('q').value.trim(), a = $('fa').value, l = $('fl').value, n = $('fn').value;
  const low = q.toLowerCase();
  const found = s => !q || s.n.includes(q) || String(s.id).startsWith(q) ||
    (villageByCode.get(s.vi)?.n || '').toLowerCase().includes(low) || clusterOf(s).toLowerCase() === low;
  const value = {
    n: s => s.n, a: s => s.c, lv: s => s.lv, st: students, cap: s => s.cap || 0, rm: s => s.rm || 0, hk: s => s.hk || 0,
    w: s => (s.w ? (s.w.includes('major') ? 'a' : s.w.includes('minor') ? 'b' : 'c') : 'z'), now: roleOf, av: rawStatus
  }[sort.k];
  const rows = D.filter(s => found(s) && (!a || (a.length === 1 ? s.a === a : s.c === a)) && (!l || s.lv === l) &&
    (!n || (AVAIL[n] ? rawStatus(s) === n : roleOf(s) === n))
  ).sort((x, y) => {
    const p = value(x), z = value(y);
    return (typeof p === 'string' ? p.localeCompare(z, 'ar') : p - z) * sort.d || x.id - y.id;
  });
  const total = rows.length, pages = Math.max(1, Math.ceil(total / PAGE));
  page = Math.min(page, pages - 1);
  $('count').textContent = `${pl(total, 'school')}${total < D.length ? ` of ${f(D.length)}` : ''}`;
  $('clear').hidden = !(q || a || l || n);
  $('pg').textContent = `Page ${page + 1} of ${pages}`;
  $('prev').disabled = !page;
  $('next').disabled = page >= pages - 1;
  $('pager').hidden = pages < 2;
  redraw($('th'), sortHead(SCOL, sort).replace(/class="num"/g, '').replace(/<th class=""/g, '<th'));
  redraw($('tb'), rows.slice(page * PAGE, page * PAGE + PAGE).map(schoolRow).join('') ||
    '<tr class="none"><td colspan="10"><b>No school matches these filters.</b></td></tr>');
}
$('th').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = b.dataset.sort;
  sort = sort.k === k ? { k, d: -sort.d } : { k, d: SNUM.includes(k) ? -1 : 1 };
  schoolTable();
};
$('clear').onclick = () => {
  for (const i of ['q', 'fa', 'fl', 'fn']) $(i).value = '';
  page = 0;
  schoolTable();
  $('q').focus();
};
$('prev').onclick = () => { page--; schoolTable(); };
$('next').onclick = () => { page++; schoolTable(); };
$('q').oninput = $('fa').onchange = $('fl').onchange = $('fn').onchange = () => { page = 0; schoolTable(); };
$('tb').onchange = async e => {
  const id = e.target.dataset.id, v = e.target.value;
  e.target.disabled = true;
  try {
    const before = world, had = new Set(world.homeless.map(g => g.id)), r = await S.api('/status', { id, v });
    await show(r.state);
    const lost = world.homeless.filter(g => !had.has(g.id));
    const days = newDays(before, world);
    toast('Availability saved.' + (days.length ? ' Days changed, tell the schools there: ' + days.join('; ') + '.' : '') + (lost.length ? ` ${pl(lost.length, 'school that moved there needs', 'schools that moved there need')} a new place. Open cluster ${clusterOf(by[id])}.` : ''), lost.length > 0);
  } catch (x) {
    toast(S.say(x, 'That change was not saved. Try again.'), true);
  }
  schoolTable();
  ($('s' + id) || $('q')).focus();
};

/* ---------- saving: shared pieces ---------- */
let syncing = null, ticket = 0, saving = false;
const AGAIN = ['retest', 'stale', 'draft_exists', 'draft_changed', 'no_draft', 'not_latest', 'locked', 'recheck', 'levels'];
function failed(x, other, box, line) {
  console.error(x);
  const message = S.say(x, other);
  if (box && $(box).open) $(line).textContent = message;
  else toast(message, true);
  if (AGAIN.includes(x.code)) sync();
}
const hold = (box, on) => { for (const b of $(box).querySelectorAll('button')) b.disabled = on; };
for (const i of ['kd', 'cd', 'rd', 'ld']) {
  $(i).oncancel = e => { if ([...$(i).querySelectorAll('button')].every(b => b.disabled)) e.preventDefault(); };
}
const mayChange = () => draft && (ADMIN || draft.byId === S.user.id);
// taken from the server's list, also when a plan in it cannot be read here
const lastId = () => listed.at(-1)?.id || '';
const unread = () => listed.map((e, i) => (e.plan ? 0 : i + 1)).filter(Boolean);
const unreadText = n => `Plan ${n} cannot be shown by this version. Tell the administrator of the site.`;
const newId = () => 's' + [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');
const planName = () => ('Shelters in ' + (mine.clusters.length > 3 ? mine.clusters.length + ' clusters' : mine.clusters.join(', '))).slice(0, 80);
// the choices behind the plan, saved with a plan so that it can be built again
const setNow = () => ({ seq: [], war: [], levels: levels(), three: three(), clusters: mine.clusters, picks: mine.picks });
// what is sent to the server, or null with a message when it cannot be sent
function toSend() {
  const rec = recordOf(world, mine);
  const problems = Engine.check(rec);
  if (problems.length || isEmpty(rec)) {
    toast(problems[0] ? `The plan has a problem: ${problems[0]}.` : 'Choose a school first.', true);
    return null;
  }
  if (JSON.stringify(setNow()).length > 20000) {
    toast('This plan has too many schools to save at once. Make two smaller plans.', true);
    return null;
  }
  return rec;
}
// what must be the same to activate a saved plan: everything in the plan except its number and time
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sorted(v[k])])) : v;
const gist = ({ id, at, ...p }) => JSON.stringify(sorted(p));

/* ---------- what a plan record does, school by school ---------- */
// rows of one move (one per shift) put together: host, days slot, students, desk note
function goTo(rows) {
  const m = new Map();
  for (const g of rows) {
    const key = g.h + ':' + g.slot;
    const e = m.get(key) || m.set(key, { h: g.h, slot: g.slot, n: 0, desk: 0 }).get(key);
    e.n += g.n;
    e.desk = e.desk || g.desk;
  }
  return [...m.values()];
}
let listKey = '', listHtml = '', listWithout = []; // listWithout: schools of these clusters with no place after the plan
function planList(rec) {
  const key = gist(rec) + worldKey;
  if (key === listKey) return listHtml;
  const after = buildWorld([...plans, rec], { levels: rec.levels, three: rec.three });
  const days = (h, slot) => {
    const slots = new Set(students(by[h]) ? [0] : []);
    for (const q of Object.values(after.placed)) if (q.h === h) slots.add(q.slot);
    const n = Math.min(3, Math.max(slots.size, slot + 1, slots.size ? Math.max(...slots) + 1 : 1));
    return `${Engine.WAY[n]}, ${Engine.DAYS[n][slot]}`;
  };
  const going = g => `<small>${pl(g.n, 'student')} to ${ar(by[g.h])}: ${days(g.h, g.slot)}</small>` +
    (g.desk ? '<small class="warn">Check the desks first.</small>' : '');
  const groups = new Map();
  const group = id => groups.get(clusterOf(by[id])) || groups.set(clusterOf(by[id]), { shelters: [], again: new Map() }).get(clusterOf(by[id]));
  for (const m of rec.moves) group(m.id).shelters.push(m);
  for (const g of rec.stu) {
    const again = group(g.home).again;
    (again.get(g.home) || again.set(g.home, []).get(g.home)).push(g);
  }
  // schools that get other days because of this plan, and schools that still have no place after it

  const hosts = [...new Set([...rec.moves.flatMap(m => m.go), ...rec.stu].map(g => g.h))];
  const changed = hosts.filter(h => parts(world, h) && parts(world, h) !== parts(after, h)).map(h => {
    const there = Object.entries(world.placed).filter(([id, q]) => q.h === h && after.placed[id]?.h === h).sort((a, b) => a[1].slot - b[1].slot);
    return `<li><b>${ar(by[h])}</b>: from ${Engine.WAY[parts(world, h)]} to ${Engine.WAY[parts(after, h)]}` +
      (students(by[h]) ? `<small>Its own students: ${Engine.DAYS[parts(after, h)][0]}</small>` : '') +
      there.map(([id, q]) => `<small>${ar(by[id])}, already there: ${Engine.DAYS[parts(after, h)][q.slot]}</small>`).join('') + '</li>';
  });
  listWithout = after.homeless.filter(g => (rec.clusters || []).includes(clusterOf(by[g.id])));
  const without = listWithout.map(g => ar(by[g.id]));
  const others = (without.length ? `<p class="warn">Still without a place after this plan: ${without.join(', ')}.</p>` : '') +
    (changed.length ? `<h3>New days for schools already in these buildings</h3><p class="m">Tell them before the students move.</p><ul>${changed.join('')}</ul>` : '');
  listKey = key;
  listHtml = [...groups].sort((a, b) => naturally(a[0], b[0])).map(([name, g]) => {
    const total = g.shelters.reduce((t, m) => t + m.people, 0);
    const shelters = g.shelters.map(m => `<li><b>${ar(by[m.id])}</b>: shelter for ${people(m.people)}${m.go.length ? goTo(m.go).map(going).join('') : '<small>No students to move.</small>'}</li>`);
    const again = [...g.again].map(([id, rows]) => `<li><b>${ar(by[id])}</b>: moves again${goTo(rows).map(going).join('')}</li>`);
    return `<h3>${esc(name)}: ${pl(g.shelters.length, 'shelter')}, ${people(total)}</h3><ul>${shelters.join('')}${again.join('')}</ul>`;
  }).join('') + others;
  return listHtml;
}
// the stored plan of the saved draft, asked for once
let stored = { key: '', plan: null };
let refused = ''; // the saved plan that the server did not accept because something had changed
const savedStale = () => !!draft && !!world && (refused === draft.id + ':' + draft.rev || (draft.base || '') !== lastId() || JSON.stringify([draft.set?.levels, draft.set?.three]) !== JSON.stringify([levels(), three()]) ||
  (!!stored.plan && known(stored.plan) && gist(recordOf(world, tidyPlan(draft.set))) !== gist(stored.plan)));
function draftList() {
  const key = draft ? draft.id + ':' + draft.rev : '';
  if (key !== stored.key) {
    stored = { key, plan: null };
    if (key) {
      S.api('/draft').then(r => {
        if (stored.key !== r.id + ':' + r.rev) return;
        stored.plan = r.plan;
        draftPage();
      }).catch(e => { console.error(e); stored.key = ''; });
    }
  }
  const p = stored.plan;
  $('dplan').hidden = !p || savedStale();
  $('dplan').innerHTML = !p ? '' : known(p) && world ? '<h2>What this plan does</h2>' + planList(p)
    : '<p class="warn">This plan cannot be shown by this version. Tell the administrator of the site.</p>';
}

/* ---------- one box for activating, from the screen or a saved plan ---------- */
let yes = null;
function ask(rec, title, button, go) {
  const moving = rec.moves.reduce((t, m) => t + m.n, 0) + rec.stu.reduce((t, g) => t + g.n, 0);
  $('ct').textContent = title;
  $('cy').textContent = button;
  $('cs').textContent = `${rec.where ? rec.where + ': ' : ''}${rec.moves.length ? `${people(rec.people)}. ${pl(rec.moves.length, 'school becomes a shelter', 'schools become shelters')}` : 'No new shelter. Schools that lost their place get a new one'}. ${pl(moving, 'student moves', 'students move')}.`;
  $('cl').innerHTML = planList(rec);
  $('cl').scrollTop = 0;
  const n = listWithout.reduce((t, g) => t + students(by[g.id]), 0);
  $('cw').hidden = !listWithout.length;
  $('cwt').innerHTML = listWithout.length ? `${pl(n, 'student has', 'students have')} no place after this plan: ${listWithout.map(g => ar(by[g.id])).join(', ')}.` : '';
  $('cwk').checked = false;
  $('cwk').required = listWithout.length > 0;
  $('ce').textContent = '';
  yes = go;
  hold('cd', false);
  $('cd').showModal();
  $('cx').focus();
}
$('cx').onclick = () => $('cd').close();
$('cf').onsubmit = async e => {
  e.preventDefault();
  hold('cd', true);
  try {
    await yes();
    $('cd').close();
  } catch (x) {
    hold('cd', false);
    if (x.code === 'recheck' && draft) { refused = draft.id + ':' + draft.rev; draftPage(); }
    failed(x, 'The plan was not activated. Try again.', 'cd', 'ce');
    $('cy').disabled = AGAIN.includes(x.code);
  }
};
// the server accepted a new plan; "own" when it is the plan on screen
async function activated(r, message, own) {
  if (own) mine = { clusters: [], picks: [] };
  fresh = 0;
  save();
  await show(r.state);
  render();
  toast(message);
}
// the plan on screen is the saved one: then the saved one is activated, and no copy of it stays behind
const isSaved = () => mayChange() && JSON.stringify(tidyPlan(draft.set)) === JSON.stringify(tidyPlan(mine));
$('act').onclick = () => {
  const rec = toSend();
  if (!rec) return;
  if (isSaved()) return activateSaved($('act'));
  const base = lastId(), was = gist(rec);
  ask(rec, 'Activate this plan?', 'Activate plan', async () => {
    await take(await S.api('/state'));
    if (base !== lastId() || gist(recordOf(world, mine)) !== was) throw { code: 'retest' };
    return activated(await S.api('/plans', { plan: rec, base, status: stat }), 'Plan activated and archived. You can download it from Activated.', true);
  });
};
async function activateSaved(b) {
  b.disabled = true;
  $('dmsg').hidden = true;
  try {
    await take(await S.api('/state'));
    const r = await S.api('/draft'), d = draft;
    if (!d || d.id !== r.id || d.rev !== r.rev) throw { code: 'draft_changed' };
    const again = recordOf(world, tidyPlan(d.set));
    if (d.base !== lastId() || gist(again) !== gist(r.plan)) recheck();
    else {
      ask(r.plan, 'Activate this plan?', 'Activate plan', async () => {
        const a = await S.api('/draft/activate', { id: r.id, rev: r.rev });
        const own = isSaved() || (!!edit && edit.id === r.id);
        edit = null;
        await activated(a, 'Plan activated and archived. You can download it from Activated.', own);
      });
    }
  } catch (x) {
    if (x.code === 'recheck') recheck();
    else failed(x, 'The saved plan could not be checked. Try again.');
  }
  b.disabled = false;
}
function recheck() {
  if ($('v-draft').hidden) location.hash = 'draft';
  $('dmsg').innerHTML = `<p>${esc(S.say({ code: 'recheck' }))}</p><p class="btn"><button type="button" class="go" id="again">Open and check again</button></p>`;
  $('dmsg').hidden = false;
  $('again')?.focus();
}
function openDraft() {
  const d = draft;
  if (!d) return;
  const was = mine;
  mine = tidyPlan(d.set);
  cleanPlan();
  if (isEmpty(recordOf(world, mine))) {
    mine = was;
    save();
    $('dmsg').innerHTML = '<p>Nothing of this saved plan can be chosen any more. Its schools are already shelters, or the situation changed. Delete it, then make a new plan.</p>';
    $('dmsg').hidden = false;
    return $('ddel')?.focus();
  }
  edit = { id: d.id, rev: d.rev, name: d.name };
  $('dmsg').hidden = true;
  const first = mine.clusters.find(hasCluster) || '';
  location.hash = 'plan';
  setTimeout(() => {
    render();
    select(first, false);
    $('planbar').scrollIntoView({ block: 'nearest' });
    $('upd').focus({ preventScroll: true });
  }, 80);
}
$('dmsg').onclick = e => { if (e.target.id === 'again') openDraft(); };

/* ---------- saved plan page ---------- */
function draftPage() {
  if (!MAY) return;
  draftList();
  const d = draft;
  $('dcnt').textContent = d ? ' (1)' : '';
  const stale = savedStale();
  redraw($('dlog'), d ? `<li><span><b>${esc(d.name)}</b><br><span class="m">Saved by ${esc(d.by)}, ${when(d.at)}${d.editedBy ? `, changed by ${esc(d.editedBy)}` : ''}. ${people(d.people)}, ${pl(d.schools, 'school')} to open.</span><br>
      <b>Not activated yet</b>
      ${stale ? '<br><span class="warn">The situation has changed since it was saved, so its places and days may be wrong. Open it, check it and save it again.</span>' : ''}
      ${mayChange() ? '' : `<br><span class="m">Only ${esc(d.by)} or an administrator can change or activate it.</span>`}</span>
      <span class="btn">${mayChange() ? '<button type="button" id="dopen">Open and change</button><button type="button" id="ddel">Delete</button><button type="button" class="go" id="dok">Activate</button>' : ''}</span></li>`
    : `<li class="none">${ready ? '<b>No plan is saved.</b><p>Choose shelters on the Plan page, then press Save for later or Activate this plan.</p><a class="btnl" href="#plan">Go to the plan</a>' : '<b>Loading the saved plan.</b>'}</li>`);
}$('dlog').onclick = async e => {
  const b = e.target.closest('button');
  if (!b || !draft) return;
  const d = draft;
  if (b.id === 'dopen') return openDraft();
  if (b.id === 'dok') return activateSaved(b);
  if (!pressedAgain(b, 'Delete? Press again')) return;
  b.disabled = true;
  const was = edit;
  edit = null;
  try {
    await show((await S.api('/draft/delete', { id: d.id })).state);
    render();
    toast('Saved plan deleted.');
  } catch (x) {
    edit = was;
    b.disabled = false;
    failed(x, 'The saved plan was not deleted. Try again.');
  }
};
$('stop').onclick = () => {
  edit = null;
  renderPlan();
  toast('You stopped changing it. The saved plan is the same as before.');
};
$('upd').onclick = async () => {
  const w = edit, rec = w && toSend();
  if (!rec) return;
  saving = true;
  renderPlan();
  try {
    const r = await S.api('/draft/update', { id: w.id, rev: w.rev, name: w.name, set: setNow(), plan: rec, base: lastId() });
    edit = null;
    saving = false;
    await show(r.state);
    render();
    toast('Changes saved. The plan is not activated yet.');
  } catch (x) {
    saving = false;
    renderPlan();
    failed(x, 'The changes were not saved. Try again.');
  }
};
let keepId = '';
$('keep').onclick = () => {
  const rec = toSend();
  if (!rec) return;
  keepId = newId();
  $('ke').textContent = '';
  $('kn').value = planName();
  $('ks').textContent = rec.moves.length ? `${people(rec.people)} in ${pl(rec.moves.length, 'shelter')}, ${rec.where}.` : `New places for schools in ${rec.where}. No new shelter.`;
  hold('kd', false);
  $('kd').showModal();
  $('kn').select();
};
$('kx').onclick = () => $('kd').close();
$('kf').onsubmit = async e => {
  e.preventDefault();
  const rec = toSend();
  if (!rec) return $('kd').close();
  hold('kd', true);
  try {
    const r = await S.api('/draft', { id: keepId, name: $('kn').value, set: setNow(), plan: rec, base: lastId() });
    $('kd').close();
    await show(r.state);
    render();
    toast('Plan saved. It is not activated yet: you find it under Saved plan.');
    hold('kd', false);
  } catch (x) {
    hold('kd', false);
    failed(x, 'The plan was not saved. Try again.', 'kd', 'ke');
  }
};

/* ---------- activated plans ---------- */
// one school per line; a long list is folded
function schoolLines(p, i) {
  const rows = p.moves.filter(m => by[m.id]).map(m => `<li>${ar(by[m.id])}: ${people(m.people)}</li>`);
  if (!rows.length) return '<span class="m">No new shelter</span>';
  const list = `<ul class="schools">${rows.join('')}</ul>`;
  return rows.length > 6 ? `<details${openList.has(p.id) ? ' open' : ''} data-plan="${p.id}"><summary data-k="d${i}">Show all ${f(rows.length)} schools</summary>${list}</details>` : list;
}
const openList = new Set();
function log() {
  $('cnt').textContent = listed.length ? ` (${listed.length})` : '';
  const shelters = world ? Object.values(world.shelters) : [];
  const total = shelters.reduce((t, p) => t + p.people, 0);
  $('store').textContent = plans.length
    ? `${pl(total, 'person is', 'people are')} in ${pl(shelters.length, 'school')} now. Each plan starts from where the one before left everyone.${ADMIN ? ' Plans are removed from the latest backwards: an older plan cannot be removed before the ones after it.' : ''}`
    : '';
  const bad = unread();
  for (const e of document.querySelectorAll('.unread')) {
    e.hidden = !bad.length;
    e.innerHTML = bad.map(n => `<span>${unreadText(n)}</span>`).join('<br>');
  }
  const files = MAY && !!window.Exports;
  $('dln').hidden = !files;
  redraw($('log'), listed.map(({ id, plan: p }, i) => {
    const get = (kind, name) => `<button type="button" data-dl="${kind}" data-p="${i}" data-k="${kind}${i}" aria-label="Download plan ${i + 1} as ${name}">${name}</button>`;
    const remove = i === listed.length - 1 && ADMIN && !locked.includes(id) ? '<button type="button" data-u="1" data-k="rm">Remove</button>' : '';
    const carried = locked.includes(id) ? ', <b>Carried out</b>' : '';
    if (!p) return `<li><span><b>${unreadText(i + 1)}</b>${carried}</span><span class="btn">${remove}</span></li>`;
    const moving = (p.stu || []).reduce((a, g) => a + g.n, 0) + p.moves.reduce((a, m) => a + (m.n || 0), 0);
    const who = p.approvedBy && p.approvedBy !== p.by ? `, by ${esc(p.by)}, activated by ${esc(p.approvedBy)}` : p.by ? `, activated by ${esc(p.by)}` : '';
    return `<li><div><b>Plan ${i + 1}: ${people(p.people)}</b>${p.where ? ', ' + esc(p.where) : ''}, ${when(p.at)}${who}${carried}
      ${schoolLines(p, i)}${moving ? `<p class="m">${pl(moving, 'student moves', 'students move')}.</p>` : ''}</div>
      <span class="btn">${files ? get('pdf', 'PDF') + get('xlsx', 'Excel') : ''}${remove}</span></li>`;
  }).join('') || `<li class="none"><b>${ready ? 'No plan activated yet.' : 'Loading the plans.'}</b><p>${ready ? 'When a plan is activated, its schools are marked as shelters and the next plan works around them.' : ''}</p>${ready ? '<a class="btnl" href="#plan">Go to the plan</a>' : ''}</li>`);
}
$('log').addEventListener('toggle', e => {
  const id = e.target.dataset.plan;
  if (!id) return;
  if (e.target.open) openList.add(id);
  else openList.delete(id);
}, true);
let removing = null;
$('log').onclick = e => {
  if (!e.target.closest('[data-u]')) return;
  removing = { ...listed.at(-1) };
  $('rt').textContent = `Remove Plan ${listed.length}?`;
  $('rn').value = '';
  $('re').textContent = '';
  $('rw').hidden = !removing.plan || !mine.clusters.length;
  unask($('rk'));
  hold('rd', false);
  $('rd').showModal();
  $('rx').focus();
};
$('rx').onclick = () => $('rd').close();
$('rf').onsubmit = async e => {
  e.preventDefault();
  const { id, plan } = removing;
  hold('rd', true);
  try {
    const r = await S.api('/plans/undo', { id, reason: $('rn').value.trim() });
    $('rd').close();
    await show(r.state);
    // the removed choices come back as the plan being made
    if (plan) {
      mine = tidyPlan({ clusters: plan.clusters, picks: plan.moves.map(m => m.id) });
      cleanPlan();
    }
    render();
    toast(!plan ? 'Plan removed.' : lostText ? 'Plan removed. ' + lostText : 'Plan removed. Its choices are on the Plan page again.');
  } catch (x) {
    hold('rd', false);
    failed(x, 'The plan was not removed. Try again.', 'rd', 're');
    if (AGAIN.includes(x.code)) $('ry').disabled = true;
  }
};
$('rk').onclick = async () => {
  if (!pressedAgain($('rk'), 'Keep for good? Press again')) return;
  hold('rd', true);
  try {
    const r = await S.api('/plans/lock', { id: removing.id });
    $('rd').close();
    await show(r.state);
    toast('Plan marked as carried out. It cannot be removed.');
  } catch (x) {
    hold('rd', false);
    failed(x, 'That was not saved. Try again.', 'rd', 're');
  }
};

/* ---------- downloads: built by export.js from the plan record ---------- */
// index of an activated plan, or null for the plan being made
function exportData(index) {
  let plan, before, after;
  if (index === null) {
    plan = { ...recordOf(world, mine), at: Date.now() };
    before = world;
    after = buildWorld([...plans, plan]);
  } else {
    plan = listed[index].plan;
    const opt = { levels: plan.levels, three: plan.three, war: plan.war };
    const earlier = listed.slice(0, index).map(e => e.plan).filter(Boolean);
    before = buildWorld(earlier, opt);
    after = buildWorld([...earlier, plan], opt);
  }
  const ctx = {
    by, before, after, villageName, villages: ground?.villages || [], sea: ground?.sea,
    yellow: S.guide.yline, no: index === null ? 0 : index + 1,
    now: index === null ? null : world // the situation today: an older file must say what has changed since
  };
  return { plan, ctx };
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-dl]');
  if (!b || b.disabled || !window.Exports) return;
  const was = b.textContent, kind = b.dataset.dl;
  b.disabled = true;
  b.textContent = 'Preparing…';
  try {
    if (!ground) await loadMap(); // the files show the villages
    if (!ground) throw new Error('no map');
    const fonts = Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 12px "IBM Plex Sans Arabic"`, 'مدرسة')));
    await Promise.race([fonts, new Promise(r => setTimeout(r, 1500))]).catch(() => {});
    const { plan, ctx } = exportData(b.dataset.p === undefined ? null : +b.dataset.p);
    const data = await window.Exports[kind](plan, ctx);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(data);
    a.download = `${window.Exports.fileName(plan, ctx)}.${kind}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    say('The file is ready.');
  } catch (x) {
    console.error(x);
    toast(ground ? 'The file could not be made. Try again.' : 'The file needs the map, and the map did not load. Try again.', true);
  }
  b.textContent = was;
  b.disabled = false;
});

/* ---------- guide ---------- */
// the guide and war notes come from guide.json (only someone with the private repository can write them); still, strip
// anything that could act even under the content-security-policy: scripts, frames, meta refresh, event handlers
const safeHtml = s => String(s || '')
  .replace(/<\s*\/?\s*(script|iframe|object|embed|link|meta|base|form|style|svg|math)\b[^>]*>/gi, '')
  .replace(/\son\w+\s*=/gi, ' data-x=')
  .replace(/(href|src|action)\s*=\s*(["']?)\s*javascript:/gi, '$1=$2');
function guide() {
  $('gd').innerHTML = (window.GUIDE_HTML || '') + `<section class="limits">${safeHtml(S.guide.limits)}</section>`;
  for (const e of $('gd').querySelectorAll('[data-symbol]')) e.innerHTML = mark(e.dataset.symbol, 26);
  $('wnote').innerHTML = safeHtml(S.guide.warNote);
}

/* ---------- pages ---------- */
const PAGES = ['plan', 'moves', 'clusters', 'war', 'schools', ...(MAY ? ['draft'] : []), 'activated', 'guide'];
function render() {
  if (!world) return;
  levelBar();
  renderPlan();
  log();
  draftPage();
  if (!$('v-clusters').hidden) clusterTable();
  if (!$('v-schools').hidden && !document.activeElement?.closest?.('#tb')) schoolTable();
  renderWar();
}
function view() {
  const k = location.hash.slice(1), now = PAGES.includes(k) ? k : 'plan';
  for (const p of PAGES) $('v-' + p).hidden = p !== now;
  if (!MAY) $('v-draft').hidden = true;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#' + now) {
      a.setAttribute('aria-current', 'page');
      // on a phone the sections are one row that scrolls: keep the current one in view
      a.parentElement.scrollLeft = a.offsetLeft - a.parentElement.offsetLeft - 40;
    } else a.removeAttribute('aria-current');
  }
  render();
  if (now === 'moves') { Moves.start(); Moves.show(); }
  if (now === 'plan' && map) map.draw();
  if (now === 'war' && wmap) wmap.draw();
  scrollTo(0, 0);
}
addEventListener('hashchange', view);

/* ---------- shared state: everyone sees the same draft and plans ---------- */
const plansCache = new Map();
// a plan this version can show: the whole test is inside try, so a broken stored plan never stops the page loading
const known = p => { try { return !!p && p.kind === 'cluster' && Array.isArray(p.moves) && p.moves.every(m => m && by[m.id] && Array.isArray(m.go) && m.go.every(g => g && by[g.h])) &&
  (p.stu || []).every(g => g && by[g.home] && by[g.h]) && Engine.check(p).length === 0; } catch { return false; } };
async function take(st) {
  ticket++;
  const list = await Promise.all(st.plans.map(async id => {
    if (!plansCache.has(id)) plansCache.set(id, await S.api('/plans/' + id));
    return plansCache.get(id);
  }));
  const moved = st.plans.join() !== listed.map(e => e.id).join();
  listed = st.plans.map((id, i) => ({ id, plan: known(list[i]) ? list[i] : null }));
  const next = listed.map(e => e.plan).filter(Boolean);
  const war = [...(st.status.war || S.guide.yl || [])].sort();
  const reds = war.join() !== saved.join();
  const was = JSON.stringify([draft, locked]);
  draft = st.draft || null;
  locked = st.locked || [];
  const changed = was !== JSON.stringify([draft, locked]), first = !ready;
  ready = true;
  $('offline').hidden = true;

  let gone = '';
  if (edit && !saving && (!draft || draft.id !== edit.id || draft.rev !== edit.rev)) {
    gone = draft && draft.id === edit.id ? 'Someone else changed the saved plan you were changing.' : 'The saved plan you were changing was activated or deleted.';
    edit = null;
  }
  if (changed) $('dmsg').hidden = true;
  stat = st.status;
  plans = next;
  if (reds) {
    // changes that are not saved yet are kept on top of the new war areas
    if (redEdit) {
      const a = new Set(red0), own = new Set(redEdit), l = new Set(war);
      for (const x of own) if (!a.has(x)) l.add(x);
      for (const x of a) if (!own.has(x)) l.delete(x);
      redEdit = [...l].sort();
      if (redEdit.join() === war.join()) redEdit = null;
    }
    red0 = saved = war;
  }
  const rebuilt = refreshWorld();
  if (rebuilt || first) cleanPlan();
  if (first || moved || changed || gone || rebuilt) render();
  if (gone) toast(gone + ' You are no longer changing it.' + (mine.picks.length ? ' Your choices are still on screen.' : ''), true);
  tell();
}
const sync = () => syncing ??= (n => S.api('/state').then(st => (n === ticket ? take(st) : 0)))(ticket)
  .catch(e => {
    if (e.code === 'signin') return;
    if (e.code === 'role') { location.reload(); return; } // an administrator made this person a viewer
    console.error(e);
    if (!ready) { ready = true; log(); draftPage(); }
    $('offline').textContent = 'The shared plans could not be loaded. Trying again shortly.';
    $('offline').hidden = false;
  })
  .finally(() => { syncing = null; });
// the newest state at once, also when an older request is still on its way
const syncNow = async () => {
  try { await take(await S.api('/state')); } catch (e) { console.error(e); sync(); }
};
// after a change the server accepted: show the new state; if that fails, the next sync does
async function show(st) {
  try { await take(st); } catch (e) { console.error(e); sync(); }
}

/* ---------- start ---------- */
function makeMaps(json) {
  ground = ClusterMap.prepare(json);
  villageByCode = new Map(ground.villages.map(v => [v.i, v]));
  assignVillages();
  ClusterMap.connect(ground.villages, villagesOf);
  const g = { ...ground, yellow: S.guide.yline };
  map = ClusterMap($('map'), g, { school: id => toggle(id), cluster: name => select(name) });
  wmap = ClusterMap($('wmap'), g, { village: tapVillage });
  const list = ground.villages.filter(v => v.n && v.cz);
  $('wd').innerHTML = list.map(v => `<option value="${esc(named(v))}">`).join('');
  $('pc').innerHTML = '<option value="">Choose a caza</option>' + [...new Set(list.map(v => v.cz))].sort().map(c => `<option>${esc(c)}</option>`).join('');
}
// the map comes after the numbers and lists: its file is by far the biggest
const mapNote = html => { for (const id of ['map', 'wmap']) $(id).innerHTML = `<div class="mapnote">${html}</div>`; };
let mapWait = null;
function loadMap() {
  if (mapWait) return mapWait;
  mapNote('<p role="status">The map is loading. You can already use the lists.</p>');
  $('pq').disabled = $('pc').disabled = true;
  return mapWait = ClusterMap.load().then(json => {
    $('map').textContent = $('wmap').textContent = '';
    makeMaps(json);
    $('pq').disabled = $('pc').disabled = false;
    render();
    map.fit(sel ? { cluster: sel } : 'all');
  }).catch(e => {
    console.error(e);
    mapWait = ground = map = wmap = null;
    mapNote('<p role="alert">The map did not load. The lists still work.</p><button type="button" data-map>Try again</button>');
  });
}
document.addEventListener('click', e => { if (e.target.closest('[data-map]')) loadMap(); });
function boot() {
  if (!ADMIN) $('pq').placeholder = 'Look up a village';
  $('ro').hidden = ADMIN;
  for (const [a, label] of Object.entries(AREA)) {
    $('ca').add(new Option(label, a));
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(new Option(`All ${label} REO`, a));
    const cazas = [...new Set(D.filter(s => s.a === a).map(s => s.c))].sort();
    if (cazas.length > 1) for (const c of cazas) group.append(new Option(c + ' caza', c));
    $('fa').append(group);
  }
  legend();
  guide();
  refreshWorld();
  view();
  loadMap();
  sync();
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
}
(S.schools || S.api('/schools')).then(list => {
  D = list;
  for (const s of D) {
    if (IN_SOUTH.includes(s.c)) s.a = 'S'; else if (s.c === 'Akkar') s.a = 'A';
    by[s.id] = s;
  }
  $('wait').remove();
  boot();
}).catch(e => {
  console.error(e);
  $('wait').hidden = false;
  $('wait').innerHTML = '<b>The school list did not load.</b> Check your connection and reload the page.';
});
}
