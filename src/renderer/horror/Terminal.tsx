import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { MYSTERIES, PAGE_MYSTERIES, recoveredName } from '@shared/horror/mysteries';
import { watcherStage } from '@shared/horror/types';
import { useApp } from '../stores/app';
import { whisper } from './audio';
import { useHorror } from './store';

interface Line { who: 'in' | 'out' | 'her'; text: string }

const LOOK = [
  'The study is quiet. Rain on the glass.',
  'The study. The candle leans toward the door, as if something just walked past it.',
  'The study. The mirror is a little darker than the room it reflects.',
  'The study. Someone has been sitting in your chair. It is still warm.',
  'The study. She is in the corner you are not looking at.',
];

/**
 * The old terminal. Fictional: every command reads or writes campaign state only. Nothing here can reach
 * workspace files, providers, agents or memory.
 */
export function Terminal() {
  const open = useHorror((s) => s.terminalOpen);
  const setOpen = useHorror((s) => s.setTerminal);
  const state = useHorror((s) => s.state);
  const solve = useHorror((s) => s.solve);
  const openJournal = useHorror((s) => s.openJournal);
  const go = useApp((s) => s.go);
  const [lines, setLines] = useState<Line[]>([{ who: 'out', text: 'SÉANCE archive terminal. Type help.' }]);
  const [v, setV] = useState('');
  const [hist, setHist] = useState<string[]>([]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView(); }, [lines]);

  const print = (...out: Array<string | Line>) => setLines((l) => [...l, ...out.map((o) => (typeof o === 'string' ? { who: 'out' as const, text: o } : o))].slice(-200));

  const run = async (raw: string) => {
    const cmd = raw.trim();
    setLines((l) => [...l, { who: 'in', text: cmd }]);
    setHist((h) => [cmd, ...h].slice(0, 30));
    const [head, ...rest] = cmd.replace(/^\//, '').split(/\s+/);
    const arg = rest.join(' ');
    if (!state) return;
    switch ((head ?? '').toLowerCase()) {
      case 'help': print('look · listen · fragments · read <numeral> · midnight · name <name> · open xiii · whoami · clear · exit'); break;
      case 'look': print(LOOK[watcherStage(state)]!); break;
      case 'listen': whisper(3); print({ who: 'her', text: state.ending === 'rest' ? '…thank you…' : '…the catalogue is not finished…' }); break;
      case 'fragments': {
        const got = PAGE_MYSTERIES.filter((m) => state.solved[m.id]);
        print(`${got.length} of 12 recovered: ${recoveredName(state.solved)}`, ...got.map((m) => `  ${m.numeral.padEnd(5)} ${m.title}`));
        break;
      }
      case 'read': {
        const m = MYSTERIES.find((x) => x.numeral.toLowerCase() === arg.toLowerCase());
        if (m && state.solved[m.id]) { openJournal(m.id); print(`Opening page ${m.numeral}.`); } else print('That page is still missing.');
        break;
      }
      case 'midnight': print(state.solved.vi ? 'The clock stopped at thirteen past one. It has not moved since.' : 'It is not that late yet.'); break;
      case 'whoami': print('Someone who keeps opening rooms that are not theirs.'); break;
      case 'name': {
        if (!arg) { print('Name whom?'); break; }
        const r = await solve('xiii', arg);
        if (r.reason === 'locked') print('You do not know enough of her yet.', `  ${recoveredName(state.solved)}`);
        else if (r.ok) { whisper(4); print({ who: 'her', text: 'Yes.' }, 'Somewhere in the study, a door unlocks.', 'Type: open xiii'); }
        else print({ who: 'her', text: 'That is not my name.' });
        break;
      }
      case 'open': {
        if (/^(xiii|13|door)$/i.test(arg) && state.solved.xiii) { print('The door opens inward.'); setTimeout(() => { setOpen(false); go('room13'); }, 900); }
        else print('It will not open.');
        break;
      }
      case 'clear': setLines([]); break;
      case 'exit': case 'quit': setOpen(false); break;
      case '': break;
      default: print(`${head}: no such command. The archive does not know that word.`);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-x-0 bottom-0 z-[120] h-[42vh] border-t border-[#1f1d1a] bg-[#060605]/97 font-mono text-[12.5px] text-[#bdb29b] shadow-[0_-20px_60px_rgba(0,0,0,0.8)]"
          role="dialog" aria-label="Archive terminal" data-horror initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.22 }}>
          <div className="flex h-8 items-center justify-between border-b border-[#1a1816] px-4 text-[10.5px] text-[#5a554b]">
            <span>archive — fictional, offline</span>
            <button onClick={() => setOpen(false)} aria-label="Close terminal" className="hover:text-[#bdb29b]">esc</button>
          </div>
          <div className="h-[calc(42vh-72px)] overflow-auto px-4 py-2">
            {lines.map((l, i) => <div key={i} className={l.who === 'in' ? 'text-[#6f685c]' : l.who === 'her' ? 'italic text-[#d9c9a6]' : ''}>{l.who === 'in' ? `> ${l.text}` : l.text}</div>)}
            <div ref={end} />
          </div>
          <form className="flex h-10 items-center gap-2 border-t border-[#1a1816] px-4" onSubmit={(e) => { e.preventDefault(); void run(v); setV(''); }}>
            <span className="text-[#6f685c]">&gt;</span>
            <input autoFocus value={v} onChange={(e) => setV(e.target.value)} aria-label="Terminal command" spellCheck={false} maxLength={120}
              onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'ArrowUp' && hist[0]) setV(hist[0]); }}
              className="flex-1 bg-transparent text-[#d8ccb2] focus:outline-none" />
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
