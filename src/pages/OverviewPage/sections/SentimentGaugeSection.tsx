import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { CHART_COLORS } from '@/lib/chart-colors';
import { useFetchData, fetchSentimentTodayData } from '@/services/quoteApi';
import type { ISentimentDay } from '@/data/sentimentdata';

export default function SentimentGaugeSection() {
  const { data, loading } = useFetchData<ISentimentDay>(
    () => fetchSentimentTodayData(),
    [],
    true
  );

  const score = data?.sentimentScore ?? 50;
  const stage = data?.stage ?? 'startup';
  const latest = data;

  const STAGE_LABEL: Record<string, { label: string; color: string }> = {
    ice_point: { label: '冰点期', color: CHART_COLORS.blue },
    startup: { label: '启动期', color: '#4ade80' },
    climax: { label: '高潮期', color: CHART_COLORS.gold },
    ebb: { label: '退潮期', color: CHART_COLORS.up },
  };
  const status = STAGE_LABEL[stage];

  const option: EChartsOption = {
    series: [
      {
        type: 'gauge',
        startAngle: 210,
        endAngle: -30,
        min: 0,
        max: 100,
        splitNumber: 10,
        progress: {
          show: true,
          width: 14,
          itemStyle: {
            color: status.color,
          },
        },
        pointer: {
          show: true,
          length: '60%',
          width: 4,
          itemStyle: {
            color: status.color,
          },
        },
        axisLine: {
          lineStyle: {
            width: 14,
              color: [
                [0.2, CHART_COLORS.blue],
                [0.4, '#4ade80'],
                [0.7, CHART_COLORS.gold],
                [1, CHART_COLORS.up],
              ],
          },
        },
        axisTick: {
          distance: -20,
          length: 6,
          lineStyle: {
            color: 'rgba(255,255,255,0.3)',
            width: 1,
          },
        },
        splitLine: {
          distance: -24,
          length: 10,
          lineStyle: {
            color: 'rgba(255,255,255,0.5)',
            width: 2,
          },
        },
        axisLabel: {
          distance: -32,
          color: CHART_COLORS.textSecondary,
          fontSize: 10,
        },
        anchor: {
          show: true,
          showAbove: true,
          size: 12,
          itemStyle: {
            color: status.color,
          },
        },
        title: {
          offsetCenter: [0, '55%'],
          fontSize: 13,
          color: CHART_COLORS.textSecondary,
        },
        detail: {
          valueAnimation: true,
          offsetCenter: [0, '10%'],
          fontSize: 36,
          fontWeight: 'bold',
          color: status.color,
          formatter: '{value}',
        },
        data: [
          {
            value: score,
            name: `${status.label} · ${score}°`,
          },
        ],
      },
    ],
  };

  return (
    <div className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">
        <span className="mr-2 text-[hsl(42_90%_58%)]">◆</span>
        当前情绪温度
      </h2>
      <div className="rounded-lg border border-border/50 bg-card/40 p-2 backdrop-blur-sm">
        {loading ? (
          <div className="h-[260px] animate-pulse" />
        ) : (
          <ReactECharts option={option} theme="dark" className="h-[260px]" />
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <StatMini label="涨停数" value={latest?.limitUpCount ?? 0} color="#ef4444" loading={loading} />
        <StatMini label="跌停数" value={latest?.limitDownCount ?? 0} color="#22c55e" loading={loading} />
        <StatMini label="炸板率" value={`${latest?.friedBoardRate.toFixed(1) ?? 0}%`} color="#f59e0b" loading={loading} />
        <StatMini label="连板高度" value={`${latest?.maxConsecutiveBoard ?? 0}板`} color="#a855f7" loading={loading} />
      </div>
    </div>
  );
}

function StatMini({ label, value, color, loading }: { label: string; value: string | number; color: string; loading: boolean }) {
  return (
    <div className="rounded bg-card/30 p-2 text-center">
      <div className="text-muted-foreground">{label}</div>
      {loading ? (
        <div className="mx-auto mt-1 h-4 w-10 animate-pulse rounded bg-card/60" />
      ) : (
        <div className="font-mono font-bold" style={{ color }}>
          {value}
        </div>
      )}
    </div>
  );
}
