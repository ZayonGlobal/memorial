const ORIGIN = 'https://odusinaisrael.com.ng';
const IMAGE = 'https://eogwcsfmtiyvndnfypkk.supabase.co/storage/v1/object/public/memorial/submissions/og-card-odusina.jpg';
const KEY = "sb_publishable_7QWJ3dO2RlAid9nbQnMd-A_kqqnGfAg";
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports = async (req, res) => {
  const id = typeof req.query.id === 'string' ? req.query.id : '';
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) return res.redirect(302, '/tributes');
  const dest = '/tributes?tribute=' + encodeURIComponent(id);
  let title = 'Tributes to Israel Oludare Odusina';
  let description = 'Read tributes and memories shared by family and friends.';
  try {
    const url = new URL('/rest/v1/memorial_tributes', 'https://eogwcsfmtiyvndnfypkk.supabase.co');
    url.search = new URLSearchParams({select:'name,message',id:'eq.'+id,status:'eq.approved',limit:'1'});
    const response = await fetch(url, {headers:{apikey:KEY, Authorization:'Bearer '+KEY},signal:AbortSignal.timeout(5000)});
    if (response.ok) {
      const [t] = await response.json();
      if (t) {
        title = 'Tribute by ' + t.name;
        const msg = String(t.message || '').trim().replace(/\s+/g,' ');
        const chars = Array.from(msg);
        if (chars.length > 220) {
          const cut = chars.slice(0,220).join('');
          const end = cut.lastIndexOf(' ');
          description = (end > 150 ? cut.slice(0,end) : cut).trimEnd() + '…';
        } else if (msg) description = msg;
      }
    }
  } catch {}
  const share = ORIGIN + '/tribute/' + encodeURIComponent(id);
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.status(200).send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><meta property="og:type" content="website"><meta property="og:site_name" content="Odusina Israel Memorial"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(share)+'"><meta property="og:image" content="'+IMAGE+'"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(description)+'"><meta name="twitter:image" content="'+IMAGE+'"><meta name="robots" content="noindex"><script>location.replace('+JSON.stringify(dest)+')</script></head><body><a href="'+esc(dest)+'">Read the full tribute</a></body></html>');
};
