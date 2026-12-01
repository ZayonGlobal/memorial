import { sb, layout, esc, icon, bokeh, publicUrl, reveal, $ } from './lib.js';

const main = document.getElementById('main');
const s = await layout('children');
const { data } = await sb.from('memorial_children').select('*').order('sort');
const kids = data || [];

let sel = Math.max(0, Math.min(kids.length - 1, (Number(new URLSearchParams(location.search).get('child')) || 1) - 1));
let playAll = true;
let ytApi; // promise
let vimeoApi;

function parseVideo(url) {
  const u = String(url || '').trim();
  if (!u) return null;
  let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return { kind: 'youtube', id: m[1] };
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/i);
  if (m) return { kind: 'vimeo', id: m[1], hash: m[2] };
  if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(u) || u.includes('/storage/v1/object/')) return { kind: 'file', src: publicUrl(u) };
  m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/i);
  if (m) return { kind: 'iframe', src: `https://drive.google.com/file/d/${m[1]}/preview` };
  if (/^https:\/\//i.test(u)) return { kind: 'iframe', src: u };
  return null;
}
function loadScript(src) {
  return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.append(sc); });
}
// YouTube's player script. If it doesn't arrive (slow or dropped connection) we give up after 8s,
// fall back to YouTube's standard player, and try the script again on the next play.
function loadYT() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
      const t = setTimeout(() => rej(new Error('YouTube player script timed out')), 8000);
      loadScript('https://www.youtube.com/iframe_api').catch((e) => { clearTimeout(t); rej(e); });
    }).catch((e) => { ytApi = null; throw e; });
  }
  return ytApi;
}
function loadVimeo() {
  if (!vimeoApi) vimeoApi = loadScript('https://player.vimeo.com/api/player.js').then(() => window.Vimeo);
  return vimeoApi;
}

main.innerHTML = `
<section class="dark">
  ${bokeh([['left:6%', 'top:6%', 220, 0], ['right:6%', 'top:20%', 180, -9]])}
  <div class="wrap" style="padding-top:90px;padding-bottom:20px">
    <div class="split">
      <div><p class="eyebrow rise" style="font-size:23px">In their own words</p><h1 class="h1 rise d1">The Children Speak</h1></div>
      <p class="lead rise d2">${esc(s.children_intro || '')} Press <em>play all</em> to watch them in order, or choose one below.</p>
    </div>
  </div>
  <div class="wrap" style="padding-top:24px">
    <div class="player rise d3" id="player"></div>
    <div class="player-bar">
      <div class="now" aria-live="polite" id="now"></div>
      <button class="icon-btn" type="button" id="prev" aria-label="Previous child">${icon.left()}</button>
      <button class="icon-btn" type="button" id="next" aria-label="Next child">${icon.right()}</button>
      <button class="toggle-btn" type="button" id="playall" aria-pressed="true">Play all</button>
    </div>
  </div>
  <div class="wrap" style="padding-top:20px;padding-bottom:clamp(56px,8vw,104px)">
    <h2 class="label" style="margin:0 0 18px;color:var(--gold)">In order of speaking</h2>
    <div class="playlist" id="playlist">
      ${kids.map((k, i) => `
      <button type="button" class="kid" data-i="${i}" aria-pressed="false">
        <span class="ph-k">${k.photo_url ? `<img src="${esc(publicUrl(k.photo_url))}" alt="">` : i + 1}</span>
        <span style="min-width:0;display:block">
          <span class="nm">${esc(k.name)}</span>
          <span class="rl">${esc([k.relation, k.duration].filter(Boolean).join(' · '))}</span>
          <span class="playing">${icon.flameOutline(12, 'flame')}Now playing</span>
        </span>
      </button>`).join('')}
    </div>
    ${!kids.length ? '<p class="empty">The videos will be shared here soon.</p>' : ''}
  </div>
</section>`;

const player = $('#player');
let current = null; // {type, obj}

