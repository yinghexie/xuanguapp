import MarketOverviewSection from './sections/MarketOverviewSection';
import TopCandidatesSection from './sections/TopCandidatesSection';
import SentimentGaugeSection from './sections/SentimentGaugeSection';
import RecentNodesSection from './sections/RecentNodesSection';
import { Clock } from 'lucide-react';
import { useFetchData, fetchMarketOverview, isTradingHours } from '@/services/quoteApi';

export default function OverviewPage() {
  const { lastUpdate } = useFetchData(() => fetchMarketOverview(), [], true);

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6 md:py-8 lg:px-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              <span className="text-[hsl(42_90%_58%)]">市场</span>概览
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              实时大盘走势 · 情绪周期监控 · 弱转强模型选股
            </p>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-border/50 bg-card/40 px-3 py-1.5 text-xs text-muted-foreground md:flex">
            <Clock className="size-3" />
            <span>{isTradingHours() ? '交易时间 · 实时更新' : '已收盘 · 当日数据'}</span>
            {lastUpdate && (
              <span className="font-mono tabular-nums">
                · {lastUpdate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>
        </div>

        {/* 市场概览 */}
        <section className="mb-6">
          <MarketOverviewSection />
        </section>

        {/* 下方两栏：候选列表 + 情绪 */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <TopCandidatesSection />
          </div>
          <div className="space-y-6">
            <SentimentGaugeSection />
            <RecentNodesSection />
          </div>
        </section>

        <p className="mt-10 text-center text-xs text-muted-foreground/70">
          数据仅供演示，实盘请对接券商行情接口
        </p>
      </main>
    </div>
  );
}
