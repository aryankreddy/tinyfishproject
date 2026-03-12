'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import SummaryCard from '@/components/SummaryCard';
import type { RecoveryMetrics } from '@/types';

interface RecoveryTrackerProps {
  metrics: RecoveryMetrics;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

export default function RecoveryTracker({ metrics }: RecoveryTrackerProps) {
  const recoveryRate =
    metrics.total_recoverable_amount > 0
      ? (metrics.total_recovered_amount / metrics.total_recoverable_amount) * 100
      : 0;

  // Transform recovery_by_pbm into recharts-friendly array, sorted by recoverable desc
  const chartData = Object.entries(metrics.recovery_by_pbm)
    .map(([name, vals]) => ({
      name,
      Recoverable: vals.recoverable,
      Recovered: vals.recovered,
    }))
    .sort((a, b) => b.Recoverable - a.Recoverable);

  const dollarTick = (value: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(value);

  const tooltipFormatter = (value: number | undefined) =>
    value !== undefined ? formatCurrency(value) : '$0.00';

  return (
    <div className="space-y-6">
      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <SummaryCard
          label="Total Recoverable"
          value={formatCurrency(metrics.total_recoverable_amount)}
          delta={`${metrics.underwater_identified} underwater claims`}
          variant="default"
        />
        <SummaryCard
          label="Total Recovered"
          value={formatCurrency(metrics.total_recovered_amount)}
          delta={`${metrics.appeals_approved} appeals approved`}
          variant="success"
        />
        <SummaryCard
          label="Recovery Rate"
          value={`${recoveryRate.toFixed(1)}%`}
          delta="of recoverable amount"
          variant="default"
        />
        <SummaryCard
          label="Appeals Pending"
          value={metrics.appeals_pending.toString()}
          delta="awaiting PBM response"
          variant="warning"
        />
      </div>

      {/* Horizontal Bar Chart */}
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Recovery by PBM</h2>
        <p className="mb-4 text-xs text-gray-500">Recoverable vs. recovered dollars across all PBMs</p>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 0, right: 20, left: 12, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={dollarTick}
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 12 }}
              width={130}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip formatter={tooltipFormatter} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Recoverable" fill="#93c5fd" radius={[0, 3, 3, 0]} />
            <Bar dataKey="Recovered" fill="#2563eb" radius={[0, 3, 3, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Static performance callout */}
      <div className="rounded-lg border border-blue-100 bg-blue-50 px-6 py-4">
        <div className="flex items-center gap-3">
          <span className="text-2xl">&#9889;</span>
          <div>
            <p className="text-sm font-semibold text-blue-900">
              Time to generate {metrics.underwater_identified} appeals: <span className="text-blue-700">31 seconds</span>
            </p>
            <p className="text-xs text-blue-700 mt-0.5">
              Manual process: 15–30 min per appeal &nbsp;·&nbsp; RxRecoup: automated batch generation
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
