import { sb, layout, esc, icon, valueIcon, publicUrl, safeUrl, reveal, candleCount, lightCandle, hasLitCandle, candleToast, flyFlames, toast, fmtDate, $ } from './lib.js';

const main = document.getElementById('main');
const s = await layout('home');

const [storyR, kidsR, tribR, candles] = await Promise.all([
  sb.from('memorial_story_sections').select('sort,title,body').order('sort'),
  sb.from('memorial_children').select('id,sort,name,relation,duration,quote,photo_url,video_url').order('sort'),
  sb.from('memorial_tributes').select('id,name,relationship,location,message,created_at,featured', { count: 'exact' })
    .eq('status', 'approved').order('featured', { ascending: false }).order('created_at', { ascending: false }).limit(3),
  candleCount()
]);
const chapters = storyR.data || [];
const kids = kidsR.data || [];
const tributes = tribR.data || [];
const tributeTotal = tribR.count ?? tributes.length;
const hasVideos = kids.some((k) => (k.video_url || '').trim());
// "Who He Was": his own reflections from the story, not the ministry summary used elsewhere
const whoText = (chapters.find((c) => /who he was/i.test(c.title))?.body || s.about || '').trim();
const firstSentence = (t) => { const m = (t || '').match(/^.{20,140}?[.!?](\s|$)/); return (m ? m[0] : (t || '').slice(0, 120) + '…').trim(); };
const initials = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const nameList = (ns) => ns.length > 1 ? ns.slice(0, -1).join(', ') + ' and ' + ns[ns.length - 1] : ns.join('');

// ---------- hero: one still portrait, his name and dates; calm on purpose ----------
// "Special Apostle (Pastor) Israel Oludare Odusina" -> honorific line + name
const fullName = (s.name || '').trim();
const nm = fullName.match(/^(.*\))\s+(.+)$/);
const honorific = nm ? nm[1] : '';
const personal = nm ? nm[2] : fullName;
const portrait = s.hero_portrait_url || s.portrait_url;
const dates = [s.birth_year, s.death_year].filter(Boolean).join(' — ');
// funeral events (up to 3): event1_title, event1_date, event1_time, event1_place, event1_address, event1_map …
const mapsLink = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
const funeralEvents = [1, 2, 3].map((n) => {
  const e = { title: (s[`event${n}_title`] || '').trim(), date: (s[`event${n}_date`] || '').trim(), time: (s[`event${n}_time`] || '').trim(),
    place: (s[`event${n}_place`] || '').trim(), address: (s[`event${n}_address`] || '').trim() };
  e.map = safeUrl(s[`event${n}_map`]) || ((e.place || e.address) ? mapsLink([e.place, e.address].filter(Boolean).join(', ')) : '');
  return e;
}).filter((e) => e.title && (e.date || e.place || e.address));
const serviceLinks = [['service_livestream_url', 'Watch the livestream'], ['service_programme_url', 'Order of service']]
  .filter(([k]) => safeUrl(s[k])).map(([k, l]) => `<a href="${esc(safeUrl(s[k]))}" target="_blank" rel="noopener">${l} →</a>`).join('');

const values = Array.isArray(s.values) ? s.values : [];
main.innerHTML = `
<section class="mh" aria-labelledby="mh-name">
  <div class="wrap mh-grid">
    <div class="mh-copy">
      <p class="mh-eyebrow rise">In loving memory of</p>
      ${honorific ? `<p class="mh-honorific rise d1">${esc(honorific)}</p>` : ''}
      <h1 class="mh-name rise d1" id="mh-name">${esc(personal)}</h1>
      ${dates ? `<p class="mh-dates rise d2">${esc(dates)}</p>` : ''}
      ${s.welcome ? `<p class="mh-lead rise d2">${esc(s.welcome)}</p>` : ''}
      <div class="mh-cta rise d3">
        <a class="btn btn-dark" href="story.html">Read His Story ${icon.arrowUpRight()}</a>
        ${hasVideos ? `<a class="mh-link" href="children.html">Watch his children speak ${icon.right(16)}</a>` : `<a class="mh-link" href="#remember">Light a candle ${icon.right(16)}</a>`}
      </div>
    </div>
    <figure class="mh-portrait rise d1">
      <div class="mh-arch">${portrait ? `<img src="${esc(publicUrl(portrait))}" alt="Portrait of ${esc(fullName || 'him')}" fetchpriority="high" decoding="async">` : placeholder('His portrait')}</div>
      <span class="mh-garland" aria-hidden="true"></span>
    </figure>
  </div>
</section>
${s.show_service && funeralEvents.length ? `<section class="fun" id="funeral" aria-labelledby="fun-h">
  <div class="wrap">
    <div class="fun-head reveal">
      <p class="eyebrow">${esc(s.service_eyebrow || 'You are cordially invited')}</p>
      <h2 class="h2" id="fun-h">${esc(s.service_title || 'Funeral Arrangements')}</h2>
      ${s.service_invite ? `<p class="fun-invite">${esc(s.service_invite)}</p>` : ''}
    </div>
    <ol class="fun-list" style="--n:${funeralEvents.length}">
      ${funeralEvents.map((e) => `<li class="fun-ev reveal">
        <p class="fun-k">${esc(e.title)}</p>
        <p class="fun-when">${e.date ? esc(e.date) : '<span class="fun-tba">Date to be announced</span>'}${e.time ? `<span class="fun-time">${esc(e.time)}</span>` : ''}</p>
        <div class="fun-where">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
          <address>${e.place ? `<b>${esc(e.place)}</b>` : ''}${e.address ? `<span>${esc(e.address)}</span>` : ''}</address>
        </div>
        ${e.map ? `<a class="fun-dir" href="${esc(e.map)}" target="_blank" rel="noopener">Get directions <span aria-hidden="true">→</span></a>` : ''}
      </li>`).join('')}
    </ol>
    ${serviceLinks ? `<div class="fun-links">${serviceLinks}</div>` : ''}
  </div>
