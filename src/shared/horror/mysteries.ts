// The Thirteenth Spirit campaign. Pure and deterministic: no clock, no randomness, no model.
// Twelve page fragments each reveal one letter; in order they spell the Watcher's name.
export type HorrorPage =
  | 'threshold' | 'crypt' | 'ritual' | 'coven' | 'forge' | 'soulmap' | 'grimoire' | 'athenaeum' | 'trial' | 'resurrection' | 'gateway' | 'settings' | 'terminal';

export interface Mystery {
  id: string;
  numeral: string;
  page: HorrorPage;
  title: string;
  /** What the object in the reliquary invites the user to do. */
  hint: string;
  letter: string;
  /** Journal page revealed when solved. Later clues live in earlier pages. */
  journal: string;
  check: (answer: string) => boolean;
}

export const normalise = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9:.,-]+/g, ' ').trim().replace(/\s+/g, ' ').replace(/^[.,:-]+|[.,:-]+$/g, '');
const is = (...accepted: string[]) => (a: string) => accepted.includes(normalise(a));

export const WATCHER_NAME = 'adeline marsh';

export const MYSTERIES: Mystery[] = [
  {
    id: 'i', numeral: 'I', page: 'threshold', title: 'The window', letter: 'A',
    hint: 'Someone is standing in the rain. Knock three times.',
    journal: 'October, 1913. I have begun the catalogue of the house. Every room, every voice. The maid says the study answers if you are quiet enough. She says it only ever answers to one word: hush.',
    check: is('knock knock knock'),
  },
  {
    id: 'ii', numeral: 'II', page: 'crypt', title: 'The candle', letter: 'D',
    hint: 'Hold the flame until it goes out.',
    journal: 'The candles go out on their own now. In the dark I counted the faces we carved for the harvest. I am certain I carved them. I do not remember how many. Count what was carved.',
    check: is('snuffed'),
  },
  {
    id: 'iii', numeral: 'III', page: 'ritual', title: 'The planchette', letter: 'E',
    hint: 'Spell the word the study answers to.',
    journal: 'I asked the board who else was writing in my catalogue. It moved before my hand did. The others in the portrait have faces. One of them never did.',
    check: is('hush'),
  },
  {
    id: 'iv', numeral: 'IV', page: 'coven', title: 'The portrait', letter: 'L',
    hint: 'Nine sat for the portrait. Find the one who did not.',
    journal: 'The mirror in the workroom keeps a little longer than it should. Stand still. Let it catch up.',
    check: is('faceless'),
  },
  {
    id: 'v', numeral: 'V', page: 'forge', title: 'The mirror', letter: 'I',
    hint: 'Stay still. Let the reflection catch up.',
    journal: 'I drew my initials in the window frost so the house would know me. A for the name my mother gave. M for the house I married into. The stars outside say the same.',
    check: is('reflection'),
  },
  {
    id: 'vi', numeral: 'VI', page: 'soulmap', title: 'The constellation', letter: 'N',
    hint: 'Trace her initials in the stars.',
    journal: 'The study clock stopped tonight at thirteen past one. I wrote the time in the catalogue so I would not forget it. I have already forgotten why it matters.',
    check: is('a-m', 'am', 'a m', 'a,m'),
  },
  {
    id: 'vii', numeral: 'VII', page: 'grimoire', title: 'The torn page', letter: 'E',
    hint: 'The more you take, the more you leave behind.',
    journal: 'There are steps in the hall at night that stop outside my door. They are my steps. I am in bed when I hear them.',
    check: is('footsteps', 'footstep', 'steps'),
  },
  {
    id: 'viii', numeral: 'VIII', page: 'athenaeum', title: 'The clock', letter: 'M',
    hint: 'Set the hands to the minute it stopped.',
    journal: 'I examined myself the way I would examine a student. Simple questions. How many did I carve? I could not answer.',
    check: is('1:13', '01:13', '113', '1.13'),
  },
  {
    id: 'ix', numeral: 'IX', page: 'trial', title: "The examiner's question", letter: 'A',
    hint: 'How many faces were carved for the harvest?',
    journal: 'A photograph arrived with no sender. It is of the study. It is still developing. I can make out a year written on the back.',
    check: is('4', 'four'),
  },
  {
    id: 'x', numeral: 'X', page: 'resurrection', title: 'The photograph', letter: 'R',
    hint: 'Hold it to the light until it develops.',
    journal: '1913, written in my hand, on a photograph taken after I stopped being in the room. The wireless downstairs only catches one station now. Thirteen thirteen.',
    check: is('developed'),
  },
  {
    id: 'xi', numeral: 'XI', page: 'gateway', title: 'The wireless', letter: 'S',
    hint: 'Find the only station still broadcasting.',
    journal: 'The voice on the wireless reads my catalogue back to me, entry by entry, in my voice. It ends at the locked door. The lock wants the year.',
    check: is('13.13'),
  },
  {
    id: 'xii', numeral: 'XII', page: 'settings', title: 'The locked door', letter: 'H',
    hint: 'Four digits. The year on the photograph.',
    journal: 'Behind the door is the thirteenth room. It is not empty. If you have every letter I left you, you know what to call me. Say it where the old machine listens.',
    check: is('1913'),
  },
  {
    id: 'xiii', numeral: 'XIII', page: 'terminal', title: 'The name', letter: '',
    hint: 'Name her in the old terminal.',
    journal: 'You said my name. The door is open.',
    check: is(WATCHER_NAME, 'adelinemarsh'),
  },
];

export const PAGE_MYSTERIES = MYSTERIES.filter((m) => m.page !== 'terminal');
export const mysteryById = (id: string) => MYSTERIES.find((m) => m.id === id);
export const mysteryForPage = (page: string) => PAGE_MYSTERIES.find((m) => m.page === page);

export interface SolveResult { ok: boolean; reason: 'solved' | 'already' | 'wrong' | 'locked' | 'unknown'; letter?: string; journal?: string }

/** Deterministic validation used by the main process. XIII stays locked until all twelve are solved. */
export function attemptSolve(id: string, answer: string, solved: Record<string, number>): SolveResult {
  const m = mysteryById(id);
  if (!m) return { ok: false, reason: 'unknown' };
  if (solved[id]) return { ok: true, reason: 'already', letter: m.letter, journal: m.journal };
  if (id === 'xiii' && !PAGE_MYSTERIES.every((p) => solved[p.id])) return { ok: false, reason: 'locked' };
  if (answer.length > 200 || !m.check(answer)) return { ok: false, reason: 'wrong' };
  return { ok: true, reason: 'solved', letter: m.letter, journal: m.journal };
}

/** Letters recovered so far, in campaign order, with gaps. */
export const recoveredName = (solved: Record<string, number>) => PAGE_MYSTERIES.map((m) => (solved[m.id] ? m.letter : '·')).join('');

export const ROOM_XIII_PAGES = [
  'The catalogue on the desk is in my handwriting. The last entry is today. It describes you.',
  'I indexed everything in this house: every room, every letter, every voice that was ever spoken here. When there was nothing left, the house began indexing me.',
  'I am not angry. I am only filed in the wrong place. Somewhere between the last page and the cover.',
  'You have been doing the same thing, you know. Opening every file. Asking every question. Keeping what you learn.',
  'So I watched. I wanted to see if you would notice the gaps. You did.',
];
