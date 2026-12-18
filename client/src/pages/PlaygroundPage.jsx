import { ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useId, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../api/client.js';
import { useAllFlags } from '../api/flags.js';
import { useEvaluate } from '../api/playground.js';
import { isProduction, useActiveEnvironment } from '../app/ActiveEnvironment.jsx';
import { ErrorState } from '../components/ErrorState.jsx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/index.js';
import { cn } from '../lib/cn.js';
import { useMotion } from '../lib/motion.js';
import { PRESETS, readContext, toText } from '../features/playground/context.js';
import { ExplainTrace } from '../features/playground/ExplainTrace.jsx';
import { ReasonBadge } from '../features/playground/ReasonBadge.jsx';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

const ENVIRONMENTS = ['development', 'production'];

const shown = (value) => {
  const text = JSON.stringify(value);
  return text === undefined ? 'null' : text.length > 60 ? `${text.slice(0, 59)}…` : text;
};

function ResultRow({ result, name }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { base, reduced } = useMotion();

  return (
    <li className="border-t border-border first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors duration-150 hover:bg-raised"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-muted transition-transform duration-150',
            open && 'rotate-90',
          )}
        />
        <span className="flex min-w-40 flex-col">
          <span className="text-[13px] font-medium text-text">{name ?? result.flagKey}</span>
          <code className="font-mono text-xs text-muted">{result.flagKey}</code>
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <code className="font-mono text-xs break-all text-text">{shown(result.value)}</code>
          {result.variation && (
            <span className="text-xs text-muted">variation {result.variation}</span>
          )}
        </span>
        <ReasonBadge reason={result.reason} errorCode={result.errorCode} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduced ? undefined : { height: 0, opacity: 0 }}
            transition={base}
            className="overflow-hidden"
          >
            <div className="px-4 pt-1 pb-4 pl-11">
              <ExplainTrace result={result} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function Results({ results, names }) {
  if (results.length === 0) {
    return (
      <EmptyState
        title="Nothing was evaluated"
        description="Choose at least one flag, or evaluate all flags."
      />
    );
  }
  return (
    <Card className="overflow-hidden">
      <ul aria-label="Evaluation results">
        {results.map((result) => (
          <ResultRow key={result.flagKey} result={result} name={names.get(result.flagKey)} />
        ))}
      </ul>
    </Card>
  );
}

function FlagChoice({ flags, mode, onMode, chosen, onChosen }) {
  const toggle = (key) =>
    onChosen(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-medium text-text">Flags to evaluate</legend>
      <div className="flex gap-4 text-[13px] text-text">
        {[
          ['all', 'All flags'],
          ['chosen', 'Chosen flags'],
        ].map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-1.5">
            <input
              type="radio"
              name="flag-mode"
              checked={mode === value}
              onChange={() => onMode(value)}
            />
            {label}
          </label>
        ))}
      </div>
      {mode === 'chosen' && (
        <ul
          aria-label="Choose flags"
          className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border border-border p-2"
        >
          {flags.map((flag) => (
            <li key={flag.key}>
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-text">
                <input
                  type="checkbox"
                  checked={chosen.includes(flag.key)}
                  onChange={() => toggle(flag.key)}
                />
                {flag.name} <code className="font-mono text-xs text-muted">{flag.key}</code>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

/** Evaluates a context against the saved config of one environment and explains each decision. */
export function PlaygroundPage() {
  useDocumentTitle('Playground');
  const { projectId } = useParams();
  const { environment, setEnvironment } = useActiveEnvironment();
  const flags = useAllFlags(projectId);
  const evaluate = useEvaluate(projectId);

  const [text, setText] = useState(() => toText(PRESETS[1].context));
  const [touched, setTouched] = useState(false);
  const [mode, setMode] = useState('all');
  const [chosen, setChosen] = useState([]);

  const parsed = useMemo(() => readContext(text), [text]);
  const names = useMemo(
    () => new Map((flags.data?.items ?? []).map((f) => [f.key, f.name])),
    [flags.data],
  );
  // The API's own complaint about the context (a 400) is shown on the field too, until the text changes.
  const [serverProblem, setServerProblem] = useState(null);
  const problem = touched && parsed.problem ? parsed.problem : serverProblem;
  const noFlagsChosen = mode === 'chosen' && chosen.length === 0;

  function run(event) {
    event.preventDefault();
    setTouched(true);
    if (parsed.problem || noFlagsChosen) return;
    setServerProblem(null);
    evaluate.mutate(
      {
        environmentKey: environment,
        context: parsed.context,
        ...(mode === 'chosen' ? { flagKeys: chosen } : {}),
      },
      {
        onError: (error) => {
          const named =
            error instanceof ApiError && error.details.find((d) => d.path?.startsWith('context'));
          if (named) setServerProblem(named.message);
        },
      },
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight text-text">Playground</h1>
        <p className="text-[13px] text-muted">
          Try a user against the saved configuration and see exactly why each flag gave the answer
          it did. Nothing is changed.
        </p>
      </header>

      <Card className="p-4">
        <form noValidate onSubmit={run} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <Select
              label="Environment"
              wrapperClassName="w-48"
              value={environment}
              onChange={(event) => setEnvironment(event.target.value)}
            >
              {ENVIRONMENTS.map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </Select>
            {isProduction(environment) && <Badge tone="off">Production data</Badge>}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-text">Start from</span>
              {PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="sm"
                  onClick={() => {
                    setText(toText(preset.context));
                    setServerProblem(null);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <Textarea
              label="Context (JSON)"
              mono
              rows={7}
              spellCheck={false}
              value={text}
              error={problem}
              hint="A flat object of strings, numbers, booleans or null. targetingKey identifies the user."
              onChange={(event) => {
                setText(event.target.value);
                setServerProblem(null);
              }}
              onBlur={() => setTouched(true)}
            />
          </div>

          {flags.data && (
            <FlagChoice
              flags={flags.data.items}
              mode={mode}
              onMode={setMode}
              chosen={chosen}
              onChosen={setChosen}
            />
          )}
          {touched && noFlagsChosen && (
            <p className="-mt-2 text-xs text-off-fg">Choose at least one flag.</p>
          )}

          <Button type="submit" variant="primary" className="w-fit" loading={evaluate.isPending}>
            Evaluate
          </Button>
        </form>
      </Card>

      {evaluate.isPending && (
        <div aria-busy="true" aria-label="Evaluating" className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {evaluate.error && !serverProblem && (
        <ErrorState error={evaluate.error} title="Could not evaluate" />
      )}
      {evaluate.data && !evaluate.isPending && <Results results={evaluate.data} names={names} />}
    </div>
  );
}
