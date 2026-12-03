import { sb, layout, esc, icon, bokeh, publicUrl, reveal, fmtDate, candleCount, lightCandle, hasLitCandle, candleToast, flyFlames, uploadImage, lightbox, toast, $ } from './lib.js';
const MAXP = 6; // photos per tribute

const main = document.getElementById('main');
await layout('tributes');

const RELS = ['Family', 'Friend', 'Colleague', 'Church / Community', 'Mentee', 'Neighbour', 'Other'];
const PAGE = 10;
const targetId = new URLSearchParams(location.search).get('tribute');
let locating = Boolean(targetId);
const tributeUrl = (id) => new URL('/tributes?tribute=' + encodeURIComponent(id), location.origin).href;
function tributeShareText(t) {
  const message = String(t.message || '').trim().replace(/\s+/g, ' ');
  const chars = Array.from(message);
  const limit = 220;
  let excerpt = message;
  if (chars.length > limit) {
    const cut = chars.slice(0, limit).join('');
    const lastSpace = cut.lastIndexOf(' ');
    excerpt = (lastSpace > 150 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
  }
  return ['*A tribute to Pastor Israel Oludare Odusina*', 'By ' + String(t.name || 'A loved one'), excerpt ? '“' + excerpt + '”' : '', 'Read the full tribute:', tributeUrl(t.id)].filter(Boolean).join('\n\n');
}

main.innerHTML = `
<section class="dark">
  ${bokeh([['left:6%', 'top:18%', 200, 0], ['left:40%', 'bottom:6%', 120, -10], ['right:28%', 'top:8%', 90, -5]])}
  <div class="wrap" style="padding-top:90px;padding-bottom:96px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:48px">
    <div style="flex:1 1 460px;min-width:0">
      <p class="eyebrow rise" style="font-size:23px">Words from those who loved him</p>
      <h1 class="h1 rise d1">Tributes</h1>
      <p class="lead rise d2" style="margin-top:20px;max-width:520px">Family, friends, colleagues and neighbours remember him here. Every tribute is read by the family before it appears.</p>
      <a class="btn btn-gold rise d3" href="#write" id="heroWrite" style="margin-top:30px">Leave a Tribute</a>
    </div>
    <div class="candle-box rise d3" id="candle">
      <div class="candle" id="candleArt"><div class="halo" aria-hidden="true"></div>${icon.flameSolid()}<div class="wax" aria-hidden="true"></div></div>
      <p class="count" id="candleCount" aria-live="polite">—</p>
      <p class="label" style="margin:4px 0 0;font-weight:500;color:var(--on-dark-3)" id="candleLabel">candles lit in his memory</p>
      <div id="candleAction"></div>
    </div>
  </div>
</section>

<div class="on-light">
  <div class="wrap thread-wrap">
    <div class="composer" id="write"></div>
    <div class="thread-head"><h2 class="h3">Tributes</h2><span id="tcount"></span></div>
    <div class="thread" id="list" aria-live="polite"></div>
    <div class="thread-end" id="tend" aria-hidden="true"></div>
    <div class="center"><button class="btn btn-outline" type="button" id="more" hidden>Load more tributes</button></div>
  </div>
</div>`;

// ---------- candle ----------
async function renderCandle() {
  const n = await candleCount();
  $('#candleCount').textContent = n ?? '—';
  $('#candleLabel').textContent = n === 1 ? 'candle lit in his memory' : 'candles lit in his memory';
  const lit = hasLitCandle();
  $('#candleArt').classList.toggle('lit', lit);
  $('#candleAction').innerHTML = lit
    ? `<p style="margin:18px 0 0;font-family:var(--serif);font-style:italic;font-size:20px;color:var(--gold-light)">Thank you. Your candle is lit.</p>`
    : `<button class="btn btn-gold" type="button" id="lightBtn" style="margin-top:20px;width:100%">Light a Candle</button>`;
  $('#lightBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try { await lightCandle(); flyFlames($('#candleArt') || btn); const n = await renderCandle(); candleToast(n); }
    catch (err) { console.error(err); toast('Sorry, the candle could not be lit. Please try again.'); btn.disabled = false; }
  });
  return n;
}
renderCandle();

