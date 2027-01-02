// School shelter planner: the rules of the plan (docs/CONTRACT.md).
// No DOM, no randomness, no clock: two computers always get the same plan.
(function (root) {
'use strict';

const LEVELS = ['3', '2', '1', '0'];
const DAYS = {
  1: ['all week'],
  2: ['Monday to Wednesday', 'Thursday to Saturday'],
  3: ['Monday and Tuesday', 'Wednesday and Thursday', 'Friday and Saturday']
};
const WAY = { 1: 'Full week', 2: '3 + 3', 3: '2 + 2 + 2' };
const EXACT = 18; // up to this many candidates a cluster is searched completely (the contract asks for at least 14)

/* ---------- one school, or two ---------- */
const students = s => (s.am || 0) + (s.pm || 0);
const need = s => Math.max(s.am || 0, s.pm || 0);
const beds = s => { const e = (s.rm || 0) * 10; return !s.hk ? e : s.hf ? s.hk : Math.max(s.hk, e); };
const small = s => /[ke]/.test(s.st || '');   // small desks: kindergarten to Grade 6
const big = s => /[is]/.test(s.st || '');     // big desks: Grade 7 and above
const fits = (guest, host) => host.id !== guest.id && !!guest.st && !!host.st &&
  need(guest) <= (host.cap || 0) && (!small(guest) || small(host)) && (!big(guest) || big(host));
const deskNote = (guest, host) => (guest.st || '').includes('s') && !(host.st || '').includes('s');
function km(a, b) {
  if (!a || !b || !a.x || !a.y || !b.x || !b.y) return null;
  const dx = (a.x - b.x) * 92.6, dy = (a.y - b.y) * 110.9;
  return Math.sqrt(dx * dx + dy * dy);
}

// the levels open for shelters, in words. "three" are the open levels that may also use 2 + 2 + 2
const levelsText = (levels, three) => 'Shelter levels open: ' +
  levels.map(l => 'P' + l + ' (3 + 3' + (three.includes(l) ? ' and 2 + 2 + 2' : '') + ')').join(', ');

/* ---------- matching: every guest gets one slot, a host has free[h] slots ---------- */
// The third slot of host h is a place of its own, written -h: only schools of a level with 2 + 2 + 2 open may use it.
// M = {adj: guest -> places it fits, free: slots per place, closed: {}, load: place -> guests}
function augment(M, g, seen) {
  for (const h of M.adj.get(g)) {
    if (M.closed.has(h) || seen.has(h) || !M.free.get(h)) continue;
    seen.add(h);
    const L = M.load.get(h);
    if (L.length < M.free.get(h)) { L.push(g); return true; }
    for (let i = 0; i < L.length; i++)
      if (augment(M, L[i], seen)) { L[i] = g; return true; }
  }
  return false;
}
const matcher = (adj, free) => ({ adj, free, closed: new Set(), load: new Map([...free.keys()].map(h => [h, []])) });
const copy = M => ({ adj: M.adj, free: M.free, closed: new Set(M.closed), load: new Map([...M.load].map(([h, L]) => [h, L.slice()])) });
// school c becomes a shelter: it stops hosting and, if it has students, becomes a guest. null when somebody is left over
function close(M, c, hasStudents) {
  const N = copy(M);
  const out = [];
  for (const p of [c, -c]) {
    N.closed.add(p);
    if (!N.load.has(p)) continue;
    out.push(...N.load.get(p));
    N.load.set(p, []);
  }
  if (hasStudents) out.push(c);
  for (const g of out) if (!augment(N, g, new Set())) return null;
  return N;
}

/* ---------- the largest set of greens ---------- */
function largest(cands, base) {
  const prefer = s => (s.mw || s.ds) ? 1 : 0;
  const score = set => ({
    n: set.length,
    p: set.reduce((t, s) => t + beds(s), 0),
    w: set.reduce((t, s) => t + prefer(s), 0),
    ids: set.map(s => s.id).sort((a, b) => a - b)
  });
  const better = (a, b) => {
    if (a.n !== b.n) return a.n > b.n;
    if (a.p !== b.p) return a.p > b.p;
    if (a.w !== b.w) return a.w > b.w;
    for (let i = 0; i < a.ids.length; i++) if (a.ids[i] !== b.ids[i]) return a.ids[i] < b.ids[i];
    return false;
  };
  const take = (M, s) => close(M, s.id, students(s) > 0);
  let best = { set: [], sc: score([]) };
  const offer = set => {
    const sc = score(set);
    if (better(sc, best.sc)) { best = { set: set.slice(), sc }; return true; }
    return false;
  };

  if (cands.length <= EXACT) {
    // complete search. A part of a possible set is always possible too, so a failed school can be cut off
    const L = cands.slice().sort((a, b) => students(a) - students(b) || beds(b) - beds(a) || a.id - b.id);
    const rest = L.map((_, i) => L.slice(i).reduce((t, s) => t + beds(s), 0));
    const set = [];
    (function go(i, M, p) {
      if (i === L.length) { offer(set); return; }
      const max = set.length + L.length - i;
      if (max < best.sc.n || (max === best.sc.n && p + rest[i] < best.sc.p)) return;
      const N = take(M, L[i]);
      if (N) { set.push(L[i]); go(i + 1, N, p + beds(L[i])); set.pop(); }
      go(i + 1, M, p);
    })(0, base, 0);
    return best.set;
  }

  // large clusters: several fixed orders, then swaps until nothing improves
  const fill = (start, order) => {
    let M = base;
    const set = [];
    for (const s of start.concat(order)) {
      if (set.includes(s)) continue;
      const N = take(M, s);
      if (N) { M = N; set.push(s); }
    }
    return set;
  };
  const hosts = s => base.adj.has(s.id) ? base.adj.get(s.id).filter(p => p > 0).length : 99;
  const orders = [
    (a, b) => students(a) - students(b),
    (a, b) => beds(b) / (students(b) + 40) - beds(a) / (students(a) + 40),
    (a, b) => beds(b) - beds(a),
    (a, b) => hosts(b) - hosts(a) || students(a) - students(b),
    (a, b) => prefer(b) - prefer(a) || students(a) - students(b),
    () => 0
  ].map(f => cands.slice().sort((a, b) => f(a, b) || a.id - b.id));
  for (const o of orders) offer(fill([], o));
  for (let improved = true; improved;) {
    improved = false;
    for (const x of best.set.slice()) {
      for (const o of [orders[0], orders[1]]) {
        const keep = best.set.filter(s => s !== x);
        if (offer(fill(keep, o.filter(s => s !== x)))) { improved = true; break; }
      }
      if (improved) break;
    }
    // one for one: a school that houses more people takes the place of another
    for (const x of best.set.slice()) {
      if (improved) break;
      const keep = best.set.filter(s => s !== x);
      for (const y of cands) {
        if (best.set.includes(y) || beds(y) <= beds(x)) continue;
        const set = fill(keep, [y]);
        if (set.includes(y) && offer(set)) { improved = true; break; }
      }
    }
  }
  return best.set;
}

/* ---------- approved plans ---------- */
// Later records win. A slot given again means its earlier school had left it
function replay(done, by) {
  const shelters = new Map(), placed = new Map(), slotOf = new Map();
  const put = (guest, h, slot, plan) => {
    const old = placed.get(guest);
    if (old && slotOf.get(old.h + ':' + old.slot) === guest) slotOf.delete(old.h + ':' + old.slot);
    const key = h + ':' + slot, other = slotOf.get(key);
    if (other !== undefined && other !== guest) placed.get(other).slot = null;
    slotOf.set(key, guest);
    placed.set(guest, { h, slot, plan });
  };
  done.forEach((rec, i) => {
    for (const g of rec.stu || []) if (by[g.home]) put(g.home, g.h, g.slot, i);
    for (const m of rec.moves || []) {
      if (!by[m.id]) continue;
      shelters.set(m.id, { people: m.people, plan: i });
      for (const g of m.go || []) put(m.id, g.h, g.slot, i);
    }
  });
  return { shelters, placed };
}

// slots of a host already used: its own students (slot 0) and the schools moved there
function taken(world, host) {
  const t = new Set();
  if (students(host) > 0) t.add(0);
  for (const id in world.placed) if (world.placed[id].h === host.id) t.add(world.placed[id].slot);
  return t;
}
const lowSlots = t => 2 - (t.has(0) ? 1 : 0) - (t.has(1) ? 1 : 0); // full week and 3 + 3
const thirdSlot = t => t.has(2) ? 0 : 1;                           // 2 + 2 + 2
// the places of these hosts, for the matching; "slots" gives the used slots of a host
function places(hosts, slots) {
  const free = new Map();
  for (const h of hosts) { free.set(h.id, lowSlots(slots(h))); free.set(-h.id, thirdSlot(slots(h))); }
  return free;
}
// the places a guest may use: first every host in 3 + 3, then the third slots when its level has 2 + 2 + 2
function options(world, guest, hosts) {
  const ids = hosts.filter(h => fits(guest, h)).map(h => h.id);
  return world.three.includes(guest.lv) ? ids.concat(ids.map(id => -id)) : ids;
}
const seatsLeft = (world, t) => lowSlots(t) + (world.three.length ? thirdSlot(t) : 0);
// schools in the building as used for days: an emptied slot stays empty, so nobody changes days because of it
const parts = t => t.size ? Math.min(3, Math.max(t.size, Math.max(...t) + 1)) : 0;

/* ---------- build the world ---------- */
function build(D, opt) {
  opt = opt || {};
  const levels = (opt.levels || ['3']).slice();
  const three = (opt.three || levels).filter(l => levels.includes(l)); // levels that may also use 2 + 2 + 2
  const status = opt.status || (s => s.off || 'ok');
  const list = D.slice().sort((a, b) => a.id - b.id);
  const by = {};
  for (const s of list) by[s.id] = s;
  const state = new Map(list.map(s => [s.id, s.lv === 'W' ? 'war' : status(s)]));
  const war = s => state.get(s.id) === 'war';
  const canHost = s => (state.get(s.id) === 'ok' || state.get(s.id) === 'new') && !s.cl && s.cap > 0 && !!s.st;

  const past = replay(opt.done || [], by);
  const world = { levels, three, by, clusters: {}, shelters: {}, placed: {}, homeless: [], lost: [] };
  for (const [id, q] of past.shelters) {
    if (war(by[id])) world.lost.push({ id, people: q.people });
    else world.shelters[id] = { people: q.people, plan: q.plan };
  }
  for (const [id, q] of past.placed) {
    const s = by[id], h = by[q.h];
    // the owner's rule: when a school's village is a war area its students are gone, also from a building they had moved to.
    // Nobody knows where they will arrive, so no seat is kept
    if (war(s) || !students(s)) continue;
    const ok = q.slot !== null && h && h.k === s.k && !world.shelters[h.id] &&
      ['ok', 'new'].includes(state.get(h.id)) && !h.cl;
    if (ok) world.placed[id] = { h: q.h, slot: q.slot, plan: q.plan };
    else world.homeless.push({ id, was: q.h });
  }
  world.lost.sort((a, b) => a.id - b.id);
  world.homeless.sort((a, b) => a.id - b.id);

  const receiving = new Set(list.filter(s => s.pl && !war(s) && students(s) > 0).map(s => s.pl));
  const clusters = new Map();
  for (const s of list) {
    const k = s.k || 'No cluster';
    if (!clusters.has(k)) clusters.set(k, []);
    clusters.get(k).push(s);
  }
  for (const name of [...clusters.keys()].sort()) world.clusters[name] = cluster(name, clusters.get(name));
  return world;

  function cluster(name, schools) {
    const orange = s => !war(s) && !!world.shelters[s.id];
    const hostList = schools.filter(h => canHost(h) && !orange(h));
    const free = places(hostList, h => taken(world, h));
    const busy = new Map(hostList.map(h => [h.id, taken(world, h).size > (students(h) > 0 ? 1 : 0)])); // already holds moved schools
    const homeless = world.homeless.filter(g => (by[g.id].k || 'No cluster') === name).map(g => by[g.id]);

    const allowed = s => state.get(s.id) === 'ok' && !s.cl && levels.includes(s.lv) && s.lv !== 'U' &&
      !s.mb && !receiving.has(s.id) && beds(s) > 0;
    const grey = s => {
      const x = state.get(s.id);
      if (x === 'occ') return 'occ';
      if (x === 'off') return 'off';
      if (s.cl) return 'closed';
      if ((!s.cap || !s.st) && !students(s) && !allowed(s)) return 'nodata';
      return null;
    };
    const cands = schools.filter(s => !war(s) && !orange(s) && !grey(s) && allowed(s) && !busy.get(s.id) && (!students(s) || s.st));

    const adj = new Map();
    for (const g of homeless.concat(cands))
      if (students(g)) adj.set(g.id, options(world, g, hostList));
    let base = matcher(adj, free);
    const problem = [];
    for (const g of homeless) {
      const M = copy(base);
      if (augment(M, g.id, new Set())) base = M; else problem.push(g.id);
    }

    // level by level, P3 first: a later level only adds greens, it never takes one away
    const green = new Set();
    let closed = base;
    // and inside a level 3 + 3 first: opening 2 + 2 + 2 only adds greens of that level too
    const narrow = new Map([...adj].map(([id, list]) => [id, list.filter(p => p > 0)]));
    for (const level of LEVELS) {
      if (!levels.includes(level)) continue;
      for (const step of three.includes(level) ? [narrow, adj] : [adj]) {
        closed = { ...closed, adj: step === adj ? adj : new Map([...adj].map(([id, list]) => [id, by[id].lv === level && !homeless.includes(by[id]) ? narrow.get(id) : list])) };
        for (const s of largest(cands.filter(c => c.lv === level && !green.has(c.id)), closed)) {
          closed = close(closed, s.id, students(s) > 0);
          green.add(s.id);
        }
      }
    }
    const C = {
      name, caza: schools[0].c, region: schools[0].a, schools, role: {}, why: {},
      students: 0, stay: 0, teach: [], green: [], open: [], peopleMax: 0, people: 0, left: 0, active: false, problem
    };
    for (const s of schools) {
      let role, why = null;
      if (war(s)) role = 'war';
      else if (orange(s)) role = 'orange';
      else if ((why = grey(s))) role = 'grey';
      else if (green.has(s.id)) role = 'green';
      else {
        role = 'blue';
        why = s.mb || receiving.has(s.id) ? 'ministry' :
          state.get(s.id) === 'new' ? 'new' :
          s.lv === 'U' ? 'norating' :
          !levels.includes(s.lv) ? 'level' :
          students(s) && !s.st ? 'nograde' :
          students(s) && cands.includes(s) && !close(base, s.id, true) ? 'big' : 'needed';
      }
      C.role[s.id] = role;
      if (why) C.why[s.id] = why;
      if (role !== 'war') C.students += students(s);
      if (role === 'grey' && (why !== 'nodata')) C.stay += students(s);
      if (role === 'blue') C.teach.push(s.id);
      if (role === 'blue' && free.has(s.id)) C.left += seatsLeft(world, taken(world, s)) * s.cap;
      if (role === 'green') C.green.push(s.id);
      if (role === 'orange') { C.open.push(s.id); C.people += beds(s); }
      if (role === 'green' || role === 'orange') C.peopleMax += beds(s);
    }
    C.active = C.open.length > 0;
    return C;
  }
}

/* ---------- place the chosen schools ---------- */
function place(world, picks) {
  const R = { moves: [], fail: [], count: {}, was: {}, people: 0, students: 0, left: {} };
  const by = world.by;
  const nameOf = s => s.k || 'No cluster';
  const chosen = [...new Set(picks)];
  const names = [...new Set(chosen.filter(id => by[id]).map(id => nameOf(by[id])))];
  const rooms = new Map(); // cluster name -> what is fixed so far

  for (const name of names) {
    const C = world.clusters[name];
    const hosts = C.schools.filter(s => C.role[s.id] === 'blue' && s.cap > 0 && s.st);
    const slots = new Map(hosts.map(h => [h.id, taken(world, h)]));
    const homeless = world.homeless.filter(g => nameOf(by[g.id]) === name && !C.problem.includes(g.id));
    // everybody who may still need a place: homeless schools, then every green with students
    const waiting = homeless.map(g => g.id).concat(C.green.filter(id => students(by[id]) > 0));
    const adj = new Map(waiting.map(id => [id, options(world, by[id], hosts)]));
    rooms.set(name, { C, hosts, slots, adj, waiting: new Set(waiting) });
  }

  // can everybody still waiting be seated?
  const possible = room => {
    const M = matcher(room.adj, places(room.hosts, h => room.slots.get(h.id)));
    for (const g of room.waiting) if (!augment(M, g, new Set())) return false;
    return true;
  };

  function move(room, s, from) {
    const count = h => room.slots.get(h.id).size;
    const far = h => { const d = km(s, h); return d === null ? 5 : d; };
    const wide = world.three.includes(s.lv);
    const H = room.hosts.filter(h => fits(s, h)).sort((a, b) =>
      (b.id === s.pl) - (a.id === s.pl) || deskNote(s, a) - deskNote(s, b) || count(a) - count(b) || far(a) - far(b) || a.id - b.id);
    room.waiting.delete(s.id);
    // the first free slot of each host; only then a third slot before its turn, when a school that needs 3 + 3 must keep the second
    const tries = H.map(h => [h, [0, 1, 2].find(x => !room.slots.get(h.id).has(x))])
      .concat(H.filter(h => lowSlots(room.slots.get(h.id))).map(h => [h, 2]));
    for (const [h, slot] of tries) {
      const t = room.slots.get(h.id);
      if (slot === undefined || t.has(slot) || (slot === 2 && !wide)) continue;
      t.add(slot);
      if (possible(room)) {
        const m = { s: s.id, h: h.id, slot, n: students(s), am: s.am || 0, pm: s.pm || 0, km: km(s, h), desk: deskNote(s, h), again: from !== undefined };
        if (m.again) m.from = from;
        R.moves.push(m);
        R.students += m.n;
        return true;
      }
      t.delete(slot);
    }
    return false;
  }

  for (const name of names) {
    const room = rooms.get(name);
    for (const g of world.homeless) {
      if (nameOf(by[g.id]) !== name) continue;
      if (room.C.problem.includes(g.id) || !move(room, by[g.id], g.was)) R.fail.push(g.id);
    }
  }
  for (const id of chosen) {
    const s = by[id];
    const room = s && rooms.get(nameOf(s));
    // a shelter that is already open only asks for the homeless schools of its cluster to be seated (done above)
    if (room && (room.C.role[s.id] === 'orange' || world.homeless.some(g => g.id === s.id))) continue;
    if (!room || room.C.role[s.id] !== 'green') { R.fail.push(id); continue; }
    if (students(s) && !move(room, s)) { R.fail.push(s.id); continue; }
    R.people += beds(s);
  }

  for (const [name, room] of rooms) {
    R.left[name] = 0;
    for (const h of room.hosts) {
      const t = room.slots.get(h.id), before = taken(world, h);
      R.left[name] += seatsLeft(world, t) * h.cap;
      if (t.size > (students(h) > 0 ? 1 : 0)) {
        R.count[h.id] = parts(t);
        R.was[h.id] = parts(before);
      }
    }
  }
  return R;
}

/* ---------- the plan record the server keeps ---------- */
function record(world, picks, opt) {
  opt = opt || {};
  const R = place(world, picks), by = world.by;
  const d = x => x === null ? null : Math.round(x * 100) / 100;
  const whole = x => Math.round(x || 0);
  const shifts = m => ['am', 'pm'].filter(o => whole(m[o]) > 0);
  const bad = new Set(R.fail);
  const moved = new Map(R.moves.filter(m => !m.again).map(m => [m.s, m]));

  const green = s => world.clusters[s.k || 'No cluster'].role[s.id] === 'green';
  const moves = [...new Set(picks)].filter(id => by[id] && green(by[id]) && !bad.has(by[id].id)).map(id => {
    const s = by[id], m = moved.get(s.id);
    const go = m ? shifts(m).map(o => ({ h: m.h, n: whole(m[o]), from: o, to: o, d: d(m.km), slot: m.slot, desk: m.desk ? 1 : 0 })) : [];
    return { id: s.id, places: whole(beds(s)), people: whole(beds(s)), n: go.reduce((t, g) => t + g.n, 0), go };
  });
  const stu = [];
  for (const m of R.moves) if (m.again)
    for (const o of shifts(m)) stu.push({ id: m.from, home: m.s, o, from: o, to: o, h: m.h, n: whole(m[o]), d: d(m.km), slot: m.slot, desk: m.desk ? 1 : 0 });

  // also the clusters where a school that lost its place found no new one: the plan has to say so
  const waiting = world.homeless.filter(g => bad.has(g.id)).map(g => by[g.id].k);
  const clusters = (opt.clusters || [...new Set(moves.map(m => by[m.id].k).concat(stu.map(g => by[g.home].k), waiting))]).slice();
  const where = clusters.join(', ');
  return {
    kind: 'cluster', seq: [], phase: 0, war: (opt.war ? [...opt.war] : []), levels: world.levels.slice(), three: world.three.slice(), clusters,
    where: where.length > 200 ? clusters.length + ' clusters' : where,
    people: moves.reduce((t, m) => t + m.people, 0), evac: [], reuse: [], moves, stu
  };
}

// problems in a plan record, [] when it is fine
function check(plan) {
  const out = [];
  const bad = t => { if (!out.includes(t)) out.push(t); };
  if (!plan || typeof plan !== 'object') return ['The plan is empty'];
  (function walk(v, key, depth) {
    if (v === null) { if (key !== 'd') bad('Empty value in ' + key); return; }
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad('Not a number in ' + key);
      else if (key === 'd' ? Math.round(v * 100) / 100 !== v : !Number.isInteger(v)) bad('Not a whole number in ' + key);
    } else if (typeof v === 'string') {
      if (v.length > 200 || /[<>"&`]/.test(v)) bad('Text not allowed in ' + key);
    } else if (typeof v === 'object') {
      if (depth > 6) { bad('Too deep at ' + key); return; }
      for (const k in v) {
        if (!Array.isArray(v) && !/^\w{1,20}$/.test(k)) bad('Name not allowed: ' + k);
        walk(v[k], Array.isArray(v) ? key : k, depth + 1);
      }
    } else if (typeof v !== 'boolean') bad('Value not allowed in ' + key);
  })(plan, 'plan', 1);

  if (plan.kind !== 'cluster') bad('Not a cluster plan');
  for (const k of ['seq', 'war', 'levels', 'clusters', 'evac', 'reuse', 'moves', 'stu']) if (!Array.isArray(plan[k])) bad(k + ' is not a list');
  if (out.length) return out;

  const ids = new Set(), slot = new Map(), shelters = new Set(plan.moves.map(m => m.id));
  const use = (guest, g) => {
    if (g.h === guest) bad('School ' + guest + ' moves to itself');
    if (shelters.has(g.h)) bad('School ' + g.h + ' is a shelter and a host');
    if (![0, 1, 2].includes(g.slot)) bad('Wrong time slot for school ' + guest);
    if (g.slot === 2 && Array.isArray(plan.three) && !plan.three.length) bad('2 + 2 + 2 is not open, school ' + guest);
    if (!(g.n > 0)) bad('No students in a move of school ' + guest);
    const key = g.h + ':' + g.slot;
    if (slot.has(key) && slot.get(key) !== guest) bad('Two schools in one time slot of school ' + g.h);
    slot.set(key, guest);
  };
  for (const m of plan.moves) {
    if (ids.has(m.id)) bad('School ' + m.id + ' is in the plan twice');
    ids.add(m.id);
    for (const g of m.go) use(m.id, g);
    if (m.go.some(g => g.h !== m.go[0].h || g.slot !== m.go[0].slot)) bad('School ' + m.id + ' is split');
    if (m.go.reduce((t, g) => t + g.n, 0) !== m.n) bad('Students of school ' + m.id + ' do not add up');
  }
  const again = new Map();
  for (const g of plan.stu) {
    use(g.home, g);
    const key = g.h + ':' + g.slot;
    if (again.has(g.home) && again.get(g.home) !== key) bad('School ' + g.home + ' is split');
    again.set(g.home, key);
  }
  if (plan.moves.reduce((t, m) => t + m.people, 0) !== plan.people) bad('People do not add up');
  return out;
}

root.Engine = { LEVELS, DAYS, WAY, levelsText, beds, need, small, big, fits, deskNote, km, build, place, record, check };
})(typeof window !== 'undefined' ? window : this);
