import { describe, it, expect } from 'vitest';
import { computeDiff } from '../json-diff';

function findNode(nodes: ReturnType<typeof computeDiff>, path: string) {
  return nodes.find((n) => n.path === path);
}

describe('computeDiff', () => {
  it('returns no changes for identical flat objects', () => {
    const a = { x: 1, y: 'hello' };
    const b = { x: 1, y: 'hello' };
    const diff = computeDiff(a, b);
    expect(diff.every((n) => n.type === 'unchanged')).toBe(true);
  });

  it('detects a flat value change', () => {
    const diff = computeDiff({ x: 1 }, { x: 2 });
    expect(findNode(diff, 'x')).toMatchObject({ type: 'changed', oldValue: 1, newValue: 2 });
  });

  it('detects added and removed keys', () => {
    const diff = computeDiff({ a: 1, b: 2 }, { a: 1, c: 3 });
    expect(findNode(diff, 'b')).toMatchObject({ type: 'removed', oldValue: 2 });
    expect(findNode(diff, 'c')).toMatchObject({ type: 'added', newValue: 3 });
    expect(findNode(diff, 'a')).toMatchObject({ type: 'unchanged' });
  });

  it('diffs nested objects recursively and marks parent as changed', () => {
    const prev = { meta: { status: 'idle', step: 1 } };
    const next = { meta: { status: 'running', step: 1 } };
    const diff = computeDiff(prev, next);
    const meta = findNode(diff, 'meta');
    expect(meta?.type).toBe('changed');
    const status = meta?.children?.find((n) => n.path === 'meta.status');
    expect(status).toMatchObject({ type: 'changed', oldValue: 'idle', newValue: 'running' });
    const step = meta?.children?.find((n) => n.path === 'meta.step');
    expect(step?.type).toBe('unchanged');
  });

  it('marks nested object unchanged when all children are unchanged', () => {
    const prev = { meta: { status: 'idle' } };
    const next = { meta: { status: 'idle' } };
    const diff = computeDiff(prev, next);
    expect(findNode(diff, 'meta')?.type).toBe('unchanged');
  });

  it('treats array changes as a single changed value', () => {
    const diff = computeDiff({ items: [1, 2, 3] }, { items: [1, 2, 3, 4] });
    expect(findNode(diff, 'items')?.type).toBe('changed');

    const same = computeDiff({ items: [1, 2] }, { items: [1, 2] });
    expect(findNode(same, 'items')?.type).toBe('unchanged');
  });

  it('detects type changes (string -> number)', () => {
    const diff = computeDiff({ value: '5' }, { value: 5 });
    expect(findNode(diff, 'value')).toMatchObject({ type: 'changed', oldValue: '5', newValue: 5 });
  });
});
