import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { useAudit } from '../../api/audit.js';
import { useFlagConfig, useSaveConfig } from '../../api/flags.js';
import { keys } from '../../api/queryKeys.js';
import { isProduction, useActiveEnvironment } from '../../app/ActiveEnvironment.jsx';
import { CommentDialog } from '../../components/CommentDialog.jsx';
import { DiffView } from '../../components/DiffView.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Button, Card, Dialog, Select, Skeleton, useToast } from '../../components/ui/index.js';
import { diffStates } from '../../lib/diff.js';
import { ConflictBanner } from './ConflictBanner.jsx';
import {
  changedFields,
  draftReducer,
  isDirty,
  normalize,
  reapplyOnto,
  toDraft,
  toRequestFields,
} from './configModel.js';
import { validateConfig } from './configSchema.js';
import { KillSwitch } from './KillSwitch.jsx';
import { RuleBuilder } from './RuleBuilder.jsx';
import { ServeEditor } from './ServeEditor.jsx';
import { TargetsEditor } from './TargetsEditor.jsx';
import { UnsavedBar } from './UnsavedBar.jsx';

const tabOf = (location) => new URLSearchParams(location.search).get('tab');

/**
 * If only fields the draft cannot edit changed (the on/off switch), the draft is still valid on top of
 * the newer version, so it moves up to it quietly. If rules, targets or the default changed, the draft
 * keeps its own base and the conflict banner explains.
 */
function effectiveBase(record, config) {
  if (record.base.version === config.version) return record.base;
  return changedFields(record.base, config).length === 0 ? config : record.base;
}

