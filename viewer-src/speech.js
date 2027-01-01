// Reads Claude's replies aloud, one sentence at a time, and moves the mouth with them.
const TR_WORDS = new Set('ve bir bu şu ne için ile gibi çok daha en ama veya yani şimdi sonra önce var yok değil evet hayır ben sen nasıl neden hangi kadar olarak olan oldu da de mi tamam bi suan iste artık'.split(' '));
const EN_WORDS = new Set('the a an and or but of to in on at for with is are was it this that you your we i not no yes can will what how when if then so now done'.split(' '));

export function cleanText(raw, skipCode = true) {
  return String(raw)
    .replace(skipCode ? /```[\s\S]*?(```|$)/g : /```\w*/g, '\n')
    .replace(/^\s*\|.*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*(?:[-*+]|\d+\.|#+|>)\s+/gm, '')
    .replace(/[*`~#>|]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function languageOf(text) {
  if (/[ğşıİĞŞ]/.test(text)) return 'tr';
  let tr = /[çöüÇÖÜ]/.test(text) ? 1 : 0;
  let en = 0;
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    if (TR_WORDS.has(word)) tr++;
    else if (EN_WORDS.has(word)) en++;
  }
  return tr > en ? 'tr' : 'en';
}

export function sentences(text) {
  return text.split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s));
}

// A written laugh, but not one that is quoted: "lol" is a word there.
const LAUGH = /(?<![\p{L}\p{N}"'“‘/-])(?:lo+l|lmf?ao+|rofl|a?(?:ha){2,}h?)(?![\p{L}\p{N}"'”’/-])|[😂🤣]+/giu;

export const laughsIn = text => text.search(LAUGH) >= 0;

/** What she says one after the other. A laugh is a part of its own, spelled so that a voice laughs it. */
export function spokenParts(text) {
  const parts = [];
  let from = 0;
  const words = piece => parts.push(...sentences(piece.replace(/^[\s,;:.!?…)]+/, '').replace(/[\s,;:(]+$/, '')).map(say => ({ say })));
  for (const hit of text.matchAll(LAUGH)) {
    words(text.slice(from, hit.index));
    parts.push({ say: /^(?:lm|rofl|🤣|(?:a?ha){4})/iu.test(hit[0]) ? 'Hahahahaha!' : 'Hahaha!', laugh: true });
    from = hit.index + hit[0].length;
  }
  words(text.slice(from));
  return parts;
}

/** Each laugh together with the words around it: azelma says those in one take, so that no cut is heard. */
export function withLaughs(parts) {
  const lines = [];
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].laugh) { lines.push(parts[i]); continue; }
    const around = [lines.at(-1)?.say && !lines.at(-1).laugh ? lines.pop() : null, parts[i], parts[i + 1] && !parts[i + 1].laugh ? parts[++i] : null];
    lines.push({ around });
  }
  return lines;
}

