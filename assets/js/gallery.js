import { sb, layout, esc, icon, publicUrl, reveal, uploadImage, lightbox, $ } from './lib.js';
import { ALBUMS } from './archive-data.js';

const main = document.getElementById('main');
await layout('gallery');

const { data: seasonsData } = await sb.from('memorial_seasons').select('id,title,sort').order('sort');
const seasons = seasonsData || [];
const seasonName = (id) => seasons.find((x) => x.id === id)?.title || '';
const eduSeason = seasons.find((x) => /^education\b|school/i.test(x.title));
const isMinistry = (t) => /ministry|mission/i.test(t || '');

// The gallery is one long page, one section per category. Every photo shows directly.
const SECTIONS = [
  { key: 'early', id: 'early-life', title: 'Early life &amp; family', plain: 'Early life & family' },
  { key: 'edu', id: 'education', title: 'Education', plain: 'Education',
    note: 'From primary school in Imodi to his Diploma in Theology from the Orimolade Theological Institute, his BTh and Master of Theology from UMCA Theological Seminary, and his certification as a teacher (TRCN) and children\'s teacher (CEF, TCE 1).' },
  { key: 'ministry', id: 'missions', title: 'Ministry &amp; missions', plain: 'Ministry & missions',
    note: 'As a rural evangelist, church planter and Chairman of the Church Planting and Mission Board in the Cherubim and Seraphim Movement Church, he took the gospel to Wawa, Jika, Kainji, Shao Ile and many other communities.' },
];
// which section a photo tagged with this season belongs to
function secOf(seasonId) {
  if (!seasonId) return 'early'; // no category chosen: it joins the family section
  const s = seasons.find((x) => x.id === seasonId);
  if (!s) return 'early';
  if (eduSeason && s.id === eduSeason.id) return 'edu';
  return isMinistry(s.title) ? 'ministry' : 'early';
}

