// Apni Supabase project ki values yahan daalein. service_role key KABHI nahi.
const URL_ = 'https://vythioacdlggrpnnvxup.supabase.co', KEY_ = 'sb_publishable_uB75ol2OvzsPpAdTnItiew_svvCuaIu';

const db = URL_.includes('YOUR-') ? null : supabase.createClient(URL_, KEY_);
let user = null, ready = false, rooms = [], room = null, channel = null, people = [], email = '';
const synced = () => localStorage.getItem('focora_synced');
const fail = r => { if (r.error) toast(r.error.message); return !!r.error; };
const myName = () => user.user_metadata.name || 'Student';

async function push() {
  if (!ready) return true;
  const json = JSON.stringify(S);
  if (json === synced()) return true;
  const r = await db.from('user_state').upsert({ user_id: user.id, data: JSON.parse(json), updated_at: new Date() });
  if (r.error) return false; // agli baar retry
  localStorage.setItem('focora_synced', json);
  return true;
}
async function load() {
  if (S.owner && S.owner !== user.id) S = fresh();
  const unsent = S.owner === user.id && JSON.stringify(S) !== synced();
  const r = await db.from('user_state').select('data').maybeSingle();
  if (fail(r)) return;
  if (r.data && !unsent) { S = r.data.data; localStorage.setItem('focora_synced', JSON.stringify(S)); }
  else S.sessions = real();
  S.owner = user.id; save(); ready = true;
  fail(await db.from('profiles').upsert({ id: user.id, name: myName() }));
  await loadRooms();
}
async function loadRooms() {
  const r = await db.from('study_rooms').select('*').limit(50);
  if (!fail(r)) rooms = r.data;
  render();
}
function leave() { if (channel) db.removeChannel(channel); channel = room = null; people = []; }
async function enter(id) {
  leave();
  if (fail(await db.from('room_participants').upsert({ room_id: id, user_id: user.id }, { ignoreDuplicates: true }))) return;
  room = rooms.find(r => r.id === id);
  const { data } = await db.auth.getSession();
  await db.realtime.setAuth(data.session.access_token);
  channel = db.channel('room:' + id, { config: { private: true, presence: { key: user.id } } });
  channel.on('presence', { event: 'sync' }, () => {
    people = Object.values(channel.presenceState()).map(a => a[a.length - 1]); render();
  }).subscribe(s => { if (s === 'SUBSCRIBED') channel.track({ name: myName(), ends: 0 }); });
  render();
}

views['Study Rooms'] = () => {
  if (!user) return '<h1>Study rooms</h1><div class="card">Rooms ke liye Account tab se login karein.</div>';
  if (room) return `<h1>${esc(room.name)}</h1>${room.is_private ? `<p>Invite code: <b>${esc(room.code)}</b></p>` : ''}
    <div class="card"><div class="big" id="rt">00:00</div><button class="go" data-a="rstart">Start 25 min room session</button> <button data-a="rleave">Leave room</button></div>
    <div class="card"><b>Online (${people.length})</b>${people.map(p => `<div>${esc(p.name)}</div>`).join('')}</div>`;
  return `<h1>Study rooms</h1><div class="row"><input class="x" id="rn" placeholder="Room name"><label><input type="checkbox" id="rp"> Private</label><button class="go" data-a="rmake">Create room</button></div>
    <div class="row"><input class="x" id="rc" placeholder="Invite code"><button data-a="rjoin">Join with code</button><button data-a="rrefresh">Refresh</button></div>
    ${rooms.map(r => `<div class="card row"><span class="x">${esc(r.name)}${r.is_private ? ' (private)' : ''}</span><button data-a="renter" data-v="${r.id}">Enter</button>${r.owner === user.id ? `<button data-a="rdel" data-v="${r.id}">Delete</button>` : ''}</div>`).join('') || '<p class="m">Abhi koi room nahi hai.</p>'}`;
};
views.Account = () => {
  if (!db) return '<h1>Account</h1><div class="card">cloud.js mein Supabase URL aur anon key daalein. Tab tak app guest mode mein chalegi.</div>';
  if (user) return `<h1>Account</h1><div class="card"><p>${esc(user.email)}</p><div class="row"><input class="x" id="un" value="${esc(myName())}"><button data-a="uname">Save name</button></div>
    <div class="row"><input class="x" id="np" type="password" placeholder="New password"><button data-a="upass">Change password</button></div>
    <div class="row"><button data-a="logout">Log out</button><button data-a="udel">Delete account</button></div></div>`;
  return `<h1>Account</h1><div class="card"><div class="row"><input class="x" id="em" type="email" placeholder="Email" value="${esc(email)}"><input class="x" id="pw" type="password" placeholder="Password (8+ characters)"></div>
    <div class="row"><button class="go" data-a="login">Log in</button><button data-a="signup">Sign up</button><button data-a="forgot">Forgot password</button></div></div>`;
};
function creds() {
  email = val('em'); const password = val('pw');
  if (!email.includes('@') || password.length < 8) return toast('Sahi email aur 8+ character password daalein');
  return { email, password };
}
let sureDelete = false;
Object.assign(acts, {
  async login() { const c = creds(); if (c) fail(await db.auth.signInWithPassword(c)); },
  async signup() { const c = creds(); if (c && !fail(await db.auth.signUp(c))) toast('Confirmation email check karein'); },
  async forgot() { email = val('em'); if (!email) return toast('Email daalein');
    if (!fail(await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }))) toast('Reset email bhej diya'); },
  async upass() { const password = val('np'); if (password.length < 8) return toast('8+ characters chahiye');
    if (!fail(await db.auth.updateUser({ password }))) toast('Password badal gaya'); },
  async uname() { const name = val('un').slice(0, 40); if (!name) return toast('Naam daalein');
    if (!fail(await db.auth.updateUser({ data: { name } }))) { fail(await db.from('profiles').upsert({ id: user.id, name })); toast('Saved'); } },
  async logout() { if (!await push()) return toast('Sync nahi hua, internet check karein'); await db.auth.signOut(); },
  async udel() { if (!sureDelete) { sureDelete = true; return toast('Pakka? Delete dobara dabayein'); }
    ready = false; if (!fail(await db.rpc('delete_account'))) await db.auth.signOut({ scope: 'local' }); },
  async rmake() { const name = val('rn'), is_private = $('#rp').checked; if (!name) return toast('Room name daalein');
    const r = await db.from('study_rooms').insert({ name, is_private }).select().single();
    if (!fail(r)) { rooms.push(r.data); await enter(r.data.id); } },
  async rjoin() { const r = await db.rpc('join_room', { invite: val('rc') }); if (!fail(r)) { await loadRooms(); await enter(r.data); } },
  renter: enter,
  async rdel(id) { if (!fail(await db.from('study_rooms').delete().eq('id', id))) await loadRooms(); },
  rrefresh: loadRooms,
  rleave: leave,
  rstart() { channel.track({ name: myName(), ends: Date.now() + 25 * 60000 }); }
});

if (db) db.auth.onAuthStateChange((event, session) => setTimeout(() => {
  if (session) {
    const isNew = user?.id !== session.user.id;
    user = session.user;
    if (event === 'PASSWORD_RECOVERY') { page = 'Account'; toast('Naya password set karein'); }
    if (isNew) load(); else render();
  } else if (user) {
    leave(); user = null; ready = false; rooms = []; S = fresh(); save();
    localStorage.removeItem('focora_synced'); render();
  }
}));
setInterval(push, 5000);
setInterval(() => { if ($('#rt')) $('#rt').textContent = fmt(Math.max(0, ...people.map(p => p.ends)) - Date.now()); }, 500);
render();
