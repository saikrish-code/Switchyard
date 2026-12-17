import { AlertTriangle, Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge, Button } from '../../components/ui/index.js';
import { isProduction } from '../../app/ActiveEnvironment.jsx';

function CopyKeyButton({ label, value }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setFailed(false);
    } catch {
      // Clipboard needs a secure context and permission. The key is selectable text, so copying by hand still works.
      setFailed(true);
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  const Icon = copied ? Check : Copy;
  return (
    <>
      <Button size="sm" variant="secondary" aria-label={`Copy ${label}`} onClick={copy}>
        <Icon aria-hidden="true" className="size-3.5" />
        {copied ? 'Copied' : 'Copy'}
      </Button>
      <span role="status" className="sr-only">
        {copied
          ? `${label} copied`
          : failed
            ? 'Could not copy. Select the key and copy it by hand.'
            : ''}
      </span>
      {failed && (
        <span className="text-xs text-off-fg">Could not copy. Select it and copy by hand.</span>
      )}
    </>
  );
}

/**
 * The SDK keys of a project that was just created. The API returns each key exactly once and keeps
 * only a hash, so this is the only time anyone can read them. The warning says that in plain words.
 * @param {{ environments: { id: string, key: string, sdkKey: string }[] }} props
 */
export function SdkKeysPanel({ environments }) {
  // This panel replaces the name form inside the open dialog, and the focused field vanished with it.
  // Putting focus on the warning keeps the keyboard inside the dialog and has it read out first.
  const warning = useRef(null);
  useEffect(() => warning.current.focus(), []);

  return (
    <div className="flex flex-col gap-4">
      <div
        ref={warning}
        tabIndex={-1}
        role="alert"
        className="flex gap-2.5 rounded-md border border-partial/40 bg-partial/10 px-3 py-2.5 text-[13px] text-text"
      >
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-partial-fg" />
        <p>
          <strong className="font-semibold">Copy these keys now.</strong> They are shown only once
          and cannot be recovered. If you lose one, rotate it to get a new key.
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {environments.map(({ id, key, sdkKey }) => (
          <li key={id} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-text capitalize">{key}</span>
              {isProduction(key) && <Badge tone="off">Production</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <code
                aria-label={`${key} SDK key`}
                className="min-w-0 flex-1 rounded-md border border-border bg-bg px-2.5 py-1.5 font-mono text-xs break-all text-text select-all"
              >
                {sdkKey}
              </code>
              <CopyKeyButton label={`${key} SDK key`} value={sdkKey} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