export function createSpeaker({ engine, api, settings, onDone }) {
  let run = 0; // a newer reply or stop() makes older runs give up
  let audio = null;
  let context = null;
  let analyser = null;
  let loudness = null; // after the analyser, so a low volume does not close the mouth
  let stopCurrent = null;

  const languageFor = text => (settings().language === 'auto' ? languageOf(text) : settings().language);

  // Mouth shapes from the loudness of three voice bands: rounded, open and front vowels.
  function mouthFrom(bins) {
    const { lip_gate: gate, lip_max_stack: most } = settings();
    const perHz = bins.length / (context.sampleRate / 2);
    const band = (from, to) => {
      const part = bins.subarray(Math.round(from * perHz), Math.max(Math.round(from * perHz) + 1, Math.round(to * perHz)));
      return part.reduce((sum, v) => sum + v, 0) / (part.length * 255);
    };
    const shape = (v, gain) => Math.min(1, Math.max(0, (v - gate) * gain)) ** 1.4;
    const low = band(140, 420);
    const mid = band(420, 1200);
    const high = band(1300, 3200);
    const aa = shape(mid * 0.72 + low * 0.28, 1.45);
    const ih = shape(high, 1.15) * 0.3;
    const ou = shape(Math.max(0, low - high * 0.4), 1.2) * 0.42;
    const fit = Math.min(1, most / (aa + ih + ou || 1));
    return { aa: aa * fit, ih: ih * fit, ou: ou * fit, active: true };
  }

  function sayInstalled(text, lang) {
    const voices = speechSynthesis.getVoices();
    const chosen = settings().voice;
    const voice = voices.find(v => v.name === chosen) ?? voices.find(v => v.lang.toLowerCase().startsWith(lang));
    if (!voice) {
      api().note(`No installed ${lang === 'tr' ? 'Turkish' : 'English'} voice. Add one in Windows Settings, or use the online voices.`);
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.volume = settings().volume / 100;
      u.rate = settings().rate / 100;
      u.pitch = Math.min(2, 2 ** (settings().pitch / 12));
      u.onboundary = () => engine.pulseSpeak();
      u.onend = u.onerror = resolve;
      stopCurrent = () => { speechSynthesis.cancel(); resolve(); };
      engine.setMouthFallback(true);
      speechSynthesis.speak(u);
    });
  }

  function sayAudio(sound, laughsAt = Infinity) {
    context ??= new AudioContext();
    // WAV is azelma, who cannot speak slower: main.py raises her pitch by speeding her up, and playing
    // her that much slower gives the time back, because the browser keeps the pitch.
    const wav = sound.startsWith('UklG');
    const sped = wav ? 2 ** (settings().pitch / 12) : 1;
    audio = new Audio(`data:audio/${wav ? 'wav' : 'mpeg'};base64,${sound}`);
    audio.playbackRate = settings().rate / 100 / sped;
    if (!analyser) {
      analyser = context.createAnalyser();
      analyser.fftSize = 512;
      loudness = context.createGain();
      analyser.connect(loudness).connect(context.destination);
    }
    loudness.gain.value = settings().volume / 100;
    const source = context.createMediaElementSource(audio);
    source.connect(analyser);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    return new Promise(resolve => {
      const finish = () => {
        clearInterval(timer);
        engine.setLipSync(null);
        source.disconnect();
        resolve();
      };
      const timer = setInterval(() => {
        analyser.smoothingTimeConstant = settings().lip_smoothing;
        analyser.getByteFrequencyData(bins);
        loudness.gain.value = settings().volume / 100;
        audio.playbackRate = settings().rate / 100 / sped;
        engine.setLipSync(mouthFrom(bins));
        if (audio.currentTime >= laughsAt) { laughsAt = Infinity; engine.cueGesture('laugh'); }
      }, 16);
      audio.onended = audio.onerror = finish;
      stopCurrent = () => { audio.pause(); finish(); };
      audio.play().catch(finish);
    });
  }

  /** Some voices never report their end, and the replies of other chats wait for it: gives up well after it was due. */
  async function within(text, spoken) {
    const mine = run;
    const timer = setTimeout(() => { if (mine === run) stopCurrent?.(); }, 10_000 + text.length * 150 / (settings().rate / 100));
    await spoken;
    clearTimeout(timer);
  }

  function stop() {
    run++;
    stopCurrent?.();
    stopCurrent = null;
  }

  async function say(raw) {
    stop();
    const mine = run;
    api().note('');
    const text = cleanText(raw, settings().strip_code);
    const lines = settings().azelma ? withLaughs(spokenParts(text)) : spokenParts(text);
    // A laugh alone has no language: it takes the reply's, so that the voice stays the same.
    const languageOfPart = part => languageFor(part.laugh || part.around ? text : part.say);
    const made = settings().azelma || settings().local || settings().online; // audio from Python instead of an installed voice
    const fetchPart = part => {
      if (!made || !part) return Promise.resolve('');
      if (!part.around) return api().tts(part.say, languageOfPart(part));
      const [before, laugh, after] = part.around;
      return api().laugh(before?.say ?? '', laugh.say.length > 8, after?.say ?? '', languageOfPart(part));
    };
    const play = (part, sound) => {
      if (part.laugh) engine.cueGesture('laugh');
      return within(part.say, sound ? sayAudio(sound) : sayInstalled(part.say, languageOfPart(part)));
    };
    let next = fetchPart(lines[0]);
    for (let i = 0; i < lines.length && mine === run; i++) {
      const sound = await next;
      if (mine !== run) return;
      next = fetchPart(lines[i + 1]);
      if (!lines[i].around) { await play(lines[i], sound); continue; }
      const parts = lines[i].around.filter(Boolean);
      if (sound) { await within(parts.map(part => part.say).join(' '), sayAudio(sound.sound, sound.at)); continue; }
      for (const part of parts) { // azelma could not: one after the other, in the voice that stands in
        const spoken = await fetchPart(part);
        if (mine !== run) return;
        await play(part, spoken);
        if (mine !== run) return;
      }
    }
    if (mine === run) { stopCurrent = null; onDone(); }
  }

  return { say, stop };
}
