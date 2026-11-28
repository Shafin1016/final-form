// The nightly job's model calls: busy servers are retried, messy replies are still read, and a model that keeps
// failing hands over to the backup model.
import { test, expect, describe, beforeEach } from 'bun:test';
import { askModel, parseReply, resetModelHealth } from '../tools/lib.mjs';

const cfg = { provider: 'gemini', model: 'main', fallback: 'backup', base: 'https://x', key: 'SECRET', gapMs: 0 };
const reply = (text: string, finishReason = 'STOP') => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }] }), { status: 200 });
const status = (n: number) => new Response('busy', { status: n });
// scripted server: each model gets its own queue of responses; records which model was asked
function server(script: Record<string, (() => Response)[]>) {
  const calls: string[] = [];
  const fetchFn = async (url: string) => { const m = decodeURIComponent(url.match(/models\/([^:]+):/)![1]); calls.push(m); const q = script[m]; if (!q || !q.length) throw new Error('unexpected call to ' + m); return q.shift()!(); };
  return { calls, fetchFn };
}
const opts = (fetchFn: any) => ({ fetchFn, sleep: async () => {} });

beforeEach(() => resetModelHealth());

describe('reading replies', () => {
  test('plain, fenced, chatty, trailing commas, think blocks', () => {
    expect(parseReply('{"a":1}')).toEqual({ a: 1 });
    expect(parseReply('Sure!\n```json\n{"a": [1, 2,],}\n```\nHope that helps')).toEqual({ a: [1, 2] });
    expect(parseReply('<think>maybe {"no":1}</think>[{"name":"X"}]')).toEqual([{ name: 'X' }]);
    expect(parseReply('Here: {"ok": true} and that is all.')).toEqual({ ok: true });
  });
  test('nothing usable -> undefined', () => {
    expect(parseReply('')).toBeUndefined();
    expect(parseReply('I cannot help with that.')).toBeUndefined();
    expect(parseReply('{"cut": "off mid')).toBeUndefined();
    expect(parseReply('<think>still thinking {"a":1}')).toBeUndefined();
  });
});

describe('retries and the backup model', () => {
  test('a busy server (503) is waited out on the same model', async () => {
    const s = server({ main: [() => status(503), () => status(503), () => reply('{"v":1}')] });
    expect(await askModel(cfg, 'i', 'd', opts(s.fetchFn))).toEqual({ v: 1 });
    expect(s.calls).toEqual(['main', 'main', 'main']);
  });
  test('an unreadable reply is asked again instead of failing at once', async () => {
    const s = server({ main: [() => reply(''), () => reply('{"v":2}')] });
    expect(await askModel(cfg, 'i', 'd', opts(s.fetchFn))).toEqual({ v: 2 });
  });
  test('when the main model gives up, the backup model answers', async () => {
    const s = server({ main: [() => reply('nope'), () => reply('nope'), () => reply('nope')], backup: [() => reply('{"v":3}')] });
    expect(await askModel(cfg, 'i', 'd', opts(s.fetchFn))).toEqual({ v: 3 });
    expect(s.calls).toEqual(['main', 'main', 'main', 'backup']);
  });
  test('both failing: one error naming both models, cut-off reason included, key never shown', async () => {
    const s = server({ main: Array(5).fill(() => status(503)), backup: Array(3).fill(() => reply('{"half": "SECRET', 'MAX_TOKENS')) });
    const e = await askModel(cfg, 'i', 'd', opts(s.fetchFn)).catch(x => x);
    expect(e.message).toContain('main: model http 503');
    expect(e.message).toContain('backup: no JSON in reply (MAX_TOKENS)');
    expect(e.message).not.toContain('SECRET');
  });
  test('after 3 failed calls in a row, the backup is tried first for the rest of the run', async () => {
    const bad = () => reply('nope');
    const s = server({ main: Array(9).fill(bad), backup: Array(4).fill(() => reply('{"ok":1}')) });
    for (let i = 0; i < 3; i++) await askModel(cfg, 'i', 'd', opts(s.fetchFn));
    s.calls.length = 0;
    expect(await askModel(cfg, 'i', 'd', opts(s.fetchFn))).toEqual({ ok: 1 });
    expect(s.calls).toEqual(['backup']);
  });
  test('backup set to "off": only the main model is used', async () => {
    const s = server({ main: [() => reply('x'), () => reply('x'), () => reply('x')] });
    await expect(askModel({ ...cfg, fallback: 'off' }, 'i', 'd', opts(s.fetchFn))).rejects.toThrow('no JSON in reply');
    expect(s.calls).toEqual(['main', 'main', 'main']);
  });
  test('a rejected request (400) is not retried on the same model', async () => {
    const s = server({ main: [() => status(400)], backup: [() => reply('{"v":4}')] });
    expect(await askModel(cfg, 'i', 'd', opts(s.fetchFn))).toEqual({ v: 4 });
    expect(s.calls).toEqual(['main', 'backup']);
  });
});
