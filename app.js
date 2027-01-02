// Sign-in screen of the planner. The planner itself starts only after the server has accepted the person.
(() => {
  const S = window.SHELTER, $ = (i) => document.getElementById(i);
  const ROLE = { admin: 'Administrator', planner: 'Planner', viewer: 'Viewer' };
  const invite = (/^#invite=([\w-]+)$/.exec(location.hash) || [])[1];
  if (invite) history.replaceState(null, '', location.pathname);
  addEventListener('hashchange', () => { if (location.hash.startsWith('#invite=')) location.reload(); }); // a link pasted while the site is already open
  const err = (t) => { $('gerr').textContent = t; };
  function start(u) {
    document.body.classList.add('role-' + u.role); document.body.classList.remove('locked');
    $('meName').textContent = `${u.name}, ${ROLE[u.role]}`; $('toAdmin').hidden = u.role !== 'admin'; $('vo').hidden = u.role !== 'viewer'; $('wait').hidden = false;
    // a viewer gets one page and one answer of the server: the planner and the school list are never loaded
    if (u.role === 'viewer') { $('wait').hidden = true; $('v-moves').hidden = false; for (const a of document.querySelectorAll('nav a')) if (a.hash === '#moves') a.setAttribute('aria-current', 'page'); Moves.start(); return; }
    const fail = () => { $('wait').textContent = 'The planner did not load. Reload the page.'; };
    // asked for at once, so that the planner does not wait for one after the other
    S.schools = S.api('/schools'); S.schools.catch(() => {});
    S.api('/guide').then((g) => { S.guide = g; const s = document.createElement('script'); s.src = 'planner.js?v=22'; s.onerror = fail; document.body.append(s); }).catch(fail);
  }
  const submit = (form, go) => form.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = form.querySelector('button'); b.disabled = true; err('');
    try { const u = await go(); form.reset(); start(u); } catch (x) { err(S.say(x)); } b.disabled = false;
  });
  submit($('gin'), () => S.login($('ge').value, $('gp').value));
  submit($('gnew'), () => { if ($('g1').value !== $('g2').value) throw Object.assign(new Error(), { code: 'match' }); return S.accept(invite, $('g1').value); });
  const say = S.say; S.say = (e, o) => (e && e.code === 'match' ? 'The two passwords are not the same.' : say(e, o));
  $('out').onclick = S.signOut;
  (async () => {
    const early = () => ClusterMap.load().catch(() => {}); // the map can come while the person types
    if (invite) {
      early();
      try { const { user } = await S.api('/invite', { invite }); $('gt').textContent = `Welcome, ${user.name}`; $('gn').textContent = `Choose a password for ${user.email}. Your role is ${ROLE[user.role].toLowerCase()}.`; $('gne').value = user.email; $('gin').hidden = true; $('ghelp').hidden = true; $('gnew').hidden = false; $('g1').focus(); } catch (e) { err(S.say(e)); }
      return;
    }
    try { const u = await S.resume(); if (u) start(u); else early(); } catch (e) { err(S.say(e)); }
  })();
})();
