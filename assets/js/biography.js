// Full biography: one long, comfortable reading page. The family pastes the whole text in
// admin (Life story & timeline -> Full biography). A line starting with "## " becomes a
// chapter heading; a blank line starts a new paragraph.
import { layout, esc, ornament, safeUrl, reveal } from './lib.js';

const main = document.getElementById('main');
const s = await layout('story');
document.title = `Full Biography — ${s.name || 'In Loving Memory'}`;

const raw = (s.bio_full || '').replace(/\r\n/g, '\n').trim();
const slug = (t, i) => `ch-${i + 1}-${t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`;

// turn the plain text into chapters
const chapters = [];
let cur = { title: '', paras: [] };
for (const block of raw.split(/\n\s*\n/)) {
  const lines = block.split('\n');
  let rest = [];
  for (const line of lines) {
    const h = line.match(/^\s*#{1,3}\s+(.+)$/);
    if (h) {
      if (rest.length) { cur.paras.push(rest.join('\n')); rest = []; }
      if (cur.title || cur.paras.length) chapters.push(cur);
      cur = { title: h[1].trim(), paras: [] };
    } else rest.push(line);
  }
  if (rest.join('').trim()) cur.paras.push(rest.join('\n').trim());
}
if (cur.title || cur.paras.length) chapters.push(cur);
const headed = chapters.filter((c) => c.title);
const words = raw ? raw.split(/\s+/).length : 0;
const minutes = Math.max(1, Math.round(words / 200));
const pdf = safeUrl(s.bio_pdf_url);

main.innerHTML = `
<section class="page-hero center bio-hero">
  <div class="wrap" style="max-width:860px">
    <p class="eyebrow rise">His full biography</p>
    <h1 class="h1 rise d1" style="font-size:clamp(38px,5.4vw,68px)">${esc(s.bio_title || `The Life of ${s.name || 'Our Father'}`)}</h1>
    <p class="years rise d2">${esc(s.birth_year || '')} — ${esc(s.death_year || '')}</p>
    <div class="rise d3">${ornament()}</div>
    ${s.bio_intro ? `<p class="lead rise d4" style="margin-top:24px">${esc(s.bio_intro)}</p>` : ''}
    ${raw ? `<p class="bio-meta rise d4">${minutes} min read${pdf ? ` · <a href="${esc(pdf)}" target="_blank" rel="noopener">Download as PDF</a>` : ''} · <button type="button" class="bio-print" id="bioPrint">Print</button></p>` : ''}
  </div>
</section>

<div class="on-light">
  <div class="wrap bio-layout ${headed.length > 1 ? 'has-toc' : ''}">
    ${headed.length > 1 ? `<nav class="bio-toc" aria-label="Chapters"><p class="bio-toc-k">Chapters</p><ol>${chapters.map((c, i) => c.title ? `<li><a href="#${slug(c.title, i)}">${esc(c.title)}</a></li>` : '').join('')}</ol></nav>` : ''}
    <article class="bio-text">
      ${raw ? chapters.map((c, i) => `
        <section class="bio-ch" ${c.title ? `id="${slug(c.title, i)}" aria-labelledby="${slug(c.title, i)}-h"` : ''}>
          ${c.title ? `<h2 id="${slug(c.title, i)}-h">${esc(c.title)}</h2>` : ''}
          ${c.paras.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
        </section>`).join('') : `<p class="empty bio-empty">His full biography is being prepared by the family and will be shared here soon.<br><a href="story.html">Read his life story in the meantime →</a></p>`}
      ${raw ? `<div class="bio-end">${ornament()}<p>${esc(s.bio_closing || 'Forever loved, forever remembered.')}</p>
        <div class="archive-story-actions" style="justify-content:center"><a class="btn btn-dark" href="tributes.html#write">Leave a tribute</a><a class="btn btn-outline" href="story.html">Back to his story</a></div></div>` : ''}
    </article>
  </div>
</div>`;

main.removeAttribute('aria-busy');
document.getElementById('bioPrint')?.addEventListener('click', () => print());
// highlight the chapter being read in the side list
const links = [...document.querySelectorAll('.bio-toc a')];
if (links.length && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
  }, { rootMargin: '-30% 0px -60% 0px' });
  document.querySelectorAll('.bio-ch[id]').forEach((el) => io.observe(el));
}
reveal();