function destroy() {
  clearInterval(ytTimer); clearTimeout(ytUiTimer); clearTimeout(ytSoundCheck);
  try { if (current?.type === 'yt') current.obj.destroy(); if (current?.type === 'vimeo') current.obj.destroy(); } catch { /* ignore */ }
  current = null;
  player.innerHTML = '';
}
function idle() {
  destroy();
  const k = kids[sel];
  if (!k) return;
  const has = !!parseVideo(k.video_url);
  player.innerHTML = `<div class="idle">
    <button type="button" class="play-ring" id="bigplay" aria-label="Play video of ${esc(k.name)}" ${has ? '' : 'disabled'} style="width:104px;height:104px">${icon.play(34)}</button>
    <div><p style="margin:0;font-family:var(--serif);font-size:clamp(30px,3.4vw,44px);line-height:1.1">${esc(k.name)}</p>
    ${k.relation ? `<p style="margin:6px 0 0;font-family:var(--serif);font-style:italic;font-size:20px;color:var(--gold)">${esc(k.relation)}</p>` : ''}
    ${has ? '' : '<p class="label" style="margin-top:18px;color:var(--on-dark-3);font-weight:500">Video coming soon</p>'}</div>
  </div>`;
  $('#bigplay')?.addEventListener('click', () => play(true));
}
// next child (after the current one) who has a video, for Play all
const nextWithVideo = () => { for (let j = sel + 1; j < kids.length; j++) if (parseVideo(kids[j].video_url)) return j; return -1; };
function onEnded() {
  const j = playAll ? nextWithVideo() : -1;
  if (j >= 0) { select(j); play(true); }
}
async function play(autoplay, gesture = true) {
  const k = kids[sel];
  const v = parseVideo(k?.video_url);
  if (!v) return idle();
  destroy();
  if (v.kind === 'youtube') {
    await playYouTube(v.id, k, autoplay, gesture);
  } else if (v.kind === 'vimeo') {
    player.innerHTML = `<iframe src="https://player.vimeo.com/video/${v.id}?${v.hash ? 'h=' + v.hash + '&' : ''}autoplay=${autoplay ? 1 : 0}&title=0&byline=0&portrait=0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="Video of ${esc(k.name)}"></iframe>`;
    try { const Vimeo = await loadVimeo(); const p = new Vimeo.Player($('iframe', player)); p.on('ended', onEnded); current = { type: 'vimeo', obj: p }; } catch { /* plays without auto-advance */ }
  } else if (v.kind === 'file') {
    player.innerHTML = `<video controls playsinline ${autoplay ? 'autoplay' : ''} preload="metadata" src="${esc(v.src)}"></video>`;
    $('video', player).addEventListener('ended', onEnded);
    current = { type: 'file' };
  } else {
    player.innerHTML = `<iframe src="${esc(v.src)}" allow="autoplay; fullscreen" allowfullscreen title="Video of ${esc(k.name)}"></iframe>`;
    current = { type: 'iframe' };
  }
}
// ---------- clean YouTube player ----------
// YouTube's own controls, title bar, logo and "More videos" are hidden: the video sits in a frame
// slightly taller than the box so YouTube's top bar falls outside it, clicks go to our own layer,
// and our cover hides YouTube's pause and end screens.
let ytTimer = 0, ytUiTimer = 0, ytSoundCheck = 0;
const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const svg = (d, w = 22) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="currentColor" aria-hidden="true">${d}</svg>`;
const I = {
  play: svg('<path d="M8 5.5v13l10.5-6.5z"/>'),
  pause: svg('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>'),
  vol: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  mute: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  fs: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>')
};
async function playYouTube(id, k, autoplay, gesture = true) {
  const canFs = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  player.innerHTML = `<div class="ytw paused" id="ytw">
    <div class="yt-crop"><div id="yt"></div></div>
    <button type="button" class="yt-hit" id="ytHit" aria-label="Play or pause"></button>
    <div class="yt-cover" id="ytCover"><button type="button" class="play-ring" id="ytPlay" aria-label="Play video of ${esc(k.name)}" style="width:96px;height:96px">${icon.play(32)}</button><p class="yt-cover-t" id="ytCoverT">${esc(k.name)}</p></div>
    <button type="button" class="yt-unmute" id="ytUnmute" hidden>${I.vol}<span>Tap for sound</span></button>
    <div class="yt-ui" id="ytUi">
      <button type="button" class="yt-b" id="ytPP" aria-label="Play">${I.play}</button>
      <span class="yt-time" id="ytT">0:00</span>
      <input type="range" class="yt-seek" id="ytSeek" min="0" max="1000" value="0" step="1" aria-label="Position in the video">
      <span class="yt-time" id="ytD">0:00</span>
      <button type="button" class="yt-b" id="ytMute" aria-label="Mute">${I.vol}</button>
      ${canFs ? `<button type="button" class="yt-b" id="ytFs" aria-label="Full screen">${I.fs}</button>` : ''}
    </div>
  </div>`;
  const w = $('#ytw');
  let YT;
  try { YT = await loadYT(); } catch (err) {
    console.warn(err);
    if (!document.body.contains(w)) return; // another video was chosen meanwhile
    // standard YouTube player (its own controls) so the video still plays
    player.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=${autoplay ? 1 : 0}&mute=${autoplay && !gesture ? 1 : 0}&playsinline=1&rel=0&modestbranding=1" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen title="Video of ${esc(k.name)}"></iframe>`;
    current = { type: 'iframe' };
    return;
  }
  if (!document.body.contains(w)) return;
  let p, ended = false, seeking = false;
  const showUi = () => { w.classList.add('ui-on'); clearTimeout(ytUiTimer); ytUiTimer = setTimeout(() => w.classList.remove('ui-on'), 2600); };
  const setPlaying = (on) => {
    w.classList.toggle('paused', !on);
    $('#ytPP').innerHTML = on ? I.pause : I.play; $('#ytPP').setAttribute('aria-label', on ? 'Pause' : 'Play');
  };
  const setMuted = (m) => { $('#ytMute').innerHTML = m ? I.mute : I.vol; $('#ytMute').setAttribute('aria-label', m ? 'Turn sound on' : 'Mute'); };
  const toggle = () => {
    if (!p?.getPlayerState) return;
    const st = p.getPlayerState();
    if (st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING) p.pauseVideo();
    else { if (ended) { p.seekTo(0, true); ended = false; } p.playVideo(); }
  };
  p = new YT.Player('yt', {
    videoId: id, width: '100%', height: '100%', host: 'https://www.youtube-nocookie.com',
    playerVars: { autoplay: autoplay ? 1 : 0, mute: autoplay && !gesture ? 1 : 0, controls: 0, rel: 0, fs: 0, disablekb: 1, iv_load_policy: 3, cc_load_policy: 0, playsinline: 1, modestbranding: 1, origin: location.origin },
    events: {
      onReady: () => {
        $('#ytD').textContent = fmt(p.getDuration());
        if (autoplay) {
          if (!gesture) { p.mute(); setMuted(true); $('#ytUnmute').hidden = false; }
          p.playVideo();
          // some phones block sound until tapped: start muted instead and offer "Tap for sound"
          ytSoundCheck = setTimeout(() => {
            const st = p.getPlayerState?.();
            if (st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING) { p.mute(); p.playVideo(); setMuted(true); $('#ytUnmute').hidden = false; }
            else if (p.isMuted?.()) { setMuted(true); $('#ytUnmute').hidden = false; }
          }, 900);
        }
        clearInterval(ytTimer);
        ytTimer = setInterval(() => {
          if (!p?.getCurrentTime || seeking) return;
          const d = p.getDuration() || 0, t = p.getCurrentTime() || 0;
          $('#ytT').textContent = fmt(t); $('#ytD').textContent = fmt(d);
          $('#ytSeek').value = d ? Math.round((t / d) * 1000) : 0;
          $('#ytSeek').style.setProperty('--pct', `${d ? (t / d) * 100 : 0}%`);
        }, 250);
      },
      onError: (e) => {
        clearInterval(ytTimer); clearTimeout(ytSoundCheck);
        const why = (e.data === 101 || e.data === 150 || e.data === 153) ? 'This video is not allowed to play on other websites.' : 'This video could not be played.';
        player.innerHTML = `<div class="idle"><p style="margin:0;font-family:var(--serif);font-size:clamp(24px,3vw,34px)">${esc(k.name)}</p><p class="label" style="margin:0;font-weight:500">${why}</p><a class="btn btn-outline" style="color:#fff;border-color:#efd9c2" href="https://www.youtube.com/watch?v=${encodeURIComponent(id)}" target="_blank" rel="noopener">Watch on YouTube</a></div>`;
        current = null;
        if (playAll && nextWithVideo() >= 0) setTimeout(onEnded, 2500);
      },
      onStateChange: (e) => {
        if (e.data === YT.PlayerState.PLAYING) { ended = false; setPlaying(true); showUi(); $('#ytCoverT').textContent = k.name; }
        else if (e.data === YT.PlayerState.PAUSED) { setPlaying(false); $('#ytCoverT').textContent = k.name; }
        else if (e.data === YT.PlayerState.ENDED) {
          ended = true; setPlaying(false);
          if (playAll && nextWithVideo() >= 0) onEnded();
          else { w.classList.add('ended'); $('#ytCoverT').textContent = 'Watch again'; }
        }
      }
    }
  });
  current = { type: 'yt', obj: p };
  const soundOn = () => { p.unMute(); p.setVolume(100); setMuted(false); $('#ytUnmute').hidden = true; };
  $('#ytHit').onclick = () => { if (!$('#ytUnmute').hidden) soundOn(); else toggle(); showUi(); };
  $('#ytPlay').onclick = () => { w.classList.remove('ended'); toggle(); };
  $('#ytPP').onclick = () => { toggle(); showUi(); };
  $('#ytMute').onclick = () => { if (p.isMuted()) { p.unMute(); p.setVolume(100); setMuted(false); $('#ytUnmute').hidden = true; } else { p.mute(); setMuted(true); } showUi(); };
  $('#ytUnmute').onclick = soundOn;
  const seek = $('#ytSeek');
  seek.addEventListener('input', () => { seeking = true; const d = p.getDuration() || 0; $('#ytT').textContent = fmt((seek.value / 1000) * d); seek.style.setProperty('--pct', `${seek.value / 10}%`); showUi(); });
  seek.addEventListener('change', () => { const d = p.getDuration() || 0; p.seekTo((seek.value / 1000) * d, true); seeking = false; });
  $('#ytFs')?.addEventListener('click', () => {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (w.requestFullscreen || w.webkitRequestFullscreen).call(w);
  });
  w.addEventListener('pointermove', showUi);
}

