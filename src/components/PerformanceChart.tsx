import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface DataPoint {
  label: string;
  value: number;
  secondary?: number;
}

interface PerformanceChartProps {
  title: string;
  subtitle?: string;
  data: DataPoint[];
  unit?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  color?: string;
}

export const PerformanceChart: React.FC<PerformanceChartProps> = ({
  title,
  subtitle,
  data,
  unit = '',
  primaryLabel = 'Valor',
  secondaryLabel,
  color = 'var(--titan-primary)',
}) => {
  const safeId = title.replace(/[^a-zA-Z0-9]/g, '_');

  return (
    <div
      className="rounded-2xl border border-white/10 p-5 space-y-4"
      style={{ backgroundColor: 'var(--titan-surface)' }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          {subtitle && <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>}
        </div>
        {data.length > 0 && (
          <span className="font-mono-tabular text-sm font-bold text-white">
            {data[data.length - 1].value}
            {unit}
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-zinc-500">
          Sin registros suficientes todavía.
        </div>
      ) : (
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id={`grad_${safeId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#9CA3AF', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#9CA3AF', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                domain={['auto', 'auto']}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0A0B0E',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#F4F4F5',
                }}
              />
              <Area
                type="monotone"
                dataKey="value"
                name={`${primaryLabel}${unit ? ` (${unit})` : ''}`}
                stroke={color}
                strokeWidth={2.2}
                fillOpacity={1}
                fill={`url(#grad_${safeId})`}
              />
              {secondaryLabel && (
                <Area
                  type="monotone"
                  dataKey="secondary"
                  name={secondaryLabel}
                  stroke="#38BDF8"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
