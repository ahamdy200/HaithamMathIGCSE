import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text?: string | null;
  className?: string;
}

type Segment =
  | { type: 'text'; value: string }
  | { type: 'inline'; value: string }
  | { type: 'display'; value: string };

const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+?\$)/g;

function looksLikeCurrency(inner: string): boolean {
  const trimmed = inner.trim();
  if (!trimmed) return true;
  // Treat e.g. "$50 and $20" where inner starts with digits + whitespace as plain currency text
  return /^\d+(?:[.,]\d+)?(?:\s|$)/.test(trimmed) && !/[\\^_{}=+\-*/<>]/.test(trimmed);
}

function tokenizeMath(input: string): Segment[] {
  const segments: Segment[] = [];
  let lastIdx = 0;

  for (const match of input.matchAll(MATH_TOKEN_RE)) {
    const idx = match.index ?? 0;
    const raw = match[0];

    if (raw.startsWith('$') && !raw.startsWith('$$')) {
      const inner = raw.slice(1, -1);
      if (looksLikeCurrency(inner)) {
        continue;
      }
    }

    if (idx > lastIdx) {
      segments.push({ type: 'text', value: input.slice(lastIdx, idx) });
    }

    if (raw.startsWith('$$')) {
      segments.push({ type: 'display', value: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('\\[')) {
      segments.push({ type: 'display', value: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('\\(')) {
      segments.push({ type: 'inline', value: raw.slice(2, -2).trim() });
    } else {
      segments.push({ type: 'inline', value: raw.slice(1, -1).trim() });
    }

    lastIdx = idx + raw.length;
  }

  if (lastIdx < input.length) {
    segments.push({ type: 'text', value: input.slice(lastIdx) });
  }

  return segments;
}

/**
 * Safely renders plain text interspersed with KaTeX inline ($...$, \(...\)) and display ($$...$$, \[...\]) formulas.
 * Plain text renders as escaped React text nodes and KaTeX runs with trust:false to prevent HTML/URI injection.
 */
export const MathText: React.FC<MathTextProps> = ({ text, className }) => {
  const raw = text == null ? '' : String(text);

  const rendered = useMemo(() => {
    if (!raw || (!raw.includes('$') && !raw.includes('\\(') && !raw.includes('\\['))) {
      return null;
    }
    return tokenizeMath(raw);
  }, [raw]);

  if (!rendered) {
    return <span className={className}>{raw}</span>;
  }

  return (
    <span className={className}>
      {rendered.map((seg, i) => {
        if (seg.type === 'text') {
          return <React.Fragment key={i}>{seg.value}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(seg.value, {
            displayMode: seg.type === 'display',
            throwOnError: false,
            strict: false,
            trust: false,
          });
          return (
            <span
              key={i}
              className={seg.type === 'display' ? 'block my-1.5 overflow-x-auto' : 'inline-block align-baseline'}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <React.Fragment key={i}>{seg.value}</React.Fragment>;
        }
      })}
    </span>
  );
};