const IMG = 'assets/img/archive/';
const plural = (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`;

main.innerHTML = `
<section class="page-hero gallery-hero">
  <div class="wrap">
    <p class="eyebrow rise">Photo gallery</p>
    <h1 class="h1 rise d1">His Life in Pictures</h1>
    <p class="lead rise d2">Restored photographs from his early years, his education and the mission fields he served, with pictures family and friends have shared.</p>
    <a class="btn btn-gold rise d3" href="#upload" id="heroShare" style="margin-top:26px">${icon.plus()}Share a Photo</a>
  </div>
</section>

<div class="on-light">
  <div class="wrap gal">
    ${SECTIONS.map((s) => `<section class="gal-group" id="${s.id}" aria-labelledby="${s.key}-h">
      ${s.key === 'early' ? '<span id="family-archive" class="anchor-alias"></span>' : ''}
      <header class="gal-head"><h2 id="${s.key}-h">${s.title}</h2><span class="gal-n" id="${s.key}-n"></span></header>
      ${s.note ? `<p class="gal-note">${s.note}</p>` : ''}
      <div class="gal-body" id="${s.key}-body"><p class="gal-wait">Loading photos…</p></div>
      <div class="gal-slot" data-slot="${s.key}">
        <button type="button" class="btn btn-outline gal-share-btn" data-share="${s.key}">${icon.plus()}Share a photo in this category</button>
      </div>
    </section>`).join('')}
    <section class="gal-group" id="tribute-photos" aria-labelledby="tribute-photos-h">
      <header class="gal-head"><h2 id="tribute-photos-h">Photos from Tributes</h2><span class="gal-n" id="tribute-photos-n"></span></header>
      <p class="gal-note">Photographs shared by family and friends alongside their tributes.</p>
      <div class="gal-body" id="tribute-photos-body"><p class="gal-wait">Loading photos…</p></div>
      <a class="btn btn-outline" href="/tributes" style="margin-top:16px">Read the tributes</a>
    </section>
    <div class="composer gal-share" id="upload" hidden></div>
  </div>
</div>`;

// ---------- gather every photo, grouped by section ----------
const groups = { early: [], edu: [], ministry: [], other: [] };
for (const a of ALBUMS) {
  groups[a.cat === 'ministry' ? 'ministry' : 'early'].push({ key: a.key, title: a.title,
    photos: a.photos.map((p, i) => ({ thumb: `${IMG}thumbs/${p.f}.webp`, src: `${IMG}${p.f}.webp`, w: p.tw, h: p.th,
      cap: p.cap || '', alt: p.cap || `${a.title} photograph ${i + 1}`, meta: a.title })) });
}
const [spR, shR] = await Promise.all([
  sb.from('memorial_season_photos').select('season_id,image_url,caption,sort').order('sort'),
  sb.from('memorial_gallery').select('id,image_path,caption,year_text,people,season_id,created_at')
    .eq('status', 'approved').order('created_at', { ascending: false }).range(0, 999)
]);
// photos the family added to each chapter of his life (archive copies already appear above),
// gathered into one "From the family" group per section so small chapters don't fragment the page
const fam = { early: [], edu: [], ministry: [], other: [] };
for (const se of seasons) {
  for (const p of (spR.data || []).filter((x) => x.season_id === se.id && !x.image_url.startsWith('assets/'))) {
    fam[secOf(se.id)].push({ src: publicUrl(p.image_url), cap: p.caption || '', alt: p.caption || se.title, meta: se.title });
  }
}
for (const k of Object.keys(fam)) if (fam[k].length) groups[k].push({ key: 'family-' + k, title: 'From the family', photos: fam[k] });
// photos shared by visitors join the section of the category chosen when uploading (names stay private)
const shared = { early: [], edu: [], ministry: [], other: [] };
for (const p of shR.data || []) {
  shared[secOf(p.season_id)].push({ src: publicUrl(p.image_path), cap: p.caption || '', alt: p.caption || 'A shared photograph',
    meta: [p.people, seasonName(p.season_id), p.year_text].filter(Boolean).join(' · ') });
}
for (const k of Object.keys(shared)) {
  if (shared[k].length) groups[k].push({ key: 'shared-' + k, title: 'Shared by family & friends', photos: shared[k] });
}

// ---------- render: sub-heading per album, then the photos themselves ----------
const flat = {};
function photoBtn(k, p, i) {
  return `<button type="button" class="photo" data-sec="${k}" data-i="${i}" aria-label="View photograph${p.cap ? ': ' + esc(p.cap) : ''}">
    <img src="${esc(p.thumb || p.src)}" ${p.w ? `width="${p.w}" height="${p.h}"` : ''} alt="${esc(p.alt)}" loading="${i < 4 ? 'eager' : 'lazy'}" decoding="async" style="opacity:1" data-full="${esc(p.src)}">
    ${p.cap ? `<span class="pcap"><span class="c">${esc(p.cap)}</span></span>` : ''}
  </button>`;
}
const EMPTY = { edu: 'No photos from his school days or theology studies yet.', other: 'No other photos yet. Be the first to share one.', early: 'No photos here yet.', ministry: 'No photos here yet.' };
for (const s of SECTIONS) {
  const list = groups[s.key];
  flat[s.key] = [];
  const many = list.length > 1;
  const html = list.map((g) => {
    const start = flat[s.key].length;
    flat[s.key].push(...g.photos);
    return `<div class="gal-album" id="album-${esc(g.key)}">
      ${g.title && (many || g.title !== s.plain) ? `<h3 class="gal-sub">${esc(g.title)}<span>${plural(g.photos.length)}</span></h3>` : ''}
      <div class="masonry">${g.photos.map((p, i) => photoBtn(s.key, p, start + i)).join('')}</div>
    </div>`;
  }).join('');
  $(`#${s.key}-body`).innerHTML = html || `<p class="empty">${EMPTY[s.key]}</p>`;
  $(`#${s.key}-n`).textContent = flat[s.key].length ? plural(flat[s.key].length) : '';
}

