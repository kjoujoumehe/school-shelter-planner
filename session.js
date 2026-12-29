// Sign-in shared by the planner (index.html) and the admin interface (admin.html).
window.SHELTER = (() => {
  const API = (window.WORKER_URL || '').replace(/\/$/, ''), KEY = 'shelter-session';
  let token = ''; try { token = localStorage.getItem(KEY) || ''; } catch {}
  const S = { user: null, onSignedOut: () => location.reload() };
  const keep = (t) => { token = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch {} };
  const WORDS = {
    login: 'Wrong email or password.', signin: 'Please sign in again.', offline: 'The server could not be reached. Check your connection and try again.', role: 'Your role does not allow this.',
    stale: 'Someone else changed the activated plans a moment ago. Close this box and check the new numbers.', not_latest: 'Only the latest plan can be removed. Remove the plans after it first.',
    draft_exists: 'A plan is already waiting. It has to be approved or deleted first.', draft_changed: 'Someone else changed the submitted plan a moment ago. Look at it again.', no_draft: 'There is no submitted plan any more. It was approved or deleted.', draft_returned: 'This plan was sent back. The changes have to be submitted before it can be approved.',
    retest: 'The situation changed a moment ago. Close this box and check the new numbers.', recheck: 'The situation has changed since this plan was submitted. Open it, check the new numbers and choose Submit the changes.', note: 'Write a note of 3 to 500 characters.', reason: 'Write the reason, 3 to 300 characters.', locked: 'This plan was carried out. It cannot be removed.', not_yours: 'Only the person who submitted this plan, or an administrator, can do that.',
    busy: 'Several people are saving at once. Try again in a moment.', too_many: 'Too many tries. Wait 15 minutes and try again.', name: 'Enter a name.',
    password: 'The password needs at least 10 characters.', invite: 'This sign-in link has expired or was already used. Ask the administrator for a new one.', email: 'Enter a valid email address.', exists: 'Someone with this email already has access.',
    self: 'You cannot change your own role or access.', setup_key: 'That setup key is not right.', already_set_up: 'An administrator already exists. Sign in instead.', not_set_up: 'The server is not fully set up yet.', token: 'The key that opens the private data has expired. The administrator has to make a new GitHub token.', storage: 'The private data repository could not be reached. Try again in a minute.', plan: 'This plan could not be read by the server.', levels: 'Shelter levels open and close one at a time, in order. Reload and try again.',
    levels_changed: 'Another administrator changed the levels. Look again before you decide.', war_changed: 'Another administrator changed the war areas. Your changes are still here: check them and save again.',
  };
  S.say = (e, other) => WORDS[e && e.code] || other || 'That did not work. Try again.';
  S.api = async (path, body) => {
    let r;
    try { r = await fetch(API + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (r.status === 401 && j.error === 'signin' && S.user) { keep(''); S.onSignedOut(); }
    throw Object.assign(new Error(j.error || r.status), { code: j.error });
  };
  const enter = (r) => { keep(r.token); S.user = r.user; return r.user; };
  S.login = async (email, password) => enter(await S.api('/login', { email, password }));
  S.accept = async (invite, password) => enter(await S.api('/invite/accept', { invite, password }));
  S.setup = async (b) => enter(await S.api('/setup', b));
  // signing out also forgets what this person had not sent yet
  S.signOut = () => {
    try { for (const k of ['shelter-plan2-', 'shelter-told-']) localStorage.removeItem(k + S.user.id); } catch {}
    keep(''); S.user = null; location.reload();
  };
  S.resume = async () => { if (!token) return null; try { return (S.user = (await S.api('/me')).user); } catch (e) { if (e.code === 'signin') { keep(''); return null; } throw e; } };
  return S;
})();
