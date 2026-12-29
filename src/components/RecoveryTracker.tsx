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
  isSample: boolean;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

export default function RecoveryTracker({ metrics, isSample }: RecoveryTrackerProps) {
  const recoveryRate = metrics.total_underpaid > 0 ? (metrics.total_recovered / metrics.total_underpaid) * 100 : 0;

  const chartData = Object.entries(metrics.by_pbm)
    .map(([name, { underpaid, recovered }]) => ({ name, Underpaid: underpaid, Recovered: recovered }))
    .sort((a, b) => b.Underpaid - a.Underpaid);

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
      {isSample && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          The recovered money is made up. The sample set comes with 25 invented past appeals, and the approved ones
          pay back 70% of the loss. No appeal has been sent and no insurer has paid anything.
        </p>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <SummaryCard
          label="Total Underpaid"
          value={formatCurrency(metrics.total_underpaid)}
          delta={`${metrics.underpaid_claims} claims`}
        />
        <SummaryCard
          label={isSample ? 'Recovered (sample)' : 'Recovered'}
          value={formatCurrency(metrics.total_recovered)}
          delta={`${metrics.appeals_approved} appeals approved`}
          variant="success"
        />
        <SummaryCard
          label={isSample ? 'Recovery Rate (sample)' : 'Recovery Rate'}
          value={`${recoveryRate.toFixed(1)}%`}
          delta="of the total underpaid"
        />
        <SummaryCard
          label={isSample ? 'Waiting (sample)' : 'Waiting'}
          value={metrics.appeals_waiting.toString()}
          delta="appeals without an answer"
          variant="warning"
        />
      </div>

      {/* Horizontal Bar Chart */}
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Recovery by PBM</h2>
        <p className="mb-4 text-xs text-gray-500">Dollars underpaid and dollars recovered, for each plan</p>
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
              width={118}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip formatter={tooltipFormatter} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Underpaid" fill="#93c5fd" radius={[0, 3, 3, 0]} />
            <Bar dataKey="Recovered" fill="#2563eb" radius={[0, 3, 3, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

    </div>
  );
}
