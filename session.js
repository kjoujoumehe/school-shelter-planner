// Sign-in shared by the planner (index.html) and the admin interface (admin.html).
window.SHELTER = (() => {
  const API = (window.WORKER_URL || '').replace(/\/$/, ''), KEY = 'shelter-session', DEV = 'shelter-device';
  let token = ''; try { token = localStorage.getItem(KEY) || ''; } catch {}
  const S = { user: null, onSignedOut: () => location.reload() };
  const keep = (t) => { token = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch {} };
  const dev = () => { try { return localStorage.getItem(DEV) || ''; } catch { return ''; } };
  // forget work this person had not sent yet, so it is not left on a shared computer
  const forget = () => { try { if (S.user) for (const k of ['shelter-plan2-', 'shelter-told-']) localStorage.removeItem(k + S.user.id); } catch {} };
  const WORDS = {
    login: 'Wrong email or password.', signin: 'Please sign in again.', offline: 'The server could not be reached. Check your connection and try again.', role: 'Your role does not allow this.',
    stale: 'Someone else changed the activated plans a moment ago. Close this box and check the new numbers.', not_latest: 'Only the latest plan can be removed. Remove the plans after it first.',
    draft_exists: 'Another plan is already saved. It has to be activated or deleted before a new one can be saved.', draft_changed: 'Someone else changed the saved plan a moment ago. Look at it again.', no_draft: 'The saved plan is no longer there. It was activated or deleted.',
    retest: 'The situation changed a moment ago. Close this box and check the new numbers.', recheck: 'The situation has changed since this plan was saved. Open it, check the new numbers and save it again.', reason: 'Write the reason, 3 to 300 characters.', locked: 'This plan was carried out. It cannot be removed.', not_yours: 'Only the person who saved this plan, or an administrator, can do that.',
    busy: 'Several people are saving at once. Try again in a moment.', too_many: 'Too many tries. Wait 15 minutes and try again.', name: 'Enter a name.',
    password: 'Choose a password of at least 12 characters that is not easy to guess: not your name, your email or a common word.', last_admin: 'There must always be at least one administrator. Make someone else an administrator first.', invite: 'This sign-in link has expired or was already used. Ask the administrator for a new one.', email: 'Enter a valid email address.', exists: 'Someone with this email already has access.',
    self: 'You cannot change your own role or access.', setup_key: 'That setup key is not right.', already_set_up: 'An administrator already exists. Sign in instead.', not_set_up: 'The server is not fully set up yet.', token: 'The key that opens the private data has expired. The administrator has to make a new GitHub token.', storage: 'The private data repository could not be reached. Try again in a minute.', plan: 'This plan could not be read by the server.', levels: 'Shelter levels change one step at a time, in order. Reload and try again.',
    view: 'Choose what this viewer may see: all of Lebanon or one REO.', more: 'There is a lot to load. Try again in a moment.',
    levels_changed:'Another administrator changed the levels. Look again before you decide.', war_changed: 'Another administrator changed the war areas. Your changes are still here: check them and save again.',
  };
  S.say = (e, other) => WORDS[e && e.code] || other || 'That did not work. Try again.';
  S.api = async (path, body) => {
    let r;
    try { r = await fetch(API + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (r.status === 401 && j.error === 'signin' && S.user) { forget(); keep(''); S.onSignedOut(); }
    throw Object.assign(new Error(j.error || r.status), { code: j.error });
  };
  // the device mark is kept through sign-out, so this browser is remembered and a stranger guessing elsewhere cannot lock the person out
  const enter = (r) => { keep(r.token); if (r.device) try { localStorage.setItem(DEV, r.device); } catch {} S.user = r.user; return r.user; };
  S.login = async (email, password) => enter(await S.api('/login', { email, password, device: dev() }));
  S.accept = async (invite, password) => enter(await S.api('/invite/accept', { invite, password }));
  S.setup = async (b) => enter(await S.api('/setup', b));
  // signing out also forgets what this person had not sent yet
  S.signOut = async () => {
    try { await S.api('/signout', {}); } catch {} // end this browser's session on the server too, so a copied token stops working
    forget(); keep(''); S.user = null; location.reload();
  };
  S.signOutAll = async () => { try { await S.api('/signout/all', {}); } catch {} forget(); keep(''); S.user = null; location.reload(); };
  const forgetAll = () => { try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith('shelter-plan2-') || k.startsWith('shelter-told-'))) localStorage.removeItem(k); } } catch {} };
  S.resume = async () => { if (!token) { forgetAll(); return null; } try { return (S.user = (await S.api('/me')).user); } catch (e) { if (e.code === 'signin') { keep(''); forgetAll(); return null; } throw e; } };
  return S;
})();
