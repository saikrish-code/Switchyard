import { useRef, useState } from 'react';
import { Copy, Flag, Inbox, Plus, Trash2 } from 'lucide-react';
import { AnimatedList, AnimatedListItem } from '../components/motion/AnimatedList.jsx';
import { CountUp } from '../components/motion/CountUp.jsx';
import { StaggerGroup, StaggerRow } from '../components/motion/Stagger.jsx';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  Dialog,
  EmptyState,
  Input,
  Kbd,
  Select,
  Skeleton,
  StatusPill,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  ThemeToggle,
  Tooltip,
  useToast,
} from '../components/ui/index.js';

// Development only (see router.jsx). Every primitive in every state, so a change to one can be
// checked against all the others on one page, in both themes.

const SWATCHES = [
  ['bg', 'bg-bg'],
  ['surface', 'bg-surface'],
  ['raised', 'bg-raised'],
  ['border', 'bg-border'],
  ['border-strong', 'bg-border-strong'],
  ['text', 'bg-text'],
  ['muted', 'bg-muted'],
  ['primary', 'bg-primary'],
  ['primary-solid', 'bg-primary-solid'],
  ['accent', 'bg-accent'],
  ['on', 'bg-on'],
  ['partial', 'bg-partial'],
  ['off', 'bg-off'],
  ['stale', 'bg-stale'],
];

const SAMPLE_JSON = JSON.stringify(
  {
    key: 'new-checkout',
    enabled: true,
    fallthrough: {
      rollout: [
        { variation: 'true', weight: 2500 },
        { variation: 'false', weight: 7500 },
      ],
    },
    version: 7,
    note: null,
  },
  null,
  2,
);

