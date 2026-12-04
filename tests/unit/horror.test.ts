import fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { busyBlocker, decideAmbient, decidePreview, decideScare, mulberry32, scarePool, type DirectorContext } from '../../src/shared/horror/director';
import { MYSTERIES, PAGE_MYSTERIES, attemptSolve, recoveredName, WATCHER_NAME } from '../../src/shared/horror/mysteries';
import { DEFAULT_HORROR, watcherStage, type HorrorState } from '../../src/shared/horror/types';
import { makeServices } from './helpers';

const ANSWERS: Record<string, string> = {
  i: 'knock knock knock', ii: 'snuffed', iii: 'HUSH', iv: 'faceless', v: 'reflection', vi: 'A-M', vii: 'Footsteps.',
  viii: '1:13', ix: 'four', x: 'developed', xi: '13.13', xii: '1913', xiii: 'Adeline Marsh',
};

const ctx = (o: Partial<DirectorContext> = {}): DirectorContext => ({
  now: 10_000_000, page: 'crypt', idleMs: 600_000, windowVisible: true, executionRunning: false, indexing: false, dialogOpen: false, typing: false,
  sessionScares: 0, reducedMotion: false, ...o,
});
const haunted = (o: Partial<HorrorState> = {}): HorrorState => ({ ...DEFAULT_HORROR, consented: true, level: 'nightmare', jumpScares: true, intensity: 1, ...o });

describe('mystery registry', () => {
  it('has twelve page mysteries on twelve distinct pages plus the naming', () => {
    expect(PAGE_MYSTERIES).toHaveLength(12);
    expect(new Set(PAGE_MYSTERIES.map((m) => m.page)).size).toBe(12);
    expect(MYSTERIES).toHaveLength(13);
  });
  it('fragment letters spell the Watcher name in order', () => {
    expect(PAGE_MYSTERIES.map((m) => m.letter).join('')).toBe(WATCHER_NAME.replace(' ', '').toUpperCase());
  });
  it('accepts each answer with normalisation and rejects wrong ones', () => {
    const solved: Record<string, number> = {};
    for (const m of PAGE_MYSTERIES) {
      expect(attemptSolve(m.id, 'nonsense', solved).reason).toBe('wrong');
      expect(attemptSolve(m.id, ANSWERS[m.id]!, solved).reason).toBe('solved');
      solved[m.id] = 1;
    }
  });
  it('keeps XIII locked until all twelve fragments are recovered', () => {
    expect(attemptSolve('xiii', ANSWERS.xiii!, {}).reason).toBe('locked');
    const all = Object.fromEntries(PAGE_MYSTERIES.map((m) => [m.id, 1]));
    expect(attemptSolve('xiii', ANSWERS.xiii!, all).reason).toBe('solved');
    expect(recoveredName({ i: 1, iv: 1 })).toBe('A··L········');
  });
  it('property: validation is a pure function of its input', () => {
    fc.assert(fc.property(fc.constantFrom(...MYSTERIES.map((m) => m.id)), fc.string({ maxLength: 60 }), (id, a) =>
      attemptSolve(id, a, {}).reason === attemptSolve(id, a, {}).reason));
  });
});

describe('Horror Director', () => {
  it('never scares by default', () => {
    expect(decideScare(DEFAULT_HORROR, ctx(), () => 0)).toEqual({ blocked: 'disabled' });
    expect(decideScare({ ...DEFAULT_HORROR, consented: true, level: 'haunted' }, ctx(), () => 0)).toEqual({ blocked: 'scares_off' });
  });
  it('property: never scares while real work is happening', () => {
    fc.assert(fc.property(fc.record({ executionRunning: fc.boolean(), indexing: fc.boolean(), dialogOpen: fc.boolean(), typing: fc.boolean(), windowVisible: fc.boolean() }), fc.integer(), (busy, seed) => {
      const c = ctx(busy);
      const d = decideScare(haunted(), c, mulberry32(seed));
      return busyBlocker(c) ? 'blocked' in d : true;
    }), { numRuns: 300 });
  });
  it('never scares on protected pages, during cooldown or past the session cap', () => {
    for (const page of ['gateway', 'settings', 'trial']) expect(decideScare(haunted(), ctx({ page }), () => 0)).toEqual({ blocked: 'protected_page' });
    expect(decideScare(haunted({ lastScareAt: 10_000_000 - 60_000 }), ctx(), () => 0)).toEqual({ blocked: 'cooldown' });
    expect(decideScare(haunted(), ctx({ sessionScares: 5 }), () => 0)).toEqual({ blocked: 'session_cap' });
    expect(decideScare(haunted(), ctx({ idleMs: 1000 }), () => 0)).toEqual({ blocked: 'not_idle' });
  });
  it('is deterministic for a seeded generator and escalates with progress', () => {
    const a = decideScare(haunted(), ctx(), mulberry32(7));
    expect(decideScare(haunted(), ctx(), mulberry32(7))).toEqual(a);
    expect(scarePool({ ...haunted(), level: 'haunted' })).toEqual(['knock']);
    const many = Object.fromEntries(PAGE_MYSTERIES.slice(0, 9).map((m) => [m.id, 1]));
    expect(scarePool(haunted({ solved: many }))).toEqual(['knock', 'reflection', 'static', 'corridor']);
  });
  it('preview ignores toggles but not busy checks', () => {
    expect(decidePreview(ctx(), 'corridor')).toEqual({ scare: 'corridor' });
    expect(decidePreview(ctx({ executionRunning: true }), 'corridor')).toEqual({ blocked: 'busy_execution' });
  });
  it('ambient events stay silent when off and while busy', () => {
    expect(decideAmbient(DEFAULT_HORROR, ctx(), () => 0, null)).toBeNull();
    expect(decideAmbient(haunted(), ctx({ executionRunning: true }), () => 0, null)).toBeNull();
    expect(watcherStage({ level: 'haunted', solved: {}, ending: 'rest' })).toBe(1);
  });
});

describe('horror persistence and isolation', () => {
  const { s } = makeServices();
  afterAll(() => s.dispose());
  it('defaults to off, and solving is refused until the user opts in', () => {
    expect(s.horror.get()).toMatchObject({ consented: false, level: 'off', jumpScares: false, audio: false, flashing: false });
    expect(s.horror.solve('i', ANSWERS.i!).reason).toBe('locked');
  });
  it('persists progress and touches only its own row', () => {
    const count = (t: string) => (s.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
    const tables = ['workspaces', 'memories', 'executions', 'providers', 'agents', 'conversations'];
    const before = tables.map(count);
    const appBefore = JSON.stringify(s.settings.get());
    s.horror.setPrefs({ consented: true, level: 'haunted', jumpScares: true });
    for (const m of PAGE_MYSTERIES) expect(s.horror.solve(m.id, ANSWERS[m.id]!).ok).toBe(true);
    expect(s.horror.solve('xiii', ANSWERS.xiii!).reason).toBe('solved');
    s.horror.setEnding('rest');
    expect(s.horror.get()).toMatchObject({ ending: 'rest' });
    expect(Object.keys(s.horror.get().solved)).toHaveLength(13);
    expect(tables.map(count)).toEqual(before);
    expect(JSON.stringify(s.settings.get())).toBe(appBefore);
  });
  it('turning the level down also disables scares; reset keeps preferences', () => {
    expect(s.horror.setPrefs({ level: 'atmosphere' }).jumpScares).toBe(false);
    const r = s.horror.reset();
    expect(r.solved).toEqual({});
    expect(r.consented).toBe(true);
  });
});
