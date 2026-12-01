// Family admin panel: sign in, moderate submissions, edit all site content.
import { sb, esc, icon, publicUrl, uploadImage, lightbox, toast, fmtDate, candleCount, SEASON_TO_SECTION, registerSW, $, $$ } from './lib.js';
import { BUCKET, SUPABASE_URL, SUPABASE_KEY } from './config.js';

const app = $('#app');
let me = null;
let recovering = /type=recovery/.test(location.hash);
const params = new URLSearchParams(location.search);
let view = params.get('v') || 'moderation';

sb.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') { recovering = true; renderRecovery(); }
  if (event === 'SIGNED_OUT') { me = null; renderLogin(); }
});

init();

async function init() {
  const { data: { session } } = await sb.auth.getSession();
  if (recovering && session) return renderRecovery();
  if (!session) return renderLogin();
  await enter(session.user);
}

async function enter(user) {
  const { data, error } = await sb.from('memorial_admins').select('email');
  if (error || !data?.length) return renderDenied(user.email);
  me = user;
  renderShell();
}

// =====================================================================
//  AUTH SCREENS
// =====================================================================
function renderLogin(msg = '') {
  app.innerHTML = `<div class="admin-center"><div class="login">
    <p class="eyebrow gd" style="font-size:20px">In Loving Memory</p>
    <h1>Family Admin</h1>
    <p class="muted" style="margin:8px 0 0">Sign in to review tributes and photos and update the site.</p>
    <form class="form" id="login">
      <div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email" required></div>
      <div class="field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required minlength="6"></div>
      <p class="err" id="lerr" role="alert" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
      <button class="btn btn-dark" type="submit" id="lbtn">Sign in</button>
    </form>
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-top:10px">
      <button class="linkish" type="button" id="forgot">Forgot password?</button>
    </div>
    <p class="help" style="margin-top:4px">Only the family admin can sign in here.</p>
    <p class="help" style="margin-top:12px"><a href="index.html" style="color:var(--gold-dark)">← Back to the memorial</a></p>
  </div></div>`;
  const err = (m) => { const e = $('#lerr'); e.textContent = m; e.hidden = !m; };
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault(); err('');
    const btn = $('#lbtn'); btn.disabled = true; btn.textContent = 'Signing in…';
    const { data, error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
    btn.disabled = false; btn.textContent = 'Sign in';
    if (error) return err(error.message === 'Invalid login credentials' ? 'That email and password did not match. Try again, or reset your password.' : error.message);
    await enter(data.user);
  });
  $('#forgot').onclick = async () => {
    const email = $('#em').value.trim();
    if (!email) return err('Type your email above first, then press "Forgot password?" again.');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    err(error ? error.message : 'If that email has an account, a reset link is on its way. Open it on this device.');
  };
}

function renderRecovery() {
  app.innerHTML = `<div class="admin-center"><div class="login">
    <h1>Set a new password</h1>
    <form class="form" id="rec">
      <div class="field"><label for="np">New password</label><input id="np" type="password" autocomplete="new-password" required minlength="8"></div>
      <p class="err" id="rerr" role="alert" hidden></p>
      <button class="btn btn-dark" type="submit">Save password</button>
    </form></div></div>`;
  $('#rec').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { data, error } = await sb.auth.updateUser({ password: $('#np').value });
    if (error) { $('#rerr').textContent = error.message; $('#rerr').hidden = false; return; }
    recovering = false;
    history.replaceState(null, '', location.pathname);
    toast('Password updated');
    await enter(data.user);
  });
}

async function renderDenied(email) {
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  app.innerHTML = `<div class="admin-center"><div class="login">
    <h1>No access</h1>
    <p class="muted" style="margin-top:10px"><b>${esc(email)}</b> isn't a family admin for this memorial, so it can't be used here. You've been signed out.</p>
    <a class="btn btn-outline" href="admin.html" style="margin-top:18px">Back to sign in</a>
  </div></div>`;
}

// =====================================================================
//  SHELL
// =====================================================================
const VIEWS = [
  ['moderation', 'Moderation'],
  ['home', 'Home & settings'],
  ['story', 'Life story & timeline'],
  ['seasons', 'Chapter photos'],
  ['children', "Children's videos"],
  ['admins', 'Family admins'],
  ['export', 'Export & tribute book'],
  ['account', 'Change password']
];

async function pendingCount() {
  const [a, b] = await Promise.all([
    sb.from('memorial_tributes').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('memorial_gallery').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  ]);
  return { t: a.count || 0, p: b.count || 0 };
}

