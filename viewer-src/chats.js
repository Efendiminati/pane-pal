// Several chats run at once, each telling the window about itself. Whom she acts out, and whose reply she reads next.
const SILENT_MS = 60_000; // a busy chat repeats itself well within this, so one that does not is gone

const newest = (chats, key) => chats.map(c => c[key]).reduce((a, b) => ((b?.ts ?? 0) > (a?.ts ?? 0) ? b : a), null);

/**
 * What she does with these chats open. Of the busy ones she follows the one whose turn began last, and stays
 * with it until it is done, so two chats at work do not pull her back and forth.
 */
export function follow(chats, now) {
  const busy = chats.filter(c => c.state && c.state !== 'idle' && now - c.ts < SILENT_MS);
  const lead = busy.reduce((a, b) => (a && (a.hush ?? 0) >= (b.hush ?? 0) ? a : b), null);
  return { state: lead?.state ?? 'idle', ts: lead?.ts ?? 0, gesture: newest(chats, 'gesture'), reaction: newest(chats, 'reaction') };
}

/**
 * The replies to read, one after the other. A new turn takes back only its own chat's reply.
 * `read` starts one and `done` has to follow; `stop` breaks off the one being read. Replies up to `since` stay unread.
 */
export function createReplies({ read, stop, since }) {
  const taken = new Map(); // chat → its newest reply that came in
  const hushed = new Map(); // chat → the start of its newest turn
  let waiting = [];
  let current = null;

  function next() {
    current = waiting.shift() ?? null;
    if (current) read(current);
  }

  return {
    update(chats) {
      for (const { id, hush, say } of chats) {
        if (hush > (hushed.get(id) ?? since)) {
          hushed.set(id, hush);
          waiting = waiting.filter(r => r.id !== id);
          if (current?.id === id) { current = null; stop(); }
        }
        if (say?.ts > (taken.get(id) ?? since)) {
          taken.set(id, say.ts);
          waiting.push({ ...say, id });
        }
      }
      waiting.sort((a, b) => a.ts - b.ts);
      if (!current) next();
    },
    done: next,
    /** Quiet: the one being read and all that wait. */
    clear() {
      waiting = [];
      current = null;
      stop();
    },
    /** Something else is read now; the replies wait until `done`. */
    hold() { current = {}; },
  };
}