function Section({ title, description, children }) {
  return (
    <section aria-labelledby={`sec-${title}`} className="flex flex-col gap-3">
      <div>
        <h2 id={`sec-${title}`} className="text-sm font-semibold text-text">
          {title}
        </h2>
        {description && <p className="text-xs text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

const Row = ({ children }) => <div className="flex flex-wrap items-center gap-3">{children}</div>;

function Buttons() {
  return (
    <div className="flex flex-col gap-3">
      {['primary', 'secondary', 'ghost', 'danger'].map((variant) => (
        <Row key={variant}>
          <span className="w-20 text-xs text-muted">{variant}</span>
          <Button variant={variant}>Save changes</Button>
          <Button variant={variant} size="sm">
            Small
          </Button>
          <Button variant={variant} disabled>
            Disabled
          </Button>
          <Button variant={variant} loading>
            Loading
          </Button>
          <Button variant={variant} aria-label="Copy key">
            <Copy aria-hidden="true" className="size-3.5" />
          </Button>
        </Row>
      ))}
    </div>
  );
}

function Fields() {
  return (
    <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <Input label="Flag name" placeholder="New checkout" />
      <Input
        label="Flag key"
        mono
        defaultValue="new-checkout"
        hint="Lowercase letters, digits, dots and dashes."
      />
      <Input label="Comment" error="A comment is required in production." defaultValue="" />
      <Input label="Disabled" disabled defaultValue="Cannot edit" />
      <Select label="Lifecycle" defaultValue="release">
        <option value="release">Release</option>
        <option value="experiment">Experiment</option>
        <option value="ops">Ops</option>
        <option value="kill-switch">Kill switch</option>
      </Select>
      <Select label="Type" error="Pick a type." defaultValue="">
        <option value="" disabled>
          Choose…
        </option>
        <option value="boolean">Boolean</option>
      </Select>
    </div>
  );
}

function Switches() {
  const [on, setOn] = useState(true);
  const [small, setSmall] = useState(false);
  return (
    <Row>
      <Switch checked={on} onCheckedChange={setOn} label="Enabled in production" />
      <Switch size="sm" checked={small} onCheckedChange={setSmall} label="Small" />
      <Switch checked disabled label="Disabled on" onCheckedChange={() => {}} />
      <Switch checked={false} disabled label="Disabled off" onCheckedChange={() => {}} />
      <Switch checked={on} onCheckedChange={setOn} aria-label="Same state, label from aria-label" />
    </Row>
  );
}

function Badges() {
  return (
    <div className="flex flex-col gap-3">
      <Row>
        <StatusPill status="on" />
        <StatusPill status="partial" />
        <StatusPill status="off" />
        <StatusPill status="stale" />
        <StatusPill status="partial">25% rollout</StatusPill>
      </Row>
      <Row>
        {['neutral', 'primary', 'on', 'partial', 'off', 'stale'].map((tone) => (
          <Badge key={tone} tone={tone}>
            {tone}
          </Badge>
        ))}
      </Row>
    </div>
  );
}

function Cards() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Plain card</CardTitle>
          <p className="text-xs text-muted">Never moves.</p>
        </CardHeader>
        <CardContent>
          <p className="text-[13px] text-muted">
            Content sits on the surface colour with a hairline border.
          </p>
        </CardContent>
      </Card>
      <Card interactive>
        <CardHeader>
          <CardTitle>Interactive card</CardTitle>
          <p className="text-xs text-muted">Hover to lift 2px.</p>
        </CardHeader>
        <CardContent>
          <p className="text-[13px] text-muted">Use for a card that is itself a link or button.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function TabsDemo() {
  return (
    <Tabs defaultValue="targeting" className="max-w-xl">
      <TabList aria-label="Flag sections">
        <Tab value="targeting">Targeting</Tab>
        <Tab value="variations">Variations</Tab>
        <Tab value="history">History</Tab>
        <Tab value="disabled" disabled>
          Disabled
        </Tab>
      </TabList>
      <TabPanel value="targeting" className="py-3 text-[13px] text-muted">
        Arrow keys, Home and End move between tabs.
      </TabPanel>
      <TabPanel value="variations" className="py-3 text-[13px] text-muted">
        The underline slides between tabs.
      </TabPanel>
      <TabPanel value="history" className="py-3 text-[13px] text-muted">
        Only the active panel is mounted.
      </TabPanel>
    </Tabs>
  );
}

function Overlays() {
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const { toast } = useToast();
  const comment = useRef(null);

  return (
    <div className="flex flex-col gap-4">
      <Row>
        <Button onClick={() => setOpen(true)}>Open dialog</Button>
        <Button onClick={() => setLocked(true)}>Open required-choice dialog</Button>
        <Tooltip content="Copy the SDK key">
          <Button aria-label="Copy the SDK key">
            <Copy aria-hidden="true" className="size-3.5" />
          </Button>
        </Tooltip>
        <Tooltip content="Appears below" side="bottom">
          <Button variant="ghost">Hover or focus me</Button>
        </Tooltip>
      </Row>
      <Row>
        <Button
          onClick={() =>
            toast({
              tone: 'success',
              title: 'Flag saved',
              description: 'new-checkout is now at version 8.',
            })
          }
        >
          Success toast
        </Button>
        <Button onClick={() => toast({ tone: 'info', title: 'Rollout simulated' })}>
          Info toast
        </Button>
        <Button
          onClick={() =>
            toast({
              tone: 'error',
              title: 'Could not save',
              description: 'VERSION_CONFLICT · request 6b2426961056e7da560a17b4',
            })
          }
        >
          Error toast
        </Button>
      </Row>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Archive this flag?"
        description="Archived flags serve their off variation. You can restore it later."
        initialFocusRef={comment}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setOpen(false);
                toast({ tone: 'success', title: 'Flag archived' });
              }}
            >
              Archive
            </Button>
          </>
        }
      >
        <Input ref={comment} label="Comment" placeholder="Why are you archiving it?" />
      </Dialog>

      <Dialog
        open={locked}
        onOpenChange={setLocked}
        dismissible={false}
        size="sm"
        title="Discard unsaved changes?"
        footer={
          <>
            <Button onClick={() => setLocked(false)}>Keep editing</Button>
            <Button variant="danger" onClick={() => setLocked(false)}>
              Discard
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">
          Escape and a click outside do nothing here: a choice is required.
        </p>
      </Dialog>
    </div>
  );
}

function Loading() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card aria-busy="true">
        <CardContent className="flex flex-col gap-2.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-8 w-24" />
        </CardContent>
      </Card>
      <EmptyState
        icon={Inbox}
        title="No flags yet"
        description="Create your first flag to start rolling out a feature gradually."
        action={
          <Button variant="primary">
            <Plus aria-hidden="true" className="size-3.5" />
            Create flag
          </Button>
        }
      />
    </div>
  );
}

const ROWS = [
  { key: 'new-checkout', status: 'partial', env: 'production' },
  { key: 'dark-mode', status: 'on', env: 'production' },
  { key: 'legacy-search', status: 'stale', env: 'production' },
  { key: 'beta-banner', status: 'off', env: 'development' },
  { key: 'fast-path', status: 'on', env: 'development' },
];