</section>` : ''}

<div class="on-light home-flow">
  <section class="wrap home-sec" aria-labelledby="who">
    ${s.tagline_before || s.tagline_highlight ? `<p class="home-tagline reveal">${esc(s.tagline_before || '')} <em>${esc(s.tagline_highlight || '')}</em>.</p>` : ''}
    <div class="split top reveal">
      <div><p class="eyebrow">The man we knew</p><h2 class="h2" id="who">Who He Was</h2></div>
      <div><p class="lead" style="margin:0">${esc(whoText)}</p>${s.saying ? `<p style="margin:18px 0 0;font-family:var(--serif);font-style:italic;font-size:22px;color:var(--gold-dark)">“${esc(s.saying)}”</p>` : ''}</div>
    </div>
    ${values.length ? `<div class="values">${values.map((v) => `
      <div class="value reveal"><span style="color:var(--gold)">${valueIcon(v.icon)}</span><h3>${esc(v.title)}</h3><p>${esc(v.text)}</p></div>`).join('')}</div>` : ''}
  </section>

  ${chapters.length ? `<section class="wrap home-sec" aria-labelledby="story-h">
    <div class="hs">
      <div class="hs-intro reveal">
        <p class="eyebrow">His life story</p>
        <h2 class="h2" id="story-h">His Story, Chapter by Chapter</h2>
        <p class="lead">From his roots in Imodi to the family and the churches he leaves behind, in his own words and the family's.</p>
        <div class="hs-pics" aria-hidden="true">
          <img src="assets/img/archive/thumbs/younger-IMG_20261124_080144_901.webp" alt="" loading="lazy" decoding="async">
          <img src="assets/img/archive/thumbs/wawa-IMG_20261124_153731_463.webp" alt="" loading="lazy" decoding="async">
        </div>
        <div class="archive-story-actions"><a class="btn btn-dark" href="story.html">Read his story</a><a class="btn btn-outline" href="gallery.html">Photo albums</a></div>
      </div>
      <ol class="hs-list">
        ${chapters.map((c, i) => `<li class="reveal"><a href="story.html#sec-${esc(c.sort)}">
          <span class="hs-n">${String(i + 1).padStart(2, '0')}</span>
          <span class="hs-t"><b>${esc(c.title)}</b><small>${esc(firstSentence(c.body))}</small></span>
          <span class="hs-go" aria-hidden="true">→</span></a></li>`).join('')}
      </ol>
    </div>
  </section>` : ''}

  ${kids.length ? (hasVideos ? `<section class="wrap home-sec" aria-labelledby="kids-h">
    <div class="split reveal">
      <div><p class="eyebrow">In their own words</p><h2 class="h2" id="kids-h">The Children Speak</h2></div>
      <p class="lead">${esc(s.children_intro || '')}</p>
    </div>
    <a class="video-teaser lift reveal" href="children.html">
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px">
        <span class="play-ring">${icon.play(30)}</span>
        <span class="label">Play all${s.children_total ? ' · ' + esc(s.children_total) : ''}</span>
      </div>
      ${kids.find((k) => k.quote) ? `<span style="position:absolute;left:32px;right:32px;bottom:26px;font-family:var(--serif);font-style:italic;font-size:21px;color:var(--on-dark-2)">“${esc(kids.find((k) => k.quote).quote)}”</span>` : ''}
    </a>
    <div class="child-chips">
      ${kids.map((k, i) => `
      <a class="child-chip lift reveal" href="children.html?child=${i + 1}">
        <span class="n">${k.photo_url ? `<img class="cover" src="${esc(publicUrl(k.photo_url))}" alt="" loading="lazy">` : i + 1}</span>
        <span style="min-width:0"><span class="nm">${esc(k.name)}</span><span class="rl">${esc([k.relation, k.duration].filter(Boolean).join(' · '))}</span></span>
      </a>`).join('')}
    </div>
  </section>` : `<section class="wrap home-sec" aria-labelledby="kids-h">
    <div class="kids-soon reveal">
      <span class="kids-soon-ic" aria-hidden="true">${icon.play(22)}</span>
      <div><h2 id="kids-h">The Children Speak</h2>
      <p>${esc(nameList(kids.map((k) => k.name)))} are recording their memories of him. The videos will be shared here soon.</p></div>
    </div>
  </section>`) : ''}

  <section class="wrap home-sec" aria-labelledby="rem-h" id="remember">
    <div class="center reveal" style="max-width:640px;margin:0 auto">
      <p class="eyebrow">Words, candles and memories</p>
      <h2 class="h2" id="rem-h">Remember Him</h2>
      <p class="lead" style="margin-top:14px">Light a candle, read what others have written, or add your own words and photos.</p>
    </div>
    <div class="rem">
      <div class="candle-box rem-candle reveal" id="candle">
        <div class="candle" id="candleArt"><div class="halo" aria-hidden="true"></div>${icon.flameSolid()}<div class="wax" aria-hidden="true"></div></div>
        <p class="count" id="candleCount" aria-live="polite">${candles ?? '—'}</p>
        <p class="label" style="margin:4px 0 0;font-weight:500" id="candleLabel">${candles === 1 ? 'candle' : 'candles'} lit in his memory</p>
        <div id="candleAction"></div>
      </div>
      <div class="rem-words">
        <a class="composer-prompt reveal" href="tributes.html#write"><span class="post-av" aria-hidden="true">${icon.flameOutline(18)}</span><span>Share a memory of him…</span><span class="composer-go">Write</span></a>
        <div class="thread">
          ${tributes.length ? tributes.map((t) => `<article class="post ${t.featured ? 'pinned' : ''} reveal">
            ${t.featured ? `<p class="post-pin">${icon.pin()}Pinned by the family</p>` : ''}
            <header class="post-head"><span class="post-av" aria-hidden="true">${esc(initials(t.name))}</span>
              <span class="post-who"><b>${esc(t.name)}</b><small>${esc(t.relationship)}${t.location ? ' · ' + esc(t.location) : ''}</small></span>
              <time datetime="${esc(t.created_at)}">${esc(fmtDate(t.created_at))}</time></header>
            <div class="post-body ${(t.message || "").length > 420 || (t.message || "").split("\n").length > 7 ? "clamp-6" : ""}"><p>${esc(t.message)}</p></div>
            <a class="post-more" style="display:inline-flex;align-items:center;gap:6px;min-height:44px" href="/tributes?tribute=${encodeURIComponent(t.id)}">Read more ${icon.right(16)}</a>
          </article>`).join('') : '<p class="empty thread-empty">Be the first to leave a few words in his memory.</p>'}
        </div>
        <div class="rem-links">
          ${tributes.length ? `<a class="link-line uline" href="tributes.html">Read all ${tributeTotal} ${tributeTotal === 1 ? 'tribute' : 'tributes'} →</a>` : ''}
          <a class="link-line uline" href="gallery.html#upload">Share a photo of him →</a>
        </div>
      </div>
    </div>
  </section>
</div>`;

// ---------- light a candle right here ----------
function renderCandle(n) {
  if (typeof n === 'number') {
    $('#candleCount').textContent = n;
    $('#candleLabel').textContent = `${n === 1 ? 'candle' : 'candles'} lit in his memory`;
  }
  const lit = hasLitCandle();
  $('#candleArt').classList.toggle('lit', lit);
  $('#candleAction').innerHTML = lit
    ? '<p class="rem-thanks">Thank you. Your candle is lit.</p>'
    : '<button class="btn btn-gold" type="button" id="lightBtn" style="margin-top:18px;width:100%">Light a Candle</button>';
  $('#lightBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      await lightCandle(); flyFlames($('#candleArt'));
      const n2 = await candleCount(); renderCandle(n2); candleToast(n2);
    } catch (err) { console.error(err); toast('Sorry, the candle could not be lit. Please try again.'); btn.disabled = false; }
  });
}
renderCandle();

main.removeAttribute('aria-busy');
reveal();
