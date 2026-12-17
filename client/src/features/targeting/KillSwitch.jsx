import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useToggleConfig } from '../../api/flags.js';
import { keys } from '../../api/queryKeys.js';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { CommentDialog } from '../../components/CommentDialog.jsx';
import { Badge, Card, Switch, useToast } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

/**
 * Turns a flag on or off in one environment. It acts at once, for everyone, so it always asks first,
 * and in production it also asks why (the comment goes to the audit log). It is a separate request
 * from the rest of the config, so it works while there are unsaved edits and never mixes with them.
 */
export function KillSwitch({
  projectId,
  flagKey,
  environmentKey,
  config,
  readOnly,
  readOnlyReason,
}) {
  const [pending, setPending] = useState(null); // the value being asked about, or null when closed
  const toggle = useToggleConfig(projectId, flagKey, environmentKey);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const production = isProduction(environmentKey);
  const enabled = config.enabled;
  const turningOn = pending === true;

  return (
    <Card
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 px-4 py-3',
        production && 'border-off/40',
      )}
    >
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-semibold text-text">
          {enabled ? 'On' : 'Off'} in {environmentKey}
          {production && <Badge tone="off">Production</Badge>}
        </span>
        <span className="text-[13px] text-muted">
          {enabled
            ? 'Evaluates targets, rules and the default rule.'
            : 'Everyone gets the off variation, whatever the targeting says.'}
        </span>
        {readOnly && readOnlyReason && <span className="text-xs text-muted">{readOnlyReason}</span>}
      </div>
      <Switch
        checked={enabled}
        disabled={readOnly}
        label={`Enabled in ${environmentKey}`}
        onCheckedChange={(next) => setPending(next)}
      />
      <CommentDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={`Turn ${flagKey} ${turningOn ? 'on' : 'off'} in ${environmentKey}?`}
        description={
          production
            ? 'This is production. The change reaches every user of the production SDK key within moments.'
            : `The change reaches every user of the ${environmentKey} SDK key within moments.`
        }
        confirmLabel={turningOn ? 'Turn on' : 'Turn off'}
        confirmVariant={production && !turningOn ? 'danger' : 'primary'}
        requireComment={production}
        onSubmit={async (comment) => {
          await toggle.mutateAsync({ expectedVersion: config.version, enabled: pending, comment });
          toast({
            tone: 'success',
            title: `${flagKey} is ${pending ? 'on' : 'off'} in ${environmentKey}`,
          });
        }}
        onError={(error) => {
          if (error.code !== 'VERSION_CONFLICT' || !error.current) return false;
          // Someone saved while the dialog was open. Show their version and let the user decide again.
          queryClient.setQueryData(
            keys.flagConfig(projectId, flagKey, environmentKey),
            error.current,
          );
          toast({
            tone: 'error',
            title: 'This config changed while you were deciding',
            description: `It is now ${error.current.enabled ? 'on' : 'off'} (version ${error.current.version}). Check it and try again.`,
          });
          return true;
        }}
      />
    </Card>
  );
}