async function renderShell() {
  app.innerHTML = `<div class="shell">
    <aside class="side">
      <a class="brand" href="index.html" target="_blank" rel="noopener">${icon.flame(22)}<span>Family Admin</span></a>
      <nav aria-label="Admin sections">${VIEWS.map(([k, l]) => `<a href="?v=${k}" data-v="${k}" ${k === view ? 'aria-current="page"' : ''}>${l}${k === 'moderation' ? '<span class="badge" id="pbadge" hidden></span>' : ''}</a>`).join('')}</nav>
      <div class="me"><span>Signed in as</span><b>${esc(me.email)}</b>
        <a href="index.html" target="_blank" rel="noopener">View the site →</a><button type="button" id="so">Sign out</button></div>
    </aside>
    <main class="content" id="content"></main>
  </div>`;
  $('#so').onclick = () => sb.auth.signOut();
  $('.side nav').addEventListener('click', (e) => {
    const a = e.target.closest('[data-v]'); if (!a) return;
    e.preventDefault(); go(a.dataset.v);
  });
  addEventListener('popstate', () => { view = new URLSearchParams(location.search).get('v') || 'moderation'; show(); });
  wireFields($('#content'));
  show();
  refreshBadge();
}
async function refreshBadge() {
  const { t, p } = await pendingCount();
  const b = $('#pbadge'); if (!b) return;
  b.textContent = t + p; b.hidden = !(t + p);
}
function go(v) {
  view = v; history.pushState(null, '', `?v=${v}`); show();
}
function show() {
  $$('.side nav a').forEach((a) => {
    if (a.dataset.v === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const c = $('#content');
  c.innerHTML = '<p class="muted">Loading…</p>';
  ({ moderation: viewModeration, home: viewHome, story: viewStory, seasons: viewSeasons, children: viewChildren, admins: viewAdmins, export: viewExport, account: viewAccount }[view] || viewModeration)(c);
  window.scrollTo(0, 0);
}

// =====================================================================
//  FIELD HELPERS
// =====================================================================
let uidN = 0;
const uid = () => `f${++uidN}`;

function fieldHtml(f, val, id = uid()) {
  const fid = `${id}-${f.key}`;
  const help = f.help ? `<p class="help">${esc(f.help)}</p>` : '';
  const lab = `<label for="${fid}">${esc(f.label)}</label>`;
  switch (f.type) {
    case 'textarea':
      return `<div class="field">${lab}<textarea id="${fid}" data-k="${f.key}" rows="${f.rows || 4}" placeholder="${esc(f.placeholder || '')}">${esc(val ?? '')}</textarea>${help}</div>`;
    case 'select':
      return `<div class="field">${lab}<select id="${fid}" data-k="${f.key}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(val ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${help}</div>`;
    case 'switch':
      return `<div class="switch"><span><b style="font-weight:500">${esc(f.label)}</b>${f.help ? `<br><span class="help">${esc(f.help)}</span>` : ''}</span><button type="button" class="sw" role="switch" aria-checked="${!!val}" aria-label="${esc(f.label)}" data-k="${f.key}" data-type="switch"><span></span></button></div>`;
    case 'image':
      return `<div class="field"><span class="lbl">${esc(f.label)}</span><div class="img-field">
        <div class="pv">${val ? `<img src="${esc(publicUrl(val))}" alt="">` : 'No image'}</div>
        <div class="actions"><input type="file" accept="image/*" id="${fid}" class="sr-only" data-img="1"><label class="b" for="${fid}">${icon.upload(16)} ${val ? 'Replace' : 'Upload'}</label>
        <button type="button" class="b bad" data-clear="1" ${val ? '' : 'hidden'}>Remove</button></div>
        <input type="hidden" data-k="${f.key}" data-null="1" value="${esc(val || '')}"></div>${help}</div>`;
    default:
      return `<div class="field">${lab}<input id="${fid}" data-k="${f.key}" ${f.type === 'number' ? 'type="number" data-num="1"' : `type="${f.type === 'url' ? 'url' : 'text'}"`} ${f.nullable || f.type === 'url' ? 'data-null="1"' : ''} value="${esc(val ?? '')}" placeholder="${esc(f.placeholder || '')}">${help}</div>`;
  }
}
function readFields(root) {
  const out = {};
  $$('[data-k]', root).forEach((el) => {
    let v;
    if (el.dataset.type === 'switch') v = el.getAttribute('aria-checked') === 'true';
    else if (el.dataset.num) v = Number(el.value || 0);
    else { v = el.value.trim(); if (v === '' && el.dataset.null) v = null; }
    out[el.dataset.k] = v;
  });
  return out;
}
// one delegated listener per content area: switches, image uploads, image clear
function wireFields(root) {
  root.addEventListener('click', (e) => {
    const sw = e.target.closest('.sw');
    if (sw) sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true'));
    const c = e.target.closest('[data-clear]');
    if (c) {
      const w = c.closest('.img-field');
      $('input[type=hidden]', w).value = '';
      $('.pv', w).innerHTML = 'No image';
      c.hidden = true;
    }
  });
  root.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-img]');
    if (!inp || !inp.files[0]) return;
    const w = inp.closest('.img-field');
    $('.pv', w).innerHTML = 'Uploading…';
    try {
      const path = await uploadImage(inp.files[0], 'family');
      $('input[type=hidden]', w).value = path;
      $('.pv', w).innerHTML = `<img src="${esc(publicUrl(path))}" alt="">`;
      $('[data-clear]', w).hidden = false;
      toast('Photo uploaded. Remember to press Save.');
    } catch (ex) { console.error(ex); $('.pv', w).innerHTML = 'Failed'; toast(ex.message || 'Upload failed'); }
    inp.value = '';
  });
}
function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.l = btn.textContent; btn.disabled = true; btn.textContent = label || 'Saving…'; }
  else { btn.disabled = false; btn.textContent = btn.dataset.l || btn.textContent; }
}
async function removeFile(path) {
  if (path && /^(submissions|family)\//.test(path)) await sb.storage.from(BUCKET).remove([path]);
}

// =====================================================================
//  MODERATION
// =====================================================================
let modStatus = 'pending', modType = new URLSearchParams(location.search).get('t') === 'photos' ? 'photos' : 'tributes';
async function viewModeration(c) {
  const [{ t, p }, approvedT, candles] = await Promise.all([
    pendingCount(),
    sb.from('memorial_tributes').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
    candleCount()
  ]);
  c.innerHTML = `
    <div class="head-row"><div><p class="eyebrow gd" style="font-size:19px">Welcome back</p><h1>Moderation</h1>
      <p class="intro">Nothing visitors send appears on the site until you approve it.</p></div></div>
    <div class="stats">
      <div class="stat"><p class="k">Tributes waiting</p><p class="v">${t}</p></div>
      <div class="stat"><p class="k">Photos waiting</p><p class="v">${p}</p></div>
      <div class="stat"><p class="k">Published tributes</p><p class="v">${approvedT.count ?? 0}</p></div>
      <div class="stat dk"><p class="k">Candles lit</p><p class="v">${candles ?? '—'}</p></div>
    </div>
    <section class="alerts" id="alerts" aria-live="polite"></section>
    <section class="box">
      <div class="box-head">
        <div class="seg" role="group" aria-label="Type">${[['tributes', `Tributes`], ['photos', 'Photos']].map(([k, l]) => `<button type="button" data-type="${k}" aria-pressed="${k === modType}">${l}</button>`).join('')}</div>
        <div class="seg" role="group" aria-label="Status">${[['pending', 'Waiting'], ['approved', 'Published'], ['rejected', 'Hidden']].map(([k, l]) => `<button type="button" data-status="${k}" aria-pressed="${k === modStatus}">${l}</button>`).join('')}</div>
      </div>
      <div id="qlist"><p class="muted" style="padding:20px">Loading…</p></div>
    </section>`;
  renderAlerts();
  c.querySelector('.box-head').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.type) modType = b.dataset.type;
    if (b.dataset.status) modStatus = b.dataset.status;
    viewModeration(c);
  });
  await loadQueue();
}

