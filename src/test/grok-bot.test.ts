import { describe, expect, it, vi } from 'vitest';
import { enabledEngineStrategies, engineUniverse, ema920Signal, exitRule, fallbackDecision, gateSizeMult, grokCostUsd, parseDecision, parseRegime, sessionCutoffs, trackStats } from '@/lib/grok-bot';
import { callGrok } from '@/lib/server/xai.server';
import { engineMode } from '@/lib/server/grok-engine.server';

const bars = (closes: number[]) => closes.map((c, i) => ({ t: new Date(Date.parse('2026-12-23T15:00:00Z') + i * 300000).toISOString(), o: c, h: c, l: c, c }));

describe('Grok bot rules', () => {
  it('scans IWM only when its toggle is on and only strategies set to true', () => {
    expect(engineUniverse(['spy', 'IWM', 'QQQ', 'bad symbol'], false)).toEqual(['SPY', 'QQQ']);
    expect(engineUniverse(['SPY'], true)).toEqual(['SPY', 'IWM']);
    expect(enabledEngineStrategies({ orb: true, ema_9_20: true, rsi2: true, donchian: true, supertrend: false, macd_cross: 'yes' })).toEqual(['orb', 'ema_9_20']);
  });
  it('9/20 EMA cross needs at least 5 bps of separation', () => {
    const flat = Array(45).fill(100);
    expect(ema920Signal(bars([...flat, 101]))?.direction).toBe('CALL');
    expect(ema920Signal(bars([...flat, 99]))?.direction).toBe('PUT');
    expect(ema920Signal(bars([...flat, 100.2]))).toBeNull(); // crosses, but under 5 bps apart
    expect(ema920Signal(bars([...flat, 100]))).toBeNull();
  });
  it('exits at +40%, -30%, and trails 10 points once the gain reached +25%', () => {
    expect(exitRule(40, null).reason).toBe('take_profit');
    expect(exitRule(-30, 5).reason).toBe('stop_loss');
    expect(exitRule(20, 24).reason).toBeNull(); // never reached +25%
    expect(exitRule(16, 26)).toEqual({ reason: 'trailing_stop', peakPct: 26 });
    expect(exitRule(17, 26).reason).toBeNull();
    expect(exitRule(30, 26).peakPct).toBe(30);
  });
  it('a Grok error skips by default and only proceeds when the owner chose it', () => {
    expect(fallbackDecision('skip', 'timeout')).toMatchObject({ decision: 'SKIP', risk_flags: ['llm_error'] });
    expect(fallbackDecision(undefined, 'timeout').decision).toBe('SKIP');
    expect(fallbackDecision('proceed', 'timeout')).toMatchObject({ decision: 'APPROVE', size_mult: 1, risk_flags: ['llm_error'] });
  });
  it('rejects malformed answers and never lets a model enlarge a trade', () => {
    expect(parseDecision('{"decision":"BUY","confidence":1,"size_mult":1,"rationale":"x","risk_flags":[]}')).toBeNull();
    expect(parseDecision('not json')).toBeNull();
    const big = parseDecision('```json\n{"decision":"REDUCE","confidence":3,"size_mult":5,"rationale":"x","risk_flags":[]}\n```')!;
    expect(big).toMatchObject({ confidence: 1, size_mult: 1 });
    expect(gateSizeMult({ ...big, decision: 'APPROVE', size_mult: 1 }, 2)).toBe(1);
    expect(gateSizeMult({ ...big, decision: 'REDUCE', size_mult: 0.5 }, 0.5)).toBe(0.25);
    expect(gateSizeMult({ ...big, decision: 'SKIP' }, 1)).toBe(0);
    const regime = parseRegime('{"regime":"chop","bias":"neutral","volatility_regime":"low","catalysts":[],"risk_notes":"","allowed_strategies":["orb","made_up"],"size_bias":1.8}')!;
    expect(regime.allowed_strategies).toEqual(['orb']);
    expect(regime.size_bias).toBe(1);
    expect(parseRegime('{"regime":"sideways"}')).toBeNull();
  });
  it('uses the provider-reported cost and never estimates one', () => {
    expect(grokCostUsd({ cost_in_usd_ticks: 11240000 })).toBe(0.001124);
    expect(grokCostUsd({ prompt_tokens: 10 })).toBeNull();
  });
  it('cutoffs move earlier on an early close and paper is used unless live is confirmed', () => {
    expect(sessionCutoffs({ entry_cutoff_et: '15:00', flatten_time_et: '15:45' }, 960)).toEqual({ entryCutoff: 900, flattenAt: 945 });
    expect(sessionCutoffs({}, 780)).toEqual({ entryCutoff: 720, flattenAt: 765 });
    expect(engineMode({ mode: 'live', live_confirm: false })).toBe('paper');
    expect(engineMode({ mode: 'live', live_confirm: true })).toBe('live');
    expect(engineMode(null)).toBe('paper');
  });
  it('win rate counts only closed rows with a result', () => {
    const rows = [{ track: 'raw', pnl_usd: 20, closed_at: 'x' }, { track: 'raw', pnl_usd: -10, closed_at: 'x' }, { track: 'raw', pnl_usd: null, closed_at: 'x' }, { track: 'grok_filtered', pnl_usd: 5, closed_at: 'x' }];
    expect(trackStats(rows, 'raw')).toEqual({ signals: 3, closed: 2, wins: 1, winRatePct: 50, netPnlUsd: 10 });
  });
});

describe('Grok client', () => {
  it('retries once without reasoning_effort when a 400 names that field', async () => {
    vi.stubEnv('XAI_API_KEY', 'test');
    const bodies: any[] = [];
    const fetcher = vi.fn(async (_url: any, init: any) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1 ? new Response('{"error":"reasoning_effort is not supported"}', { status: 400 })
        : new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 1 } }), { status: 200 });
    });
    const reply = await callGrok({ model: 'grok-4.3', reasoningEffort: 'none', json: true, messages: [{ role: 'user', content: 'x' }], timeoutMs: 1000 }, fetcher as any);
    expect(reply.content).toBe('{"ok":true}');
    expect(bodies[0].reasoning_effort).toBe('none');
    expect(bodies[1].reasoning_effort).toBeUndefined();
    expect(bodies[1].response_format).toEqual({ type: 'json_object' });
    vi.unstubAllEnvs();
  });
  it('fails closed on other errors', async () => {
    vi.stubEnv('XAI_API_KEY', 'test');
    await expect(callGrok({ model: 'grok-4.3', messages: [{ role: 'user', content: 'x' }], timeoutMs: 1000 }, (async () => new Response('no', { status: 500 })) as any)).rejects.toThrow('500');
    vi.unstubAllEnvs();
  });
});