// Approved tribute images are read directly from their original records.
async function loadTributePhotos() {
  const body = $('#tribute-photos-body');
  const photos = [];
  const seen = new Set();
  const batch = 100;
  let failed = false;
  for (let offset = 0; ; offset += batch) {
    const { data, error } = await sb.from('memorial_tributes')
      .select('id,name,photo_path,photo_paths')
      .eq('status', 'approved')
      .order('created_at', { ascending: false }).order('id', { ascending: true })
      .range(offset, offset + batch - 1);
    if (error) { console.error(error); failed = true; break; }
    for (const t of data || []) {
      const paths = [...(Array.isArray(t.photo_paths) ? t.photo_paths : []), t.photo_path].filter(p => typeof p === 'string' && p.trim());
      for (const path of paths) {
        const src = publicUrl(path);
        if (!src || seen.has(src)) continue;
        seen.add(src);
        const cap = 'Shared by ' + (t.name || 'family and friends');
        photos.push({ src, cap, alt: cap, meta: 'Photos from Tributes' });
      }
    }
    if (!data || data.length < batch) break;
  }
  flat.tributes = photos;
  body.innerHTML = photos.length ? '<div class="masonry">' + photos.map((p, i) => photoBtn('tributes', p, i)).join('') + '</div>' : '<p class="empty">' + (failed ? 'Tribute photos could not be loaded. Please refresh to try again.' : 'No tribute photos have been published yet.') + '</p>';
  if (failed && photos.length) body.insertAdjacentHTML('beforeend', '<p class="gal-note">Some tribute photos could not be loaded. Please refresh to try again.</p>');
  $('#tribute-photos-n').textContent = photos.length ? plural(photos.length) : '';
  body.querySelectorAll('.photo img').forEach(wirePhoto);
}

// Images remain visible without relying on load events. Retry a failed thumbnail with the original.
function wirePhoto(img) {
  const recover = () => {
    if (img.dataset.full && img.getAttribute('src') !== img.dataset.full) {
      img.src = img.dataset.full;
      return;
    }
    img.alt = 'Photo unavailable — tap to open';
  };
  img.addEventListener('error', recover);
  if (img.complete && !img.naturalWidth) recover();
}
main.querySelectorAll('.photo img').forEach(wirePhoto);
loadTributePhotos().catch(err => {
  console.error(err);
  $('#tribute-photos-body').textContent = 'Tribute photos could not be loaded. Please refresh to try again.';
});

main.addEventListener('click', (e) => {
  const sh = e.target.closest('[data-share]');
  if (sh) { openShare(sh.dataset.share); return; }
  const b = e.target.closest('.photo[data-sec]'); if (!b) return;
  const list = flat[b.dataset.sec];
  lightbox(list.map((p, i) => ({ src: p.src, caption: p.cap, alt: p.alt, meta: [p.meta, `${i + 1} of ${list.length}`].filter(Boolean).join(' · ') })), Number(b.dataset.i));
});

