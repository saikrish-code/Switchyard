import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '../../lib/cn.js';

const SEPARATORS = /[\n\r\t,]+/;

/**
 * A list of values shown as removable chips, with a box to add more. Enter or a comma adds what is
 * typed; pasting several values separated by commas or new lines adds them all. Each chip has its own
 * remove button, so everything works by keyboard.
 *
 * @param {object} props
 * @param {string} props.label accessible name of the box ("Targeting keys for true")
 * @param {{ id: string, text: string, error?: string }[]} props.chips
 * @param {(tokens: string[]) => void} props.onAdd tokens typed or pasted, trimmed, never empty
 * @param {(index: number) => void} props.onRemove
 * @param {string} [props.error] a problem with the list as a whole
 */
export function ChipInput({
  label,
  chips,
  onAdd,
  onRemove,
  placeholder,
  disabled = false,
  error,
  hint,
  inputMode,
}) {
  const [text, setText] = useState('');
  const id = useId();
  const describedBy =
    [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;

  function commit(raw) {
    const tokens = raw
      .split(SEPARATORS)
      .map((token) => token.trim())
      .filter(Boolean);
    if (tokens.length > 0) onAdd(tokens);
    setText('');
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={cn(
          'flex min-h-8 flex-wrap items-center gap-1.5 rounded-md border bg-surface px-1.5 py-1',
          'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary',
          error ? 'border-off' : 'border-border-strong',
        )}
      >
        {chips.map((chip, index) => (
          <span
            key={chip.id}
            className={cn(
              'inline-flex max-w-full items-center gap-1 rounded bg-raised py-0.5 pr-0.5 pl-1.5 font-mono text-xs text-text',
              chip.error && 'ring-1 ring-off',
            )}
            title={chip.error}
          >
            <span className="truncate">{chip.text}</span>
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove ${chip.text}`}
                onClick={() => onRemove(index)}
                className="rounded p-0.5 text-muted hover:bg-border hover:text-text"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            aria-label={label}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            inputMode={inputMode}
            value={text}
            placeholder={chips.length === 0 ? placeholder : undefined}
            autoComplete="off"
            onChange={(event) => {
              const value = event.target.value;
              // A comma ends a value, so typing "IN," adds IN. Pasted text with separators is handled the same way.
              if (SEPARATORS.test(value)) commit(value);
              else setText(value);
            }}
            // A text box drops line breaks from pasted text, so a pasted list one-per-line is split here, before that happens.
            onPaste={(event) => {
              const pasted = event.clipboardData.getData('text');
              if (!SEPARATORS.test(pasted)) return;
              event.preventDefault();
              commit(text + pasted);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commit(text);
              }
            }}
            onBlur={() => commit(text)}
            className="min-w-24 flex-1 bg-transparent px-1 py-0.5 font-mono text-xs text-text outline-none placeholder:text-muted"
          />
        )}
      </div>
      {chips.some((chip) => chip.error) && (
        <ul className="flex flex-col gap-0.5">
          {chips
            .filter((chip) => chip.error)
            .map((chip) => (
              <li key={chip.id} className="text-xs text-off-fg">
                <span className="font-mono">{chip.text}</span>: {chip.error}
              </li>
            ))}
        </ul>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-off-fg">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