// ---------- thread: one long column, newest first, pinned tributes on top ----------
const initials = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const photosOf = (t) => (t.photo_paths?.length ? t.photo_paths : t.photo_path ? [t.photo_path] : []).map(publicUrl);
function photoBlock(t) {
  const ps = photosOf(t);
  if (!ps.length) return '';
  if (ps.length === 1) return `<button type="button" class="post-photo" data-lb="0" data-cap="${esc(t.name)}" data-srcs="${esc(JSON.stringify(ps))}"><img src="${esc(ps[0])}" alt="Photo shared by ${esc(t.name)}" loading="lazy"></button>`;
  return `<div class="post-photos n${Math.min(ps.length, 4)}">${ps.slice(0, 4).map((u, i) => `<button type="button" class="pp" data-lb="${i}" data-cap="${esc(t.name)}" data-srcs="${esc(JSON.stringify(ps))}" aria-label="View photo ${i + 1} of ${ps.length}"><img src="${esc(u)}" alt="Photo ${i + 1} shared by ${esc(t.name)}" loading="lazy">${i === 3 && ps.length > 4 ? `<span class="pp-more">+${ps.length - 4}</span>` : ''}</button>`).join('')}</div>`;
}
function post(t) {
  const long = (t.message || '').length > 700 || (t.message || '').split('\n').length > 9;
  return `<article id="tribute-${esc(t.id)}" tabindex="-1" style="scroll-margin-top:110px" class="post ${t.featured ? 'pinned' : ''} reveal">
    ${t.featured ? `<p class="post-pin">${icon.pin()}Pinned by the family</p>` : ''}
    <header class="post-head">
      <span class="post-av" aria-hidden="true">${esc(initials(t.name))}</span>
      <span class="post-who"><b>${esc(t.name)}</b><small>${esc(t.relationship)}${t.location ? ' · ' + esc(t.location) : ''}</small></span>
      <time datetime="${esc(t.created_at)}">${esc(fmtDate(t.created_at))}</time>
    </header>
    <div class="post-body ${long ? 'clamp' : ''}"><p>${esc(t.message)}</p></div>
    ${long ? '<button type="button" class="post-more" data-more aria-expanded="false">Continue reading</button>' : ''}
    ${photoBlock(t)}
    <footer style="display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin-top:16px;padding-top:12px;border-top:1px solid #ecdfd2">
      <span style="font-size:13px;font-weight:600">Share tribute</span>
      <a class="post-more" style="display:inline-flex;align-items:center;min-height:44px" href="https://wa.me/?text=${encodeURIComponent(tributeShareText(t))}" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>
      <button class="post-more" style="min-height:44px" type="button" data-copy="${esc(tributeUrl(t.id))}">Copy link</button>
    </footer>
  </article>`;
}
let page = 0, done = false, busy = false;
async function load() {
  if (busy || done) return false;
  busy = true;
  const list = $('#list'), end = $('#tend');
  end.textContent = 'Loading tributes…'; end.className = 'thread-end loading';
  const from = page * PAGE;
  const { data, error, count } = await sb.from('memorial_tributes')
    .select('id,name,relationship,location,message,photo_path,photo_paths,created_at,featured', page === 0 ? { count: 'exact' } : undefined)
    .eq('status', 'approved').order('featured', { ascending: false }).order('created_at', { ascending: false }).order('id', { ascending: true })
    .range(from, from + PAGE - 1);
  busy = false;
  if (error) { console.error(error); end.className = 'thread-end'; end.textContent = ''; if (page === 0) list.innerHTML = '<p class="empty">Tributes could not be loaded. Please refresh the page.</p>'; $('#more').hidden = page === 0; return false; }
  if (page === 0 && typeof count === 'number') $('#tcount').textContent = count ? `${count} ${count === 1 ? 'tribute' : 'tributes'}` : '';
  if (page === 0 && !data.length) {
    list.innerHTML = '<p class="empty thread-empty">No tributes yet. Be the first to share a few words.</p>';
  } else list.insertAdjacentHTML('beforeend', data.map(post).join(''));
  page++;
  done = data.length < PAGE;
  end.className = 'thread-end';
  end.textContent = done && page > 1 ? 'You have reached the first tribute.' : '';
  $('#more').hidden = done || 'IntersectionObserver' in window;
  reveal(list);
  return true;
}
// load the next 10 as the reader nears the end; the footer stays reachable once all are shown
if ('IntersectionObserver' in window) {
  new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting) && page > 0 && !locating) load(); }, { rootMargin: '600px 0px' }).observe($('#tend'));
}
$('#more').addEventListener('click', load);
$('#list').addEventListener('click', async (e) => {
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    try { await navigator.clipboard.writeText(copy.dataset.copy); toast('Tribute link copied.'); }
    catch { window.prompt('Copy this tribute link:', copy.dataset.copy); }
    return;
  }
  const m = e.target.closest('[data-more]');
  if (m) { const b = m.previousElementSibling; const open = b.classList.toggle('clamp') === false; m.textContent = open ? 'Show less' : 'Continue reading'; m.setAttribute('aria-expanded', String(open)); return; }
  const b = e.target.closest('[data-lb]');
  if (b) { const srcs = JSON.parse(b.dataset.srcs || '[]'); lightbox(srcs.map((src, i) => ({ src, caption: `Shared by ${b.dataset.cap}`, meta: srcs.length > 1 ? `${i + 1} of ${srcs.length}` : '' })), Number(b.dataset.lb) || 0); }
});

