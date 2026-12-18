import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

// Colours are the theme's own CSS variables, so the chart follows the light and dark themes.
const TARGET = 'var(--color-muted)';
const ACTUAL = 'var(--color-primary)';
const TICK = { fill: 'var(--color-muted)', fontSize: 12 };

const percent = (value) => `${value}%`;

/**
 * Target against actual share per variation, as grouped bars. The table next to it holds the same
 * numbers in text, so the chart is a picture of them and is hidden from screen readers.
 * @param {{ results: { variation: string, targetPercent: number, actualPercent: number }[] }} props
 */
export function SimulationChart({ results }) {
  const data = results.map(({ variation, targetPercent, actualPercent }) => ({
    variation,
    Target: targetPercent,
    Actual: actualPercent,
  }));

  return (
    <div aria-hidden="true" className="h-60 w-full">
      {/* initialDimension: the size to draw at before the container has been measured. */}
      <ResponsiveContainer
        width="100%"
        height="100%"
        initialDimension={{ width: 560, height: 240 }}
      >
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          barCategoryGap="24%"
        >
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis
            dataKey="variation"
            tick={TICK}
            stroke="var(--color-border-strong)"
            tickLine={false}
          />
          <YAxis
            tick={TICK}
            stroke="var(--color-border-strong)"
            tickLine={false}
            tickFormatter={percent}
            domain={[0, 100]}
            width={44}
          />
          <Tooltip
            formatter={percent}
            cursor={{ fill: 'var(--color-raised)' }}
            contentStyle={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border-strong)',
              borderRadius: 6,
              fontSize: 12,
              color: 'var(--color-text)',
            }}
            labelStyle={{ color: 'var(--color-text)' }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: 'var(--color-muted)' }} />
          <Bar dataKey="Target" fill={TARGET} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="Actual" fill={ACTUAL} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