function select(i) {
  sel = (i + kids.length) % kids.length;
  document.querySelectorAll('.kid').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === sel)));
  const k = kids[sel];
  $('#now').innerHTML = `<span class="label" style="color:var(--on-dark-2);font-weight:500">Now showing · ${sel + 1} of ${kids.length}</span>`;
}

if (kids.length) {
  if (kids.some((k) => parseVideo(k.video_url)?.kind === 'youtube')) loadYT();
  select(sel);
  // start a video as soon as the page opens: the chosen child, or the first child who has a video
  if (!parseVideo(kids[sel]?.video_url)) { const f = kids.findIndex((k) => parseVideo(k.video_url)); if (f >= 0) select(f); }
  if (parseVideo(kids[sel]?.video_url)) play(true, false); else idle();
  $('#playlist').addEventListener('click', (e) => { const b = e.target.closest('.kid'); if (!b) return; select(Number(b.dataset.i)); play(true); $('#player').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  $('#prev').onclick = () => { select(sel - 1); play(true); };
  $('#next').onclick = () => { select(sel + 1); play(true); };
  $('#playall').onclick = (e) => { playAll = !playAll; e.currentTarget.setAttribute('aria-pressed', String(playAll)); };
} else {
  player.innerHTML = '<div class="idle"><p class="empty">The videos will be shared here soon.</p></div>';
  ['#prev', '#next', '#playall'].forEach((q) => $(q).setAttribute('disabled', ''));
}

main.removeAttribute('aria-busy');
reveal();
