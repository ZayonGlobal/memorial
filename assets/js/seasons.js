// "Seasons of His Life" has been merged into His Story. Old links (and #season-<id> anchors)
// open the matching story section instead.
import { sb, SEASON_TO_SECTION } from './lib.js';

let target = 'story.html';
const m = location.hash.match(/^#season-(.+)$/);
if (m) {
  try {
    const { data } = await sb.from('memorial_seasons').select('sort').eq('id', m[1]).maybeSingle();
    const sec = data && SEASON_TO_SECTION[data.sort];
    if (sec) target += '#sec-' + sec;
  } catch (e) { /* fall back to the top of the story */ }
}
location.replace(target);
