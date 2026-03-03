'use client';

interface SummaryCardProps {
  label: string;
  value: string;
  delta?: string;
  variant?: 'default' | 'success' | 'warning' | 'danger';
}

const VARIANT_STYLES = {
  default: {
    border: 'border-gray-200',
    bg: 'bg-white',
    value: 'text-gray-900',
    delta: 'text-gray-500',
  },
  success: {
    border: 'border-emerald-200',
    bg: 'bg-emerald-50',
    value: 'text-emerald-700',
    delta: 'text-emerald-600',
  },
  warning: {
    border: 'border-amber-200',
    bg: 'bg-amber-50',
    value: 'text-amber-700',
    delta: 'text-amber-600',
  },
  danger: {
    border: 'border-red-200',
    bg: 'bg-red-50',
    value: 'text-red-700',
    delta: 'text-red-600',
  },
} as const;

export default function SummaryCard({ label, value, delta, variant = 'default' }: SummaryCardProps) {
  const styles = VARIANT_STYLES[variant];

  return (
    <div className={`rounded-lg border ${styles.border} ${styles.bg} p-5 shadow-sm`}>
      <p className="text-sm font-medium text-gray-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${styles.value}`}>{value}</p>
      {delta && (
        <p className={`mt-1 text-xs ${styles.delta}`}>{delta}</p>
      )}
    </div>
  );
}
