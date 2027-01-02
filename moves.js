// "Shelters and moves": which school opened as a shelter and which school it moved into. Activated plans only, no people numbers.
// Draws into #v-moves from GET /view. The server decides what each person receives.
window.Moves = (() => {
  const S = window.SHELTER, $ = (i) => document.getElementById(i);
  const AREA = { B: 'Beirut', M: 'Mount Lebanon', N: 'North', A: 'Akkar', K: 'Bekaa', H: 'Baalbek-Hermel', S: 'South', X: 'Nabatieh' }, ORDER = Object.keys(AREA);
  const NOT_MOVED = { empty: 'Had no students, nothing moved', waiting: 'Waiting for a new school', war: 'In a war area, closed' };
  const AGAIN = 'Already a shelter, moved again';
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const time = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const reo = (c) => AREA[c] || c, level = (lv) => (/^[0-3]$/.test(lv) ? 'P' + lv : 'No level');
  const naturally = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });
  const byPlace = (a, b) => ORDER.indexOf(a.reo) - ORDER.indexOf(b.reo) || naturally(a.k, b.k) || String(a.n).localeCompare(String(b.n), 'ar') || a.id - b.id;
  // Arabic search: hamza forms, ta marbuta, alef maqsura and diacritics do not matter; Arabic digits count as digits
  const plain = (t) => String(t).normalize('NFKD').replace(/[\u0640\u064B-\u065F\u0670]/g, '').replace(/ٱ/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[٠-٩۰-۹]/g, (d) => d.charCodeAt(0) & 15).toLowerCase().trim();

  let started = false, busy = null, data = null, updated = null, stale = false, preparing = false, shown = { opened: [], receiving: [] };

  const put = (id, html) => { const e = $(id); if (e._html !== html) e.innerHTML = e._html = html; }; // only real changes: no repeated announcements, no lost selection
  const show$ = (id, on) => { $(id).hidden = !on; };

  function build() {
    $('v-moves').innerHTML = `<h1>Shelters and moves</h1>
<p id="mv-plan" role="status" hidden></p>
<p class="m" id="mv-who"></p>
<p id="mv-stale" class="note warn" role="alert" hidden></p>
<p id="mv-unread" class="note warn" role="alert" hidden>One or more activated plans could not be shown. Tell the administrator of the site.</p>
<p id="mv-wait" role="status">Loading.</p>
<div id="mv-fail" class="note" role="alert" hidden><p id="mv-why"></p><div class="btn"><button type="button" class="go" id="mv-again">Try again</button></div></div>
<div id="mv-body" hidden>
  <div class="fl">
    <label for="mv-p" id="mv-pl">Plan<select id="mv-p"></select></label>
    <label for="mv-r" id="mv-rl">REO<select id="mv-r"></select></label>
    <label for="mv-k">Cluster<select id="mv-k"></select></label>
    <label for="mv-q">School<input id="mv-q" type="search" size="28" placeholder="Name or CERD number" autocomplete="off"></label>
    <button type="button" id="mv-clear" hidden>Clear filters</button>
  </div>
  <div class="btn"><button type="button" id="mv-pdf">Download PDF</button><button type="button" id="mv-xlsx">Download Excel</button></div>
  <p id="mv-msg" class="r" role="alert"></p>
  <p id="mv-count" class="m" aria-live="polite"></p>
  <div class="mapbox" id="mv-box"><div id="mv-map"></div></div>
  <ul id="mv-legend" aria-label="Map legend"></ul>
  <p id="mv-off" class="m"></p>
  <h2 id="mv-h1"></h2><p id="mv-e1" class="m"></p><div class="scroll" id="mv-t1"></div>
  <h2 id="mv-h2"></h2><p id="mv-e2" class="m"></p><div class="scroll" id="mv-t2"></div>
</div>`;
    $('mv-again').onclick = () => { show$('mv-fail', false); show$('mv-wait', true); load(); };
    $('mv-r').onchange = () => { const k = $('mv-k').value; if (k && $('mv-r').value && !rows().some((x) => x.k === k && x.reo === $('mv-r').value)) $('mv-k').value = ''; draw(); };
    $('mv-p').onchange = draw; $('mv-k').onchange = draw; $('mv-q').oninput = draw;
    $('mv-clear').onclick = () => { reset(); draw(); $('mv-q').focus(); };
    $('mv-legend').innerHTML = LEGEND.map(([r, t]) => `<li>${ClusterMap.symbol(r, 26)}<span>${t}</span></li>`).join('');
    $('mv-pdf').onclick = () => download('pdf'); $('mv-xlsx').onclick = () => download('xlsx');
  }

  /* ---------- the map: only the schools in the table below, and a line from each shelter to the school it moved into ---------- */
  let map = null, mapKey = '', fitKey = null;
  const LEGEND = [['orange', 'Opened as a shelter'], ['blue', 'Receiving school'], ['war', 'Shelter in a war area, closed']];
  const noMap = (html) => { $('mv-map').innerHTML = `<div class="mapnote">${html}</div>`; };
  function loadMap() {
    noMap('<p role="status">The map is loading. You can already use the lists.</p>');
    ClusterMap.load().then((json) => {
      $('mv-map').textContent = '';
      map = ClusterMap($('mv-map'), ClusterMap.prepare(json), { cluster: (k) => { if (!k) { $('mv-k').value = ''; draw(); } } });
      mapKey = ''; fitKey = null; drawMap();
    }).catch((e) => {
      console.error(e); map = null;
      noMap('<p role="alert">The map did not load. The lists still work.</p><button type="button" id="mv-remap">Try again</button>');
      $('mv-remap').onclick = loadMap;
    });
  }
  const reset = () => { for (const i of ['mv-p', 'mv-r', 'mv-k', 'mv-q']) $(i).value = ''; };
  function drawMap() {
    if (!map || !data) return;
    const p = $('mv-p').value, k = $('mv-k').value, { opened, receiving } = shown, key = JSON.stringify([p, k, opened, receiving]);
    const view = JSON.stringify([data.scope, p, $('mv-r').value, k, $('mv-q').value.trim()]), refit = view !== fitKey; // a refresh does not move the map
    fitKey = view;
    if (key === mapKey) { if (refit) map.fit(k ? { cluster: k } : 'all'); return; }
    mapKey = key;
    const name = (s) => `<span lang="ar" dir="rtl">${esc(s.n)}</span> (${esc(s.id)})`, mark = (s, x, role, what, more) => ({ id: s.id, x: s.x, y: s.y, cluster: x.k, role, label: `${s.n} (${s.id}). ${what}`, tip: `<b>${name(s)}</b><br>${what}${more}`, can: false });
    const all = [
      ...receiving.map((g) => mark(g.from[0].to, g, 'blue', 'Receiving school', `<br>Moved here: ${g.from.map(name).join(', ')}`)),
      ...opened.map((x) => mark(x, x, x.state === 'war' ? 'war' : 'orange', `Opened as a shelter, level ${esc(level(x.lv))}`, `<br>${x.state === 'moved' ? 'Moved into: ' + name(x.to) : esc(NOT_MOVED[x.state] || 'Not known')}${x.again ? '<br>' + AGAIN : ''}`)),
    ];
    // a receiving school brings every school that moved into it, also one that the school filter left out
    const on = new Set(opened.map((x) => x.id));
    for (const g of receiving) for (const x of g.from) if (!on.has(x.id)) all.push(mark(x, x, 'orange', `Opened as a shelter, level ${esc(level(x.lv))}`, `<br>Moved into: ${name(x.to)}`));
    const schools = [...new Map(all.map((s) => [s.id, s])).values()]; // each school once
    const villages = [...new Set([...opened, ...opened.map((x) => x.to)].filter((s) => s && s.vi).map((s) => s.vi))];
    map.set({ schools, arrows: receiving.flatMap((g) => g.from.map((x) => ({ from: x.id, to: g.id }))),
      clusters: k ? [{ name: k, villages, schools: schools.map((s) => s.id), active: true, selected: true }] : [] });
    $('mv-map').querySelector('canvas').setAttribute('aria-label', 'Map of the shelters and the schools they moved into. The same schools are in the lists below. Plus and minus zoom, arrow keys move, 0 shows everything.');
    const lost = schools.filter((s) => !s.x || !s.y).length;
    put('mv-off', lost ? `${lost} ${lost === 1 ? 'school has' : 'schools have'} no place on the map. See the lists.` : '');
    if (refit) map.fit(k ? { cluster: k } : 'all');
  }

  async function ask() {
    for (let i = 0; ; i++) {
      try { return await S.api('/view'); } catch (e) { if (e.code !== 'more' || i >= 10) throw e; }
    }
  }
  function load() {
    return busy || (busy = (async () => {
      try {
        const d = await ask();
        if (data && data.scope !== d.scope) { reset(); planAt.clear(); }
        data = d; updated = new Date(); stale = false; draw();
      } catch (e) {
        if (data) { stale = true; draw(); } else { show$('mv-wait', false); show$('mv-fail', true); $('mv-why').textContent = S.say(e); }
      }
    })().finally(() => { busy = null; }));
  }

  // options are rebuilt only when they change, and the choice stays
  function options(id, html) { const s = $(id), v = s.value; put(id, html); s.value = v; }
  const reoOf = new Map(); // the REO of every cluster seen so far, also when its last plan was removed
  // the chosen plan ('' = all activated plans). A removed plan stays chosen and has no rows
  const planAt = new Map(); // number -> time of every plan seen, to keep naming a removed one
  const planOf = () => data.plans?.find((x) => String(x.no) === $('mv-p').value);
  const rows = () => ($('mv-p').value ? planOf()?.rows || [] : data.rows);
  const gone = () => !!$('mv-p').value && !planOf();
  const planName = (no) => `Plan ${no}, ${date(planAt.get(String(no)))}`;
  function planOptions() {
    show$('mv-pl', !!data.plans);
    if (!data.plans) $('mv-p').value = ''; // an older server
    for (const x of data.plans || []) planAt.set(String(x.no), x.at);
    const nos = (data.plans || []).map((x) => String(x.no));
    if (gone()) nos.push($('mv-p').value);
    options('mv-p', '<option value="">All activated plans</option>' + nos.sort((a, b) => b - a).map((no) => `<option value="${esc(no)}">${esc(planName(no))}</option>`).join(''));
  }
  function filters() {
    planOptions();
    const all = data.scope === 'all';
    show$('mv-rl', all);
    const reos = ORDER.filter((c) => c === $('mv-r').value || rows().some((x) => x.reo === c));
    options('mv-r', '<option value="">All of Lebanon</option>' + (all ? reos.map((c) => `<option value="${c}">${esc(reo(c))}</option>`).join('') : ''));
    const r = $('mv-r').value, chosen = $('mv-k').value, where = new Map(); // cluster -> REO
    for (const x of [...(data.plans || []).flatMap((p) => p.rows), ...data.rows]) reoOf.set(x.k, x.reo);
    for (const x of rows()) if (!r || x.reo === r) where.set(x.k, x.reo);
    if (chosen && !where.has(chosen)) where.set(chosen, r || reoOf.get(chosen)); // a refresh never widens the filter by itself
    const opts = (keys) => keys.sort(naturally).map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('');
    options('mv-k', '<option value="">All clusters</option>' + (all && !r
      ? ORDER.map((c) => { const keys = [...where.keys()].filter((k) => where.get(k) === c); return keys.length ? `<optgroup label="${esc(reo(c))}">${opts(keys)}</optgroup>` : ''; }).join('')
      : opts([...where.keys()])));
  }

  // what passes the filters. A receiving school comes with everything that moved into it
  function pick() {
    const r = $('mv-r').value, k = $('mv-k').value, q = plain($('mv-q').value);
    const hit = (s) => !!s && (plain(s.n).includes(q) || plain(s.id).includes(q));
    const opened = rows().filter((x) => (!r || x.reo === r) && (!k || x.k === k) && (!q || hit(x) || (x.state === 'moved' && hit(x.to)))).sort(byPlace);
    const wanted = new Set(opened.filter((x) => x.state === 'moved' && x.to).map((x) => x.to.id)), groups = new Map();
    for (const x of [...rows()].sort(byPlace)) {
      if (x.state !== 'moved' || !x.to || !wanted.has(x.to.id)) continue;
      let g = groups.get(x.to.id);
      if (!g) groups.set(x.to.id, g = { id: x.to.id, n: x.to.n, k: x.k, reo: x.reo, c: x.to.c ?? x.c, from: [] });
      g.from.push(x);
    }
    const receiving = [...groups.values()].sort(byPlace);
    return { opened, receiving, filtered: !!(r || k || $('mv-q').value.trim()) };
  }

  const school = (s) => `<span class="vil"><span lang="ar" dir="rtl">${esc(s.n)}</span></span><span class="vil m">CERD ${esc(s.id)}</span>`;
  const table = (heads, rows) => (rows.length ? `<table class="cards still"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${
    rows.map((cells) => `<tr>${cells.map((c, i) => `<td data-l="${heads[i]}"><div>${c}</div></td>`).join('')}</tr>`).join('')}</tbody></table>` : '');
  const emptyText = (v, none) => (gone() ? '' : !$('mv-p').value && !data.rows.length ? 'No plans have been activated yet.' : v.filtered ? 'Nothing matches these filters.' : none);
  const viewName = () => { const c = data.scope === 'all' ? $('mv-r').value : data.scope; return c ? reo(c) + ' REO' : 'All of Lebanon'; };

  function draw() {
    if (!data) return;
    show$('mv-wait', false); show$('mv-fail', false); show$('mv-body', true);
    put('mv-who', `${esc(data.scope === 'all' ? 'All of Lebanon' : reo(data.scope) + ' REO')}. Activated plans only. Updated ${time(updated)}.`);
    show$('mv-stale', stale); show$('mv-unread', !!data.unread);
    put('mv-stale', stale ? `The page could not be refreshed. What you see is from ${time(updated)} and may be out of date.` : '');
    filters();
    shown = pick();
    const { opened, receiving, filtered } = shown;
    const p = $('mv-p').value, n = opened.length;
    show$('mv-clear', filtered || !!p); show$('mv-plan', !!p);
    put('mv-plan', !p ? '' : gone() ? 'This plan was removed.' : `Plan ${esc(p)}, as it was activated on ${esc(date(planAt.get(p)))}. For the situation now, choose All activated plans.`);
    put('mv-count', `${n} ${p ? (n === 1 ? 'school in this plan' : 'schools in this plan') : n === 1 ? 'school opened as a shelter' : 'schools opened as shelters'}, ${receiving.length} receiving ${receiving.length === 1 ? 'school' : 'schools'}.`);
    put('mv-h1', `${p ? 'Schools in this plan' : 'Schools opened as shelters'} (${n})`);
    put('mv-h2', `Receiving schools (${receiving.length})`);
    put('mv-e1', opened.length ? '' : emptyText(shown, 'No school has opened as a shelter.'));
    put('mv-e2', receiving.length ? '' : emptyText(shown, 'No school has moved into another school.'));
    put('mv-t1', table(['School that became a shelter', 'Level', 'Moves into', 'Cluster', 'Caza', 'REO', 'Opened on'], opened.map((x) => [
      school(x) + (x.again ? `<span class="vil m">${AGAIN}</span>` : ''), esc(level(x.lv)), x.state === 'moved' && x.to ? school(x.to) : esc(NOT_MOVED[x.state] || 'Not known'), esc(x.k), esc(x.c), esc(reo(x.reo)), esc(date(x.at))])));
    put('mv-t2', table(['Receiving school', 'Schools that moved into it', 'Cluster', 'Caza', 'REO'], receiving.map((g) => [
      school(g), g.from.map(school).join(''), esc(g.k), esc(g.c), esc(reo(g.reo))])));
    buttons(); drawMap();
  }

  function buttons() { for (const i of ['mv-pdf', 'mv-xlsx']) $(i).disabled = preparing || !shown.opened.length; }

  /* ---------- downloads: exactly the rows on screen ---------- */
  function record() {
    const now = new Date(), p = $('mv-p').value, k = $('mv-k').value, q = $('mv-q').value.trim();
    const lines = [viewName(), p ? `Plan ${p}, activated on ${date(planAt.get(p))}` : 'All activated plans'];
    const again = shown.opened.some((x) => x.again); // a column only when there is something to say
    if (k) lines.push('Cluster: ' + k);
    if (q) lines.push('School: ' + q);
    if (data.unread) lines.push('One or more activated plans could not be shown.');
    if (stale) lines.push(`May be out of date: last updated ${date(updated)}, ${time(updated)}.`);
    lines.push(`Downloaded ${date(now)}, ${time(now)}. Activated plans only.`);
    return {
      title: 'Shelters and moves', lines,
      picture: map ? { canvas: $('mv-map').querySelector('canvas'), caption: 'The map as it was on the screen.', legend: LEGEND } : undefined,
      tables: [
        { name: p ? 'Schools in this plan' : 'Opened as shelters', cols: [['School', 200], ['CERD no.', 60], ['Level', 45], ['Moves into', 200], ['CERD no.', 60], ['Cluster', 90], ['Caza', 80], ['REO', 90], ['Opened on', 95], ...(again ? [['Note', 150]] : [])],
          rows: shown.opened.map((x) => { const to = x.state === 'moved' && x.to; return [x.n, x.id, level(x.lv), to ? to.n : NOT_MOVED[x.state] || 'Not known', to ? to.id : '', x.k, x.c, reo(x.reo), date(x.at), ...(again ? [x.again ? AGAIN : ''] : [])]; }),
          empty: $('mv-e1').textContent },
        // one line for each school that moved, so every name and number has its own cell
        { name: 'Receiving schools', cols: [['Receiving school', 200], ['CERD no.', 60], ['School that moved into it', 200], ['CERD no.', 60], ['Cluster', 90], ['Caza', 80], ['REO', 90]],
          rows: shown.receiving.flatMap((g) => g.from.map((x) => [g.n, g.id, x.n, x.id, g.k, g.c, reo(g.reo)])),
          empty: $('mv-e2').textContent },
      ],
    };
  }
  async function download(kind) {
    if (preparing || !window.Exports) return;
    const b = $('mv-' + kind), was = b.textContent;
    preparing = true; buttons(); b.textContent = 'Preparing…'; $('mv-msg').textContent = '';
    try {
      const fonts = Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 12px "IBM Plex Sans Arabic"`, 'مدرسة')));
      await Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
      if (!shown.opened.length) return; // a refresh emptied the page meanwhile
      const p = $('mv-p').value, name = viewName() + (p ? ' - Plan ' + p : ''), file = await window.Exports.list(kind, record()), n = new Date();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = `Shelters and moves - ${name} (${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}).${kind}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (x) {
      console.error(x);
      $('mv-msg').textContent = 'The file could not be made. Try again.';
    } finally {
      preparing = false; b.textContent = was; buttons();
    }
  }

  const visible = () => { if (document.visibilityState === 'visible') load(); };
  function start() {
    if (started) return busy || Promise.resolve();
    started = true; build(); loadMap();
    setInterval(visible, 60000);
    document.addEventListener('visibilitychange', visible);
    return load();
  }
  // the page was opened again: fresh data at once
  const show = () => (started ? load() : start());
  return { start, show };
})();