// ---------- form ----------
function renderPrompt() {
  $('#write').innerHTML = `<button type="button" class="composer-prompt" id="openForm" aria-controls="write" aria-expanded="false">
    <span class="post-av" aria-hidden="true">${icon.flameOutline(18)}</span><span>Share a memory of him…</span><span class="composer-go">Write</span></button>`;
  $('#openForm').addEventListener('click', () => openForm(true));
}
function openForm(focus) {
  if (!$('#tform')) renderForm();
  $('#write').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (focus) setTimeout(() => $('#t-name')?.focus({ preventScroll: true }), 350);
}
function renderForm() {
  $('#write').innerHTML = `<div class="form-card composer-card">
    <p class="eyebrow gd" style="font-size:20px">Share what he meant to you</p>
    <h2 class="h3" style="font-size:34px">Leave a Tribute</h2>
    <form class="form" id="tform" novalidate>
      <div class="hp" aria-hidden="true"><label for="t-web">Leave this empty</label><input id="t-web" name="website" tabindex="-1" autocomplete="off"></div>
      <div class="field"><label for="t-name">Full name *</label><input id="t-name" name="name" required maxlength="120" autocomplete="name" placeholder="Your name"></div>
      <div class="field"><label for="t-rel">Relationship to him *</label><select id="t-rel" name="relationship" required><option value="">Choose one</option>${RELS.map((r) => `<option>${esc(r)}</option>`).join('')}</select></div>
      <div class="field"><label for="t-loc">Location <span class="opt">(optional)</span></label><input id="t-loc" name="location" maxlength="120" placeholder="City, country"></div>
      <div class="field"><label for="t-msg">Your tribute *</label><textarea id="t-msg" name="message" rows="7" required maxlength="6000" placeholder="Share a memory, a lesson he taught you, or what he meant to you."></textarea></div>
      <div class="field"><span class="lbl">Photos with him <span class="opt">(optional, up to ${MAXP})</span></span>
        <label class="drop" for="t-photo" style="min-height:84px;flex-direction:row" id="tdrop">${icon.upload()}<span>Upload photos</span></label>
        <input id="t-photo" name="photo" type="file" accept="image/*" multiple class="sr-only">
        <div class="previews" id="tprev"></div>
      </div>
      <p class="err" id="terr" role="alert" hidden></p>
      <button class="btn btn-dark" type="submit" id="tsubmit">Submit Tribute</button>
      <p class="note">Your tribute will appear once the family has reviewed it.</p>
      <button class="composer-cancel" type="button" id="tcancel">Cancel</button>
    </form></div>`;
  $('#tcancel').addEventListener('click', renderPrompt);
  let files = [];
  const inp = $('#t-photo');
  const showPrev = () => {
    $('#tprev').innerHTML = files.map((f, i) => `<figure><img src="${URL.createObjectURL(f)}" alt="Selected photo ${i + 1}"><button type="button" aria-label="Remove photo ${i + 1}" data-rm="${i}">×</button></figure>`).join('');
    $('#tdrop span').textContent = files.length ? (files.length < MAXP ? 'Add more photos' : `${MAXP} photos chosen`) : 'Upload photos';
  };
  inp.addEventListener('change', () => {
    const picked = [...inp.files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    const before = files.length + picked.length;
    files = files.concat(picked).slice(0, MAXP); inp.value = ''; showPrev();
    const err = $('#terr'); if (before > MAXP) { err.textContent = `You can add up to ${MAXP} photos to one tribute. The first ${MAXP} were kept.`; err.hidden = false; } else err.hidden = true;
  });
  $('#tprev').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(Number(b.dataset.rm), 1); showPrev(); } });
  $('#tform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#terr'); err.hidden = true;
    if ($('#t-web').value) return; // bot
    const name = $('#t-name').value.trim(), relationship = $('#t-rel').value, message = $('#t-msg').value.trim(), location = $('#t-loc').value.trim();
    if (!name || !relationship || !message) { err.textContent = 'Please add your name, your relationship to him, and your tribute.'; err.hidden = false; return; }
    const btn = $('#tsubmit'); btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const paths = [];
      for (const f of files) {
        btn.textContent = files.length > 1 ? `Uploading photo ${paths.length + 1} of ${files.length}…` : 'Uploading photo…';
        paths.push(await uploadImage(f));
      }
      btn.textContent = 'Sending…';
      const { error } = await sb.from('memorial_tributes').insert({ name, relationship, location: location || null, message, photo_path: paths[0] || null, photo_paths: paths.length ? paths : null });
      if (error) throw error;
      $('#write').innerHTML = `<div class="form-card composer-card"><div class="thanks">${icon.flameSolid(40, 52)}<h2>Thank you</h2><p>Your tribute has been received. It will appear here once the family has reviewed it.</p><button class="btn btn-outline" type="button" id="again" style="margin-top:22px">Write another</button></div></div>`;
      $('#again').onclick = renderForm;
      $('#write').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (ex) {
      console.error(ex);
      err.textContent = ex?.friendly ? ex.message : 'Sorry, something went wrong sending your tribute. Please check your connection and try again.';
      err.hidden = false; btn.disabled = false; btn.textContent = 'Submit Tribute';
    }
  });
}

$('#heroWrite').addEventListener('click', (e) => { e.preventDefault(); openForm(true); });
if (location.hash === '#write') renderForm(); else renderPrompt();
let loaded = await load();
main.removeAttribute('aria-busy');
reveal();
if (targetId) {
  const findTarget = () => document.getElementById('tribute-' + targetId);
  while (loaded && !done && !findTarget()) {
    $('#tend').textContent = 'Finding the shared tribute…';
    loaded = await load();
  }
  locating = false;
  const target = findTarget();
  if (target) {
    const body = target.querySelector('.post-body');
    const more = target.querySelector('[data-more]');
    body?.classList.remove('clamp');
    if (more) { more.textContent = 'Show less'; more.setAttribute('aria-expanded', 'true'); }
    target.style.opacity = '1';
    target.style.transform = 'none';
    target.style.outline = '2px solid #b59162';
    target.style.outlineOffset = '3px';
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
    setTimeout(() => { target.style.outline = ''; target.style.outlineOffset = ''; }, 5000);
    if (!done) $('#more').hidden = false;
  } else {
    toast(loaded ? 'This tribute is no longer publicly available.' : 'Could not locate this tribute. Please refresh and try again.');
  }
} else if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
