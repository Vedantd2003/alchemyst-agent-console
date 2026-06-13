'use client';

import { useState } from 'react';
import type { DiffNode, DiffType } from '@/lib/diff/json-diff';

const DIFF_CLASS: Record<DiffType, string> = {
  added: 'bg-emerald-900/40 text-emerald-300',
  removed: 'bg-red-900/40 text-red-300 line-through',
  changed: 'bg-amber-900/40 text-amber-200',
  unchanged: '',
};

const ARRAY_PAGE_SIZE = 10;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function findChild(diffNode: DiffNode | undefined, key: string): DiffNode | undefined {
  return diffNode?.children?.find((c) => c.path.endsWith(`.${key}`) || c.path === key);
}

function valueLabel(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (isPlainObject(value)) return `Object {${Object.keys(value).length}}`;
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

interface JsonNodeProps {
  label: string;
  value: unknown;
  diffNode?: DiffNode;
  depth: number;
  defaultExpanded?: boolean;
}

function JsonNode({ label, value, diffNode, depth, defaultExpanded = false }: JsonNodeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [arrayLimit, setArrayLimit] = useState(ARRAY_PAGE_SIZE);

  const isExpandable = isPlainObject(value) || Array.isArray(value);
  const diffClass = diffNode ? DIFF_CLASS[diffNode.type] : '';

  return (
    <div style={{ paddingLeft: depth === 0 ? 0 : 14 }}>
      <div
        role={isExpandable ? 'button' : undefined}
        tabIndex={isExpandable ? 0 : undefined}
        onClick={() => isExpandable && setExpanded((v) => !v)}
        className={`flex cursor-default items-baseline gap-1 rounded px-1 font-mono text-xs ${diffClass} ${
          isExpandable ? 'cursor-pointer hover:bg-white/5' : ''
        }`}
      >
        {isExpandable && <span className="text-slate-500">{expanded ? '▾' : '▸'}</span>}
        <span className="text-sky-400">{label}</span>
        <span className="text-slate-500">:</span>
        {!isExpandable && <span>{valueLabel(value)}</span>}
        {isExpandable && !expanded && <span className="text-slate-500">{valueLabel(value)}</span>}
      </div>

      {isExpandable && expanded && isPlainObject(value) && (
        <div>
          {Object.entries(value).map(([childKey, childValue]) => (
            <JsonNode
              key={childKey}
              label={childKey}
              value={childValue}
              diffNode={findChild(diffNode, childKey)}
              depth={depth + 1}
            />
          ))}
        </div>
      )}

      {isExpandable && expanded && Array.isArray(value) && (
        <div>
          {value.slice(0, arrayLimit).map((item, i) => (
            <JsonNode key={i} label={`${i}`} value={item} depth={depth + 1} />
          ))}
          {value.length > arrayLimit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setArrayLimit((n) => n + 50);
              }}
              className="ml-4 px-1 text-xs text-sky-400 hover:underline"
            >
              Show {Math.min(50, value.length - arrayLimit)} more of {value.length}…
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface JsonDiffTreeProps {
  data: Record<string, unknown>;
  diff?: DiffNode[];
}

/**
 * Lazily-rendered JSON tree with diff highlighting. Only top-level keys are
 * rendered expanded by default; everything else stays collapsed until
 * clicked, which keeps 500KB+ snapshots from freezing the tab.
 */
export function JsonDiffTree({ data, diff }: JsonDiffTreeProps) {
  return (
    <div>
      {Object.entries(data).map(([key, value]) => (
        <JsonNode
          key={key}
          label={key}
          value={value}
          diffNode={diff?.find((d) => d.path === key)}
          depth={0}
        />
      ))}
    </div>
  );
}
