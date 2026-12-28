import { describe, expect, it } from 'vitest';
import { START_HERE_STEPS, cleanStartHereDone, showStartHereCard, startHereProgress } from '@/lib/start-here';

const none = { notifications: false, alpaca: false };

describe('Start Here checklist', () => {
  it('has the five steps in the agreed order', () => {
    expect(START_HERE_STEPS.map((s) => s.id)).toEqual(['notifications', 'focus', 'alpaca', 'workspace', 'practice']);
  });
  it('counts checked steps and points at the next open one', () => {
    const p = startHereProgress(['notifications', 'workspace'], none);
    expect(p.completed).toBe(2);
    expect(p.total).toBe(5);
    expect(p.next).toBe('focus');
    expect(p.finished).toBe(false);
  });
  it('completes notifications and Alpaca paper from the account without a checkmark', () => {
    const p = startHereProgress([], { notifications: true, alpaca: true });
    expect(p.steps.filter((s) => s.complete).map((s) => s.id)).toEqual(['notifications', 'alpaca']);
    expect(p.steps.find((s) => s.id === 'alpaca')?.auto).toBe(true);
  });
  it('ignores unknown or repeated step names', () => {
    expect(cleanStartHereDone(['focus', 'focus', 'buy-now', 7])).toEqual(['focus']);
    expect(startHereProgress(['focus', 'focus', 'nope'], none).completed).toBe(1);
  });
  it('hides the Home card once dismissed or finished', () => {
    const all = START_HERE_STEPS.map((s) => s.id);
    expect(showStartHereCard(false, false)).toBe(true);
    expect(showStartHereCard(true, false)).toBe(false);
    expect(showStartHereCard(false, startHereProgress(all, none).finished)).toBe(false);
  });
});
