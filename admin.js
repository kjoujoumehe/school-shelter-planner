// Admin interface: people, roles, sign-in links and activity. The server refuses all of this to other roles.
(() => {
  const S = window.SHELTER, $ = (i) => document.getElementById(i), esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const ROLE = { admin: 'Administrator', planner: 'Planner', viewer: 'Viewer' }, when = (d) => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  let users = [], tt;
  const toast = (m, bad) => { $('toast').textContent = m; $('toast').className = bad ? 'bad on' : 'on'; clearTimeout(tt); tt = setTimeout(() => { $('toast').className = ''; }, 4500); };
  function draw() {
    $('ub').innerHTML = users.map((u) => {
      const me = u.id === S.user.id, st = !u.active ? '<b class="r">Removed</b>' : u.ready ? '<b class="g">Active</b>' : u.invited ? `Waiting for them to open the link<small>Expires ${esc(when(u.invited))}</small>` : '<b class="r">Needs a new link</b>';
      return `<tr data-id="${esc(u.id)}"><td><b>${esc(u.name)}</b>${me ? ' (you)' : ''}<small>${esc(u.email)}</small></td><td>${me ? ROLE[u.role] : `<select aria-label="Role of ${esc(u.name)}">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}"${k === u.role ? ' selected' : ''}>${v}</option>`).join('')}</select>`}</td><td>${st}</td><td><span class="btn">${me ? '' : `${u.active ? `<button data-a="link">${u.ready ? 'Reset password' : 'New link'}</button><button data-a="off">Remove access</button>` : '<button data-a="on">Restore access</button>'}`}</span></td></tr>`;
    }).join('');
  }
  const MAY = { admin: 'You can design plans, approve submitted plans, activate plans, and manage people and roles.', planner: 'You can design plans and submit a plan for the administrator to approve.', viewer: 'You can design plans, see approved plans and watch how people and students move. Your designs are not saved.' };
  let message = '';
  function showLink(t, u) {
    const site = new URL('index.html', location.href).href, link = `${site}#invite=${t}`;
    message = [`Hello ${u.name},`, '', `You are invited to the School shelter planner as ${u.role === 'admin' ? 'an administrator' : 'a ' + u.role}. ${MAY[u.role]}`, '', 'Open this personal link to choose your password:', link, '', `The link works once${u.invited ? ` and expires on ${new Date(u.invited).toLocaleDateString('en-GB', { dateStyle: 'long' })}` : ''}. Please do not forward it.`, '', `After that, sign in at ${site.replace(/index\.html$/, '')} with ${u.email}.`].join('\n');
    $('lt').textContent = `Sign-in link for ${u.name}:`; $('lu').value = link;
    $('lm').href = `mailto:${encodeURIComponent(u.email).replace('%40', '@')}?subject=${encodeURIComponent('Your access to the School shelter planner')}&body=${encodeURIComponent(message.replace(/\n/g, '\r\n'))}`;
    $('link').hidden = false; $('lu').focus(); $('lu').select();
  }
  async function load() {
    try {
      const [st, us, ac] = await Promise.all([S.api('/state'), S.api('/admin/users'), S.api('/admin/activity')]); users = us.users; draw();
      const war = st.status.war || (await S.api('/guide')).yl, wait = st.draft && st.draft.status === 'waiting';
      $('wt').textContent = `${war.length} village${war.length === 1 ? ' is' : 's are'} in the war area now. Everyone sees a change as soon as you save it.`;
      $('wp').hidden = !wait; if (wait) $('wq').textContent = `${st.draft.name}, by ${st.draft.by}: ${st.draft.people} people.`;
      $('kpi').innerHTML = [['Activated plans', st.plans.length], ['Plans waiting for approval', st.draft && st.draft.status === 'waiting' ? 1 : 0], ['People with access', users.filter((u) => u.active && u.ready).length], ['Links not used yet', users.filter((u) => u.active && !u.ready).length]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
      // technical lines are left out, and the server's word "draft" is shown as on the other pages
      const plain = (t) => t.replace(/^Red areas changed by/, 'War areas changed by').replace(/^Draft saved by/, 'Plan submitted by').replace(/^Draft updated by/, 'Submitted plan changed by').replace(/^Draft sent back by/, 'Submitted plan sent back by').replace(/^Draft deleted by/, 'Submitted plan deleted by').replace(/ set to occ by/, ' set to Occupied now by').replace(/ set to off by/, ' set to Do not use by').replace(/ set to new by/, ' set to Renovated, protect by').replace(/ set to ok by/, ' set to Available by');
      $('act').innerHTML = ac.activity.filter((a) => !/^(Draft file by|Plan by|Add files via upload|Create |Update |Delete )/.test(a.what)).map((a) => ({ ...a, what: plain(a.what) })).map((a) => `<li><time datetime="${esc(a.at)}">${esc(when(a.at))}</time><span>${esc(a.what)}</span></li>`).join('') || '<li>No activity yet.</li>';
    } catch (e) { toast(S.say(e, 'The admin page could not be loaded. Try again.'), 1); }
  }
  async function update(body, done) {
    try { const r = await S.api('/admin/users/update', body); users = r.users; const u = users.find((x) => x.id === body.id); if (r.invite) showLink(r.invite, u); toast(done(u)); load(); } catch (e) { toast(S.say(e), 1); draw(); }
  }
  $('ub').onchange = (e) => { const id = e.target.closest('tr').dataset.id; update({ id, role: e.target.value }, (u) => `${u.name} is now ${ROLE[u.role].toLowerCase()}.`); };
  $('ub').onclick = (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const id = b.closest('tr').dataset.id, a = b.dataset.a, was = b.textContent;
    if (a !== 'on' && !(a === 'link' && was === 'New link') && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = a === 'off' ? 'Remove? Tap again' : 'Reset? Tap again'; setTimeout(() => { b.dataset.sure = ''; b.textContent = was; }, 4000); return; }
    b.disabled = true;
    if (a === 'link') update({ id, invite: true }, (u) => `New link made for ${u.name}. The old password no longer works.`);
    else update({ id, active: a === 'on' }, (u) => (u.active ? `${u.name} has access again.` : `${u.name} no longer has access.`));
  };
  $('add').onsubmit = async (e) => {
    e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true;
    try { const name = $('an').value.trim(), mail = $('ae').value.trim().toLowerCase(), r = await S.api('/admin/users', { name, email: mail, role: $('ar').value }); users = r.users; e.target.reset(); showLink(r.invite, users.find((u) => u.email === mail)); load(); } catch (x) { toast(S.say(x), 1); } b.disabled = false;
  };
  $('lc').onclick = async () => { try { await navigator.clipboard.writeText($('lu').value); $('lc').textContent = 'Copied'; } catch { $('lu').select(); $('lc').textContent = 'Press Ctrl+C'; } setTimeout(() => { $('lc').textContent = 'Copy link'; }, 1800); };
  $('lw').onclick = async () => { try { await navigator.clipboard.writeText(message); $('lw').textContent = 'Copied'; } catch { $('lw').textContent = 'Could not copy'; } setTimeout(() => { $('lw').textContent = 'Copy message'; }, 1800); };
  $('out').onclick = S.signOut;
  function start(u) { if (u.role !== 'admin') { location.replace('index.html'); return; } $('meName').textContent = `${u.name}, ${ROLE[u.role]}`; document.body.classList.remove('locked'); load(); }
  const submit = (form, go) => form.addEventListener('submit', async (e) => { e.preventDefault(); const b = form.querySelector('button'); b.disabled = true; $('gerr').textContent = ''; try { start(await go()); } catch (x) { $('gerr').textContent = S.say(x); } b.disabled = false; });
  submit($('gin'), () => S.login($('ge').value, $('gp').value));
  submit($('gset'), () => S.setup({ key: $('sk').value, name: $('sn').value, email: $('se').value, password: $('sp').value }));
  (async () => {
    try { const u = await S.resume(); if (u) return start(u); if ((await S.api('/setup')).needed) { $('gt').textContent = 'Set up the planner'; $('gin').hidden = true; $('gset').hidden = false; } } catch (e) { $('gerr').textContent = S.say(e); }
  })();
})();
