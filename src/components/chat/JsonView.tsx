'use client';

// Minimal dependency-free JSON syntax highlighter. Renders pretty-printed
// JSON with token-level <span> coloring via a regex tokenizer.

const TOKEN_RE = /("(\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?([eE][+-]?\d+)?)/g;

function colorFor(token: string): string {
  if (/^"/.test(token)) {
    return token.endsWith(':') || /:\s*$/.test(token) ? 'text-sky-400' : 'text-emerald-400';
  }
  if (/true|false/.test(token)) return 'text-amber-400';
  if (/null/.test(token)) return 'text-slate-400';
  return 'text-purple-300';
}

export function JsonView({ data }: { data: unknown }) {
  const json = JSON.stringify(data, null, 2) ?? 'undefined';

  const parts: { text: string; className?: string }[] = [];
  let lastIndex = 0;
  for (const match of json.matchAll(TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) parts.push({ text: json.slice(lastIndex, start) });
    parts.push({ text: match[0], className: colorFor(match[0]) });
    lastIndex = start + match[0].length;
  }
  if (lastIndex < json.length) parts.push({ text: json.slice(lastIndex) });

  return (
    <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
      {parts.map((part, i) => (
        <span key={i} className={part.className}>
          {part.text}
        </span>
      ))}
    </pre>
  );
}
