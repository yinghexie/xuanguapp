import { TrendingUp, TrendingDown, Activity, Zap, Flame, RefreshCw } from 'lucide-react';
import { useFetchData, fetchMarketOverview, isTradingHours } from '@/services/quoteApi';
import type { IMarketOverview } from '@/data/marketdata';

export default function MarketOverviewSection() {
  const { data, loading, error, refresh, lastUpdate } = useFetchData<IMarketOverview>(
    () => fetchMarketOverview(),
    [],
    true
  );

  const today = data || { indices: [], upCount: 0, downCount: 0, limitUpCount: 0, limitDownCount: 0, friedBoardRate: 0, date: '' };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">
          <span className="mr-2 text-[hsl(42_90%_58%)]">◆</span>
          今日市场概览
          <span className="ml-2 text-xs font-normal text-muted-foreground">{today.date}</span>
        </h2>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <span className={`h-1.5 w-1.5 rounded-full ${isTradingHours() ? 'animate-pulse bg-[hsl(130_54%_42%)]' : 'bg-[#64748b]'}`}></span>
            <span>{isTradingHours() ? '交易中 · 实时行情' : '已收盘'}</span>
          </div>
          {lastUpdate && (
            <span className="hidden text-[11px] text-muted-foreground md:inline">
              更新于 {lastUpdate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button
            onClick={refresh}
            disabled={loading}
            className="flex size-7 items-center justify-center rounded-md border border-border/50 bg-card/50 text-muted-foreground transition-colors hover:border-[hsl(42_90%_58%)]/30 hover:text-foreground disabled:opacity-50"
            title="刷新数据"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 三大指数 */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {loading
          ? Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg border border-border/50 bg-card/40" />
            ))
          : today.indices.map((idx) => {
              const isUp = idx.change >= 0;
              return (
                <div
                  key={idx.name}
                  className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm"
                >
                  <div className="text-xs text-muted-foreground">{idx.name}</div>
                  <div
                    className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                      isUp ? 'text-[#ef4444]' : 'text-[#22c55e]'
                    }`}
                  >
                    {idx.value.toFixed(2)}
                  </div>
                  <div
                    className={`mt-0.5 flex items-center gap-1 font-mono text-xs tabular-nums ${
                      isUp ? 'text-[#ef4444]' : 'text-[#22c55e]'
                    }`}
                  >
                    {isUp ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
                    {isUp ? '+' : ''}
                    {idx.change.toFixed(2)}
                    <span className="ml-1">
                      ({isUp ? '+' : ''}
                      {idx.changePercent.toFixed(2)}%)
                    </span>
                  </div>
                </div>
              );
            })}
      </div>

      {/* 核心指标 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <MetricCard label="上涨家数" value={today.upCount.toLocaleString()} color="up" icon={TrendingUp} loading={loading} />
        <MetricCard label="下跌家数" value={today.downCount.toLocaleString()} color="down" icon={TrendingDown} loading={loading} />
        <MetricCard label="涨停数" value={today.limitUpCount.toString()} color="up" icon={Flame} loading={loading} />
        <MetricCard label="跌停数" value={today.limitDownCount.toString()} color="down" icon={Zap} loading={loading} />
        <MetricCard
          label="炸板率"
          value={`${today.friedBoardRate.toFixed(1)}%`}
          color={today.friedBoardRate > 35 ? 'warn' : 'normal'}
          icon={Activity}
          loading={loading}
        />
      </div>

      {error && (
        <div className="rounded-lg border border-[#ef4444]/30 bg-[#ef4444]/5 p-3 text-xs text-[#fca5a5]">
          数据加载失败：{error}。已展示备用数据，点击右上角刷新重试。
        </div>
      )}
    </div>
  );
}

interface MetricCardProps {
  label: string;
  value: string;
  color: 'up' | 'down' | 'warn' | 'normal';
  icon: React.ComponentType<{ className?: string }>;
  loading: boolean;
}

function MetricCard({ label, value, color, icon: Icon, loading }: MetricCardProps) {
  const colorMap = {
    up: 'text-[#ef4444]',
    down: 'text-[#22c55e]',
    warn: 'text-[#f59e0b]',
    normal: 'text-foreground',
  };

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/50 bg-card/40 p-3">
      <div className={`flex size-9 shrink-0 items-center justify-center rounded-md bg-card/60 ${colorMap[color]}`}>
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        {loading ? (
          <div className="mt-1 h-5 w-16 animate-pulse rounded bg-card/60" />
        ) : (
          <div className={`font-mono text-lg font-bold tabular-nums ${colorMap[color]}`}>
            {value}
          </div>
        )}
      </div>
    </div>
  );
}