async function loadQueue() {
  const box = $('#qlist');
  const isT = modType === 'tributes';
  const table = isT ? 'memorial_tributes' : 'memorial_gallery';
  let q = sb.from(table).select('*').eq('status', modStatus).order('created_at', { ascending: modStatus === 'pending' }).limit(200);
  if (isT && modStatus === 'approved') q = sb.from(table).select('*').eq('status', 'approved').order('featured', { ascending: false }).order('created_at', { ascending: false }).limit(200);
  const [{ data, error }, seasonsR] = await Promise.all([q, isT ? { data: [] } : sb.from('memorial_seasons').select('id,title').order('sort')]);
  if (error) { box.innerHTML = `<p class="err" style="margin:20px">${esc(error.message)}</p>`; return; }
  const seasons = seasonsR.data || [];
  if (!data.length) { box.innerHTML = `<p class="muted" style="padding:24px 20px">${modStatus === 'pending' ? 'Nothing waiting for review. ' : ''}No ${isT ? 'tributes' : 'photos'} here.</p>`; return; }

  box.innerHTML = data.map((r) => {
    const img = isT ? r.photo_path : r.image_path;
    const acts = [];
    if (modStatus === 'pending') {
      acts.push(`<button class="b ok" data-act="approve">Approve</button>`);
      if (isT) acts.push(`<button class="b" data-act="pin">Approve &amp; pin</button>`);
      acts.push(`<button class="b bad" data-act="reject">Hide</button>`);
    } else if (modStatus === 'approved') {
      if (isT) acts.push(`<button class="b" data-act="${r.featured ? 'unpin' : 'pin'}">${r.featured ? 'Unpin' : 'Pin to top'}</button>`);
      acts.push(`<button class="b bad" data-act="reject">Hide from site</button>`);
    } else {
      acts.push(`<button class="b ok" data-act="approve">Publish</button>`);
    }
    acts.push(`<button class="b bad" data-act="delete">Delete</button>`);
    return `<div class="qrow" data-id="${esc(r.id)}" data-img="${esc(img || '')}">
      <div class="thumb">${img ? `<img src="${esc(publicUrl(img))}" alt="" data-zoom="${esc(publicUrl(img))}">` : '“'}</div>
      <div class="info">
        <p class="meta"><b>${esc(isT ? r.name : r.uploader_name)}</b>${isT ? `<small>${esc(r.relationship)}${r.location ? ' · ' + esc(r.location) : ''}</small>` : ''}<time>${esc(fmtDate(r.created_at))}</time>${r.featured ? '<span class="tag-s pin">Pinned</span>' : ''}</p>
        ${isT ? `<p class="msg">${esc(r.message)}</p>` : `<p class="msg">${esc([r.caption, r.people && 'With: ' + r.people, r.year_text].filter(Boolean).join('\n') || 'No caption')}</p>
          <div class="field" style="margin-top:10px;max-width:320px"><label for="s-${esc(r.id)}" style="font-size:11px">Season</label><select id="s-${esc(r.id)}" data-season><option value="">Not sure</option>${seasons.map((x) => `<option value="${esc(x.id)}" ${x.id === r.season_id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>`}
        <div class="actions" style="margin-top:12px">${acts.join('')}</div>
      </div>
    </div>`;
  }).join('');

  box.onclick = async (e) => {
    const z = e.target.closest('[data-zoom]');
    if (z) return lightbox([{ src: z.dataset.zoom }]);
    const b = e.target.closest('[data-act]'); if (!b) return;
    const row = b.closest('.qrow'); const id = row.dataset.id; const act = b.dataset.act;
    let patch;
    if (act === 'approve') patch = { status: 'approved' };
    if (act === 'pin') patch = { status: 'approved', featured: true };
    if (act === 'unpin') patch = { featured: false };
    if (act === 'reject') patch = isT ? { status: 'rejected', featured: false } : { status: 'rejected' };
    busy(b, true, '…');
    if (act === 'delete') {
      if (!confirm('Delete this permanently? This cannot be undone.')) return busy(b, false);
      const { error } = await sb.from(table).delete().eq('id', id);
      if (error) { busy(b, false); return toast(error.message); }
      await removeFile(row.dataset.img);
    } else {
      const { error } = await sb.from(table).update(patch).eq('id', id);
      if (error) { busy(b, false); return toast(error.message); }
    }
    toast({ approve: 'Published', pin: 'Published and pinned', unpin: 'Unpinned', reject: 'Hidden from the site', delete: 'Deleted' }[act]);
    row.remove();
    if (!$('#qlist .qrow')) loadQueue();
    refreshBadge();
  };
  box.onchange = async (e) => {
    const s = e.target.closest('[data-season]'); if (!s) return;
    const id = s.closest('.qrow').dataset.id;
    const { error } = await sb.from('memorial_gallery').update({ season_id: s.value || null }).eq('id', id);
    toast(error ? error.message : 'Season updated');
  };
}

// =====================================================================
//  SETTINGS (home + story header)
// =====================================================================
async function getSettingsRow() {
  const { data } = await sb.from('memorial_settings').select('data').eq('id', 1).maybeSingle();
  return data?.data || {};
}
async function saveSettings(patch) {
  const cur = await getSettingsRow();
  const next = { ...cur, ...patch };
  const { error } = await sb.from('memorial_settings').upsert({ id: 1, data: next, updated_at: new Date().toISOString() });
  if (error) throw error;
}

const ICONS = [['family', 'Family'], ['integrity', 'Shield'], ['heart', 'Heart'], ['book', 'Book'], ['star', 'Star']];

async function viewHome(c) {
  const s = await getSettingsRow();
  const vals = Array.isArray(s.values) ? s.values : [];
  while (vals.length < 4) vals.push({ icon: 'star', title: '', text: '' });
  const F = (f) => fieldHtml(f, s[f.key]);
  c.innerHTML = `
    <h1>Home &amp; settings</h1><p class="intro">His name, the opening of the home page, the values, and the funeral service banner.</p>
    <form id="hform">
    <section class="box"><div class="box-head"><h2>Name &amp; dates</h2></div><div class="box-body ed">
      ${F({ key: 'name', label: 'His full name' })}
      <div class="grid2">${F({ key: 'birth_year', label: 'Year of birth' })}${F({ key: 'death_year', label: 'Year of passing' })}</div>
    </div></section>
    <section class="box"><div class="box-head"><h2>Top of the home page</h2><p class="help">His portrait sits in an arch beside his name, with the flower garland at its foot.</p></div><div class="box-body ed">
      ${F({ key: 'hero_portrait_url', label: 'Portrait in the arch', type: 'image', help: 'Use an upright (portrait) photo with him in the middle, head near the top. It is shown tall and narrow (4 by 5), so the sides of a wide photo are cut off.' })}
    </div></section>
    <section class="box"><div class="box-head"><h2>Welcome (under the slideshow)</h2></div><div class="box-body ed">
      <div class="grid2">${F({ key: 'tagline_before', label: 'Line, first part', placeholder: 'A life lived with' })}${F({ key: 'tagline_highlight', label: 'Line, highlighted part (orange, italic)', placeholder: 'faith, love & purpose' })}</div>
      ${F({ key: 'welcome', label: 'Welcome message', type: 'textarea', rows: 3 })}
      ${F({ key: 'saying', label: 'A saying he was known for (shown in "Who He Was")' })}
    </div></section>
    <section class="box"><div class="box-head"><h2>Who He Was</h2></div><div class="box-body ed">
      ${F({ key: 'about', label: 'Paragraph about his character', type: 'textarea', rows: 4 })}
      ${vals.slice(0, 4).map((v, i) => `<div class="item" data-value="${i}"><div class="grid2">
        ${fieldHtml({ key: 'icon', label: `Value ${i + 1} icon`, type: 'select', options: ICONS }, v.icon)}
        ${fieldHtml({ key: 'title', label: 'Title' }, v.title)}</div>
        ${fieldHtml({ key: 'text', label: 'Short description', type: 'textarea', rows: 2 }, v.text)}</div>`).join('')}
    </div></section>
    <section class="box"><div class="box-head"><h2>Funeral arrangements</h2><p class="help">Shown on the home page, right under his portrait. Leave an event's name empty to hide it.</p></div><div class="box-body ed">
      ${F({ key: 'show_service', label: 'Show the funeral arrangements on the home page', type: 'switch' })}
      <div class="grid2">${F({ key: 'service_title', label: 'Heading', placeholder: 'Funeral Arrangements' })}${F({ key: 'service_eyebrow', label: 'Small line above the heading', placeholder: 'You are cordially invited' })}</div>
      ${F({ key: 'service_invite', label: 'Invitation', type: 'textarea', rows: 2 })}
      <fieldset class="ev-set"><legend>Event 1</legend>
        <div class="grid2">${F({ key: 'event1_title', label: 'Event', placeholder: 'Wake-keep' })}${F({ key: 'event1_date', label: 'Date', placeholder: 'Thursday, 10 December 2026' })}</div>
        <div class="grid2">${F({ key: 'event1_time', label: 'Time (optional)', placeholder: '4:00 PM' })}${F({ key: 'event1_place', label: 'Place', placeholder: 'At his residence' })}</div>
        ${F({ key: 'event1_address', label: 'Full address', type: 'textarea', rows: 2 })}
        ${F({ key: 'event1_map', label: 'Google Maps link (optional)', type: 'url', placeholder: 'https://maps.app.goo.gl/…', help: 'Leave empty and the Get directions link searches Google Maps for the place and address.' })}
      </fieldset>
      <fieldset class="ev-set"><legend>Event 2</legend>
        <div class="grid2">${F({ key: 'event2_title', label: 'Event', placeholder: 'Burial service' })}${F({ key: 'event2_date', label: 'Date', placeholder: 'Thursday, 10 December 2026' })}</div>
        <div class="grid2">${F({ key: 'event2_time', label: 'Time (optional)', placeholder: '4:00 PM' })}${F({ key: 'event2_place', label: 'Place', placeholder: 'At his residence' })}</div>
        ${F({ key: 'event2_address', label: 'Full address', type: 'textarea', rows: 2 })}
        ${F({ key: 'event2_map', label: 'Google Maps link (optional)', type: 'url', placeholder: 'https://maps.app.goo.gl/…', help: 'Leave empty and the Get directions link searches Google Maps for the place and address.' })}
      </fieldset>
      <fieldset class="ev-set"><legend>Event 3</legend>
        <div class="grid2">${F({ key: 'event3_title', label: 'Event', placeholder: 'Thanksgiving service' })}${F({ key: 'event3_date', label: 'Date', placeholder: 'Thursday, 10 December 2026' })}</div>
        <div class="grid2">${F({ key: 'event3_time', label: 'Time (optional)', placeholder: '4:00 PM' })}${F({ key: 'event3_place', label: 'Place', placeholder: 'At his residence' })}</div>
        ${F({ key: 'event3_address', label: 'Full address', type: 'textarea', rows: 2 })}
        ${F({ key: 'event3_map', label: 'Google Maps link (optional)', type: 'url', placeholder: 'https://maps.app.goo.gl/…', help: 'Leave empty and the Get directions link searches Google Maps for the place and address.' })}
      </fieldset>
      ${F({ key: 'service_programme_url', label: 'Order of service link (e.g. a Google Drive PDF)', type: 'url' })}
      ${F({ key: 'service_livestream_url', label: 'Livestream link (YouTube / Facebook)', type: 'url' })}
    </div></section>
    <section class="box"><div class="box-head"><h2>Falling petals</h2></div><div class="box-body ed">
      ${fieldHtml({ key: 'petals', label: 'White petals drifting down over the site', type: 'switch', help: 'Turned off automatically for visitors whose phones are set to reduce motion.' }, s.petals !== false)}
      ${fieldHtml({ key: 'petals_amount', label: 'How many petals', type: 'select', options: [['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']] }, s.petals_amount || 'medium')}
    </div></section>
    <section class="box"><div class="box-head"><h2>Children's videos page &amp; footer</h2></div><div class="box-body ed">
      ${F({ key: 'children_intro', label: 'Introduction on the videos page', type: 'textarea', rows: 2 })}
      ${F({ key: 'children_total', label: 'Total length of all videos', placeholder: '18 minutes' })}
      ${F({ key: 'footer_note', label: 'Footer note', placeholder: 'Built with love by his family' })}
    </div></section>
    <div class="sticky-save"><button class="btn btn-dark" type="submit" id="hsave">Save changes</button><span class="saved" id="hsaved"></span></div>
    </form>`;
  $('#hform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#hsave'); busy(btn, true);
    const top = readFields($('#hform'));
    delete top.icon; delete top.title; delete top.text;
    top.values = $$('[data-value]').map((it) => readFields(it)).filter((v) => v.title || v.text);
    try { await saveSettings(top); $('#hsaved').textContent = 'Saved ✓'; toast('Saved'); }
    catch (ex) { toast(ex.message); }
    busy(btn, false);
  });
}

// =====================================================================
//  GENERIC LIST EDITOR (story sections, timeline, seasons, children)
// =====================================================================
async function listEditor(el, cfg) {
  const { data, error } = await sb.from(cfg.table).select('*').order('sort');
  if (error) { el.innerHTML = `<p class="err">${esc(error.message)}</p>`; return; }
  el.innerHTML = `<div class="ed" data-list></div><div style="margin-top:14px"><button type="button" class="b dark" data-add>${icon.plus()} Add ${esc(cfg.noun)}</button></div>`;
  const list = $('[data-list]', el);
  const render = (row, i) => {
    const d = document.createElement('div');
    d.className = 'item'; d.dataset.id = row.id;
    d.innerHTML = `<div class="item-head"><h3>${esc(cfg.itemTitle(row, i))}</h3>
        <div class="actions"><button type="button" class="b ok" data-save>Save</button><button type="button" class="b bad" data-del>Delete</button></div></div>
      ${cfg.layout(row)}
      ${cfg.extra ? '<div data-extra></div>' : ''}`;
    if (cfg.extra) cfg.extra(row, $('[data-extra]', d));
    return d;
  };
  data.forEach((r, i) => list.append(render(r, i)));
  if (!data.length) list.innerHTML = `<p class="muted">Nothing here yet.</p>`;

  el.addEventListener('click', async (e) => {
    const add = e.target.closest('[data-add]');
    if (add && add.closest('[data-list]') === null && add.parentElement.parentElement === el) {
      busy(add, true, 'Adding…');
      const maxSort = Math.max(0, ...$$('[data-k="sort"]', list).map((x) => Number(x.value) || 0));
      const { data: row, error: er } = await sb.from(cfg.table).insert({ ...cfg.newItem(), sort: maxSort + 1 }).select().single();
      busy(add, false);
      if (er) return toast(er.message);
      if (!$('.item', list)) list.innerHTML = '';
      const node = render(row, $$('.item', list).length);
      list.append(node); node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const item = e.target.closest('.item'); if (!item || item.parentElement !== list) return;
    if (e.target.closest('[data-save]')) {
      const btn = e.target.closest('[data-save]'); busy(btn, true);
      const vals = readFields(item);
      const { error: er } = await sb.from(cfg.table).update(vals).eq('id', item.dataset.id);
      busy(btn, false);
      toast(er ? er.message : 'Saved');
      if (!er) $('h3', item).textContent = cfg.itemTitle({ ...vals }, $$('.item', list).indexOf(item));
    }
    if (e.target.closest('[data-del]')) {
      if (!confirm(`Delete this ${cfg.noun}? This cannot be undone.`)) return;
      const { error: er } = await sb.from(cfg.table).delete().eq('id', item.dataset.id);
      if (er) return toast(er.message);
      item.remove(); toast('Deleted');
    }
  });
}

// =====================================================================
//  LIFE STORY
// =====================================================================
async function viewStory(c) {
  const s = await getSettingsRow();
  const F = (f) => fieldHtml(f, s[f.key]);
  c.innerHTML = `
    <h1>Life story &amp; timeline</h1><p class="intro">The biography page: its opening, the sections of his story, the "At a Glance" card and the timeline.</p>
    <section class="box"><div class="box-head"><h2>Page opening &amp; At a Glance</h2></div><div class="box-body ed" id="sform">
      ${F({ key: 'story_intro', label: 'Opening sentence(s)', type: 'textarea', rows: 2 })}
      ${F({ key: 'his_words', label: 'Quote: something he always used to say', type: 'textarea', rows: 2 })}
      <div class="grid2">${F({ key: 'glance_born', label: 'Born' })}${F({ key: 'glance_parents', label: 'Parents' })}</div>
      <div class="grid2">${F({ key: 'glance_married', label: 'Married to' })}${F({ key: 'glance_survived', label: 'Survived by' })}</div>
      ${F({ key: 'glance_passed', label: 'Passed on' })}
      <div><button type="button" class="b ok" id="ssave">Save</button></div>
    </div></section>
    <section class="box"><div class="box-head"><h2>Full biography</h2><p class="help">His complete biography on its own page (<a href="biography.html" target="_blank" rel="noopener">open it</a>). The His Story page links to it once there is text here.</p></div><div class="box-body ed" id="bform">
      ${F({ key: 'bio_title', label: 'Title', placeholder: 'The Life of Special Apostle (Pastor) Israel Oludare Odusina' })}
      ${F({ key: 'bio_intro', label: 'Short introduction (optional)', type: 'textarea', rows: 2 })}
      ${F({ key: 'bio_full', label: 'The full biography', type: 'textarea', rows: 22, help: 'Paste the whole text. Leave an empty line between paragraphs. To start a chapter, put its title on its own line beginning with ## (for example: ## His Early Years).' })}
      <div class="grid2">${F({ key: 'bio_pdf_url', label: 'PDF copy to download (optional link)', type: 'url' })}${F({ key: 'bio_closing', label: 'Closing line', placeholder: 'Forever loved, forever remembered.' })}</div>
      <div><button type="button" class="b ok" id="bsave">Save biography</button></div>
    </div></section>
    <section class="box"><div class="box-head"><h2>Story sections</h2><p class="help">Shown in order. The "In his words" quote appears after the third section.</p></div><div class="box-body" id="secs"></div></section>
    <section class="box"><div class="box-head"><h2>Timeline</h2></div><div class="box-body" id="tl"></div></section>`;
  $('#ssave').onclick = async (e) => {
    busy(e.currentTarget, true);
    try { await saveSettings(readFields($('#sform'))); toast('Saved'); } catch (ex) { toast(ex.message); }
    busy(e.currentTarget, false);
  };
  $('#bsave').onclick = async (e) => {
    busy(e.currentTarget, true);
    try { await saveSettings(readFields($('#bform'))); toast('Biography saved'); } catch (ex) { toast(ex.message); }
    busy(e.currentTarget, false);
  };
  listEditor($('#secs'), {
    table: 'memorial_story_sections', noun: 'section',
    itemTitle: (r) => r.title || 'New section',
    newItem: () => ({ eyebrow: '', title: 'New section', body: '' }),
    layout: (r) => `<div class="grid2">${fieldHtml({ key: 'title', label: 'Title' }, r.title)}${fieldHtml({ key: 'eyebrow', label: 'Small label above', placeholder: '01 · Roots' }, r.eyebrow)}${fieldHtml({ key: 'sort', label: 'Order', type: 'number' }, r.sort)}</div>
      ${fieldHtml({ key: 'body', label: 'Text', type: 'textarea', rows: 6 }, r.body)}
      <div class="grid2">${fieldHtml({ key: 'image_url', label: 'Photo (optional)', type: 'image' }, r.image_url)}${fieldHtml({ key: 'caption', label: 'Photo caption', nullable: true }, r.caption)}</div>`
  });
  listEditor($('#tl'), {
    table: 'memorial_timeline', noun: 'timeline event',
    itemTitle: (r) => `${r.year || ''} ${r.label || ''}`.trim() || 'New event',
    newItem: () => ({ year: '', label: '' }),
    layout: (r) => `<div class="grid2">${fieldHtml({ key: 'year', label: 'Year' }, r.year)}${fieldHtml({ key: 'label', label: 'What happened' }, r.label)}${fieldHtml({ key: 'sort', label: 'Order', type: 'number' }, r.sort)}</div>`
  });
}

// =====================================================================
//  SEASONS
// =====================================================================
async function viewSeasons(c) {
  const { data: storySecs } = await sb.from('memorial_story_sections').select('sort,title').order('sort');
  const shownUnder = (r) => { const t = (storySecs || []).find((x) => x.sort === SEASON_TO_SECTION[r.sort]); return t ? `Shown on His Story under “${t.title}”.` : 'Shown at the end of His Story.'; };
  c.innerHTML = `<h1>Chapter photos</h1><p class="intro">Photos for each part of his life. They appear on the His Story page, under the matching section. Photos shared by visitors (approved under Moderation) appear there too.</p>
    <section class="box"><div class="box-body" id="seas"></div></section>`;
  listEditor($('#seas'), {
    table: 'memorial_seasons', noun: 'chapter',
    itemTitle: (r) => r.title || 'New chapter',
    newItem: () => ({ numeral: '', title: 'New chapter', eyebrow: '', writeup: '', period: '' }),
    layout: (r) => `<div class="grid2">${fieldHtml({ key: 'title', label: 'Part of his life' }, r.title)}${fieldHtml({ key: 'sort', label: 'Order', type: 'number' }, r.sort)}</div>
      <p class="help" style="margin:-4px 0 8px">${esc(shownUnder(r))}</p>`,
    extra: (r, box) => seasonPhotos(r, box)
  });
}
async function seasonPhotos(season, box) {
  const fid = uid();
  box.innerHTML = `<div class="field"><span class="lbl">Family photos for this part of his life</span>
    <div class="photos-admin" data-ph></div>
    <div class="actions" style="margin-top:10px"><input type="file" accept="image/*" multiple id="${fid}" class="sr-only" data-multi><label class="b gold" for="${fid}">${icon.upload(16)} Add photos</label><span class="help" data-st></span></div></div>`;
  const grid = $('[data-ph]', box);
  const load = async () => {
    const { data } = await sb.from('memorial_season_photos').select('*').eq('season_id', season.id).order('sort');
    grid.innerHTML = (data || []).map((p) => `<div class="pa" data-pid="${esc(p.id)}" data-path="${esc(p.image_url)}">
      <img src="${esc(publicUrl(p.image_url))}" alt="" loading="lazy">
      <div class="f"><input value="${esc(p.caption || '')}" placeholder="Caption · place, year" aria-label="Caption" data-cap>
      <div class="r"><button type="button" class="b" data-left aria-label="Move earlier">←</button><button type="button" class="b" data-right aria-label="Move later">→</button><button type="button" class="b bad" data-rm>Delete</button></div></div></div>`).join('') || '<p class="muted" style="grid-column:1/-1">No photos yet. The first photo is the large one on the Seasons page.</p>';
  };
  await load();
  $('[data-multi]', box).addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    const st = $('[data-st]', box);
    const { data: last } = await sb.from('memorial_season_photos').select('sort').eq('season_id', season.id).order('sort', { ascending: false }).limit(1);
    let sort = (last?.[0]?.sort || 0) + 1;
    for (let i = 0; i < files.length; i++) {
      st.textContent = `Uploading ${i + 1} of ${files.length}…`;
      try {
        const path = await uploadImage(files[i], 'family');
        const { error } = await sb.from('memorial_season_photos').insert({ season_id: season.id, image_url: path, sort: sort++ });
        if (error) throw error;
      } catch (ex) { toast(ex.message || 'Upload failed'); }
    }
    st.textContent = ''; toast('Photos added'); load();
  });
  grid.addEventListener('change', async (e) => {
    const cap = e.target.closest('[data-cap]'); if (!cap) return;
    const { error } = await sb.from('memorial_season_photos').update({ caption: cap.value.trim() || null }).eq('id', cap.closest('.pa').dataset.pid);
    toast(error ? error.message : 'Caption saved');
  });
  grid.addEventListener('click', async (e) => {
    const pa = e.target.closest('.pa'); if (!pa) return;
    if (e.target.closest('[data-rm]')) {
      if (!confirm('Delete this photo?')) return;
      const { error } = await sb.from('memorial_season_photos').delete().eq('id', pa.dataset.pid);
      if (error) return toast(error.message);
      await removeFile(pa.dataset.path); pa.remove(); toast('Photo deleted');
    }
    const dir = e.target.closest('[data-left]') ? -1 : e.target.closest('[data-right]') ? 1 : 0;
    if (dir) {
      const items = $$('.pa', grid); const i = items.indexOf(pa); const j = i + dir;
      if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]];
      await Promise.all(items.map((it, k) => sb.from('memorial_season_photos').update({ sort: k + 1 }).eq('id', it.dataset.pid)));
      load();
    }
  });
}

// =====================================================================
//  CHILDREN
// =====================================================================
async function viewChildren(c) {
  c.innerHTML = `<h1>Children's videos</h1>
    <p class="intro">Upload each video to YouTube as <b>Unlisted</b> (or to Vimeo) and paste its link here. YouTube links play one after the other automatically when "Play all" is on. A Google Drive link also works, without auto-play.</p>
    <section class="box"><div class="box-body" id="kids"></div></section>`;
  listEditor($('#kids'), {
    table: 'memorial_children', noun: 'child',
    itemTitle: (r, i) => `${(r.sort ?? i + 1)}. ${r.name || 'New child'}`,
    newItem: () => ({ name: "[Child's Name]", relation: '' }),
    layout: (r) => `<div class="grid2">${fieldHtml({ key: 'name', label: 'Name' }, r.name)}${fieldHtml({ key: 'relation', label: 'Relationship', placeholder: 'Firstborn' }, r.relation)}${fieldHtml({ key: 'sort', label: 'Speaking order', type: 'number' }, r.sort)}</div>
      <div class="grid2">${fieldHtml({ key: 'video_url', label: 'Video link', type: 'url', placeholder: 'https://youtu.be/…' }, r.video_url)}${fieldHtml({ key: 'duration', label: 'Length', placeholder: '3:45', nullable: true }, r.duration)}</div>
      ${fieldHtml({ key: 'quote', label: 'A line from their video (optional, shown on the home page)', nullable: true }, r.quote)}
      ${fieldHtml({ key: 'photo_url', label: 'Their photo (optional)', type: 'image' }, r.photo_url)}`
  });
}

// =====================================================================
//  ADMINS
// =====================================================================
async function viewAdmins(c) {
  const { data, error } = await sb.from('memorial_admins').select('*').order('added_at');
  c.innerHTML = `<h1>Family admins</h1>
    <p class="intro">People on this list can sign in here to approve tributes and edit the site, each with their own email and password. New accounts can't be created from the memorial; a person must already have an account before their email will work here.</p>
    <section class="box"><div class="box-body">
      ${error ? `<p class="err">${esc(error.message)}</p>` : (data || []).map((a) => `<div class="switch"><span><b style="font-weight:500">${esc(a.email)}</b>${a.email.toLowerCase() === me.email.toLowerCase() ? ' <span class="help">(you)</span>' : ''}</span>${a.email.toLowerCase() === me.email.toLowerCase() ? '' : `<button type="button" class="b bad" data-rm="${esc(a.email)}">Remove</button>`}</div>`).join('')}
      <form id="aform" class="grid2" style="margin-top:18px;display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end">
        <div class="field" style="flex:1 1 280px"><label for="aem">Add a family member's email</label><input id="aem" type="email" required></div>
        <button class="b dark" type="submit" style="min-height:48px">Add admin</button>
      </form>
    </div></section>`;
  $('#aform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#aem').value.trim().toLowerCase(); if (!email) return;
    const { error: er } = await sb.from('memorial_admins').insert({ email });
    toast(er ? er.message : 'Added'); if (!er) viewAdmins(c);
  });
  c.querySelector('.box-body').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    if (!confirm(`Remove ${b.dataset.rm} as an admin?`)) return;
    const { error: er } = await sb.from('memorial_admins').delete().eq('email', b.dataset.rm);
    toast(er ? er.message : 'Removed'); if (!er) viewAdmins(c);
  });
}

// =====================================================================
//  EXPORT
// =====================================================================
function csv(rows, cols) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [cols.map(q).join(','), ...rows.map((r) => cols.map((k) => q(r[k])).join(','))].join('\r\n');
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
}
async function viewExport(c) {
  c.innerHTML = `<h1>Export &amp; tribute book</h1>
    <p class="intro">Keep a copy of every tribute, or print them as a book for the family.</p>
    <section class="box"><div class="box-body ed">
      <div class="actions"><button type="button" class="b dark" id="x1">Download published tributes (CSV)</button><button type="button" class="b" id="x2">Download every tribute, incl. waiting &amp; hidden (CSV)</button></div>
      <div class="actions"><a class="b gold" href="tribute-book.html" target="_blank" rel="noopener">Open the printable tribute book</a></div>
      <p class="help">The tribute book opens in a new tab. Use your browser's Print → "Save as PDF" to keep it or send it to a printer.</p>
    </div></section>`;
  const cols = ['created_at', 'name', 'relationship', 'location', 'message', 'status', 'featured'];
  $('#x1').onclick = async () => {
    const { data, error } = await sb.from('memorial_tributes').select('*').eq('status', 'approved').order('created_at');
    if (error) return toast(error.message);
    download('tributes-published.csv', csv(data, cols));
  };
  $('#x2').onclick = async () => {
    const { data, error } = await sb.from('memorial_tributes').select('*').order('created_at');
    if (error) return toast(error.message);
    download('tributes-all.csv', csv(data, cols));
  };
}

// =====================================================================
//  CHANGE PASSWORD (for the signed-in admin)
// =====================================================================
async function viewAccount(c) {
  c.innerHTML = `<h1>Change password</h1>
    <p class="intro">Set a new password for <b>${esc(me.email)}</b>. Note: this login is shared with ScholarEdu, so the new password works there too.</p>
    <section class="box"><div class="box-body">
      <form class="form" id="pwform" style="max-width:420px;margin-top:0">
        <div class="field"><label for="np1">New password</label><input id="np1" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="field"><label for="np2">Type it again</label><input id="np2" type="password" autocomplete="new-password" minlength="8" required></div>
        <p class="err" id="pwerr" role="alert" hidden></p>
        <button class="b dark" type="submit" id="pwbtn" style="min-height:48px;align-self:flex-start">Save new password</button>
        <p class="help">At least 8 characters. A longer password with numbers or symbols is safer.</p>
      </form>
    </div></section>`;
  $('#pwform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = $('#np1').value, b = $('#np2').value, er = $('#pwerr');
    er.hidden = true;
    if (a.length < 8) { er.textContent = 'Use at least 8 characters.'; er.hidden = false; return; }
    if (a !== b) { er.textContent = "The two passwords don't match."; er.hidden = false; return; }
    const btn = $('#pwbtn'); busy(btn, true);
    const { error } = await sb.auth.updateUser({ password: a });
    busy(btn, false);
    if (error) { er.textContent = error.message; er.hidden = false; return; }
    $('#np1').value = ''; $('#np2').value = '';
    toast('Password changed');
  });
}


// =====================================================================
//  PHONE ALERTS: a notification on this phone when someone sends a
//  tribute or a photo (web push; candles never notify)
// =====================================================================
const PUSH_FN = `${SUPABASE_URL}/functions/v1/memorial-push`;
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if ($('#alerts')) renderAlerts(); });
const b64urlToBytes = (b) => { const s = atob((b + '='.repeat((4 - (b.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (ch) => ch.charCodeAt(0)); };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function currentSub() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await registerSW(); if (!reg) return null;
  return reg.pushManager.getSubscription();
}
async function renderAlerts() {
  const box = $('#alerts'); if (!box) return;
  const bell = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  const install = installEvt ? '<button type="button" class="b" data-al="install">Install the app</button>' : '';
  const set = (on, title, text, actions) => { box.classList.toggle('on', on); box.innerHTML = `<span class="alerts-ic">${bell}</span><div class="alerts-txt"><b>${title}</b><span>${text}</span></div><div class="alerts-act">${actions}${install}</div>`; };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return set(false, 'Phone alerts', isIOS() && !standalone()
      ? 'On iPhone, first add this site to your Home Screen (Share, then Add to Home Screen), open it from there, and come back to this page.'
      : 'This browser cannot show alerts. On Android, open this page in Chrome.', '');
  }
  if (Notification.permission === 'denied') {
    return set(false, 'Alerts are blocked on this phone', 'Allow notifications for this site in your browser settings, then reload this page.', '');
  }
  let sub = null;
  try { sub = await currentSub(); } catch (e) { console.warn(e); }
  let saved = false;
  if (sub) { const { data } = await sb.from('memorial_push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle(); saved = !!data; }
  if (sub && saved) {
    return set(true, 'Alerts are on for this phone', 'You will get a notification when someone sends a tribute or a photo. Candles never send alerts.',
      '<button type="button" class="b" data-al="test">Send a test</button><button type="button" class="b" data-al="off">Turn off</button>');
  }
  set(false, 'Get an alert when something new arrives', 'Turn on alerts and this phone will notify you the moment someone sends a tribute or a photo, so you can approve it straight away.',
    '<button type="button" class="b gold" data-al="on">Turn on alerts</button>');
}
async function alertsOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Alerts were not allowed on this phone.'); return; }
  const reg = await registerSW(); if (!reg) throw new Error('The app could not start on this phone.');
  await navigator.serviceWorker.ready;
  const r = await fetch(`${PUSH_FN}?publicKey=1`, { headers: { apikey: SUPABASE_KEY } });
  const { publicKey } = await r.json();
  if (!publicKey) throw new Error('Alerts are not set up on the server yet.');
  let sub = await reg.pushManager.getSubscription();
  if (sub) { const cur = sub.options?.applicationServerKey; if (cur && btoa(String.fromCharCode(...new Uint8Array(cur))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== publicKey) { await sub.unsubscribe(); sub = null; } }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(publicKey) });
  const j = sub.toJSON();
  const { error } = await sb.from('memorial_push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' });
  if (error) throw error;
  toast('Alerts are on for this phone');
}
async function alertsOff() {
  const sub = await currentSub();
  if (sub) { await sb.from('memorial_push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  toast('Alerts are off for this phone');
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-al]'); if (!b) return;
  b.disabled = true;
  try {
    if (b.dataset.al === 'on') await alertsOn();
    if (b.dataset.al === 'off') await alertsOff();
    if (b.dataset.al === 'test') { const { error } = await sb.functions.invoke('memorial-push', { body: { type: 'test' } }); if (error) throw error; toast('Test sent. It should arrive in a few seconds.'); }
    if (b.dataset.al === 'install' && installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; }
  } catch (err) { console.error(err); toast(err?.message || 'Something went wrong. Please try again.'); }
  b.disabled = false;
  renderAlerts();
});
