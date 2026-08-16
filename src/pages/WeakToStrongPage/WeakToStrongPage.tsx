import { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import DatePicker from '@/components/ui/date-picker';
import { ChevronUp, ChevronDown, ChevronRight, RefreshCw, Search, TrendingUp, TrendingDown, Filter, Zap, Flame, Building2, Target, History, CheckCircle2, AlertCircle, MinusCircle, BarChart3, AlertTriangle, Database, CalendarClock, Sparkles } from 'lucide-react';
import { useFetchData, fetchWeakToStrongPrediction, fetchSentimentTodayData, fetchMarketOverview, fetchHistoryBacktest, type PredictCondition, type HistoryBacktestItem, type FilteredStock, type FilterReason, getLatestTradingDay, type WeakToStrongDebugInfo } from '@/services/quoteApi';
import DebugPanel from './DebugPanel';
import AutoLearnPanel from './AutoLearnPanel';
import { scopedStorage } from '@lark-apaas/client-toolkit-lite';
import type { PredictedStock } from '@/services/quoteApi';
import { CHART_COLORS } from '@/lib/chart-colors';

type SortKey = 'predictScore' | 'turnoverRate' | 'volumeRatio' | 'floatMarketCap' | 'openBoardCount';
type SortDir = 'asc' | 'desc';

export default function WeakToStrongPage() {
  const [activeTab, setActiveTab] = useState<'today' | 'history'>('today');
  const [keyword, setKeyword] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>(getLatestTradingDay(0));

  // 获取市场情绪和大盘涨跌，用于预测算法输入
  const { data: sentimentToday } = useFetchData(() => fetchSentimentTodayData(), [], true);
  const { data: marketOverview } = useFetchData(() => fetchMarketOverview(), [], true);

  const marketChange = marketOverview?.indices?.[0]?.changePercent ?? 0;
  const sentimentScore = sentimentToday?.sentimentScore ?? 50;

  const { data: predictionData, loading, refresh } = useFetchData(
    () => fetchWeakToStrongPrediction(sentimentScore, marketChange, false, selectedDate),
    [sentimentScore, marketChange, selectedDate],
    true
  );

  const { data: historyData, loading: historyLoading } = useFetchData(
    () => fetchHistoryBacktest(),
    [],
    true
  );

  const successList = predictionData?.successList || [];
  const candidateList = predictionData?.candidateList || [];
  const filteredCount = predictionData?.candidateFilteredCount || 0;
  const debugInfo = (predictionData as any)?.debugInfo as WeakToStrongDebugInfo | undefined;

  const filteredList = (predictionData as any)?.candidateFilteredList as FilteredStock[] || [];
  const successFilteredCount = predictionData?.successFilteredCount || 0;
  const successFilteredList = (predictionData as any)?.successFilteredList as FilteredStock[] || [];
  const useMockFallback = (predictionData as any)?.useMockFallback as boolean;
  const todayDate = (predictionData as any)?.today as string;
  const yesterdayDate = (predictionData as any)?.yesterday as string;
  const [showFiltered, setShowFiltered] = useState(false);
  const [showSuccessFiltered, setShowSuccessFiltered] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-6 md:py-8 lg:px-8">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
               <span className="text-[hsl(42_90%_58%)]">弱转强</span>选股
             </h1>
             <p className="mt-1 text-sm text-muted-foreground">
               {formatDateCN(yesterdayDate)} 烂板 → {formatDateCN(todayDate)} 转强 · 基于真实行情数据与算法模型预测
             </p>
            {!loading && (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Database className="size-3" />
                  数据来源：{useMockFallback ? '演示数据' : '东方财富涨停池 + 腾讯实时行情'}
                </span>
                {!useMockFallback && (
                  <span className="text-[#f59e0b]">
                    当前为非交易时段，显示最近交易日数据
                  </span>
                )}
              </div>
            )}
          </div>
          {!loading && (
             <div className="flex flex-col items-end gap-2">
               <div className="flex items-center gap-2">
                 <DatePicker value={selectedDate} onChange={setSelectedDate} maxDaysBack={30} />
                 <button
                   onClick={() => refresh()}
                   className="flex items-center gap-1.5 rounded-md border border-border/40 bg-card/40 px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                 >
                   <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
                   刷新
                 </button>
               </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 rounded-md border border-border/40 bg-card/40 px-2.5 py-1 text-[11px] text-muted-foreground">
                    <CalendarClock className="size-3.5" />
                    <span>交易日：{formatDateCN(todayDate)}  ·  上一交易日：{formatDateCN(yesterdayDate)}</span>
                  </div>
                  <div className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] ${
                    useMockFallback
                      ? 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fbbf24]'
                      : 'border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_58%)]/10 text-[hsl(42_90%_58%)]'
                  }`}>
                    {useMockFallback ? (
                      <>
                        <Sparkles className="size-3.5" />
                        <span>演示数据</span>
                      </>
                    ) : (
                      <>
                        <Database className="size-3.5" />
                        <span>真实行情数据</span>
                      </>
                    )}
                  </div>
                </div>
             </div>
           )}
        </div>

        <AutoLearnPanel onRecalcRisk={() => refresh()} />

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'today' | 'history')}>
          <div className="mb-4 flex items-center justify-between">
            <TabsList className="bg-card/40">
              <TabsTrigger value="today">今日预测</TabsTrigger>
              <TabsTrigger value="history">历史回测</TabsTrigger>
            </TabsList>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜索代码/名称"
                  className="h-8 w-36 rounded-md border border-border/50 bg-card/40 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-[hsl(42_90%_58%)]/50 focus:outline-none"
                />
              </div>
              <button
                onClick={refresh}
                disabled={loading}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-border/50 bg-card/40 text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <TabsContent value="today" className="mt-0">
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border/50 bg-card/40 py-20">
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <RefreshCw className="size-4 animate-spin text-primary" />
                  <span>正在获取数据...</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  正在从行情接口拉取涨停池与炸板池数据
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* 左列：已弱转强成功 */}
                <StockListPanel
                  title="今日已弱转强成功"
                  subtitle="昨日烂板 → 今日继续涨停"
                  accentColor="up"
                  icon={Flame}
                  count={successList.length}
                  stocks={filterStocks(successList, keyword)}
                  type="success"
                  emptyText="暂无已转强成功标的"
                  filteredCount={successFilteredCount}
                  filteredList={successFilteredList}
                  showFiltered={showSuccessFiltered}
                  onToggleFiltered={() => setShowSuccessFiltered(!showSuccessFiltered)}
                />

                {/* 右列：预测次日弱转强 */}
                <StockListPanel
                  title="今日弱转强候选 · 预测次日转强"
                  subtitle={`已过滤 ${filteredCount} 只不符合条件股票`}
                  accentColor="warn"
                  icon={Target}
                  count={candidateList.length}
                  stocks={filterStocks(candidateList, keyword)}
                  type="candidate"
                  emptyText="暂无符合条件的候选"
                  filteredCount={filteredCount}
                  filteredList={filteredList}
                  showFiltered={showFiltered}
                  onToggleFiltered={() => setShowFiltered(!showFiltered)}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="history" className="mt-0">
            {historyLoading ? (
              <div className="h-[400px] animate-pulse rounded-lg border border-border/50 bg-card/40" />
            ) : (
              <HistoryBacktestSection data={historyData || []} />
            )}
          </TabsContent>
        </Tabs>

        {activeTab === 'today' && <DebugPanel debugInfo={debugInfo} />}
      </main>
    </div>
  );
}

function filterStocks(list: PredictedStock[], keyword: string): PredictedStock[] {
  if (!keyword.trim()) return list;
  const kw = keyword.trim().toLowerCase();
  return list.filter((s) => s.code.includes(kw) || s.name.toLowerCase().includes(kw));
}

// YYYYMMDD → YYYY-MM-DD 展示
function formatDateCN(d?: string): string {
  if (!d || d.length !== 8) return '--';
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

// 过滤原因中文标签
function filterReasonLabel(reason: FilterReason): string {
  switch (reason) {
    case 'bad_news':
      return '利空公告';
    case 'market_cap_small':
      return '市值过小(<20亿)';
    case 'market_cap_large':
      return '市值过大(>300亿)';
    case 'price_low':
      return '股价过低(<4元)';
    case 'st_stock':
      return 'ST股票';
    case 'star_market':
      return '科创板股票';
    case 'gem_market':
      return '创业板股票';
    case 'other_board':
      return '非主板股票';
    case 'insufficient_limit_up':
      return '近期涨停不足(<2次)';
    case 'late_limit_up':
      return '尾盘拉升(14:35后封板)';
    case 'early_sealed':
      return '9:40后未开板';
    default:
      return reason;
  }
}

interface StockListPanelProps {
  title: string;
  subtitle: string;
  accentColor: 'up' | 'down' | 'warn' | 'normal';
  icon: React.ComponentType<{ className?: string }>;
  count: number;
  stocks: PredictedStock[];
  type: 'success' | 'candidate';
  emptyText: string;
  filteredCount?: number;
  filteredList?: FilteredStock[];
  showFiltered?: boolean;
  onToggleFiltered?: () => void;
}

function StockListPanel({ title, subtitle, accentColor, icon: Icon, count, stocks, type, emptyText, filteredCount = 0, filteredList = [], showFiltered = false, onToggleFiltered }: StockListPanelProps) {
  const navigate = useNavigate();
  const [sortKey, setSortKey] = useState<SortKey>('predictScore');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const toggleExpand = useCallback((code: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });
  }, []);

  const handleViewDetail = useCallback((code: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(`/stock/${code}`, { state: { source: 'weak_to_strong' } });
  }, [navigate]);

  const sorted = useMemo(() => {
    return [...stocks].sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortDir === 'desc' ? -diff : diff;
    });
  }, [stocks, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const accentColorMap = {
    up: 'text-[#ef4444] border-[#ef4444]/30 bg-[#ef4444]/10',
    down: 'text-[#22c55e] border-[#22c55e]/30 bg-[#22c55e]/10',
    warn: 'text-[#f59e0b] border-[#f59e0b]/30 bg-[#f59e0b]/10',
    normal: 'text-foreground border-border/50 bg-card/50',
  };

  const SortHeader = ({ label, field }: { label: string; field: SortKey }) => (
    <button
      onClick={() => handleSort(field)}
      className="flex items-center gap-0.5 hover:text-foreground"
    >
      {label}
      {sortKey === field ? (
        sortDir === 'desc' ? (
          <ChevronDown className="size-3 text-[hsl(42_90%_58%)]" />
        ) : (
          <ChevronUp className="size-3 text-[hsl(42_90%_58%)]" />
        )
      ) : null}
    </button>
  );

  return (
    <div className="overflow-hidden rounded-lg border border-border/50 bg-card/40 backdrop-blur-sm">
      {/* 头部 */}
      <div className="border-b border-border/40 bg-muted/20 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className={`size-4 ${accentColorMap[accentColor].split(' ')[0]}`} />
            <h3 className="text-sm font-semibold">{title}</h3>
            <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${accentColorMap[accentColor]}`}>
              {count}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {filteredCount > 0 && onToggleFiltered && (
              <button
                onClick={onToggleFiltered}
                className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-[hsl(42_90%_58%)]"
              >
                <AlertTriangle className="size-3" />
                <span>{filteredCount} 只被过滤</span>
                <ChevronRight className={`size-3 transition-transform ${showFiltered ? 'rotate-90' : ''}`} />
              </button>
            )}
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <Filter className="size-3" />
              <span>{subtitle}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 表格 */}
      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/20 text-[11px] text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">代码</th>
              <th className="px-3 py-2 text-left font-medium">名称</th>
              {type === 'success' && (
                <>
                  <th className="px-3 py-2 text-left font-medium">转强类型</th>
                  <th className="px-3 py-2 text-left font-medium">昨日形态</th>
                  <th className="px-3 py-2 text-left font-medium">涨停时间</th>
                  <th className="px-3 py-2 text-center font-medium">连板</th>
                </>
              )}
              {type === 'candidate' && (
                <>
                  <th className="px-3 py-2 text-left font-medium">转强类型</th>
                  <th className="px-3 py-2 text-left font-medium">烂板类型</th>
                  <th className="px-3 py-2 text-center font-medium">开板</th>
                  <th className="px-3 py-2 text-right font-medium">
                    <SortHeader label="换手" field="turnoverRate" />
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    <SortHeader label="量比" field="volumeRatio" />
                  </th>
                  <th className="px-3 py-2 text-right font-medium hidden md:table-cell">流通市值</th>
                </>
              )}
              <th className="px-3 py-2 text-left font-medium hidden lg:table-cell">板块</th>
              <th className="px-3 py-2 text-center font-medium">风险</th>
              <th className="px-3 py-2 text-right font-medium">
                <SortHeader label={type === 'success' ? '评分' : '预测分'} field="predictScore" />
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((stock) => (
              <>
                <tr
                  key={stock.code}
                  onClick={() => toggleExpand(stock.code)}
                  className="cursor-pointer border-t border-border/30 transition-colors hover:bg-[hsl(42_90%_58%)]/5"
                >
                  <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{stock.code}</td>
                  <td className="px-3 py-2 font-medium">{stock.name}</td>
                  {type === 'success' && (
                    <>
                      <td className="px-3 py-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] ${getStrengthenTypeColor(stock.strengthenType)}`}>
                          {getStrengthenTypeLabel(stock.strengthenType)}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`rounded border px-1 py-0.5 text-[10px] ${getBadBoardColor(stock.badBoardType)}`}>
                          {getBadBoardLabel(stock.badBoardType)}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">{stock.highLimitTime || '--'}</td>
                      <td className="px-3 py-2 text-center">
                        <span className="rounded bg-[#a855f7]/15 px-1.5 py-0.5 text-[10px] text-[#a855f7]">
                          {stock.consecutiveBoards}板
                        </span>
                      </td>
                    </>
                  )}
                  {type === 'candidate' && (
                    <>
                      <td className="px-3 py-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] ${getStrengthenTypeColor(stock.strengthenType)}`}>
                          {getStrengthenTypeLabel(stock.strengthenType)}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`rounded border px-1 py-0.5 text-[10px] ${getBadBoardColor(stock.badBoardType)}`}>
                          {getBadBoardLabel(stock.badBoardType)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className="font-mono text-[#f59e0b]">{stock.openBoardCount}次</span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {stock.turnoverRate.toFixed(1)}%
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {stock.volumeRatio.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums hidden md:table-cell">
                        {stock.floatMarketCap.toFixed(0)}亿
                      </td>
                    </>
                  )}
                  <td className="px-3 py-2 text-[11px] text-muted-foreground hidden lg:table-cell">
                    <span className="flex items-center gap-1">
                      <Building2 className="size-3 opacity-50" />
                      {stock.industry || '--'}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {stock.riskAssessment ? (
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          stock.riskAssessment.riskLevel === 'extreme'
                            ? 'border-[hsl(0_75%_35%)] bg-[hsl(0_75%_12%)] text-[hsl(0_85%_65%)]'
                            : stock.riskAssessment.riskLevel === 'high'
                              ? 'border-[hsl(30_90%_35%)] bg-[hsl(30_90%_12%)] text-[hsl(30_95%_65%)]'
                              : stock.riskAssessment.riskLevel === 'medium'
                                ? 'border-[hsl(42_70%_35%)] bg-[hsl(42_90%_15%)] text-[hsl(42_90%_68%)]'
                                : 'border-[hsl(145_65%_28%)] bg-[hsl(145_65%_10%)] text-[hsl(145_70%_58%)]'
                        }`}
                      >
                        {stock.riskAssessment.riskLevel === 'extreme' ? '极高' :
                         stock.riskAssessment.riskLevel === 'high' ? '高风险' :
                         stock.riskAssessment.riskLevel === 'medium' ? '中风险' : '低风险'}
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">--</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono font-bold tabular-nums ${
                        stock.predictScore >= 85
                          ? 'text-[#ef4444]'
                          : stock.predictScore >= 75
                            ? 'text-[#f59e0b]'
                            : stock.predictScore >= 65
                              ? 'text-[hsl(42_90%_58%)]'
                              : 'text-muted-foreground'
                      }`}
                    >
                      {stock.predictScore}
                      <ChevronDown
                        className={`size-3 transition-transform ${expandedRows.has(stock.code) ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </td>
                </tr>
                {expandedRows.has(stock.code) && (
                <tr className="bg-muted/20">
                  <td colSpan={type === 'success' ? 10 : 12} className="px-3 py-2.5">
                      <div className="pl-4">
                        <div className="mb-1.5 flex items-center gap-2">
                          <span className="text-[11px] font-medium text-[hsl(42_90%_58%)]">入选条件</span>
                          {stock.conditions.map((c) => (
                            <ConditionTag key={c} condition={c} />
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                          {type === 'candidate' && (
                            <>
                              <span>当前价：<span className="font-mono text-foreground">{stock.currentPrice.toFixed(2)}</span></span>
                              <span>流通市值：<span className="font-mono text-foreground">{stock.floatMarketCap.toFixed(1)}亿</span></span>
                            </>
                          )}
                          <span>换手率：<span className="font-mono text-foreground">{stock.turnoverRate.toFixed(1)}%</span></span>
                          <span>量比：<span className="font-mono text-foreground">{stock.volumeRatio.toFixed(2)}</span></span>
                          <span>连板：<span className="font-mono text-foreground">{stock.consecutiveBoards}板</span></span>
                          <span>开板次数：<span className="font-mono text-foreground">{stock.openBoardCount}次</span></span>
                          {stock.similarityScore !== undefined && (
                            <span className="flex items-center gap-1">
                              历史相似度：
                              <span className="font-mono font-semibold text-[hsl(42_90%_58%)]">{stock.similarityScore}分</span>
                              <span className="text-muted-foreground">（算法已加权）</span>
                            </span>
                          )}
                        </div>
                          {stock.topSimilarCases && stock.topSimilarCases.length > 0 && (
                            <div className="mt-2">
                              <div className="mb-1 text-[11px] font-medium text-[hsl(42_90%_58%)]/80">相似历史成功案例</div>
                              <div className="flex flex-wrap gap-1.5">
                                {stock.topSimilarCases.map((c) => (
                                  <span
                                    key={c.code}
                                    className="inline-flex items-center gap-1 rounded border border-border/40 bg-muted/30 px-2 py-0.5 text-[10px]"
                                  >
                                    <span className="font-medium text-foreground">{c.name}</span>
                                    <span className="font-mono text-muted-foreground">{c.code}</span>
                                    <span className="font-mono text-[hsl(42_90%_58%)]">{c.similarity}%</span>
                                    <span className="text-[#ef4444]">+{c.fiveDayChange.toFixed(0)}%</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* ===== 风险评估模块 ===== */}
                          {stock.riskAssessment && (
                            <div className="mt-3 rounded-md border border-border/40 bg-card/40 p-3">
                              <div className="mb-2 flex items-center justify-between">
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                                  <AlertTriangle className={`size-3.5 ${
                                    stock.riskAssessment.riskLevel === 'extreme' || stock.riskAssessment.riskLevel === 'high'
                                      ? 'text-[hsl(0_75%_55%)]'
                                      : stock.riskAssessment.riskLevel === 'medium'
                                        ? 'text-[hsl(42_90%_58%)]'
                                        : 'text-[hsl(145_65%_48%)]'
                                  }`} />
                                  风险评估
                                  <span className={`ml-1 inline-flex items-center rounded border px-1 py-0.5 text-[10px] font-medium ${
                                    stock.riskAssessment.riskLevel === 'extreme'
                                      ? 'border-[hsl(0_75%_35%)] bg-[hsl(0_75%_12%)] text-[hsl(0_85%_65%)]'
                                      : stock.riskAssessment.riskLevel === 'high'
                                        ? 'border-[hsl(30_90%_35%)] bg-[hsl(30_90%_12%)] text-[hsl(30_95%_65%)]'
                                        : stock.riskAssessment.riskLevel === 'medium'
                                          ? 'border-[hsl(42_70%_35%)] bg-[hsl(42_90%_15%)] text-[hsl(42_90%_68%)]'
                                          : 'border-[hsl(145_65%_28%)] bg-[hsl(145_65%_10%)] text-[hsl(145_70%_58%)]'
                                  }`}>
                                    {stock.riskAssessment.riskLevel === 'extreme' ? '极高风险' :
                                     stock.riskAssessment.riskLevel === 'high' ? '高风险' :
                                     stock.riskAssessment.riskLevel === 'medium' ? '中等风险' : '低风险'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                                  <span className="flex items-center gap-1">
                                    <span className="text-[hsl(42_90%_58%)]">正相似度</span>
                                    <span className="font-mono font-semibold text-foreground">{stock.riskAssessment.positiveSimilarity}%</span>
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <span className="text-[hsl(0_75%_55%)]">负相似度</span>
                                    <span className="font-mono font-semibold text-foreground">{stock.riskAssessment.failureSimilarity}%</span>
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <span>风险收益比</span>
                                    <span className={`font-mono font-semibold ${
                                      stock.riskAssessment.riskRewardRatio >= 3 ? 'text-[hsl(145_65%_48%)]' :
                                      stock.riskAssessment.riskRewardRatio >= 1.5 ? 'text-[hsl(42_90%_58%)]' :
                                      'text-[hsl(0_75%_55%)]'
                                    }`}>{stock.riskAssessment.riskRewardRatio}</span>
                                  </span>
                                </div>
                              </div>

                              {/* 风险因素列表 */}
                              {stock.riskAssessment.riskFactors.length > 0 && (
                                <div className="mb-2">
                                  <div className="mb-1 text-[10px] font-medium text-muted-foreground">风险因素（共 {stock.riskAssessment.riskFactors.length} 项，扣 {stock.riskAssessment.penaltyPoints} 分）</div>
                                  <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
                                    {stock.riskAssessment.riskFactors.slice(0, 6).map((f) => (
                                      <div key={f.factor} className="flex items-start gap-1.5 rounded border border-border/30 bg-muted/20 px-2 py-1 text-[10px]">
                                        <span className={`mt-0.5 shrink-0 rounded px-1 py-px text-[9px] font-medium ${
                                          f.severity === 'high'
                                            ? 'bg-[hsl(0_75%_12%)] text-[hsl(0_85%_65%)]'
                                            : f.severity === 'medium'
                                              ? 'bg-[hsl(30_90%_12%)] text-[hsl(30_95%_65%)]'
                                              : 'bg-[hsl(42_90%_15%)] text-[hsl(42_90%_68%)]'
                                        }`}>
                                          -{f.penalty.toFixed(0)}分
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <div className="font-medium text-foreground">{f.factor}</div>
                                          <div className="text-muted-foreground">{f.description}</div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 相似失败案例 */}
                              {stock.riskAssessment.topSimilarFailures.length > 0 && (
                                <div className="mb-2">
                                  <div className="mb-1 text-[10px] font-medium text-muted-foreground">历史失败案例参考</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {stock.riskAssessment.topSimilarFailures.map((f) => (
                                      <span
                                        key={f.code}
                                        className="inline-flex items-center gap-1 rounded border border-[hsl(0_75%_35%)]/40 bg-[hsl(0_75%_8%)] px-2 py-0.5 text-[10px]"
                                      >
                                        <span className="font-medium text-foreground">{f.name}</span>
                                        <span className="font-mono text-muted-foreground">{f.code}</span>
                                        <span className="font-mono text-[hsl(0_75%_55%)]">{f.similarity}%</span>
                                        <span className="text-[hsl(145_65%_48%)]">{f.nextDayChange > 0 ? '+' : ''}{f.nextDayChange.toFixed(1)}%</span>
                                        <span className="text-muted-foreground">{f.failureType === 'trap' ? '诱多' : '失败'}</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 风险提示语 */}
                              <div className={`rounded border px-2 py-1.5 text-[10px] leading-relaxed ${
                                stock.riskAssessment.riskLevel === 'extreme' || stock.riskAssessment.riskLevel === 'high'
                                  ? 'border-[hsl(0_75%_35%)] bg-[hsl(0_75%_8%)] text-[hsl(0_85%_75%)]'
                                  : stock.riskAssessment.riskLevel === 'medium'
                                    ? 'border-[hsl(42_70%_35%)] bg-[hsl(42_90%_10%)] text-[hsl(42_90%_75%)]'
                                    : 'border-[hsl(145_65%_28%)] bg-[hsl(145_65%_8%)] text-[hsl(145_70%_65%)]'
                              }`}>
                                <span className="font-semibold">提示：</span>{stock.riskAssessment.warningText}
                              </div>

                              {/* 自动学习案例匹配 */}
                              {stock.riskAssessment.collectedCasesEnabled !== undefined && (
                                <div className="mt-2 rounded-md border border-primary/30 bg-primary/5 p-2">
                                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-primary">
                                    <Sparkles className="size-3" />
                                    自动学习案例匹配
                                    {stock.riskAssessment.collectedCasesEnabled ? (
                                      <span className="ml-auto rounded border border-[#22c55e]/40 bg-[#22c55e]/10 px-1.5 py-px text-[9px] text-[#22c55e]">
                                        已应用评分
                                      </span>
                                    ) : (
                                      <span className="ml-auto rounded border border-border/40 bg-muted/30 px-1.5 py-px text-[9px] text-muted-foreground">
                                        样本不足未启用
                                      </span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-3 gap-3 text-center">
                                    <MatchBarMini
                                      label="诱多案例"
                                      value={stock.riskAssessment.collectedLureSimilarity ?? 0}
                                      count={stock.riskAssessment.collectedLureCount ?? 0}
                                      color="#fbbf24"
                                    />
                                    <MatchBarMini
                                      label="正样本"
                                      value={stock.riskAssessment.collectedPositiveSimilarity ?? 0}
                                      count={stock.riskAssessment.collectedPositiveCount ?? 0}
                                      color="#ef4444"
                                    />
                                    <MatchBarMini
                                      label="负样本"
                                      value={stock.riskAssessment.collectedNegativeSimilarity ?? 0}
                                      count={stock.riskAssessment.collectedNegativeCount ?? 0}
                                      color="#22c55e"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                         <div className="mt-2 flex justify-end">
                           <button
                             onClick={(e) => handleViewDetail(stock.code, e)}
                             className="inline-flex items-center gap-1 rounded-md border border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_58%)]/10 px-2.5 py-1 text-[11px] font-medium text-[hsl(42_90%_58%)] hover:bg-[hsl(42_90%_58%)]/20"
                           >
                             查看详情
                             <ChevronRight className="size-3" />
                           </button>
                         </div>
                      </div>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      </div>

      {sorted.length === 0 && (
        <div className="py-10 text-center text-xs text-muted-foreground">{emptyText}</div>
      )}

      {/* 被过滤股票列表（可展开） */}
      {showFiltered && filteredList.length > 0 && (
        <div className="border-t border-border/30 bg-muted/10">
          <div className="px-4 py-2">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
              <AlertTriangle className="size-3 text-[#f59e0b]" />
              被一票否决过滤的股票（共 {filteredCount} 只，展示部分）
            </div>
            <div className="space-y-1.5">
              {filteredList.slice(0, 8).map((item) => (
                <div
                  key={item.code}
                  className="rounded-md border border-border/30 bg-card/30 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-muted-foreground">{item.code}</span>
                      <span className="font-medium">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {item.reasons.map((r) => (
                        <span
                          key={r}
                          className="rounded border border-[#ef4444]/30 bg-[#ef4444]/10 px-1.5 py-0.5 text-[10px] text-[#f87171]"
                        >
                          {filterReasonLabel(r)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[10px] text-muted-foreground">
                    <span>市值 {item.floatMarketCap.toFixed(1)}亿</span>
                    <span>股价 {item.currentPrice.toFixed(2)}元</span>
                    {item.firstSealTime && <span>首封 {item.firstSealTime}</span>}
                    {item.lastSealTime && <span>末封 {item.lastSealTime}</span>}
                    {typeof item.openBoardCount === 'number' && <span>炸板 {item.openBoardCount}次</span>}
                  </div>
                </div>
              ))}
              {filteredCount > 8 && (
                <div className="text-center text-[10px] text-muted-foreground">
                  还有 {filteredCount - 8} 只被过滤的股票...
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function getBadBoardLabel(type: string): string {
  const map: Record<string, string> = {
    repeated_open: '反复开板',
    late_close: '尾盘回封',
    failed_close: '未能回封',
  };
  return map[type] || type;
}

function getBadBoardColor(type: string): string {
  const map: Record<string, string> = {
    repeated_open: 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]',
    late_close: 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#f59e0b]',
    failed_close: 'border-[#a855f7]/40 bg-[#a855f7]/10 text-[#a855f7]',
  };
  return map[type] || '';
}

function getStrengthenTypeLabel(type: string): string {
  const map: Record<string, string> = {
    bad_board: '烂板转强',
    high_position_fried: '高位炸板转强',
  };
  return map[type] || '烂板转强';
}

function getStrengthenTypeColor(type: string): string {
  const map: Record<string, string> = {
    bad_board: 'border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_12%)] text-[hsl(42_90%_58%)]',
    high_position_fried: 'border-[#a855f7]/40 bg-[#a855f7]/10 text-[#a855f7]',
  };
  return map[type] || '';
}

// ========== 历史回测部分 ==========
type HistorySortKey = 'score' | 'nextDayChange' | 'threeDayChange' | 'fiveDayChange' | 'tenDayChange' | 'maxGain' | 'badBoardDate';
type HistoryFilter = 'all' | 'success' | 'partial' | 'failed';

function HistoryBacktestSection({ data }: { data: HistoryBacktestItem[] }) {
  const [sortKey, setSortKey] = useState<HistorySortKey>('badBoardDate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [keyword, setKeyword] = useState('');

  // 统计数据
  const stats = useMemo(() => {
    const total = data.length;
    const success = data.filter((d) => d.verified === 'success').length;
    const partial = data.filter((d) => d.verified === 'partial').length;
    const failed = data.filter((d) => d.verified === 'failed').length;
    const successRate = total > 0 ? ((success / total) * 100).toFixed(1) : '0';
    const avgNextDay = total > 0 ? (data.reduce((s, d) => s + d.nextDayChange, 0) / total).toFixed(2) : '0';
    const avgFiveDay = total > 0 ? (data.reduce((s, d) => s + d.fiveDayChange, 0) / total).toFixed(2) : '0';
    const avgMaxGain = total > 0 ? (data.reduce((s, d) => s + d.maxGain, 0) / total).toFixed(2) : '0';
    return { total, success, partial, failed, successRate, avgNextDay, avgFiveDay, avgMaxGain };
  }, [data]);

  const filtered = useMemo(() => {
    let list = data;
    if (filter !== 'all') {
      list = list.filter((d) => d.verified === filter);
    }
    if (keyword.trim()) {
      const kw = keyword.trim().toLowerCase();
      list = list.filter((d) => d.code.includes(kw) || d.name.toLowerCase().includes(kw));
    }
    return [...list].sort((a, b) => {
      let diff = 0;
      if (sortKey === 'badBoardDate') {
        diff = a.badBoardDate.localeCompare(b.badBoardDate);
      } else {
        diff = a[sortKey] - b[sortKey];
      }
      return sortDir === 'desc' ? -diff : diff;
    });
  }, [data, filter, keyword, sortKey, sortDir]);

  const handleSort = (key: HistorySortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const SortHeader = ({ label, field }: { label: string; field: HistorySortKey }) => (
    <button
      onClick={() => handleSort(field)}
      className="flex items-center gap-0.5 hover:text-foreground"
    >
      {label}
      {sortKey === field ? (
        sortDir === 'desc' ? (
          <ChevronDown className="size-3 text-[hsl(42_90%_58%)]" />
        ) : (
          <ChevronUp className="size-3 text-[hsl(42_90%_58%)]" />
        )
      ) : null}
    </button>
  );

  const filterOptions: { value: HistoryFilter; label: string; icon: React.ComponentType<{ className?: string }>; color: string }[] = [
    { value: 'all', label: '全部', icon: History, color: 'text-foreground' },
    { value: 'success', label: '转强成功', icon: CheckCircle2, color: 'text-[#22c55e]' },
    { value: 'partial', label: '部分验证', icon: MinusCircle, color: 'text-[#f59e0b]' },
    { value: 'failed', label: '转强失败', icon: AlertCircle, color: 'text-[#ef4444]' },
  ];

  return (
    <div className="space-y-4">
      {/* 回测统计卡片 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <StatCard label="回测样本" value={stats.total.toString()} unit="只" color="normal" />
        <StatCard label="转强成功率" value={stats.successRate} unit="%" color="success" highlight />
        <StatCard label="次日平均收益" value={stats.avgNextDay} unit="%" color={parseFloat(stats.avgNextDay) >= 0 ? 'up' : 'down'} />
        <StatCard label="5日平均收益" value={stats.avgFiveDay} unit="%" color={parseFloat(stats.avgFiveDay) >= 0 ? 'up' : 'down'} />
        <StatCard label="平均最大涨幅" value={stats.avgMaxGain} unit="%" color="up" />
        <StatCard label="成功/失败" value={`${stats.success}/${stats.failed}`} unit="只" color="normal" />
      </div>

      {/* 筛选区 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/50 bg-card/40 p-3 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterOptions.map((opt) => {
            const Icon = opt.icon;
            const active = filter === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setFilter(opt.value)}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                  active
                    ? 'border-[hsl(42_90%_58%)]/50 bg-[hsl(42_90%_58%)]/10 text-[hsl(42_90%_58%)]'
                    : 'border-border/40 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className={`size-3.5 ${active ? '' : opt.color}`} />
                {opt.label}
              </button>
            );
          })}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索代码/名称"
            className="h-8 w-36 rounded-md border border-border/50 bg-background/50 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-[hsl(42_90%_58%)]/50 focus:outline-none"
          />
        </div>
      </div>

      {/* 回测结果表格 */}
      <div className="overflow-hidden rounded-lg border border-border/50 bg-card/40 backdrop-blur-sm">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/20 text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">
                  <SortHeader label="烂板日期" field="badBoardDate" />
                </th>
                <th className="px-3 py-2 text-left font-medium">代码</th>
                <th className="px-3 py-2 text-left font-medium">名称</th>
                <th className="px-3 py-2 text-left font-medium">烂板类型</th>
                <th className="px-3 py-2 text-right font-medium">换手率</th>
                <th className="px-3 py-2 text-right font-medium">量比</th>
                <th className="px-3 py-2 text-center font-medium">连板</th>
                <th className="px-3 py-2 text-right font-medium">
                  <SortHeader label="评分" field="score" />
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  <SortHeader label="次日" field="nextDayChange" />
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  <SortHeader label="3日" field="threeDayChange" />
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  <SortHeader label="5日" field="fiveDayChange" />
                </th>
                <th className="px-3 py-2 text-right font-medium hidden md:table-cell">
                  <SortHeader label="10日" field="tenDayChange" />
                </th>
                <th className="px-3 py-2 text-right font-medium hidden lg:table-cell">
                  <SortHeader label="最大涨幅" field="maxGain" />
                </th>
                <th className="px-3 py-2 text-center font-medium">验证结果</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr
                  key={`${item.code}-${item.badBoardDate}`}
                  className="border-t border-border/30 transition-colors hover:bg-[hsl(42_90%_58%)]/5"
                >
                  <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{item.badBoardDate}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{item.code}</td>
                  <td className="px-3 py-2 font-medium">{item.name}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded border px-1 py-0.5 text-[10px] ${getBadBoardColor(item.badBoardType)}`}>
                      {getBadBoardLabel(item.badBoardType)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{item.turnoverRate.toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{item.volumeRatio.toFixed(2)}</td>
                  <td className="px-3 py-2 text-center">
                    <span className="rounded bg-[#a855f7]/15 px-1.5 py-0.5 text-[10px] text-[#a855f7]">
                      {item.consecutiveBoards}板
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        item.score >= 85
                          ? 'text-[#ef4444]'
                          : item.score >= 75
                            ? 'text-[#f59e0b]'
                            : 'text-[hsl(42_90%_58%)]'
                      }`}
                    >
                      {item.score}
                    </span>
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${item.nextDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                    {item.nextDayChange >= 0 ? '+' : ''}{item.nextDayChange.toFixed(2)}%
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${item.threeDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                    {item.threeDayChange >= 0 ? '+' : ''}{item.threeDayChange.toFixed(2)}%
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${item.fiveDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                    {item.fiveDayChange >= 0 ? '+' : ''}{item.fiveDayChange.toFixed(2)}%
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums hidden md:table-cell ${item.tenDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                    {item.tenDayChange >= 0 ? '+' : ''}{item.tenDayChange.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#ef4444] hidden lg:table-cell">
                    +{item.maxGain.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-center">
                    <VerifiedBadge verified={item.verified} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <div className="py-10 text-center text-xs text-muted-foreground">暂无符合条件的回测数据</div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, unit, color, highlight }: { label: string; value: string; unit: string; color: 'up' | 'down' | 'success' | 'normal'; highlight?: boolean }) {
  const colorMap = {
    up: 'text-[#ef4444]',
    down: 'text-[#22c55e]',
    success: 'text-[#22c55e]',
    normal: 'text-foreground',
  };
  return (
    <div className={`rounded-lg border p-3 backdrop-blur-sm ${highlight ? 'border-[#22c55e]/40 bg-[#22c55e]/5' : 'border-border/50 bg-card/40'}`}>
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className={`mt-1 text-xl font-bold tabular-nums ${colorMap[color]}`}>
        {value}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{unit}</span>
      </div>
    </div>
  );
}

function VerifiedBadge({ verified }: { verified: HistoryBacktestItem['verified'] }) {
  const config = {
    success: { label: '转强成功', className: 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#4ade80]', icon: CheckCircle2 },
    partial: { label: '部分验证', className: 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fbbf24]', icon: MinusCircle },
    failed: { label: '转强失败', className: 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#f87171]', icon: AlertCircle },
  };
  const cfg = config[verified];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${cfg.className}`}>
      <Icon className="size-3" />
      {cfg.label}
    </span>
  );
}

function ConditionTag({ condition }: { condition: PredictCondition }) {
  const config: Record<string, { label: string; className: string; icon: React.ComponentType<{ className?: string }> }> = {
    sector_weak: { label: '板块弱势', className: 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#4ade80]', icon: TrendingDown },
    market_pressure: { label: '大盘拖累', className: 'border-[#3b82f6]/40 bg-[#3b82f6]/10 text-[#60a5fa]', icon: Zap },
    dragon_head: { label: '龙头属性', className: 'border-[#a855f7]/40 bg-[#a855f7]/10 text-[#c084fc]', icon: Flame },
  };
  const cfg = config[condition];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${cfg.className}`}>
      <Icon className="size-3" />
      {cfg.label}
    </span>
  );
}

function MatchBarMini({
  label,
  value,
  count,
  color,
}: {
  label: string;
  value: number;
  count: number;
  color: string;
}) {
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground">{label}</span>
        <span className="text-[10px] tabular-nums font-medium" style={{ color }}>
          {value.toFixed(0)}%
        </span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${value}%`, backgroundColor: color }}
        />
      </div>
      <div className="mt-0.5 text-[9px] text-muted-foreground">
        {count} 例
      </div>
    </div>
  );
}
