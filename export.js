// Exports: the plan as an Excel workbook or a PDF, and the file name.
// Everything is worked out from the plan record and the two worlds (before and after the plan).
// Plain JavaScript, no library. The PDF pages are drawn on a canvas, so the browser shapes Arabic names.
window.Exports = (function () {
  'use strict';

  const AREA = { S: 'South', B: 'Beirut', M: 'Mount Lebanon', N: 'North', A: 'Akkar', K: 'Bekaa', H: 'Baalbek-Hermel', X: 'Nabatieh' };

  // Why a teaching school teaches, in words
  const REASON = {
    ministry: 'Named by the ministry',
    new: 'Renovated, so it is not used as a shelter',
    norating: 'Has no shelter level, so it always teaches',
    level: 'Its shelter level is not open yet',
    nograde: 'Its grades are missing in the list, so its students cannot be moved and it cannot receive others',
    big: 'No other building can take its students',
    needed: 'Needed to seat everybody in the worst case'
  };

  // Final light colours from the colour checker. The door of the orange house is passed to drawSymbol too.
  const COL = { green: '#08773b', orange: '#e07000', outl: '#5c2d00', door: '#5c2d00', blue: '#1b3f94', grey: '#747e85', war: '#f0c3bd', warl: '#a8301f', act: '#fde8ce', clu: '#eceee4', land: '#f8f8f5', sea: '#c9e1ec', edge: '#b3bfc0', ink: '#0e2a35', ring: '#ffffff', glyph: '#ffffff' };

  const METHOD = 'Teaching schools are chosen first: the fewest schools that can seat everybody in the worst case, with the sharing of buildings that is open for each shelter level: 3 + 3, or also 2 + 2 + 2. ' +
    'Each school that becomes a shelter moves all its students, as a whole, to one teaching school in the same cluster. ' +
    'Schools share a building by days and never mix: in 3 + 3 two schools share it, one on Monday to Wednesday and the other on Thursday to Saturday; in 2 + 2 + 2 three schools share it, two days each. ' +
    'Secondary students only go to schools with big desks. Only shelter levels that are open are used. Check every building on site before use.';

  const PW = 842, PH = 595, MG = 36;   // A4 landscape, in points
  const K = 2;                         // picture scale of each page
  const MAX_MAPS = 12;                 // one map page per cluster, at most this many

  const E = () => window.Engine || { DAYS: [], WAY: [] };
  const num = n => Math.round(Number(n) || 0);
  const fmt = n => String(num(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sum = (list, f) => list.reduce((a, x) => a + num(f(x)), 0);
  const km = d => (d == null ? 'Not known' : Math.round(d * 10) / 10);
  const level = lv => (/^[0-3]$/.test(String(lv)) ? 'P' + lv : 'No level');
  const clamp = n => Math.min(3, Math.max(1, n));

  // A school with students teaches in its own building (slot 0); every guest placed there takes a slot
  const owns = (ctx, id) => { const s = ctx.by[id]; return !!s && num(s.am) + num(s.pm) > 0; };
  // Slots in use in a building, counted as the planner does (inBuilding in planner.js, parts in engine.js)
  function slotsIn(ctx, h, world) {
    const used = new Set();
    if (owns(ctx, h)) used.add(0);
    for (const p of Object.values(world.placed || {})) if (String(p.h) === String(h)) used.add(p.slot);
    return used;
  }
  // Schools that share the building in its days: the largest used slot + 1, at most 3.
  // An emptied slot keeps its days, so the others do not change days.
  function partsOf(ctx, h, world = ctx.after) {
    const used = slotsIn(ctx, h, world);
    return used.size ? Math.min(3, Math.max(used.size, Math.max(...used) + 1)) : 0;
  }
  const way = (ctx, h, world) => E().WAY[clamp(partsOf(ctx, h, world))] || '';
  const days = (ctx, h, slot, world) => (E().DAYS[clamp(partsOf(ctx, h, world))] || [])[slot] || '';
  const GONE = 'Host no longer available';
  const count = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many);
  // Map projection: the same as the planner, in kilometres
  const proj = s => [(s.x - 35.4) * 92.6, -(s.y - 33.7) * 110.9];

  // Convex hull of points (monotone chain), for the outline of a cluster
  function hull(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  // A round number at or below v (1, 2, 5 times a power of ten)
  function nice(v) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-9))));
    for (const k of [10, 5, 2, 1]) if (k * p <= v) return k * p;
    return p;
  }

  // Everything the two files show, worked out once
  function model(plan, ctx) {
    const S = id => ctx.by[id] || { id, n: '', a: '', c: '', k: '', am: 0, pm: 0, w: '' };
    const area = s => AREA[s.a] || s.a || '';
    const vn = c => (ctx.villageName ? ctx.villageName(c) : String(c));
    const names = plan.clusters || [];
    const moves = plan.moves || [], stu = plan.stu || [], reuse = plan.reuse || [];
    const after = ctx.after, before = ctx.before;

    // Shelters, step by step, then the shelters that were already open
    const shelters = moves.map((mv, i) => {
      const s = S(mv.id);
      return { step: i + 1, area: area(s), caza: s.c, cluster: s.k, cerd: s.id, name: s.n, level: level(s.lv),
        people: num(mv.people), leaving: sum(mv.go || [], g => g.n), works: s.w || '' };
    }).concat(reuse.map(x => {
      const s = S(x.id);
      return { step: 'Already open', area: area(s), caza: s.c, cluster: s.k, cerd: s.id, name: s.n, level: level(s.lv),
        people: num(x.people), leaving: 0, works: s.w || '' };
    }));

    // Who moves where: ONE row per moved school and host, with its morning and afternoon students
    const moveRows = [], rowFor = new Map();
    const addMove = (from, to, g, desk, again) => {
      const key = from.id + '>' + to.id + (again ? '>again' : '');
      let r = rowFor.get(key);
      if (!r) {
        // with the schools available today the host may be lost: then there are no days to show
        const q = (after.placed || {})[from.id], gone = !q || String(q.h) !== String(to.id);
        const C = after.clusters[from.k || 'No cluster'], red = !!C && C.role[from.id] === 'war'; // its own village is a war area: the school is gone, not the host
        r = { fromCerd: from.id, fromName: from.n, cluster: from.k, toCerd: to.id, toName: to.n, places: num(to.cap), gone, red,
          morning: 0, afternoon: 0, total: 0, way: gone ? 'None' : way(ctx, to.id), days: gone ? (red ? 'In a war area, not counted' : GONE) : days(ctx, to.id, g.slot), km: km(g.d), desk };
        rowFor.set(key, r);
        moveRows.push(r);
      }
      const n = num(g.n);
      if (g.from === 'am') r.morning += n;
      else if (g.from === 'pm') r.afternoon += n;
      r.total += n;
    };
    moves.forEach(mv => (mv.go || []).forEach(g => addMove(S(mv.id), S(g.h), g, g.desk ? 'Check the desks first.' : '', false)));
    stu.forEach(g => {
      const from = S(g.home), to = S(g.h);
      const desk = g.desk === undefined ? E().deskNote(from, to) : g.desk; // older records do not say it
      addMove(from, to, g, 'Moved again: its earlier host can no longer take it.' + (desk ? ' Check the desks first.' : ''), true);
    });

    // Timetables: every teaching building of the plan's clusters with more than one school in its days.
    // An empty slot is a row marked Free.
    const timetable = [];
    const done = new Set();
    names.forEach(name => {
      const C = after.clusters[name];
      if (!C) return;
      (C.teach || []).forEach(t => {
        const n = partsOf(ctx, t);
        if (done.has(String(t)) || n < 2) return;
        done.add(String(t));
        const at = new Map();   // slot -> school id
        if (owns(ctx, t)) at.set(0, t);
        for (const [id, p] of Object.entries(after.placed || {})) if (String(p.h) === String(t) && p.slot !== null) at.set(p.slot, id);
        const b = S(t);
        for (let slot = 0; slot < n; slot++) {
          const sid = at.get(slot);
          if (sid === undefined) { timetable.push({ bCerd: b.id, bName: b.n, days: days(ctx, t, slot), free: true, sCerd: '', sName: 'Free', morning: 0, afternoon: 0 }); continue; }
          const s = S(sid);
          timetable.push({ bCerd: b.id, bName: b.n, days: days(ctx, t, slot), free: false, sCerd: s.id, sName: s.n, morning: num(s.am), afternoon: num(s.pm) });
        }
      });
    });

    // Teaching schools: every blue school of the plan's clusters, with the reason in words
    const teaching = [];
    const seen = new Set();
    names.forEach(name => {
      const C = after.clusters[name];
      if (!C) return;
      (C.teach || []).forEach(t => {
        if (seen.has(String(t))) return;
        seen.add(String(t));
        const s = S(t), most = Math.max(num(s.am), num(s.pm)), places = num(s.cap);
        teaching.push({ places, full: places && most > places ? `More own students than places: ${fmt(most)} in one shift, ${fmt(places)} places` : '', cerd: s.id, name: s.n, area: area(s), caza: s.c, cluster: s.k, morning: num(s.am), afternoon: num(s.pm),
          way: way(ctx, t), shared: partsOf(ctx, t), reason: REASON[(C.why || {})[t]] || '' });
      });
    });

    const inPlan = new Set(names);
    const studentsOf = s => num(s.am) + num(s.pm);
    const nameNo = s => s.n + ' (' + s.id + ')';

    // Where a school learns in a world, and on which days
    const placeIn = (world, id) => {
      const q = (world.placed || {})[id];
      if (q) return { h: q.h, days: days(ctx, q.h, q.slot, world), way: way(ctx, q.h, world) };
      if ((world.homeless || []).some(g => String(g.id) === String(id))) return null;
      const C = world.clusters[S(id).k || 'No cluster'], role = C && C.role[id];
      return role === 'war' ? { h: id, days: 'In a war area', way: '', role } : role === 'orange' ? null : { h: id, days: days(ctx, id, 0, world), way: way(ctx, id, world), role };
    };

    // An activated plan against the situation today: every school with students in the plan's clusters
    // whose place or days are no longer what this file says, also teaching schools that took somebody in later
    const now = ctx.no ? ctx.now || null : null;
    const changed = [], warShelters = [];
    if (now) {
      const fromFile = new Map(moveRows.map(r => [String(r.fromCerd), { h: r.toCerd, days: r.days }]));
      const words = q => (!q ? 'No place now' : q.role === 'grey' ? 'The building is not available' : q.role === 'war' ? 'In a war area' : q.days);
      names.forEach(name => ((after.clusters[name] || {}).schools || []).forEach(s => {
        if (!studentsOf(s)) return;
        const file = fromFile.get(String(s.id)) || placeIn(after, s.id), q = placeIn(now, s.id);
        if (!file && !q) return; // had no place and has none: in the list of schools without a place
        if (file && q && String(file.h) === String(q.h) && words(file) === words(q)) return;
        changed.push({ cerd: s.id, name: s.n, cluster: s.k, students: studentsOf(s), toCerd: file ? S(file.h).id : '', toName: file ? S(file.h).n : 'No place', days: file ? words(file) : 'No place',
          nowCerd: q ? S(q.h).id : '', nowName: q ? S(q.h).n : 'No place now', nowDays: words(q) });
      }));
      // shelters of this plan that are in a war area today
      const lost = new Map((now.lost || []).map(r => [String(r.id), r.people]));
      moves.concat(reuse).forEach(mv => {
        if (!lost.has(String(mv.id))) return;
        const s = S(mv.id);
        warShelters.push({ cerd: s.id, name: s.n, cluster: s.k, people: num(lost.get(String(mv.id))), students: studentsOf(s),
          place: !studentsOf(s) ? 'No students' : 'Not counted any more: their village is in a war area, and no place is kept for them' });
      });
    }

    // Schools of these clusters with no place: after this plan or, for a file made later, all of them today
    const without = ((now || after).homeless || []).map(g => S(g.id)).filter(s => inPlan.has(s.k) && studentsOf(s) > 0)
      .map(s => ({ cerd: s.id, name: s.n, area: area(s), caza: s.c, cluster: s.k, morning: num(s.am), afternoon: num(s.pm) }));
    const noPlaceIds = new Set(without.map(r => String(r.cerd)));
    // Schools that were in a building before this plan and get other days because of it
    const newDays = [];
    names.forEach(name => ((after.clusters[name] || {}).teach || []).forEach(h => {
      const was = partsOf(ctx, h, before), is = partsOf(ctx, h);
      if (!was || was === is) return;
      const row = (id, slot) => newDays.push({ bCerd: S(h).id, bName: S(h).n, sCerd: S(id).id, sName: S(id).n, students: studentsOf(S(id)), old: days(ctx, h, slot, before), now: days(ctx, h, slot) });
      if (owns(ctx, h)) row(h, 0);
      Object.entries(before.placed || {}).filter(([id, q]) => String(q.h) === String(h) && after.placed[id] && String(after.placed[id].h) === String(h))
        .sort((a, b) => a[1].slot - b[1].slot).forEach(([id, q]) => row(id, q.slot));
    }));

    // Where all students of each cluster are, every school counted once, so that the file adds up
    const moving = new Set(moveRows.filter(r => !r.gone).map(r => String(r.fromCerd)));
    const totals = names.filter(name => after.clusters[name]).map(name => {
      const C = after.clusters[name], t = { name, move: 0, earlier: 0, none: 0, teach: 0, stay: 0, unused: 0, war: 0 };
      for (const s of C.schools) {
        const n = studentsOf(s), role = C.role[s.id];
        const where = moving.has(String(s.id)) ? 'move' : after.placed[s.id] ? 'earlier' : (after.homeless || []).some(g => g.id === s.id) ? 'none'
          : role === 'war' ? 'war' : role === 'blue' ? 'teach' : role === 'green' ? 'stay' : role === 'grey' ? 'unused' : 'none';
        t[where] += n;
      }
      t.total = t.move + t.earlier + t.none + t.teach + t.stay + t.unused;
      return t;
    });

    // Summary figures
    const people = sum(shelters, s => s.people);
    const movers = sum(moveRows, r => r.total);
    const shared2 = teaching.filter(r => r.shared === 2).length;
    const shared3 = teaching.filter(r => r.shared === 3).length;
    const levels = plan.levels || after.levels || ['3'];
    const levelLine = window.Engine.levelsText(levels, plan.three || levels); // older plans: every level could use 2 + 2 + 2
    const war = (plan.war || []).map(vn);
    const dt = plan.at ? new Date(plan.at) : null;
    const day = dt ? dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + ' at ' + dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
    const no = ctx.no || 0;
    const title = no ? 'School shelter plan ' + no : 'School shelter plan';
    const status = no ? (day ? 'Activated on ' + day : 'Activated') : (day ? 'Not activated yet. Made on ' + day : 'Not activated yet');
    const last = n => Math.max(2, n + 1);
    const before2 = sum(Object.values(before.shelters || {}), s => s.people);
    const after2 = sum(Object.values(after.shelters || {}), s => s.people);

    // An activated plan is worked out with today's availability of the schools, but without the plans after it
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const pulled = !no ? '' : 'Days and places are as this plan left them, with the schools available on ' + today + '. Later plans and later war areas are not in them.' +
      (!now ? '' : changed.length || warShelters.length || without.length ? ' The warnings say what is true today.' : ' Nothing in them has changed until today.');
    const gone = moveRows.filter(r => r.gone && !r.red);
    const warnings = [];
    if (changed.length) warnings.push(['This plan has changed since: ' + count(changed.length, 'school has', 'schools have') + ' another place or other days today, or no place.', 'Changed since']);
    if (without.length) warnings.push([count(without.length, 'school', 'schools') + ' (' + count(sum(without, r => r.morning + r.afternoon), 'student', 'students') + ') ' + (without.length === 1 ? 'has' : 'have') + ' no place ' + (now ? 'today' : 'after this plan') + '.', 'Without a place']);
    if (warShelters.length) warnings.push([count(warShelters.length, 'shelter', 'shelters') + ' of this plan, for ' + count(sum(warShelters, r => r.people), 'person', 'people') + ', ' + (warShelters.length === 1 ? 'is' : 'are') + ' in a war area now and can no longer be used.', 'Shelters in war areas']);
    const summary = [
      [title + '. ' + status], [levelLine], ...(pulled ? [[pulled]] : []), ...warnings.map(w => ['WARNING: ' + w[0] + ' See the sheet ' + w[1] + '.']), [''],
      ['Clusters', names.length],
      ['Cluster names', names.join(', ') || 'None'],
      ['People housed', { f: `SUM('Shelters'!H2:H${last(shelters.length)})`, v: people }],
      ['Schools that become shelters', moves.length],
      ['Students who move', { f: `SUM('Who moves where'!H2:H${last(moveRows.length)})`, v: movers }],
      ...(gone.length ? [['Of these, their host is no longer available', sum(gone, r => r.total)]] : []),
      ['Students who stay in schools not chosen', sum(totals, r => r.stay)],
      ['Students of occupied, closed or unused schools', sum(totals, r => r.unused)],
      ['All students of these clusters', sum(totals, r => r.total)],
      ['Teaching schools in 3 + 3', shared2],
      ['Teaching schools in 2 + 2 + 2', shared3],
      ['People housed before this plan', before2],
      ['People housed after this plan', after2],
      ['War areas', war.length ? war.length + (war.length === 1 ? ' village: ' : ' villages: ') + war.join(', ') : 'None'],
      [''],
      ['Method', METHOD]
    ];

    const facts = [
      ['People housed', fmt(people)],
      ['Schools that become shelters', fmt(moves.length)],
      ['Students who move', fmt(movers)],
      ['Teaching schools in 3 + 3', fmt(shared2)],
      ['Teaching schools in 2 + 2 + 2', fmt(shared3)],
      ['Shelter levels open', levelLine.replace('Shelter levels open: ', '').replace(/\), /g, '),\n')], // one level on each line
      ['War villages', fmt(war.length)],
      ['People housed before this plan', fmt(before2)]
    ];

    // Numbers of one cluster, for its map page
    const clusterNums = name => ({
      people: sum(shelters.filter(s => s.cluster === name), s => s.people),
      shelters: shelters.filter(s => s.cluster === name && typeof s.step === 'number').length,
      moved: sum(moveRows.filter(r => r.cluster === name), r => r.total),
      b33: teaching.filter(r => r.cluster === name && r.shared === 2).length,
      b222: teaching.filter(r => r.cluster === name && r.shared === 3).length
    });

    return { warnings, warShelters, changed, without, noPlaceIds, newDays, totals, nameNo, title, status, levelLine, pulled, names, shelters, moveRows, timetable, teaching, summary, facts, war, people, movers, no, day, clusterNums };
  }

  // ---- Excel: a small workbook writer (stored zip, inline text, live totals)
  function sheets(plan, ctx) {
    const m = model(plan, ctx);
    const shelterRows = m.shelters.map(s => [s.step, s.area, s.caza, s.cluster, s.cerd, s.name, s.level, s.people, s.leaving, s.works]);
    const moveRows = m.moveRows.map((r, i) => {
      const y = i + 2;
      return [r.fromCerd, r.fromName, r.cluster, r.toCerd, r.toName, r.morning, r.afternoon, { f: `F${y}+G${y}`, v: r.total }, r.way, r.days, r.km, r.desk, r.places];
    });
    const timeRows = m.timetable.map((r, i) => {
      const y = i + 2;
      return [r.bCerd, r.bName, r.days, r.sCerd, r.sName, r.free ? '' : r.morning, r.free ? '' : r.afternoon, r.free ? '' : { f: `F${y}+G${y}`, v: r.morning + r.afternoon }];
    });
    const teachRows = m.teaching.map((r, i) => {
      const y = i + 2;
      return [r.cerd, r.name, r.area, r.caza, r.cluster, r.morning, r.afternoon, { f: `F${y}+G${y}`, v: r.morning + r.afternoon }, r.way, r.reason, r.places, r.full];
    });
    return [
      { name: 'Summary', cols: [44, 96], rows: m.summary, head: -1, bold: m.summary.map((r, i) => (!i || String(r[0]).startsWith('WARNING: ') ? i : -1)) },
      { name: 'Shelters', cols: [14, 18, 16, 14, 11, 44, 9, 10, 12, 60],
        rows: [['Step', 'REO', 'Caza', 'Cluster', 'CERD no.', 'School that becomes a shelter', 'Level', 'People', 'Students leaving', 'Works to check on site'], ...shelterRows],
        head: 0, plain: [0, 4] },
      { name: 'Who moves where', cols: [11, 40, 16, 11, 40, 11, 11, 11, 12, 24, 12, 40, 14],
        rows: [['From CERD no.', 'From school', 'Cluster', 'To CERD no.', 'To school', 'Morning students', 'Afternoon students', 'Total', 'Way', 'Days', 'Km', 'Desk note', 'Places of the receiving building'], ...moveRows],
        head: 0, plain: [0, 3] },
      { name: 'Timetables', cols: [12, 40, 30, 12, 40, 12, 12, 10],
        rows: [['Building CERD no.', 'Building', 'Days', 'School CERD no.', 'School that attends', 'Morning students', 'Afternoon students', 'Total'], ...timeRows],
        head: 0, plain: [0, 3] },
      { name: 'Teaching schools', cols: [11, 40, 16, 16, 16, 12, 12, 10, 14, 50, 10, 44],
        rows: [['CERD no.', 'School', 'REO', 'Caza', 'Cluster', 'Morning students', 'Afternoon students', 'Total', 'Way', 'Reason', 'Places in one shift', 'Check'], ...teachRows],
        head: 0, plain: [0] },
      { name: 'Cluster totals', cols: [20, 14, 14, 14, 14, 14, 16, 14, 16],
        rows: [['Cluster', 'Move in this plan', 'Moved by earlier plans', 'Without a place', 'Own students of teaching schools', 'Stay in schools not chosen', 'In occupied, closed or unused schools', 'All students', 'In war areas, not counted'],
          ...m.totals.map((r, i) => [r.name, r.move, r.earlier, r.none, r.teach, r.stay, r.unused, { f: `SUM(B${i + 2}:G${i + 2})`, v: r.total }, r.war])],
        head: 0 },
      ...(m.changed.length ? [{ name: 'Changed since', cols: [11, 40, 16, 10, 12, 40, 24, 12, 40, 28],
        rows: [['CERD no.', 'School', 'Cluster', 'Students', 'This file: CERD no.', 'This file: learns in', 'This file: days', 'Today: CERD no.', 'Today: learns in', 'Today: days'],
          ...m.changed.map(r => [r.cerd, r.name, r.cluster, r.students, r.toCerd, r.toName, r.days, r.nowCerd, r.nowName, r.nowDays])], head: 0, plain: [0, 4, 7] }] : []),
      ...(m.warShelters.length ? [{ name: 'Shelters in war areas', cols: [11, 40, 16, 12, 12, 70],
        rows: [['CERD no.', 'Shelter no longer usable', 'Cluster', 'People who were there', 'Students', 'Its students'],
          ...m.warShelters.map(r => [r.cerd, r.name, r.cluster, r.people, r.students, r.place])], head: 0, plain: [0] }] : []),
      ...(m.without.length ? [{ name: 'Without a place', cols: [11, 40, 18, 16, 16, 12, 12, 10],
        rows: [['CERD no.', 'School', 'REO', 'Caza', 'Cluster', 'Morning students', 'Afternoon students', 'Total'],
          ...m.without.map((r, i) => [r.cerd, r.name, r.area, r.caza, r.cluster, r.morning, r.afternoon, { f: `F${i + 2}+G${i + 2}`, v: r.morning + r.afternoon }])], head: 0, plain: [0] }] : []),
      ...(m.newDays.length ? [{ name: 'New days', cols: [12, 40, 12, 40, 10, 26, 26],
        rows: [['Building CERD no.', 'Building', 'School CERD no.', 'School whose days change', 'Students', 'Days before this plan', 'New days'],
          ...m.newDays.map(r => [r.bCerd, r.bName, r.sCerd, r.sName, r.students, r.old, r.now])], head: 0, plain: [0, 2] }] : [])
    ];
  }

  function xlsx(list) {
    const esc = t => String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const col = i => (i > 25 ? col(Math.floor(i / 26) - 1) + col(i % 26) : String.fromCharCode(65 + i));
    const AR = /[\u0600-\u06ff]/;
    const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NS = 'http://schemas.openxmlformats.org/';
    const MAIN = `xmlns="${NS}spreadsheetml/2006/main"`;
    const files = [];

    list.forEach((s, i) => {
      const hr = s.head, lastRow = s.rows.length, W = s.cols.length;
      const rows = s.rows.map((r, y) => {
        const cells = r.map((c, x) => {
          if (c === '' || c == null) return '';
          const ref = col(x) + (y + 1);
          if (typeof c === 'object') return `<c r="${ref}" s="4"><f>${esc(c.f)}</f><v>${Number(c.v) || 0}</v></c>`;
          if (typeof c === 'number') return `<c r="${ref}" s="${s.plain && s.plain.includes(x) ? 6 : 2}"><v>${Number.isFinite(c) ? c : 0}</v></c>`;
          const style = y === hr ? 1 : (s.bold && s.bold.includes(y) ? 3 : (AR.test(c) ? 5 : 0));
          return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(c)}</t></is></c>`;
        }).join('');
        return `<row r="${y + 1}"${y === hr ? ' ht="32" customHeight="1"' : ''}>${cells}</row>`;
      }).join('');
      const pane = hr >= 0 ? `<pane ySplit="${hr + 1}" topLeftCell="A${hr + 2}" activePane="bottomLeft" state="frozen"/>` : '';
      const filter = hr >= 0 && lastRow > hr + 1 ? `<autoFilter ref="A${hr + 1}:${col(W - 1)}${lastRow}"/>` : '';
      files.push([`xl/worksheets/sheet${i + 1}.xml`, `${HEAD}<worksheet ${MAIN}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews><cols>${s.cols.map((w, x) => `<col min="${x + 1}" max="${x + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${filter}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`]);
    });

    const font = (b, c, z = 10) => `<font>${b ? '<b/>' : ''}<sz val="${z}"/><color rgb="FF${c}"/><name val="Arial"/></font>`;
    const xf = (fontId, fillId, fmtId, al) => `<xf numFmtId="${fmtId}" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment ${al}/></xf>`;
    files.push(['xl/styles.xml', `${HEAD}<styleSheet ${MAIN}><fonts count="4">${font(0, '0E2A35')}${font(1, 'FFFFFF')}${font(1, '0E2A35')}${font(1, '103C4C', 14)}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF103C4C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">${xf(0, 0, 0, 'vertical="top" wrapText="1"')}${xf(1, 2, 0, 'vertical="center" wrapText="1"')}${xf(0, 0, 3, 'vertical="top"')}${xf(3, 0, 0, 'vertical="center"')}${xf(2, 0, 3, 'vertical="top"')}${xf(0, 0, 0, 'vertical="top" horizontal="right" readingOrder="2" wrapText="1"')}${xf(0, 0, 0, 'vertical="top" horizontal="left"')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]);

    const filters = list.map((s, i) => (s.head >= 0 && s.rows.length > s.head + 1 ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name)}'!$A$${s.head + 1}:$${col(s.cols.length - 1)}$${s.rows.length}</definedName>` : '')).join('');
    files.push(['xl/workbook.xml', `${HEAD}<workbook ${MAIN} xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${list.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${filters ? `<definedNames>${filters}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`]);
    files.push(['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${NS}package/2006/relationships">${list.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${list.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`]);
    files.push(['_rels/.rels', `${HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`]);
    files.unshift(['[Content_Types].xml', `${HEAD}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`]);

    // Zip container (stored, no compression)
    const CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC[n] = c >>> 0;
    }
    const crc = u => { let c = -1; for (const b of u) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
    const enc = t => new TextEncoder().encode(t);
    const le = (...fields) => { const out = []; for (const [v, n] of fields) for (let i = 0; i < n; i++) out.push(Math.floor(v / 2 ** (8 * i)) & 255); return new Uint8Array(out); };
    const parts = [], central = [];
    let offset = 0;
    for (const [name, text] of files) {
      const nm = enc(name), data = enc(text), c = crc(data);
      const h = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x5b9c, 2], [c, 4], [data.length, 4], [data.length, 4], [nm.length, 2], [0, 2]];
      parts.push(le([0x04034b50, 4], ...h), nm, data);
      central.push(le([0x02014b50, 4], [20, 2], ...h, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), nm);
      offset += 30 + nm.length + data.length;
    }
    const cdSize = central.reduce((a, u) => a + u.length, 0);
    const end = le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [cdSize, 4], [offset, 4], [0, 2]);
    return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // Map parts of the plan that do not depend on the page: village ground is drawn from ctx
  function planParts(plan, ctx) {
    const war = new Set(plan.war || []);
    const areas = (plan.clusters || []).map(name => {
      const C = ctx.after.clusters[name];
      const pts = C ? (C.schools || []).filter(s => s.x).map(proj) : [];
      return { name, pts, hull: pts.length >= 3 ? hull(pts) : null };
    });
    // yellow line: raw guide lists become points in kilometres; lists already in points are kept
    const yl = [];
    for (const l of ctx.yellow || []) {
      if (Array.isArray(l[0])) { yl.push(l); continue; }
      const pts = [];
      for (let i = 0; i + 1 < l.length; i += 2) pts.push(proj({ x: 35 + Number(l[i]) / 1e4, y: 33 + Number(l[i + 1]) / 1e4 }));
      yl.push(pts);
    }
    // the whole ground, for the small map of the country
    const vb = (ctx.villages || []).filter(v => v.b).map(v => v.b);
    const allBox = vb.length
      ? [Math.min(...vb.map(b => b[0])), Math.min(...vb.map(b => b[1])), Math.max(...vb.map(b => b[2])), Math.max(...vb.map(b => b[3]))]
      : [-100, -100, 100, 100];
    return { war, areas, yl, allBox };
  }

  // ---- PDF: landscape A4. Pages are drawn on canvases, turned into pictures at once, and the
  // footers are text in the PDF itself, so a long plan does not keep every page in memory.
  function paint(plan, ctx, m, keep) {
    const AR = /[\u0600-\u06ff]/;
    const pages = [];
    const pp = planParts(plan, ctx);
    let c = null, x = null, y = 0;
    const font = (w, z) => `${w} ${z}px "IBM Plex Sans","IBM Plex Sans Arabic",Arial,sans-serif`;

    const finish = () => {
      if (!c) return;
      if (keep) pages.push({ canvas: c });
      else {
        const bin = atob(c.toDataURL('image/jpeg', .9).split(',')[1]);
        const u = new Uint8Array(bin.length);
        for (let j = 0; j < bin.length; j++) u[j] = bin.charCodeAt(j);
        pages.push({ w: c.width, h: c.height, u });
        c.width = c.height = 0;
      }
      c = null;
    };
    const newPage = () => {
      finish();
      c = document.createElement('canvas');
      c.width = PW * K; c.height = PH * K;
      x = c.getContext('2d');
      x.scale(K, K);
      x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH);
      x.lineJoin = 'round';
      y = MG;
    };
    // Lines that fit the width; the font must already be set
    const wrap = (t, w) => {
      const out = [];
      for (const part of String(t).split('\n')) {
        let l = '';
        for (const word of part.split(' ')) {
          const n = l ? l + ' ' + word : word;
          if (l && x.measureText(n).width > w) { out.push(l); l = word; } else l = n;
        }
        out.push(l);
      }
      return out;
    };
    const text = (t, X, Y, w, align, col) => {
      const rtl = AR.test(t) && !/^[\d(]*[a-z]/i.test(t);
      x.direction = rtl ? 'rtl' : 'ltr';
      x.textAlign = align || 'left';
      x.fillStyle = col || COL.ink;
      x.fillText(t, align === 'right' ? X + w : X, Y);
    };
    const para = (t, X, w, z, wt, col, max = 99) => {
      x.font = font(wt || 400, z);
      let lines = wrap(t, w);
      if (lines.length > max) { lines = lines.slice(0, max); lines[max - 1] += ' ...'; }
      for (const s of lines) { y += z * 1.35; text(s, X, y, w, 'left', col); }
    };
    const heading = t => {
      if (y > PH - 150) newPage();
      y += 14;
      para(t, MG, PW - 2 * MG, 15, 700, '#103c4c');
      y += 6;
    };

    // A table: header repeated on each page (wrapping when a column is narrow); a row is never cut
    const table = (cols, rows) => {
      const Z = 8.6, LH = 11.4, P = 4, tw = PW - 2 * MG;
      const total = cols.reduce((a, q) => a + q[1], 0);
      const W = cols.map(q => q[1] * tw / total);
      const header = () => {
        x.font = font(600, Z);
        const hl = cols.map((q, i) => wrap(q[0], W[i] - 2 * P));
        const H = Math.max(17, Math.max(...hl.map(l => l.length)) * 11 + 6);
        x.fillStyle = '#103c4c';
        x.fillRect(MG, y, tw, H);
        let X = MG;
        cols.forEach((q, i) => { hl[i].forEach((s, j) => text(s, X + P, y + 11.8 + j * 11, W[i] - 2 * P, q[2] === 'r' ? 'right' : 'left', '#fff')); X += W[i]; });
        y += H;
      };
      if (y > PH - 90) newPage();
      header();
      const body = rows.length ? rows : [['Nothing to show', ...cols.slice(1).map(() => '')]];
      for (const r of body) {
        x.font = font(400, Z);
        const cells = cols.map((q, i) => wrap(r[i] == null ? '' : String(r[i]), W[i] - 2 * P));
        const n = Math.max(1, ...cells.map(l => l.length));
        const h = n * LH + 2 * P;
        if (y + h > PH - MG - 20) { newPage(); header(); x.font = font(400, Z); }
        let X = MG;
        cells.forEach((lines, i) => {
          lines.forEach((s, j) => {
            const ar = AR.test(s) && !/[a-z]/i.test(s);
            text(s, X + P, y + P + 7.6 + j * LH, W[i] - 2 * P, cols[i][2] === 'r' || ar ? 'right' : 'left', COL.ink);
          });
          X += W[i];
        });
        y += h;
        x.strokeStyle = '#cfdadf'; x.lineWidth = .6;
        x.beginPath(); x.moveTo(MG, y); x.lineTo(PW - MG, y); x.stroke();
      }
      y += 6;
    };

    // One symbol per role: orange house, blue square with book, green circle with plus, grey dash
    const symbol = (role, X, Y, r) => {
      const CM = window.ClusterMap;
      if (CM && typeof CM.drawSymbol === 'function') { CM.drawSymbol(x, role, X, Y, r, COL); return; }
      x.save();
      x.lineWidth = 1;
      if (role === 'orange') {
        x.beginPath();
        x.moveTo(X, Y - r); x.lineTo(X + r, Y - r * .1); x.lineTo(X + r, Y + r); x.lineTo(X - r, Y + r); x.lineTo(X - r, Y - r * .1);
        x.closePath();
        x.fillStyle = COL.orange; x.strokeStyle = COL.outl; x.fill(); x.stroke();
      } else if (role === 'blue') {
        x.fillStyle = COL.blue; x.fillRect(X - r, Y - r, 2 * r, 2 * r);
        x.strokeStyle = '#fff'; x.strokeRect(X - r * .6, Y - r * .45, r * 1.2, r * .9);
      } else if (role === 'green') {
        x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = COL.green; x.fill();
        x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(X - r * .55, Y); x.lineTo(X + r * .55, Y); x.moveTo(X, Y - r * .55); x.lineTo(X, Y + r * .55); x.stroke();
      } else {
        x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = COL.grey; x.fill();
        x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(X - r * .5, Y); x.lineTo(X + r * .5, Y); x.stroke();
      }
      x.restore();
    };

    // Ground: sea, villages (war villages with red stripes), yellow line. z and (ox, oy) map km to the box.
    const ground = (box, z, ox, oy) => {
      const inView = b => b[2] * z + ox >= box[0] && b[0] * z + ox <= box[2] && b[3] * z + oy >= box[1] && b[1] * z + oy <= box[3];
      x.save();
      x.translate(ox, oy); x.scale(z, z);
      const seaPath = ctx.sea ? (ctx.sea.path || (ctx.sea instanceof Path2D ? ctx.sea : null)) : null;
      if (seaPath) { x.fillStyle = COL.sea; x.fill(seaPath); }
      for (const v of ctx.villages || []) {
        if (!v.path || !v.b || !inView(v.b)) continue;
        const isWar = pp.war.has(v.i);
        x.fillStyle = isWar ? COL.war : COL.land;
        x.fill(v.path);
        if (isWar) {
          // red stripes, clipped to the village, about 6 px apart on screen
          x.save();
          x.clip(v.path);
          x.strokeStyle = COL.warl; x.lineWidth = 1.1 / z;
          const sp = 6 / z, [bx0, by0, bx1, by1] = v.b;
          for (let k = by0 - bx1; k <= by1 - bx0; k += sp) { x.beginPath(); x.moveTo(bx0, bx0 + k); x.lineTo(bx1, bx1 + k); x.stroke(); }
          x.restore();
        }
        x.strokeStyle = COL.edge; x.lineWidth = .4 / z;
        x.stroke(v.path);
      }
      for (const l of pp.yl) {
        if (l.length < 2) continue;
        for (const [colour, width] of [['#3a2c00', 2.6], ['#ffd000', 1.3]]) {
          x.strokeStyle = colour; x.lineWidth = width / z; x.lineJoin = 'round'; x.lineCap = 'round';
          x.beginPath();
          l.forEach((p, i) => { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); });
          x.stroke();
        }
      }
      x.restore();
    };

    // Arrow from a school to its host (both in screen coordinates), stopped short of the symbols
    const arrow = (p, e) => {
      const L = Math.hypot(e[0] - p[0], e[1] - p[1]);
      if (L < 20) return;
      const ux = (e[0] - p[0]) / L, uy = (e[1] - p[1]) / L;
      const a = [p[0] + ux * 8, p[1] + uy * 8], b = [e[0] - ux * 9, e[1] - uy * 9];
      const cx = (a[0] + b[0]) / 2 - uy * L * .12, cy = (a[1] + b[1]) / 2 + ux * L * .12;
      x.strokeStyle = COL.ink; x.fillStyle = COL.ink; x.lineWidth = 1; x.globalAlpha = .7;
      x.beginPath(); x.moveTo(a[0], a[1]); x.quadraticCurveTo(cx, cy, b[0], b[1]); x.stroke();
      const ang = Math.atan2(b[1] - cy, b[0] - cx), r = 6;
      x.beginPath(); x.moveTo(b[0], b[1]);
      x.lineTo(b[0] - r * Math.cos(ang - .45), b[1] - r * Math.sin(ang - .45));
      x.lineTo(b[0] - r * Math.cos(ang + .45), b[1] - r * Math.sin(ang + .45));
      x.closePath(); x.fill();
      x.globalAlpha = 1;
    };

    // The open levels in the corner of a map, on as many lines as they need
    const levelNote = (X, Y, w) => {
      x.font = font(600, 9);
      const whole = m.levelLine.replace(/ (?=\(|[^(]*\))/g, '\u00a0'); // a level is never cut in two
      wrap(whole, w).forEach((s, i) => text(s, X, Y + i * 12, w, 'left', COL.ink));
    };

    // Legend strip along the bottom of a map box
    const legend = (X0, Y0, mw, mh, withArrow) => {
      x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(X0, Y0 + mh - 34, mw, 34);
      let LX = X0 + 8, LY = Y0 + mh - 24;
      x.font = font(400, 8.5);
      const item = (draw, label) => {
        draw(LX + 5, LY);
        text(label, LX + 13, LY + 3.5, 200, 'left', '#4d646e');
        LX += x.measureText(label).width + 30;
      };
      const newRow = () => { LX = X0 + 8; LY += 14; };
      item((X, Y) => symbol('orange', X, Y, 4), 'Shelter');
      item((X, Y) => symbol('blue', X, Y, 4), 'Teaching school');
      item((X, Y) => symbol('green', X, Y, 4), 'Can become shelter');
      newRow();
      item((X, Y) => symbol('grey', X, Y, 4), 'Not available');
      item((X, Y) => { x.fillStyle = COL.war; x.fillRect(X - 5, Y - 4, 10, 8); x.strokeStyle = COL.warl; x.lineWidth = .8; x.beginPath(); x.moveTo(X - 5, Y + 2); x.lineTo(X + 1, Y - 4); x.moveTo(X - 1, Y + 4); x.lineTo(X + 5, Y - 2); x.stroke(); }, 'War area');
      item((X, Y) => { x.strokeStyle = '#3a2c00'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(X - 5, Y); x.lineTo(X + 5, Y); x.stroke(); x.strokeStyle = '#ffd000'; x.lineWidth = 1; x.stroke(); }, 'Yellow line, approximate');
      if (withArrow) item((X, Y) => {
        x.strokeStyle = COL.ink; x.fillStyle = COL.ink; x.lineWidth = 1;
        x.beginPath(); x.moveTo(X - 6, Y); x.lineTo(X + 4, Y); x.stroke();
        x.beginPath(); x.moveTo(X + 6, Y); x.lineTo(X + 1, Y - 3); x.lineTo(X + 1, Y + 3); x.closePath(); x.fill();
      }, 'Students move to this school');
    };

    // Small map of the country: only the clusters of this plan, as orange areas
    const countryMap = (X0, Y0, mw, mh) => {
      x.save();
      x.beginPath(); x.rect(X0, Y0, mw, mh); x.clip();
      x.fillStyle = '#eef4f6'; x.fillRect(X0, Y0, mw, mh);
      const B = pp.allBox, avH = mh - 40;
      const z = Math.min((mw - 16) / (B[2] - B[0]), avH / (B[3] - B[1]));
      const ox = X0 + mw / 2 - (B[0] + B[2]) / 2 * z, oy = Y0 + avH / 2 - (B[1] + B[3]) / 2 * z;
      const S = p => [p[0] * z + ox, p[1] * z + oy];
      ground([X0, Y0, X0 + mw, Y0 + mh], z, ox, oy);
      const labels = [];
      for (const a of pp.areas) {
        if (!a.pts.length) continue;
        const sp = a.pts.map(S);
        x.beginPath();
        if (a.hull) { a.hull.map(S).forEach((q, i) => { if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.closePath(); }
        else { const cx = sp.reduce((s, q) => s + q[0], 0) / sp.length, cy = sp.reduce((s, q) => s + q[1], 0) / sp.length; x.arc(cx, cy, Math.max(7, 4 * z), 0, 7); }
        x.fillStyle = COL.act; x.globalAlpha = .85; x.fill(); x.globalAlpha = 1;
        x.strokeStyle = COL.outl; x.lineWidth = 1.2; x.stroke();
        labels.push([a.name, sp.reduce((s, q) => s + q[0], 0) / sp.length, sp.reduce((s, q) => s + q[1], 0) / sp.length]);
      }
      x.font = font(700, 9); x.textAlign = 'center'; x.direction = 'ltr';
      for (const [n, cx, cy] of labels) {
        x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeText(n, cx, cy - 6);
        x.fillStyle = COL.ink; x.fillText(n, cx, cy - 6);
      }
      x.restore();
      legend(X0, Y0, mw, mh, false);
      levelNote(X0 + 8, Y0 + 14, mw - 16);
    };

    // One map page: a cluster, fitted with a margin; every school with its symbol and CERD number
    const clusterMap = (name, X0, Y0, mw, mh) => {
      const C = ctx.after.clusters[name];
      const moveIds = new Set(plan.moves.map(mv => String(mv.id)).concat((plan.reuse || []).map(r => String(r.id))));
      const nodes = [];
      for (const s of C ? C.schools || [] : []) {
        if (!s.x) continue;
        const role = moveIds.has(String(s.id)) ? 'orange' : ((C.role || {})[s.id] || 'grey');
        if (role === 'war') continue;
        nodes.push({ id: s.id, p: proj(s), role });
      }
      const byId = new Map(nodes.map(n => [String(n.id), n]));
      const links = [];
      const link = (a, b) => { if (byId.has(String(a)) && byId.has(String(b))) links.push([String(a), String(b)]); };
      plan.moves.forEach(mv => (mv.go || []).forEach(g => link(mv.id, g.h)));
      (plan.stu || []).forEach(g => link(g.home, g.h));
      x.save();
      x.beginPath(); x.rect(X0, Y0, mw, mh); x.clip();
      x.fillStyle = '#eef4f6'; x.fillRect(X0, Y0, mw, mh);
      if (!nodes.length) { x.restore(); x.font = font(400, 10); text('No school of this cluster has a map position.', X0 + 10, Y0 + 20, mw, 'left', '#4d646e'); return; }
      const pad = 40, avH = mh - 34;   // the strip at the bottom is kept clear
      const minX = Math.min(...nodes.map(n => n.p[0])), maxX = Math.max(...nodes.map(n => n.p[0]));
      const minY = Math.min(...nodes.map(n => n.p[1])), maxY = Math.max(...nodes.map(n => n.p[1]));
      const w = Math.max(maxX - minX, 4), h = Math.max(maxY - minY, 4);
      const z = Math.min((mw - 2 * pad) / w, (avH - 2 * pad) / h);
      const ox = X0 + mw / 2 - (minX + maxX) / 2 * z, oy = Y0 + avH / 2 - (minY + maxY) / 2 * z;
      for (const n of nodes) n.s = [n.p[0] * z + ox, n.p[1] * z + oy];

      // spread schools that sit on top of each other: a thin line goes back to the real place
      const D = 18, placed = [];
      for (const n of nodes.slice().sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))) {
        let d = n.s.slice();
        const free = q => placed.every(p => Math.hypot(p[0] - q[0], p[1] - q[1]) >= D);
        if (!free(d)) {
          let found = false;
          for (let ring = 1; ring <= 8 && !found; ring++) {
            for (let k = 0; k < 8 * ring && !found; k++) {
              const a = k / (8 * ring) * 2 * Math.PI + ring * .3;
              const q = [n.s[0] + Math.cos(a) * D * ring, n.s[1] + Math.sin(a) * D * ring];
              if (free(q)) { d = q; found = true; }
            }
          }
        }
        placed.push(d);
        n.d = d;
      }

      ground([X0, Y0, X0 + mw, Y0 + mh], z, ox, oy);
      // cluster outline
      const sp = nodes.map(n => n.s);
      if (sp.length >= 3) {
        const hl = hull(sp);
        if (hl.length >= 3) {
          x.beginPath(); hl.forEach((q, i) => { if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.closePath();
          x.fillStyle = COL.act; x.globalAlpha = .6; x.fill(); x.globalAlpha = 1;
          x.strokeStyle = COL.outl; x.lineWidth = 1.2; x.stroke();
        }
      }
      // leader lines, arrows, then symbols
      for (const n of nodes) {
        if (Math.hypot(n.d[0] - n.s[0], n.d[1] - n.s[1]) > 1) {
          x.strokeStyle = COL.ink; x.globalAlpha = .5; x.lineWidth = .6;
          x.beginPath(); x.moveTo(n.s[0], n.s[1]); x.lineTo(n.d[0], n.d[1]); x.stroke(); x.globalAlpha = 1;
        }
      }
      for (const [a, b] of links) arrow(byId.get(a).d, byId.get(b).d);
      for (const n of nodes) {
        symbol(n.role, n.d[0], n.d[1], 6);
        if (m.noPlaceIds.has(String(n.id))) { x.strokeStyle = COL.warl; x.lineWidth = 2; x.setLineDash([3, 2]); x.beginPath(); x.arc(n.d[0], n.d[1], 11, 0, 7); x.stroke(); x.setLineDash([]); }
      }

      // CERD numbers: only where they cover no symbol and no other number
      x.font = font(700, 8); x.textAlign = 'left'; x.direction = 'ltr';
      const boxes = nodes.map(n => [n.d[0] - 9, n.d[1] - 9, n.d[0] + 9, n.d[1] + 9]);
      const labelled = [];
      for (const n of nodes.slice().sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))) {
        const label = String(n.id), wd = x.measureText(label).width;
        const cands = [[n.d[0] + 10, n.d[1] - 3], [n.d[0] - 12 - wd, n.d[1] - 3], [n.d[0] - wd / 2, n.d[1] - 13], [n.d[0] - wd / 2, n.d[1] + 19], [n.d[0] + 10, n.d[1] + 13], [n.d[0] - 12 - wd, n.d[1] + 13]];
        for (const [lx, ly] of cands) {
          const bx = [lx - 1, ly - 9, lx + wd + 1, ly + 3];
          const hit = [...boxes, ...labelled].some(b => b[0] < bx[2] && b[2] > bx[0] && b[1] < bx[3] && b[3] > bx[1]);
          const outside = bx[0] < X0 + 2 || bx[2] > X0 + mw - 2 || bx[1] < Y0 + 2 || bx[3] > Y0 + avH;
          if (hit || outside) continue;
          labelled.push(bx);
          x.strokeStyle = '#fff'; x.lineWidth = 2.4; x.strokeText(label, lx, ly);
          x.fillStyle = COL.ink; x.fillText(label, lx, ly);
          break;
        }
      }
      x.restore();

      // corner note and scale bar
      const L = nice(120 / z), len = L * z, bx = X0 + mw - len - 16, by = Y0 + 22;
      levelNote(X0 + 8, Y0 + 14, bx - X0 - 24);
      x.strokeStyle = COL.ink; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + len, by); x.moveTo(bx, by - 4); x.lineTo(bx, by + 4); x.moveTo(bx + len, by - 4); x.lineTo(bx + len, by + 4); x.stroke();
      x.font = font(400, 8.5); text(L + ' km', bx, by - 6, len, 'left', COL.ink);
      legend(X0, Y0, mw, mh, true);
    };

    // ---- page 1: title, status, key facts and the small map
    newPage();
    para(m.title + '. ' + m.status, MG, PW - 2 * MG, 20, 700, '#103c4c');
    y += 6;
    if (m.pulled) para(m.pulled, MG, PW - 2 * MG, 10, 400, '#4d646e');
    const TABLE = { 'Changed since': 'This plan has changed since', 'Without a place': 'Schools without a place', 'Shelters in war areas': 'Shelters in a war area now' };
    // warnings in a box of their own, before anything else
    if (m.warnings.length) {
      y += 8;
      const y0 = y;
      for (const [s, where] of m.warnings) para('Warning. ' + s + ' See the table "' + TABLE[where] + '".', MG + 10, PW - 2 * MG - 20, 11, 700, COL.warl);
      y += 8;
      x.strokeStyle = COL.warl; x.lineWidth = 1.5; x.strokeRect(MG, y0, PW - 2 * MG, y - y0);
    }
    y += 10;
    const top = y, mw = 430, mh = PH - MG - 30 - top;
    countryMap(MG, top, mw, mh);
    const fx = MG + mw + 24, fw = PW - MG - fx;
    let fy = top - 4;
    for (const [k, v] of m.facts) {
      fy += 17;
      x.font = font(400, 10); text(k, fx, fy, fw - 70, 'left', COL.ink);
      x.font = font(700, 11);
      String(v).split('\n').forEach((s, i) => { if (i) fy += 14; text(s, fx, fy, fw, 'right', COL.ink); });
      x.strokeStyle = '#cfdadf'; x.lineWidth = .6;
      x.beginPath(); x.moveTo(fx, fy + 6); x.lineTo(PW - MG, fy + 6); x.stroke();
      fy += 3;
    }
    y = fy + 14;
    if (pp.war.size) { para('War areas', fx, fw, 11, 700); para(m.war.join(', ') + '.', fx, fw, 9, 400, '#4d646e', 6); y += 8; }
    para('Before you use this plan', fx, fw, 11, 700);
    para('Check each building on site before use: its places, its capacity and its desks. Places come from May 2026 counts or 10 people per classroom.', fx, fw, 9, 400, '#4d646e');
    const names = plan.clusters || [];
    if (names.length > MAX_MAPS) para('The maps of the other ' + (names.length - MAX_MAPS) + ' clusters are on the site.', fx, fw, 9, 400, '#4d646e');

    // ---- one map page per cluster (at most MAX_MAPS)
    for (const name of names.slice(0, MAX_MAPS)) {
      newPage();
      para(name, MG, PW - 2 * MG, 20, 700, '#103c4c');
      y += 8;
      const ctop = y, cmh = PH - ctop - 100;
      clusterMap(name, MG, ctop, PW - 2 * MG, cmh);
      y = ctop + cmh + 10;
      const k = m.clusterNums(name);
      para(`People it can house: ${fmt(k.people)}. Shelters: ${fmt(k.shelters)}. Students who move: ${fmt(k.moved)}. Teaching buildings in 3 + 3: ${fmt(k.b33)}. In 2 + 2 + 2: ${fmt(k.b222)}.`, MG, PW - 2 * MG, 10.5, 400, COL.ink);
      const C = ctx.after.clusters[name];
      const lost = C ? C.schools.filter(s => m.noPlaceIds.has(String(s.id))) : [];
      if (lost.length) para('No place for the students of (red ring): ' + lost.map(s => s.id).join(', ') + '.', MG, PW - 2 * MG, 10, 700, COL.warl, 2);
      const unplaced = C ? (C.schools || []).filter(s => !s.x).map(s => s.id) : [];
      if (unplaced.length) para('No map position, so not drawn here: ' + unplaced.join(', ') + '.', MG, PW - 2 * MG, 9, 400, '#4d646e', lost.length ? 2 : 3);
    }

    // ---- tables
    newPage();
    if (m.changed.length) {
      heading('This plan has changed since');
      table([['CERD no.', 46, 'r'], ['School', 130], ['Cluster', 64], ['Students', 46, 'r'], ['This file says', 180], ['Days in this file', 100], ['True today', 180], ['Days today', 110]],
        m.changed.map(r => [r.cerd, r.name, r.cluster, fmt(r.students), r.toCerd === '' ? r.toName : m.nameNo({ n: r.toName, id: r.toCerd }), r.days, r.nowCerd === '' ? r.nowName : m.nameNo({ n: r.nowName, id: r.nowCerd }), r.nowDays]));
    }
    if (m.warShelters.length) {
      heading('Shelters in a war area now');
      table([['CERD no.', 46, 'r'], ['Shelter no longer usable', 180], ['Cluster', 80], ['People who were there', 70, 'r'], ['Students', 50, 'r'], ['Its students', 330]],
        m.warShelters.map(r => [r.cerd, r.name, r.cluster, fmt(r.people), fmt(r.students), r.place]));
    }
    if (m.without.length) {
      heading('Schools without a place');
      table([['CERD no.', 46, 'r'], ['School', 200], ['REO', 90], ['Caza', 90], ['Cluster', 80], ['Morning', 50, 'r'], ['Afternoon', 50, 'r'], ['Total', 50, 'r']],
        m.without.map(r => [r.cerd, r.name, r.area, r.caza, r.cluster, fmt(r.morning), fmt(r.afternoon), fmt(r.morning + r.afternoon)]));
    }
    heading('Shelters');
    table([['Step', 34], ['REO', 84], ['Caza', 70], ['Cluster', 70], ['CERD no.', 46, 'r'], ['School', 150], ['Level', 40], ['People', 44, 'r'], ['Students leaving', 54, 'r'], ['Works to check on site', 190]],
      m.shelters.map(s => [s.step, s.area, s.caza, s.cluster, s.cerd, s.name, s.level, fmt(s.people), fmt(s.leaving), s.works]));
    heading('Who moves where');
    table([['From CERD no.', 44, 'r'], ['From school', 120], ['Cluster', 70], ['To CERD no.', 44, 'r'], ['To school', 120], ['Places there', 42, 'r'], ['Morning', 48, 'r'], ['Afternoon', 58, 'r'], ['Total', 42, 'r'], ['Way', 60], ['Days', 120], ['km', 44, 'r'], ['Desk note', 110]],
      m.moveRows.map(r => [r.fromCerd, r.fromName, r.cluster, r.toCerd, r.toName, fmt(r.places), fmt(r.morning), fmt(r.afternoon), fmt(r.total), r.way, r.days, r.km === 'Not known' ? r.km : r.km.toFixed(1), r.desk]));
    heading('Timetables');
    table([['Building CERD no.', 60, 'r'], ['Building', 130], ['Days', 150], ['School CERD no.', 60, 'r'], ['School that attends', 130], ['Morning', 46, 'r'], ['Afternoon', 50, 'r']],
      m.timetable.map(r => [r.bCerd, r.bName, r.days, r.sCerd, r.sName, r.free ? '' : fmt(r.morning), r.free ? '' : fmt(r.afternoon)]));
    if (m.newDays.length) {
      heading('Schools whose days change');
      table([['Building CERD no.', 60, 'r'], ['Building', 150], ['School CERD no.', 60, 'r'], ['School', 150], ['Students', 50, 'r'], ['Days before this plan', 130], ['New days', 130]],
        m.newDays.map(r => [r.bCerd, r.bName, r.sCerd, r.sName, fmt(r.students), r.old, r.now]));
    }
    heading('Teaching schools');
    table([['CERD no.', 46, 'r'], ['School', 160], ['REO', 80], ['Caza', 80], ['Cluster', 70], ['Morning', 46, 'r'], ['Afternoon', 50, 'r'], ['Places', 42, 'r'], ['Way', 60], ['Reason', 200]],
      m.teaching.map(r => [r.cerd, r.name, r.area, r.caza, r.cluster, fmt(r.morning), fmt(r.afternoon), fmt(r.places), r.way, r.reason + (r.full ? '. ' + r.full : '')]));
    heading('Students of each cluster');
    table([['Cluster', 100], ['Move in this plan', 60, 'r'], ['Moved by earlier plans', 60, 'r'], ['Without a place', 60, 'r'], ['Own students of teaching schools', 80, 'r'], ['Stay in schools not chosen', 70, 'r'], ['In occupied, closed or unused schools', 80, 'r'], ['All students', 60, 'r'], ['In war areas, not counted', 70, 'r']],
      m.totals.map(r => [r.name, r.move, r.earlier, r.none, r.teach, r.stay, r.unused, r.total, r.war].map((v, i) => (i ? fmt(v) : v))));

    finish();
    return pages;
  }

  // PDF file: objects, one picture per page, footers as text, cross-reference table
  function encodePdf(pages, m) {
    const enc = new TextEncoder(), out = [], off = [];
    let len = 0;
    const put = u => { const b = typeof u === 'string' ? enc.encode(u) : u; out.push(b); len += b.length; };
    const obj = (n, ...body) => { off[n] = len; put(n + ' 0 obj\n'); body.forEach(put); put('\nendobj\n'); };
    const P = pages.length;
    const N = 5 + 3 * P;   // objects: 1 catalog, 2 pages, 3 info, 4 font, then 3 per page
    const title = String(m.title + '. ' + m.status).replace(/[()\\]/g, ' ');
    put('%PDF-1.4\n%\u00e2\u00e3\n');
    obj(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>>>>');
    obj(2, `<</Type/Pages/Count ${P}/Kids[${pages.map((_, i) => `${5 + i * 3} 0 R`).join(' ')}]>>`);
    obj(3, `<</Title(${title})/Producer(School shelter planner)>>`);
    obj(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>');
    pages.forEach((p, i) => {
      const n = 5 + i * 3;
      const cs = `q ${PW} 0 0 ${PH} 0 0 cm /I Do Q\nBT /F1 8 Tf 36 16 Td (${title}) Tj ET\nBT /F1 8 Tf ${PW - 100} 16 Td (Page ${i + 1} of ${P}) Tj ET`;
      obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<</XObject<</I ${n + 2} 0 R>>/Font<</F1 4 0 R>>>>/Contents ${n + 1} 0 R>>`);
      obj(n + 1, `<</Length ${cs.length}>>stream\n${cs}\nendstream`);
      obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.u.length}>>stream\n`, p.u, '\nendstream');
    });
    const at = len;
    put(`xref\n0 ${N}\n0000000000 65535 f \n${off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${N}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${at}\n%%EOF`);
    return new Blob(out, { type: 'application/pdf' });
  }

  // File name without extension: the plan number and the date it was made
  function fileName(plan, ctx) {
    const no = ctx.no || 0;
    const dt = plan.at ? new Date(plan.at) : null;
    const iso = dt ? dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0') : '';
    const base = no ? 'School shelter plan ' + no : 'School shelter plan, not activated yet';
    return iso ? base + ' (' + iso + ')' : base;
  }

  // ---- A list (the "Shelters and moves" page): what is on the screen, as Excel or PDF.
  // doc = { title, lines: [], tables: [{ name, cols: [[header, relative width]], rows: [[]], empty }] }
  // It needs no plan and no school list.
  // For the PDF only: doc.picture = { canvas, caption, legend: [[role, text]] } goes on page 1.
  const cellText = v => (v == null ? '' : String(v).replace(/\r\n?/g, '\n'));

  function listSheets(doc) {
    const used = new Set();
    const top = [doc.title, ...(doc.lines || [])].map(cellText);
    return (doc.tables || []).map((t, i) => {
      // a sheet name: at most 31 characters, none of []:*?/\ and each only once
      const base = cellText(t.name).replace(/[\[\]:*?\/\\'\x00-\x1f]+/g, ' ').trim().slice(0, 31).trim() || 'Sheet ' + (i + 1);
      let name = base;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = base.slice(0, 30 - String(n).length).trim() + ' ' + n;
      used.add(name.toLowerCase());

      const plain = t.cols.map((q, x) => (/CERD/i.test(q[0]) ? x : -1)).filter(x => x >= 0);
      const body = (t.rows || []).map(r => t.cols.map((q, x) => {
        const v = r[x];
        if (typeof v === 'number') return v;
        const s = cellText(v).slice(0, 32767);
        return plain.includes(x) && /^[1-9]\d{0,14}$/.test(s) ? Number(s) : s; // always text or number, never a formula
      }));
      const above = top.map(l => [l]);
      if (!body.length && t.empty) above.push([cellText(t.empty)]); // above the header, so it is not filtered as data
      const cols = t.cols.map(q => Math.min(70, Math.max(11, Math.round(q[1] / 4.5))));
      cols[0] = Math.max(cols[0], Math.min(80, Math.max(...above.map(l => l[0].length)) + 4)); // room for the lines
      return { name, cols, rows: [...above, t.cols.map(q => cellText(q[0])), ...body], head: above.length, bold: [0], plain };
    });
  }

  function paintList(doc) {
    const AR = /[\u0600-\u06ff]/;
    const Z = 8.6, LH = 11.4, P = 4, TW = PW - 2 * MG, BOTTOM = PH - MG;
    const pages = [];
    let c = null, x = null, y = 0;
    const font = (w, z) => { x.font = `${w} ${z}px "IBM Plex Sans","IBM Plex Sans Arabic",Arial,sans-serif`; };
    const finish = () => {
      if (!c) return;
      const bin = atob(c.toDataURL('image/jpeg', .9).split(',')[1]);
      const u = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j++) u[j] = bin.charCodeAt(j);
      pages.push({ w: c.width, h: c.height, u });
      c.width = c.height = 0;
      c = null;
    };
    const newPage = () => {
      finish();
      c = document.createElement('canvas');
      c.width = PW * K; c.height = PH * K;
      x = c.getContext('2d');
      x.scale(K, K);
      x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH);
      y = MG;
    };
    // Lines that fit the width, each with the direction of its paragraph; the font must already be set
    const wrap = (t, w) => {
      const out = [];
      for (const part of cellText(t).split('\n')) {
        const rtl = AR.test(part) && !/^[^a-z\u0600-\u06ff]*[a-z]/i.test(part);
        let l = '';
        for (let word of part.split(' ')) {
          const n = l ? l + ' ' + word : word;
          if (x.measureText(n).width <= w) { l = n; continue; }
          if (l) out.push({ s: l, rtl });
          while (word.length > 1 && x.measureText(word).width > w) { // a word wider than the column
            let i = word.length - 1;
            while (i > 1 && x.measureText(word.slice(0, i)).width > w) i--;
            out.push({ s: word.slice(0, i), rtl });
            word = word.slice(i);
          }
          l = word;
        }
        out.push({ s: l, rtl });
      }
      return out;
    };
    const draw = (line, X, Y, w, col) => {
      x.direction = line.rtl ? 'rtl' : 'ltr';
      x.textAlign = line.rtl ? 'right' : 'left';
      x.fillStyle = col;
      x.fillText(line.s, line.rtl ? X + w : X, Y);
    };
    const para = (t, z, weight, col) => {
      font(weight, z);
      for (const line of wrap(t, TW)) {
        if (y + z * 1.35 > BOTTOM) { newPage(); font(weight, z); }
        y += z * 1.35;
        draw(line, MG, y, TW, col);
      }
    };

    newPage();
    para(doc.title, 18, 700, '#103c4c');
    y += 4;
    for (const l of doc.lines || []) para(l, 10, 400, '#4d646e');

    // The map as it is on the screen, on page 1: its legend and caption under it; the tables start on the next page
    const pic = doc.picture;
    if (pic && pic.canvas && pic.canvas.width > 0 && pic.canvas.height > 0) {
      font(400, 9);
      const items = [];
      let lx = 0, ly = 0;
      for (const [role, label] of pic.legend || []) {
        const s = cellText(label).replace(/\n/g, ' '), w = x.measureText(s).width + 30;
        if (lx && lx + w > TW) { lx = 0; ly += 15; }
        items.push({ role, s, x: lx, y: ly, w });
        lx += w;
      }
      const legendH = items.length ? ly + 15 : 0;
      const caption = pic.caption ? wrap(pic.caption, TW) : [];
      const under = legendH + caption.length * 12 + 6;
      if (BOTTOM - y - 8 - under < 200) newPage(); // very long lines above: the map gets its own page
      y += 8;
      const cw = pic.canvas.width, ch = pic.canvas.height;
      const z = Math.max(0, Math.min(TW / cw, (BOTTOM - y - under) / ch));
      const w = cw * z, h = ch * z, X = MG + (TW - w) / 2;
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(pic.canvas, X, y, w, h);
      x.strokeStyle = '#b3bfc0'; x.lineWidth = .8;
      x.strokeRect(X, y, w, h);
      y += h + 6;
      const CM = window.ClusterMap;
      font(400, 9);
      for (const it of items) {
        if (CM && CM.drawSymbol) CM.drawSymbol(x, it.role, MG + it.x + 6, y + it.y + 7, 4);
        font(400, 9);
        const rtl = AR.test(it.s) && !/[a-z]/i.test(it.s);
        draw({ s: it.s, rtl }, MG + it.x + 15, y + it.y + 10.5, it.w - 30, COL.ink);
      }
      y += legendH;
      font(400, 9);
      for (const line of caption) { y += 12; draw(line, MG, y, TW, '#4d646e'); }
      if ((doc.tables || []).length) newPage();
    }

    for (const t of doc.tables || []) {
      const total = t.cols.reduce((a, q) => a + q[1], 0);
      const W = t.cols.map(q => q[1] * TW / total);
      const cellsOf = r => { font(400, Z); return t.cols.map((q, i) => wrap(r[i], W[i] - 2 * P)); };
      const tallest = cells => Math.max(1, ...cells.map(l => l.length));
      font(600, Z);
      const hl = t.cols.map((q, i) => wrap(q[0], W[i] - 2 * P));
      const HH = Math.max(17, tallest(hl) * 11 + 6);
      const header = () => {
        x.fillStyle = '#103c4c';
        x.fillRect(MG, y, TW, HH);
        font(600, Z);
        let X = MG;
        hl.forEach((lines, i) => { lines.forEach((line, j) => draw(line, X + P, y + 11.8 + j * 11, W[i] - 2 * P, '#fff')); X += W[i]; });
        y += HH;
      };
      const room = BOTTOM - MG - HH;                      // height for rows on a fresh page
      const HEAD = 34;                                     // the space the heading takes
      const rows = t.rows || [];
      // the heading stays with the header and the first row
      const first = rows.length ? Math.min(tallest(cellsOf(rows[0])) * LH + 2 * P, room - HEAD) : 0;
      if (y + HEAD + (rows.length ? HH + first : 24) > BOTTOM) newPage();
      y += 10;
      para(t.name, 13, 700, '#103c4c');
      y += 6;
      if (!rows.length) { y += 2; para(t.empty || 'Nothing to show', 10, 400, '#4d646e'); continue; }
      header();
      let fresh = true;                                    // no row yet under this header
      for (const r of rows) {
        const cells = cellsOf(r);
        const n = tallest(cells);
        let from = 0;
        while (from < n) {
          let fit = Math.floor((BOTTOM - y - 2 * P) / LH);
          // a row is kept whole; only one that is taller than a page goes on to the next page
          if (n - from > fit && (fit < 1 || (!fresh && (n * LH + 2 * P <= room || fit < 3)))) { newPage(); header(); fresh = true; continue; }
          fit = Math.max(1, fit);
          const take = Math.min(fit, n - from);
          font(400, Z);
          let X = MG;
          cells.forEach((lines, i) => {
            lines.slice(from, from + take).forEach((line, j) => draw(line, X + P, y + P + 7.6 + j * LH, W[i] - 2 * P, COL.ink));
            X += W[i];
          });
          y += take * LH + 2 * P;
          from += take;
          fresh = false;
          if (from < n) { newPage(); header(); fresh = true; }
        }
        x.strokeStyle = '#cfdadf'; x.lineWidth = .6;
        x.beginPath(); x.moveTo(MG, y); x.lineTo(PW - MG, y); x.stroke();
      }
      y += 6;
    }
    finish();
    return pages;
  }

  function list(kind, doc) {
    if (kind === 'xlsx') return xlsx(listSheets(doc));
    if (kind !== 'pdf') throw new Error('Unknown kind of file: ' + kind);
    const ascii = cellText(doc.title).replace(/[^\x20-\x7e]/g, ' ').trim() || 'List';
    return encodePdf(paintList(doc), { title: ascii, status: 'Activated plans only' });
  }

  return {
    list,
    xlsx(plan, ctx) { return xlsx(sheets(plan, ctx)); },
    pdf(plan, ctx) { const m = model(plan, ctx); return encodePdf(paint(plan, ctx, m, false), m); },
    // the page canvases, for checking the layout only
    pages(plan, ctx) { return paint(plan, ctx, model(plan, ctx), true).map(p => p.canvas); },
    fileName
  };
})();