function LoadingState() {
  return (
    <div aria-busy="true" aria-label="Loading targeting" className="flex flex-col gap-4">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function LeaveDialog({ blocker }) {
  return (
    <Dialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => !open && blocker.reset?.()}
      title="Discard unsaved changes?"
      description="You have edits that are not saved. If you leave, they are lost."
      footer={
        <>
          <Button onClick={() => blocker.reset?.()}>Keep editing</Button>
          <Button variant="danger" onClick={() => blocker.proceed?.()}>
            Discard and leave
          </Button>
        </>
      }
    />
  );
}

/**
 * Targeting for one environment: the kill switch, individual targets, rules and the default rule.
 *
 * Edits go into a draft that is kept per environment, so switching environment does not lose them.
 * Nothing reaches the server until Review & save, which sends the full config with the version the
 * draft started from (`expectedVersion`). If someone saved in the meantime the server answers 409 and
 * the conflict banner appears with their changes.
 */
export function TargetingTab({ projectId, flag, readOnly, readOnlyReason }) {
  const { environment } = useActiveEnvironment();
  const variationKeys = useMemo(
    () => flag.variations.map((variation) => variation.key),
    [flag.variations],
  );
  const {
    data: config,
    isPending,
    error,
    refetch,
  } = useFlagConfig(projectId, flag.key, environment);
  const save = useSaveConfig(projectId, flag.key, environment);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // environment -> { base, draft, showErrors, serverErrors, notice }. Only environments that were edited have one.
  const [records, setRecords] = useState({});
  const [reviewing, setReviewing] = useState(false);

  const baseDraft = useMemo(
    () => (config ? toDraft(config, variationKeys) : null),
    [config, variationKeys],
  );
  const record = records[environment];
  const draft = record?.draft ?? baseDraft;

  const anyDirty = Object.values(records).some((entry) => isDirty(entry.base, entry.draft));
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      anyDirty &&
      (currentLocation.pathname !== nextLocation.pathname ||
        tabOf(currentLocation) !== tabOf(nextLocation)),
  );
  useEffect(() => {
    if (!anyDirty) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  const base = record && config ? effectiveBase(record, config) : config;
  const dirty = Boolean(record && base && isDirty(base, record.draft));
  const conflicted = Boolean(record && config && dirty && base.version !== config.version);

  const clientErrors = useMemo(
    () => (draft ? validateConfig(normalize(draft), variationKeys) : {}),
    [draft, variationKeys],
  );
  const errors = { ...(record?.showErrors ? clientErrors : {}), ...record?.serverErrors };
  const problemCount = Object.keys(errors).length;

  // Who made the change that caused a conflict: the newest audit event of this flag in this environment.
  const lastChange = useAudit(
    projectId,
    { flagKey: flag.key, environment, limit: 1 },
    { enabled: conflicted },
  );

  if (isPending) return <LoadingState />;
  if (error)
    return <ErrorState error={error} onRetry={refetch} title="Could not load this configuration" />;

  const update = (change) =>
    setRecords((previous) => {
      const current = previous[environment];
      return {
        ...previous,
        [environment]: {
          base: current?.base ?? config,
          draft: change(current?.draft ?? baseDraft),
          showErrors: current?.showErrors ?? false,
          serverErrors: {}, // paths in old server messages no longer point at the same fields
          notice: current?.notice ?? null,
        },
      };
    });
  const dispatch = (action) => update((current) => draftReducer(current, action));
  const dropRecord = () =>
    setRecords((previous) => {
      const { [environment]: _gone, ...rest } = previous;
      return rest;
    });

  function review() {
    if (Object.keys(clientErrors).length > 0) {
      setRecords((previous) => ({
        ...previous,
        [environment]: { ...previous[environment], showErrors: true },
      }));
      // Move the keyboard to the first problem once it has rendered.
      requestAnimationFrame(() => document.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    setReviewing(true);
  }

  function reapply() {
    const merged = reapplyOnto({
      base: record.base,
      mine: record.draft,
      theirs: config,
      variationKeys,
    });
    setRecords((previous) => ({
      ...previous,
      [environment]: {
        base: config,
        draft: merged.draft,
        showErrors: false,
        serverErrors: {},
        notice: merged.collisions.length > 0 ? merged.collisions : null,
      },
    }));
  }

  const changes = dirty ? diffStates(normalize(base), normalize(record.draft)) : [];
  const flagArchived = flag.archived;

  return (
    <div className="flex flex-col gap-6">
      <KillSwitch
        projectId={projectId}
        flagKey={flag.key}
        environmentKey={environment}
        config={config}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {conflicted && (
        <ConflictBanner
          base={record.base}
          theirs={config}
          actor={lastChange.data?.items[0]?.actor.email}
          onReload={dropRecord}
          onReapply={reapply}
        />
      )}
      {record?.notice && (
        <p
          role="status"
          className="rounded-md border border-border-strong bg-raised px-3 py-2 text-[13px] text-text"
        >
          Your changes were put on top of their version. You both changed{' '}
          <strong>{record.notice.join(', ')}</strong>; your version of{' '}
          {record.notice.length === 1 ? 'it' : 'them'} replaces theirs. Check the review before
          saving.
        </p>
      )}

      <TargetsEditor
        draft={draft}
        variationKeys={variationKeys}
        dispatch={dispatch}
        errors={errors}
        readOnly={readOnly}
      />
      <RuleBuilder
        rules={draft.rules}
        variationKeys={variationKeys}
        errors={errors}
        dispatch={dispatch}
        readOnly={readOnly}
      />

      <Card className="flex flex-col gap-4 p-4">
        <h3 className="text-sm font-semibold text-text">Default rule</h3>
        <p className="-mt-2 text-[13px] text-muted">Used when no target and no rule matches.</p>
        <ServeEditor
          name="Default rule"
          serve={draft.fallthrough}
          variationKeys={variationKeys}
          errors={errors}
          path="fallthrough"
          readOnly={readOnly}
          onChange={(serve) => dispatch({ type: 'setFallthrough', serve })}
        />
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <h3 className="text-sm font-semibold text-text">When the flag is off</h3>
        <Select
          aria-label="Off variation"
          wrapperClassName="max-w-xs"
          hint="Served to everyone while the flag is off in this environment."
          value={draft.offVariation}
          disabled={readOnly}
          error={errors.offVariation}
          onChange={(event) => dispatch({ type: 'setOffVariation', variation: event.target.value })}
        >
          {variationKeys.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </Select>
      </Card>

      {!readOnly && !flagArchived && (
        <UnsavedBar
          visible={dirty}
          summary={`${changes.length} ${changes.length === 1 ? 'change' : 'changes'} in ${environment}${
            Object.keys(records).filter(
              (key) => key !== environment && isDirty(records[key].base, records[key].draft),
            ).length > 0
              ? ', and edits in another environment'
              : ''
          }`}
          problems={problemCount}
          onDiscard={dropRecord}
          onReview={review}
          disabled={conflicted}
        />
      )}

      <CommentDialog
        open={reviewing}
        onOpenChange={setReviewing}
        size="lg"
        title={`Review changes to ${environment}`}
        description={
          isProduction(environment)
            ? 'This is production. Saving applies these changes to every user of the production SDK key.'
            : 'Saving applies these changes to every user of this environment.'
        }
        confirmLabel="Save changes"
        requireComment={isProduction(environment)}
        onSubmit={async (comment) => {
          const { data } = await save.mutateAsync({
            expectedVersion: base.version,
            enabled: base.enabled,
            ...toRequestFields(record.draft),
            comment,
          });
          dropRecord();
          toast({
            tone: 'success',
            title: 'Changes saved',
            description: `${flag.key} in ${environment} is now version ${data.version}.`,
          });
        }}
        onError={(failure) => {
          if (failure.code === 'VERSION_CONFLICT' && failure.current) {
            // Their version becomes the latest known one; the banner then shows what they changed.
            queryClient.setQueryData(
              keys.flagConfig(projectId, flag.key, environment),
              failure.current,
            );
            return true;
          }
          const fieldProblems = failure.details.filter(
            (detail) => detail.path && detail.path !== 'comment',
          );
          if (fieldProblems.length === 0) return false;
          // Put each message on the field it names, then let the user fix it in the editor.
          setRecords((previous) => ({
            ...previous,
            [environment]: {
              ...previous[environment],
              showErrors: true,
              serverErrors: Object.fromEntries(
                fieldProblems.map(({ path, message }) => [path, message]),
              ),
            },
          }));
          return true;
        }}
      >
        {dirty && (
          <DiffView
            label="Changes to save"
            changes={changes}
            states={[normalize(base), normalize(record.draft)]}
          />
        )}
      </CommentDialog>

      <LeaveDialog blocker={blocker} />
    </div>
  );
}
