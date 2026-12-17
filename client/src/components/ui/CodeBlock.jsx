import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Colours come from the -fg tokens, which are checked for AA contrast against the surface.
const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** Splits JSON text into coloured spans. It highlights; it does not parse, so broken JSON still shows. */
function highlightJson(text) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const [whole, string, colon, word] = match;
    let className = 'text-partial-fg'; // numbers
    if (string) className = colon ? 'text-accent' : 'text-on-fg';
    else if (word) className = 'text-muted';
    parts.push(
      <span key={match.index} className={className}>
        {string && colon ? string : whole}
      </span>,
    );
    if (string && colon) parts.push(colon);
    last = match.index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/**
 * Monospace code or JSON with a copy button. Scrolls inside `maxHeight`; a scrollable block takes
 * focus so the keyboard can scroll it.
 */
export function CodeBlock({ code, language = 'text', title, maxHeight = 320, className }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false); // Clipboard blocked: the text is still selectable by hand.
    }
  }

  return (
    <figure className={cn('overflow-hidden rounded-lg border border-border bg-bg', className)}>
      <figcaption className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <span className="font-mono text-[11px] text-muted">{title ?? language}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? 'Copied' : 'Copy code'}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:bg-raised hover:text-text"
        >
          {copied ? (
            <Check aria-hidden="true" className="size-3 text-on-fg" />
          ) : (
            <Copy aria-hidden="true" className="size-3" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      <pre
        tabIndex={0}
        aria-label={title ? `${title} code` : 'Code'}
        style={{ maxHeight }}
        className="overflow-auto p-3 font-mono text-xs leading-relaxed text-text"
      >
        <code>{language === 'json' ? highlightJson(code) : code}</code>
      </pre>
      <span role="status" className="sr-only">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </figure>
  );
}
