import type { Json } from '@/types/escape-hatch';

export type DiffType = 'added' | 'removed' | 'changed' | 'unchanged';

export interface DiffNode {
  path: string;
  type: DiffType;
  oldValue?: unknown;
  newValue?: unknown;
  children?: DiffNode[];
}

function isPlainObject(value: unknown): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isPlainObject(a) && isPlainObject(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/**
 * Computes a tree of differences between two JSON-like objects.
 * Keys present in both objects whose values are themselves objects are
 * diffed recursively; everything else is compared by value.
 */
export function computeDiff(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  basePath = ''
): DiffNode[] {
  const nodes: DiffNode[] = [];
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);

  for (const key of keys) {
    const path = basePath ? `${basePath}.${key}` : key;
    const hasPrev = Object.prototype.hasOwnProperty.call(prev, key);
    const hasNext = Object.prototype.hasOwnProperty.call(next, key);
    const prevValue = prev[key];
    const nextValue = next[key];

    if (!hasPrev && hasNext) {
      nodes.push({ path, type: 'added', newValue: nextValue });
      continue;
    }

    if (hasPrev && !hasNext) {
      nodes.push({ path, type: 'removed', oldValue: prevValue });
      continue;
    }

    if (isPlainObject(prevValue) && isPlainObject(nextValue)) {
      const children = computeDiff(prevValue, nextValue, path);
      const type: DiffType = children.some((c) => c.type !== 'unchanged')
        ? 'changed'
        : 'unchanged';
      nodes.push({ path, type, oldValue: prevValue, newValue: nextValue, children });
      continue;
    }

    if (valuesEqual(prevValue, nextValue)) {
      nodes.push({ path, type: 'unchanged', oldValue: prevValue, newValue: nextValue });
    } else {
      nodes.push({ path, type: 'changed', oldValue: prevValue, newValue: nextValue });
    }
  }

  return nodes;
}
