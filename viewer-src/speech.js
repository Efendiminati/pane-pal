// Reads Claude's replies aloud, one sentence at a time, and moves the mouth with them.
const TR_WORDS = new Set('ve bir bu şu ne için ile gibi çok daha en ama veya yani şimdi sonra önce var yok değil evet hayır ben sen nasıl neden hangi kadar olarak olan oldu da de mi tamam bi suan iste artık'.split(' '));
const EN_WORDS = new Set('the a an and or but of to in on at for with is are was it this that you your we i not no yes can will what how when if then so now done'.split(' '));

export function cleanText(raw) {
  return String(raw)
    .replace(/```[\s\S]*?(```|$)/g, '\n')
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

export function createSpeaker({ engine, api, settings, onDone }) {
  let run = 0; // a newer reply or stop() makes older runs give up
  let audio = null;
  let context = null;
  let stopCurrent = null;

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
      u.onboundary = () => engine.pulseSpeak();
      u.onend = u.onerror = resolve;
      stopCurrent = () => { speechSynthesis.cancel(); resolve(); };
      engine.setMouthFallback(true);
      speechSynthesis.speak(u);
    });
  }

  function sayOnline(mp3) {
    context ??= new AudioContext();
    audio = new Audio(`data:audio/mpeg;base64,${mp3}`);
    audio.volume = settings().volume / 100;
    audio.playbackRate = settings().rate / 100;
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
    const wave = new Float32Array(analyser.fftSize);
    return new Promise(resolve => {
      const finish = () => {
        clearInterval(timer);
        engine.setLipSync(null);
        analyser.disconnect();
        resolve();
      };
      const timer = setInterval(() => {
        analyser.getFloatTimeDomainData(wave);
        const level = Math.min(1, 6 * Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length));
        engine.setLipSync({ aa: level * 0.6, ih: level * 0.15, ou: level * 0.2, active: true });
      }, 33);
      audio.onended = audio.onerror = finish;
      stopCurrent = () => { audio.pause(); finish(); };
      audio.play().catch(finish);
    });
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
    const parts = sentences(cleanText(raw));
    const online = settings().online;
    const fetchPart = i => (online && i < parts.length ? api().tts(parts[i], languageOf(parts[i])) : Promise.resolve(''));
    let next = fetchPart(0);
    for (let i = 0; i < parts.length && mine === run; i++) {
      const mp3 = await next;
      if (mine !== run) return;
      next = fetchPart(i + 1);
      await (mp3 ? sayOnline(mp3) : sayInstalled(parts[i], languageOf(parts[i])));
    }
    if (mine === run) { stopCurrent = null; onDone(); }
  }

  return { say, stop };
}