// ---------- upload form ----------
function seasonOptions() {
  return SECTIONS.map((s) => {
    const opts = seasons.filter((x) => secOf(x.id) === s.key);
    return opts.length ? `<optgroup label="${esc(s.title)}">${opts.map((x) => `<option value="${esc(x.id)}">${esc(x.title)}</option>`).join('')}</optgroup>` : '';
  }).join('') + '<optgroup label="Other"><option value="">Not sure (family)</option></optgroup>';
}
let shareKey = null;
function closeShare() {
  const up = $('#upload'); up.hidden = true; up.innerHTML = '';
  document.querySelectorAll('[data-share]').forEach((b) => { b.hidden = false; });
  shareKey = null;
}
function openShare(key = 'early') {
  const sec = SECTIONS.find((s) => s.key === key) || SECTIONS[0];
  const up = $('#upload');
  document.querySelectorAll('[data-share]').forEach((b) => { b.hidden = b.dataset.share === sec.key; });
  document.querySelector(`[data-slot="${sec.key}"]`).appendChild(up);
  if (!$('#gform')) renderForm();
  up.hidden = false; shareKey = sec.key;
  const first = seasons.find((x) => secOf(x.id) === sec.key);
  $('#g-season').value = first ? first.id : '';
  up.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderForm() {
  $('#upload').innerHTML = `<div class="form-card composer-card">
  <form class="form" id="gform" novalidate style="margin-top:0">
    <div class="hp" aria-hidden="true"><label for="g-web">Leave this empty</label><input id="g-web" tabindex="-1" autocomplete="off"></div>
    <label class="drop" for="g-file" id="gdrop">
      ${icon.upload(34)}
      <span class="big">Drag photos here, or tap to choose</span>
      <small>From your phone gallery or computer</small>
    </label>
    <input id="g-file" type="file" accept="image/*" multiple class="sr-only">
    <div class="previews" id="gprev"></div>
    <div class="field-row">
      <div class="field"><label for="g-name">Your name *</label><input id="g-name" required maxlength="120" autocomplete="name" placeholder="Only the family sees this"></div>
      <div class="field"><label for="g-season">Category</label><select id="g-season">${seasonOptions()}</select></div>
    </div>
    <div class="field-row">
      <div class="field"><label for="g-year">Approximate year</label><input id="g-year" maxlength="60" placeholder="e.g. early 1990s"></div>
      <div class="field"><label for="g-who">Who is in the photo</label><input id="g-who" maxlength="300" placeholder="Names, left to right"></div>
    </div>
    <div class="field"><label for="g-cap">The story behind it</label><textarea id="g-cap" rows="4" maxlength="2000" placeholder="Where was this taken? What was happening?"></textarea></div>
    <p class="err" id="gerr" role="alert" hidden></p>
    <button class="btn btn-dark" type="submit" id="gsubmit">Send to the Family</button>
    <p class="note">Up to 10 photos at once. Any phone photo works; it is resized automatically. The family reviews each one before it appears.</p>
    <button class="composer-cancel" type="button" id="gcancel">Cancel</button>
  </form></div>`;
  $('#gcancel').addEventListener('click', closeShare);
  let files = [];
  const showPrev = () => {
    $('#gprev').innerHTML = files.map((f, i) => `<figure><img src="${URL.createObjectURL(f)}" alt="Selected photo ${i + 1}"><button type="button" aria-label="Remove photo ${i + 1}" data-rm="${i}">×</button></figure>`).join('');
  };
  const add = (list) => {
    const imgs = [...list].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    files = files.concat(imgs).slice(0, 10); showPrev();
  };
  $('#g-file').addEventListener('change', (e) => { add(e.target.files); e.target.value = ''; });
  $('#gprev').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(Number(b.dataset.rm), 1); showPrev(); } });
  const drop = $('#gdrop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => add(e.dataTransfer.files));

  $('#gform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#gerr'); err.hidden = true;
    if ($('#g-web').value) return;
    const uploader_name = $('#g-name').value.trim();
    if (!files.length) { err.textContent = 'Please choose at least one photo.'; err.hidden = false; return; }
    if (!uploader_name) { err.textContent = 'Please add your name so the family knows who shared it.'; err.hidden = false; return; }
    const meta = {
      uploader_name,
      season_id: $('#g-season').value || null,
      year_text: $('#g-year').value.trim() || null,
      people: $('#g-who').value.trim() || null,
      caption: $('#g-cap').value.trim() || null
    };
    const btn = $('#gsubmit'); btn.disabled = true;
    let sent = 0;
    try {
      for (const f of files) {
        btn.textContent = `Uploading ${sent + 1} of ${files.length}…`;
        const image_path = await uploadImage(f);
        const { error } = await sb.from('memorial_gallery').insert({ ...meta, image_path });
        if (error) throw error;
        sent++;
      }
      $('#upload').innerHTML = `<div class="form-card composer-card"><div class="thanks">${icon.flameSolid(40, 52)}<h3>Thank you for sharing</h3><p>${sent === 1 ? 'Your photo has' : `Your ${sent} photos have`} been sent to the family. ${sent === 1 ? 'It' : 'They'} will appear in the gallery once they have reviewed ${sent === 1 ? 'it' : 'them'}.</p><button class="btn btn-outline" type="button" id="again" style="margin-top:22px">Share another</button></div></div>`;
      $('#again').onclick = () => { const k = shareKey; $('#upload').innerHTML = ''; openShare(k); };
    } catch (ex) {
      console.error(ex);
      err.textContent = (ex?.friendly ? ex.message : 'Sorry, something went wrong while uploading. Please check your connection and try again.') + (sent ? ` (${sent} of ${files.length} were sent.)` : '');
      err.hidden = false; btn.disabled = false; btn.textContent = 'Send to the Family';
      files = files.slice(sent); showPrev();
    }
  });
}

$('#heroShare').addEventListener('click', (e) => { e.preventDefault(); openShare('early'); });
main.removeAttribute('aria-busy');
reveal();
if (location.hash === '#upload') openShare('early');
else if (location.hash === '#shared') document.getElementById('early-life')?.scrollIntoView();
else if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
