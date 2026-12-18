import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client.js';
import { useFlag } from '../api/flags.js';
import { useProject } from '../api/projects.js';
import { useActiveEnvironment } from '../app/ActiveEnvironment.jsx';
import { ErrorState } from '../components/ErrorState.jsx';
import { Skeleton, Tab, TabList, TabPanel, Tabs } from '../components/ui/index.js';
import { FlagHeader } from '../features/flagDetail/FlagHeader.jsx';
import { VariationsTab } from '../features/flagDetail/VariationsTab.jsx';
import { HistoryTab } from '../features/history/HistoryTab.jsx';
import { SimulatorTab } from '../features/simulator/SimulatorTab.jsx';
import { TargetingTab } from '../features/targeting/TargetingTab.jsx';
import { NotFound } from './NotFound.jsx';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

const TABS = [
  ['targeting', 'Targeting'],
  ['variations', 'Variations'],
  ['history', 'History'],
  ['simulator', 'Simulator'],
];
const TAB_KEYS = TABS.map(([key]) => key);
const ENVIRONMENTS = ['development', 'production'];

/** `?tab=` and `?env=` make a view linkable (SPEC section 10). The environment is applied once, on arrival. */
export function FlagDetailPage() {
  const { projectId, flagKey } = useParams();
  const [params, setParams] = useSearchParams();
  const { setEnvironment } = useActiveEnvironment();
  const { data: project } = useProject(projectId);
  const { data: flag, isPending, error, refetch } = useFlag(projectId, flagKey);
  useDocumentTitle(flag?.name ?? 'Flag');

  const linkedEnvironment = params.get('env');
  useEffect(() => {
    if (ENVIRONMENTS.includes(linkedEnvironment)) setEnvironment(linkedEnvironment);
  }, [linkedEnvironment, setEnvironment]);

  const requested = params.get('tab');
  const tab = TAB_KEYS.includes(requested) ? requested : 'targeting';

  if (isPending) {
    return (
      <div aria-busy="true" aria-label="Loading flag" className="flex flex-col gap-4">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error instanceof ApiError && error.status === 404) return <NotFound embedded />;
  if (error) return <ErrorState error={error} onRetry={refetch} title="Could not load this flag" />;

  const canEdit = project.role === 'owner' || project.role === 'editor';
  const archived = flag.archived;
  let readOnlyReason;
  if (!canEdit) readOnlyReason = 'You have viewer access, so this is read-only.';
  else if (archived) readOnlyReason = 'This flag is archived. Restore it to edit.';

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <FlagHeader projectId={projectId} flag={flag} canEdit={canEdit} />
      <Tabs
        value={tab}
        onValueChange={(next) =>
          setParams((current) => {
            const query = new URLSearchParams(current);
            query.set('tab', next);
            return query;
          })
        }
        className="flex flex-col gap-5"
      >
        <TabList aria-label="Flag sections">
          {TABS.map(([key, label]) => (
            <Tab key={key} value={key}>
              {label}
            </Tab>
          ))}
        </TabList>
        <TabPanel value="targeting">
          <TargetingTab
            projectId={projectId}
            flag={flag}
            readOnly={Boolean(readOnlyReason)}
            readOnlyReason={readOnlyReason}
          />
        </TabPanel>
        <TabPanel value="variations">
          <VariationsTab projectId={projectId} flag={flag} canEdit={canEdit} />
        </TabPanel>
        <TabPanel value="history">
          <HistoryTab projectId={projectId} flag={flag} canEdit={canEdit} />
        </TabPanel>
        <TabPanel value="simulator">
          <SimulatorTab projectId={projectId} flag={flag} />
        </TabPanel>
      </Tabs>
    </div>
  );
}
