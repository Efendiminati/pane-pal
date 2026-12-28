// Her face and a short spoken version for a reply, worked out from its words alone (Turkish and English).
import { cleanText, sentences } from './speech.js';

// Word starts, so Turkish endings still match. A match right after a negation does not count.
const CUES = {
  happy: /(?:^|[^\p{L}])(?:harika|mükemmel|süper|tebrik|başar(?:ılı|dı|dık|ıyla)|hepsi geçti|testler geçti|sorunsuz|bayıldım|awesome|great news|congrat|perfect|excellent|success|all (?:\S+ )?(?:tests )?pass|works now|cleanly|yay|🎉|✅)/giu,
  sad: /(?:^|[^\p{L}])(?:maalesef|ne yazık ki|üzgünüm|özür|başarısız|patladı|bozuldu|çöktü|olmadı|yapamad|hata verdi|unfortunately|sorry|apolog|failed|could(?:n't| not)|broke|crashed|my mistake)/giu,
  surprised: /(?:^|[^\p{L}])(?:ilginç|şaşırt|beklenmedik|beklemiyordum|meğer|tuhaf|garip|surpris|unexpected|turns out|strange|weird|interesting|wow|whoa)/giu,
  angry: /(?:^|[^\p{L}])(?:dikkat|sakın|tehlikeli|geri alınamaz|uyarı|warning|danger|do not|never run|irreversible|cannot be undone)/giu,
  relaxed: /(?:^|[^\p{L}])(?:merak etme|sorun değil|rahat ol|rica ederim|kolay gelsin|no worries|don't worry|no problem|you're welcome|take your time)/giu,
};
const NEGATED = /(?:^|\s)(?:no|not|nothing|never|without|zero|0|n't|hiç|hiçbir)\s+(?:\p{L}+\s+)?$/iu;
const NEGATED_AFTER = /^\p{L}*\s+(?:değil|yok|olmadı)(?!\p{L})/iu;

const APOLOGY = /(?:^|[^\p{L}])(?<!need to |need to be )(?:özür(?! dileme[nk])|üzgünüm|kusura bakma|benim hatam|sorry|apolog|my mistake|my bad)/giu;

/** Where the words of a cue stand in the text, without the negated ones. */
function hits(text, cue) {
  return [...text.matchAll(cue)].filter(hit => {
    const at = hit.index + hit[0].length;
    return !NEGATED.test(text.slice(Math.max(0, hit.index - 24), hit.index + 1)) && !NEGATED_AFTER.test(text.slice(at, at + 30));
  }).map(hit => hit.index);
}

const plain = raw => cleanText(raw).replace(/’/g, "'");

export function moodOf(raw) {
  const text = plain(raw);
  const scores = {};
  for (const [emotion, cue] of Object.entries(CUES)) {
    // The outcome comes first in a reply, so early words count for more.
    for (const at of hits(text, cue)) scores[emotion] = (scores[emotion] ?? 0) + (at < 200 ? 2 : 1);
  }
  const [best, next] = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  // One late word in a long reply, or a tie, is not a mood.
  if (!best || best[1] < 2 || best[1] === next?.[1]) return { emotion: 'neutral', intensity: 0.5 };
  return { emotion: best[0], intensity: Math.min(1, 0.55 + best[1] * 0.1) };
}

/** The gesture that goes with a reply: a bow when it opens with an apology, a cheer for good news. */
export function gestureOf(raw, emotion) {
  if (hits(plain(raw), APOLOGY).some(at => at < 200)) return 'bow';
  return emotion === 'happy' ? 'cheer' : null;
}

export function firstTwo(raw) {
  return sentences(cleanText(raw)).slice(0, 2).join('\n');
}

// Stands in when nobody retold the reply: all of a short one, else its first two sentences
// and the question it ends on if there is one.
export function shortVersion(raw) {
  const all = sentences(cleanText(raw));
  if (all.join(' ').length <= 240) return all.join('\n');
  const last = all.at(-1);
  return [...all.slice(0, 2), ...(all.length > 2 && last.endsWith('?') ? [last] : [])].join('\n');
}