function StaggerTable() {
  const [run, setRun] = useState(0);
  const [extra, setExtra] = useState(0);
  const rows = [
    ...ROWS,
    ...Array.from({ length: extra }, (_, i) => ({
      key: `added-${i + 1}`,
      status: 'off',
      env: 'development',
    })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <Row>
        <Button onClick={() => setRun((n) => n + 1)}>Remount table (animates)</Button>
        <Button onClick={() => setExtra((n) => n + 1)}>Add a row (does not animate)</Button>
      </Row>
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <table key={run} className="w-full text-left text-[13px]">
          <caption className="sr-only">Flags</caption>
          <thead>
            <tr className="border-b border-border text-xs text-muted">
              <th scope="col" className="px-4 py-2 font-medium">
                Flag
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Status
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Environment
              </th>
            </tr>
          </thead>
          <StaggerGroup>
            {rows.map((row, index) => (
              <StaggerRow
                key={row.key}
                index={index}
                className="border-b border-border last:border-0 hover:bg-raised"
              >
                <td className="px-4 py-2 font-mono text-xs">{row.key}</td>
                <td className="px-4 py-2">
                  <StatusPill status={row.status} />
                </td>
                <td className="px-4 py-2 text-muted">{row.env}</td>
              </StaggerRow>
            ))}
          </StaggerGroup>
        </table>
      </div>
    </div>
  );
}

function RuleList() {
  const next = useRef(3);
  const [rules, setRules] = useState([
    { id: 1, name: 'Country is IN' },
    { id: 2, name: 'Plan is pro or team' },
  ]);

  const add = () => {
    next.current += 1;
    setRules((all) => [...all, { id: next.current, name: `New rule ${next.current}` }]);
  };
  const remove = (id) => setRules((all) => all.filter((rule) => rule.id !== id));
  const move = (index, by) =>
    setRules((all) => {
      const copy = [...all];
      [copy[index], copy[index + by]] = [copy[index + by], copy[index]];
      return copy;
    });

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Row>
        <Button onClick={add}>
          <Plus aria-hidden="true" className="size-3.5" />
          Add rule
        </Button>
      </Row>
      <AnimatedList className="flex flex-col gap-2" aria-label="Rules">
        {rules.map((rule, index) => (
          <AnimatedListItem
            key={rule.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2"
          >
            <span className="text-[13px] text-text">
              <span className="mr-2 text-muted">{index + 1}</span>
              {rule.name}
            </span>
            <span className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                disabled={index === 0}
                onClick={() => move(index, -1)}
                aria-label={`Move ${rule.name} up`}
              >
                Up
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={index === rules.length - 1}
                onClick={() => move(index, 1)}
                aria-label={`Move ${rule.name} down`}
              >
                Down
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => remove(rule.id)}
                aria-label={`Remove ${rule.name}`}
              >
                <Trash2 aria-hidden="true" className="size-3.5" />
              </Button>
            </span>
          </AnimatedListItem>
        ))}
      </AnimatedList>
    </div>
  );
}

function Kpis() {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {[
        ['Active flags', 128],
        ['Evaluations today', 1482930],
        ['Stale flags', 7],
      ].map(([label, value]) => (
        <Card key={label}>
          <CardContent>
            <p className="text-xs text-muted">{label}</p>
            <p className="text-2xl font-semibold tracking-tight text-text">
              <CountUp value={value} />
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function DevUiPage() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text">UI primitives</h1>
          <p className="text-[13px] text-muted">
            Development only. Toggle the theme, and set prefers-reduced-motion in your OS to check
            the instant transitions. Press <Kbd>Tab</Kbd> to see the focus rings.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <Section
        title="Colour tokens"
        description="Dark values shown in dark mode, light values in light mode."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map(([name, className]) => (
            <div key={name} className="flex flex-col gap-1.5">
              <div className={`h-10 rounded-md border border-border ${className}`} />
              <span className="font-mono text-[11px] text-muted">{name}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Typography"
        description="Inter for the interface, JetBrains Mono for keys and JSON."
      >
        <div className="flex flex-col gap-1">
          <p className="text-xl font-semibold tracking-tight">Gradual rollouts, calmly</p>
          <p className="text-[13px] text-text">
            Body text at 14px with comfortable line height for dense screens.
          </p>
          <p className="text-xs text-muted">Secondary text at 12px in the muted colour.</p>
          <p className="font-mono text-xs text-text">sy_prod_4Fq9… · new-checkout · 0123456789</p>
        </div>
      </Section>

      <Section
        title="Button"
        description="Primary, secondary, ghost and danger, each at both sizes and in every state."
      >
        <Buttons />
      </Section>
      <Section
        title="Input and Select"
        description="Labelled, with hint and error wired to aria-describedby."
      >
        <Fields />
      </Section>
      <Section title="Switch" description="Spring thumb, colour fade. Space or Enter toggles.">
        <Switches />
      </Section>
      <Section title="Badge and StatusPill" description="A dot and words as well as colour.">
        <Badges />
      </Section>
      <Section title="Card" description="Hover lift on interactive cards only.">
        <Cards />
      </Section>
      <Section title="Tabs">
        <TabsDemo />
      </Section>
      <Section title="Dialog, Tooltip and Toast">
        <Overlays />
      </Section>
      <Section title="Skeleton and EmptyState">
        <Loading />
      </Section>
      <Section title="CodeBlock">
        <CodeBlock code={SAMPLE_JSON} language="json" title="compiled flag" className="max-w-xl" />
      </Section>
      <Section title="Kbd">
        <Row>
          <Kbd>Esc</Kbd>
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
          <span className="text-xs text-muted">
            <Flag aria-hidden="true" className="mr-1 inline size-3" />
            Shortcut hints
          </span>
        </Row>
      </Section>

      <Section title="Motion: KPI count-up" description="Counts up once when first shown.">
        <Kpis />
      </Section>
      <Section
        title="Motion: staggered rows"
        description="Rows enter one after another on first load only."
      >
        <StaggerTable />
      </Section>
      <Section
        title="Motion: layout animations"
        description="Add, remove and reorder; neighbours slide into place."
      >
        <RuleList />
      </Section>
    </main>
  );
}
