import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Database, CalendarClock, Filter, Flame, Target, AlertTriangle, ChevronRight, ChevronDown, ChevronUp, Sparkles, ArrowRight, RefreshCcw, ShieldAlert, TrendingDown, Gauge, BrainCircuit, Play, BookOpen } from 'lucide-react';
import { FANBAO_FAILURE_STATS } from '@/data/fanbaofailurecases';
import { useFetchData, fetchFanbaoPrediction, fetchSentimentTodayData, fetchMarketOverview, type FilteredStock, type FilterReason, type FanbaoStock, type FanbaoDebugInfo, getLatestTradingDay } from '@/services/quoteApi';
import DatePicker from '@/components/ui/date-picker';
import { scopedStorage } from '@lark-apaas/client-toolkit-lite';
import { toast } from 'sonner';
import { shouldAutoRun, runAutoLearn, getPositiveCases, getNegativeCases, getLastRunDate, getAutoLearnLogs, type AutoLearnLogEntry, type FanbaoCase } from '@/services/fanbaoAutoLearn';
import DebugPanel from './DebugPanel';
import AutoLearnPanel from './AutoLearnPanel';

type SortKey = 'predictScore' | 'turnoverRate' | 'volumeRatio' | 'floatMarketCap';
type SortDir = 'asc' | 'desc';

function formatDateCN(d: string): string {
  if (!d || d.length < 8) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

function formatTime(t: number | string): string {
  const s = String(t).padStart(6, '0');
  return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
}

// 炸板类型中文标签
function friedTypeLabel(type: FanbaoStock['friedBoardType']): string {
  const map = {
    repeated_open: '反复开板',
    late_close: '尾盘回封',
    failed_close: '未能回封',
  };
  return map[type] || type;
}

// 风险等级标签样式与文字
function riskLevelInfo(level: FanbaoStock['riskAssessment'] extends { riskLevel: infer R } ? R : never) {
  switch (level) {
    case 'extreme':
      return { label: '极高风险', className: 'border-[#dc2626]/40 bg-[#dc2626]/10 text-[#ef4444]' };
    case 'high':
      return { label: '高风险', className: 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#f59e0b]' };
    case 'medium':
      return { label: '中风险', className: 'border-[#eab308]/40 bg-[#eab308]/10 text-[#eab308]' };
    case 'low':
      return { label: '低风险', className: 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#22c55e]' };
    default:
      return { label: '—', className: 'border-border/40 bg-muted text-muted-foreground' };
  }
}

// 风险严重度颜色
function severityColor(severity: 'low' | 'medium' | 'high') {
  switch (severity) {
    case 'high': return 'text-[#ef4444]';
    case 'medium': return 'text-[#f59e0b]';
    case 'low': return 'text-[#22c55e]';
  }
}

// 炸板原因中文标签
function friedReasonLabel(reason: FanbaoStock['friedReasons'][number]): string {
  const map = {
    ice_point: '情绪冰点',
    index_drop: '指数大跌',
    sector_divide: '板块分歧',
  };
  return map[reason] || reason;
}

// 过滤原因中文标签
function filterReasonLabel(reason: FilterReason): string {
  switch (reason) {
    case 'bad_news':
      return '利空公告';
    case 'market_cap_small':
      return '市值过小(<30亿)';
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
    default:
      return reason;
  }
}

interface StockListPanelProps {
  title: string;
  subtitle: string;
  accentColor: 'up' | 'warn';
  icon: React.ComponentType<{ className?: string }>;
  count: number;
  stocks: FanbaoStock[];
  type: 'success' | 'candidate';
  emptyText: string;
  filteredCount?: number;
  filteredList?: FilteredStock[];
  showFiltered?: boolean;
  onToggleFiltered?: () => void;
}

function StockListPanel({ title, subtitle, accentColor, icon: Icon, count, stocks, type, emptyText, filteredCount = 0, filteredList = [], showFiltered = false, onToggleFiltered }: StockListPanelProps) {
  const [sortKey, setSortKey] = useState<SortKey>('predictScore');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const navigate = useNavigate();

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

  const toggleExpand = (code: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });
  };

  const accentColorMap = {
    up: 'text-[#ef4444] border-[#ef4444]/30 bg-[#ef4444]/10',
    warn: 'text-[#f59e0b] border-[#f59e0b]/30 bg-[#f59e0b]/10',
  };

  const SortHeader = ({ label, field }: { label: string; field: SortKey }) => (
    <button
      onClick={() => handleSort(field)}
      className="flex items-center gap-0.5 hover:text-foreground"
    >
      {label}
      {sortKey === field ? (
        sortDir === 'desc' ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />
      ) : null}
    </button>
  );

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border/40 bg-card/40">
      <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className={`flex size-7 items-center justify-center rounded-md ${accentColorMap[accentColor]}`}>
            <Icon className="size-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">{title}</span>
              <span className="text-[11px] font-medium text-muted-foreground">{count}</span>
            </div>
          </div>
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

      {/* 表格 */}
      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/20 text-[11px] text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">代码</th>
              <th className="px-3 py-2 text-left font-medium">名称</th>
              {type === 'success' && (
                <>
                  <th className="px-3 py-2 text-left font-medium">炸板类型</th>
                  <th className="px-3 py-2 text-left font-medium">再次涨停时间</th>
                  <th className="px-3 py-2 text-left font-medium">连板</th>
                  <th className="px-3 py-2 text-left font-medium">板块</th>
                  <th className="px-3 py-2 text-left font-medium">风险</th>
                  <th className="px-3 py-2 text-left font-medium"><SortHeader label="评分" field="predictScore" /></th>
                </>
              )}
              {type === 'candidate' && (
                <>
                  <th className="px-3 py-2 text-left font-medium">炸板类型</th>
                  <th className="px-3 py-2 text-left font-medium">开板</th>
                  <th className="px-3 py-2 text-left font-medium"><SortHeader label="换手" field="turnoverRate" /></th>
                  <th className="px-3 py-2 text-left font-medium"><SortHeader label="量比" field="volumeRatio" /></th>
                  <th className="px-3 py-2 text-left font-medium"><SortHeader label="流通市值" field="floatMarketCap" /></th>
                  <th className="px-3 py-2 text-left font-medium">板块</th>
                  <th className="px-3 py-2 text-left font-medium">风险</th>
                  <th className="px-3 py-2 text-left font-medium"><SortHeader label="预测分" field="predictScore" /></th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[11px] text-muted-foreground">
                  {emptyText}
                </td>
              </tr>
            ) : sorted.map((s) => {
              const isExpanded = expandedRows.has(s.code);
              const scoreColor = s.predictScore >= 85 ? 'text-[#ef4444]' : s.predictScore >= 70 ? 'text-[#f59e0b]' : 'text-muted-foreground';
              return (
                <>
                  <tr key={s.code}>
                  <td className="border-t border-border/20 px-3 py-2.5 font-mono text-[11px] text-muted-foreground">{s.code}</td>
                  <td className="border-t border-border/20 px-3 py-2.5 font-medium text-foreground">{s.name}</td>
                  {type === 'success' && (
                    <>
                      <td className="border-t border-border/20 px-3 py-2.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] ${s.friedBoardType === 'repeated_open' ? 'border border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]' : 'border border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#f59e0b]'}`}>
                          {friedTypeLabel(s.friedBoardType)}
                        </span>
                      </td>
                      <td className="border-t border-border/20 px-3 py-2.5 font-mono text-[11px] text-foreground">{s.highLimitTime}</td>
                      <td className="border-t border-border/20 px-3 py-2.5">
                        <span className="rounded bg-[#a855f7]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#c084fc]">{s.consecutiveBoards}板</span>
                      </td>
                      <td className="border-t border-border/20 px-3 py-2.5 text-[11px] text-muted-foreground">{s.industry}</td>
                      <td className="border-t border-border/20 px-3 py-2.5">
                        {s.riskAssessment ? (
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${riskLevelInfo(s.riskAssessment.riskLevel).className}`}>
                            {riskLevelInfo(s.riskAssessment.riskLevel).label}
                          </span>
                        ) : null}
                      </td>
                       <td className="border-t border-border/20 px-3 py-2.5 text-right">
                         <span
                           onClick={() => toggleExpand(s.code)}
                           className={`inline-flex cursor-pointer items-center gap-0.5 font-mono font-bold tabular-nums hover:opacity-80 ${
                             s.predictScore >= 85
                               ? 'text-[#ef4444]'
                               : s.predictScore >= 75
                                 ? 'text-[#f59e0b]'
                                 : s.predictScore >= 65
                                   ? 'text-[hsl(42_90%_58%)]'
                                   : 'text-muted-foreground'
                           }`}
                         >
                           {s.predictScore}
                           <ChevronDown
                             className={`size-3 transition-transform ${expandedRows.has(s.code) ? 'rotate-180' : ''}`}
                           />
                         </span>
                       </td>
                     </>
                   )}
                   {type === 'candidate' && (
                    <>
                      <td className="border-t border-border/20 px-3 py-2.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] ${s.friedBoardType === 'repeated_open' ? 'border border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]' : 'border border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#f59e0b]'}`}>
                          {friedTypeLabel(s.friedBoardType)}
                        </span>
                      </td>
                      <td className="border-t border-border/20 px-3 py-2.5 text-[11px] text-foreground">{s.openBoardCount}次</td>
                      <td className="border-t border-border/20 px-3 py-2.5 font-mono text-[11px] text-foreground">{s.turnoverRate}%</td>
                      <td className="border-t border-border/20 px-3 py-2.5 font-mono text-[11px] text-foreground">{s.volumeRatio}</td>
                      <td className="border-t border-border/20 px-3 py-2.5 font-mono text-[11px] text-foreground">{s.floatMarketCap}亿</td>
                      <td className="border-t border-border/20 px-3 py-2.5 text-[11px] text-muted-foreground">{s.industry}</td>
                      <td className="border-t border-border/20 px-3 py-2.5">
                        {s.riskAssessment ? (
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${riskLevelInfo(s.riskAssessment.riskLevel).className}`}>
                            {riskLevelInfo(s.riskAssessment.riskLevel).label}
                          </span>
                        ) : null}
                      </td>
                       <td className="border-t border-border/20 px-3 py-2.5 text-right">
                         <span
                           onClick={() => toggleExpand(s.code)}
                           className={`inline-flex cursor-pointer items-center gap-0.5 font-mono font-bold tabular-nums hover:opacity-80 ${
                             s.predictScore >= 85
                               ? 'text-[#ef4444]'
                               : s.predictScore >= 75
                                 ? 'text-[#f59e0b]'
                                 : s.predictScore >= 65
                                   ? 'text-[hsl(42_90%_58%)]'
                                   : 'text-muted-foreground'
                           }`}
                         >
                           {s.predictScore}
                           <ChevronDown
                             className={`size-3 transition-transform ${expandedRows.has(s.code) ? 'rotate-180' : ''}`}
                           />
                          </span>
                        </td>
                      </>
                    )}
                  </tr>
                  {expandedRows.has(s.code) && (
                    <tr className="bg-muted/20">
                   <td colSpan={type === 'success' ? 8 : 9} className="px-3 py-2.5">
                       <div className="pl-4">
                         <div className="mb-1.5 flex items-center gap-2">
                           <span className="text-[11px] font-medium text-[hsl(42_90%_58%)]">入选条件</span>
                           {s.friedReasons.map((r) => (
                             <span key={r} className="inline-flex items-center rounded border border-border/40 bg-muted/30 px-1.5 py-0.5 text-[10px] text-foreground">
                               {friedReasonLabel(r)}
                             </span>
                           ))}
                         </div>
                         <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                           {type === 'candidate' && (
                             <>
                               <span>当前价：<span className="font-mono text-foreground">{s.currentPrice.toFixed(2)}</span></span>
                               <span>流通市值：<span className="font-mono text-foreground">{s.floatMarketCap.toFixed(1)}亿</span></span>
                             </>
                           )}
                           <span>换手率：<span className="font-mono text-foreground">{s.turnoverRate.toFixed(1)}%</span></span>
                           <span>量比：<span className="font-mono text-foreground">{s.volumeRatio.toFixed(2)}</span></span>
                           <span>连板：<span className="font-mono text-foreground">{s.consecutiveBoards}板</span></span>
                           <span>开板次数：<span className="font-mono text-foreground">{s.openBoardCount}次</span></span>
                         </div>
                         {s.topSimilarCases && s.topSimilarCases.length > 0 && (
                           <div className="mt-2">
                             <div className="mb-1 text-[11px] font-medium text-[hsl(42_90%_58%)]/80">相似历史成功案例</div>
                             <div className="flex flex-wrap gap-1.5">
                               {s.topSimilarCases.map((c) => (
                                 <span
                                   key={c.code}
                                   className="inline-flex items-center gap-1 rounded border border-border/40 bg-muted/30 px-2 py-0.5 text-[10px]"
                                 >
                                   <span className="font-medium text-foreground">{c.name}</span>
                                   <span className="font-mono text-muted-foreground">{c.code}</span>
                                   <span className="font-mono text-[hsl(42_90%_58%)]">{c.similarity}%</span>
                                 </span>
                               ))}
                             </div>
                           </div>
                         )}

                         {/* ===== 风险评估模块 ===== */}
                         {s.riskAssessment && (
                           <div className="mt-3 rounded-md border border-border/40 bg-card/40 p-3">
                             <div className="mb-2 flex items-center justify-between">
                               <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                                 <AlertTriangle className={`size-3.5 ${
                                   s.riskAssessment.riskLevel === 'extreme' || s.riskAssessment.riskLevel === 'high'
                                     ? 'text-[hsl(0_75%_55%)]'
                                     : s.riskAssessment.riskLevel === 'medium'
                                       ? 'text-[hsl(42_90%_58%)]'
                                       : 'text-[hsl(145_65%_48%)]'
                                 }`} />
                                 风险评估
                                 <span className={`ml-1 inline-flex items-center rounded border px-1 py-0.5 text-[10px] font-medium ${
                                   s.riskAssessment.riskLevel === 'extreme'
                                     ? 'border-[hsl(0_75%_35%)] bg-[hsl(0_75%_12%)] text-[hsl(0_85%_65%)]'
                                     : s.riskAssessment.riskLevel === 'high'
                                       ? 'border-[hsl(30_90%_35%)] bg-[hsl(30_90%_12%)] text-[hsl(30_95%_65%)]'
                                       : s.riskAssessment.riskLevel === 'medium'
                                         ? 'border-[hsl(42_70%_35%)] bg-[hsl(42_90%_15%)] text-[hsl(42_90%_68%)]'
                                         : 'border-[hsl(145_65%_28%)] bg-[hsl(145_65%_10%)] text-[hsl(145_70%_58%)]'
                                 }`}>
                                   {s.riskAssessment.riskLevel === 'extreme' ? '极高风险' :
                                    s.riskAssessment.riskLevel === 'high' ? '高风险' :
                                    s.riskAssessment.riskLevel === 'medium' ? '中等风险' : '低风险'}
                                 </span>
                               </div>
                               <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                                 <span className="flex items-center gap-1">
                                   <span className="text-[hsl(42_90%_58%)]">正相似度</span>
                                   <span className="font-mono font-semibold text-foreground">{s.riskAssessment.positiveSimilarity}%</span>
                                 </span>
                                 <span className="flex items-center gap-1">
                                   <span className="text-[hsl(0_75%_55%)]">负相似度</span>
                                   <span className="font-mono font-semibold text-foreground">{s.riskAssessment.failureSimilarity}%</span>
                                 </span>
                                 <span className="flex items-center gap-1">
                                   <span>风险收益比</span>
                                   <span className={`font-mono font-semibold ${
                                     s.riskAssessment.riskRewardRatio >= 3 ? 'text-[hsl(145_65%_48%)]' :
                                     s.riskAssessment.riskRewardRatio >= 1.5 ? 'text-[hsl(42_90%_58%)]' :
                                     'text-[hsl(0_75%_55%)]'
                                   }`}>{s.riskAssessment.riskRewardRatio ?? '--'}</span>
                                 </span>
                               </div>
                             </div>

                             {/* 风险因素列表 */}
                             {s.riskAssessment.riskFactors.length > 0 && (
                               <div className="mb-2">
                                 <div className="mb-1 text-[10px] font-medium text-muted-foreground">风险因素（共 {s.riskAssessment.riskFactors.length} 项，扣 {s.riskAssessment.penaltyPoints} 分）</div>
                                 <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
                                   {s.riskAssessment.riskFactors.slice(0, 6).map((f) => (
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
                             {s.riskAssessment.topSimilarFailures && s.riskAssessment.topSimilarFailures.length > 0 && (
                               <div className="mb-2">
                                 <div className="mb-1 text-[10px] font-medium text-muted-foreground">历史失败案例参考</div>
                                 <div className="flex flex-wrap gap-1.5">
                                   {s.riskAssessment.topSimilarFailures.map((f) => (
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
                               s.riskAssessment.riskLevel === 'extreme' || s.riskAssessment.riskLevel === 'high'
                                 ? 'border-[hsl(0_75%_35%)] bg-[hsl(0_75%_8%)] text-[hsl(0_85%_75%)]'
                                 : s.riskAssessment.riskLevel === 'medium'
                                   ? 'border-[hsl(42_70%_35%)] bg-[hsl(42_90%_10%)] text-[hsl(42_90%_75%)]'
                                   : 'border-[hsl(145_65%_28%)] bg-[hsl(145_65%_8%)] text-[hsl(145_70%_65%)]'
                             }`}>
                               <span className="font-semibold">提示：</span>{s.riskAssessment.warningText}
                             </div>
                           </div>
                         )}
                         <div className="mt-2 flex justify-end">
                           <button
                             onClick={() => navigate(`/stock/${s.code}`, { state: { source: 'fanbao' } })}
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
              )})}
            </tbody>
        </table>
      </div>


      {/* 被过滤股票列表 */}
      {showFiltered && filteredList.length > 0 && (
        <div className="border-t border-border/30 bg-[#f59e0b]/5 px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#fbbf24]">
            <AlertTriangle className="size-3.5" />
            被一票否决过滤的股票（共 {filteredCount} 只，展示部分）
          </div>
          <div className="space-y-1.5">
            {filteredList.slice(0, 8).map((item) => (
              <div
                key={item.code}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/30 bg-card/40 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-muted-foreground">{item.code}</span>
                  <span className="text-xs font-medium text-foreground">{item.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground">
                    市值 {item.floatMarketCap}亿 · 股价 {item.currentPrice}元
                  </span>
                  <div className="flex gap-1">
                    {item.reasons.map((r) => (
                      <span
                        key={r}
                        className="rounded border border-[#ef4444]/30 bg-[#ef4444]/10 px-1.5 py-0.5 text-[10px] text-[#ef4444]"
                      >
                        {filterReasonLabel(r)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {filteredCount > 8 && (
            <div className="mt-2 text-center text-[10px] text-muted-foreground">
              还有 {filteredCount - 8} 只被过滤的股票...
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function FanbaoPage() {
  const { data: sentimentData } = useFetchData(() => fetchSentimentTodayData(), []);
  const { data: marketData } = useFetchData(() => fetchMarketOverview(), []);
  const [keyword, setKeyword] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>(getLatestTradingDay(0));
  const [showSuccessFiltered, setShowSuccessFiltered] = useState(false);
  const [showCandidateFiltered, setShowCandidateFiltered] = useState(false);
  // 自动学习状态
  const [autoLearnRunning, setAutoLearnRunning] = useState(false);
  const [positiveCount, setPositiveCount] = useState(0);
  const [negativeCount, setNegativeCount] = useState(0);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [autoLearnLogs, setAutoLearnLogs] = useState<AutoLearnLogEntry[]>([]);
  const [showAutoLearnPanel, setShowAutoLearnPanel] = useState(false);

  // 初始化：读取本地存储的案例统计
  useEffect(() => {
    setPositiveCount(getPositiveCases().length);
    setNegativeCount(getNegativeCases().length);
    setLastRun(getLastRunDate());
    setAutoLearnLogs(getAutoLearnLogs());
  }, []);

  // 页面加载时检查是否需要自动执行学习
  useEffect(() => {
    if (shouldAutoRun()) {
      // 延迟 2 秒执行，让主数据先加载完
      const timer = setTimeout(() => {
        handleRunAutoLearn();
      }, 2000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunAutoLearn = async () => {
    if (autoLearnRunning) return;
    setAutoLearnRunning(true);
    try {
      toast.info('自动学习开始执行，请稍候...');
      const result = await runAutoLearn();
      // 刷新统计
      setPositiveCount(getPositiveCases().length);
      setNegativeCount(getNegativeCases().length);
      setLastRun(getLastRunDate());
      setAutoLearnLogs(getAutoLearnLogs());
      if (result.error) {
        toast.warning(`自动学习完成：${result.error}`);
      } else {
        toast.success(
          `自动学习完成：新增正样本 ${result.positiveAdded} 个，负样本 ${result.negativeAdded} 个，跳过 ${result.skipped} 个`
        );
      }
    } catch (err) {
      toast.error(`自动学习失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAutoLearnRunning(false);
    }
  };

  const sentimentScore = sentimentData?.sentimentScore ?? 65;
  const marketChange = marketData?.indices?.[0]?.changePercent ?? 0.5;

  const { data: fanbaoData, loading, error, refresh, lastUpdate } = useFetchData(
    () => fetchFanbaoPrediction(sentimentScore, marketChange, false, selectedDate),
    [sentimentScore, marketChange, selectedDate]
  );

  const successList = fanbaoData?.successList || [];
  const candidateList = fanbaoData?.candidateList || [];
  const successFilteredCount = fanbaoData?.successFilteredCount || 0;
  const successFilteredList = (fanbaoData as any)?.successFilteredList as FilteredStock[] || [];
  const candidateFilteredCount = fanbaoData?.candidateFilteredCount || 0;
  const candidateFilteredList = (fanbaoData as any)?.candidateFilteredList as FilteredStock[] || [];
  const useMockFallback = (fanbaoData as any)?.useMockFallback as boolean;
  const todayDate = (fanbaoData as any)?.today as string;
  const yesterdayDate = (fanbaoData as any)?.yesterday as string;
  const threeDaysAgoDate = (fanbaoData as any)?.threeDaysAgo as string;

  const filterStocks = (list: FanbaoStock[], kw: string) => {
    if (!kw.trim()) return list;
    const lower = kw.toLowerCase();
    return list.filter((s) => s.code.includes(lower) || s.name.toLowerCase().includes(lower));
  };

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-6 md:py-8 lg:px-8">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              <span className="text-[hsl(42_90%_58%)]">反包炸板</span>选股
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatDateCN(yesterdayDate)} 反包炸板 → {formatDateCN(todayDate)} 再次反包 · 基于真实行情数据与算法模型预测
            </p>
            {!loading && (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Database className="size-3" />
                  数据来源：{useMockFallback ? '演示模式（内置经典案例）' : '东方财富涨停池 + 腾讯实时行情'}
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
                   onClick={refresh}
                   className="flex items-center gap-1.5 rounded-md border border-border/40 bg-card/40 px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                 >
                   <RefreshCcw className="size-3.5" />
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

        {/* 搜索栏 */}
        <div className="mb-4 flex items-center gap-3">
          <div className="relative max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索代码 / 名称"
              className="w-full rounded-md border border-border/40 bg-card/40 py-2 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-[hsl(42_90%_58%)]/50 focus:outline-none focus:ring-1 focus:ring-[hsl(42_90%_58%)]/30"
            />
          </div>
          <div className="text-[11px] text-muted-foreground">
            共 {successList.length + candidateList.length} 只标的（成功 {successList.length} / 候选 {candidateList.length}）
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-[400px] animate-pulse rounded-lg border border-border/50 bg-card/40" />
            <div className="h-[400px] animate-pulse rounded-lg border border-border/50 bg-card/40" />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-[#ef4444]/30 bg-[#ef4444]/5 p-8 text-center text-sm text-[#ef4444]">
            数据加载失败：{error}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 左列：已反包炸板再次反包成功 */}
            <StockListPanel
              title="已反包炸板 · 再次反包成功"
              subtitle={`${formatDateCN(threeDaysAgoDate)} 启动 → ${formatDateCN(yesterdayDate)} 反包炸板 → ${formatDateCN(todayDate)} 再次反包`}
              accentColor="up"
              icon={Flame}
              count={successList.length}
              stocks={filterStocks(successList, keyword)}
              type="success"
              emptyText="暂无再次反包成功标的"
              filteredCount={successFilteredCount}
              filteredList={successFilteredList}
              showFiltered={showSuccessFiltered}
              onToggleFiltered={() => setShowSuccessFiltered(!showSuccessFiltered)}
            />

            {/* 右列：反包炸板预测次日再次反包 */}
            <StockListPanel
              title="今日反包炸板 · 预测次日再次反包"
              subtitle={`已过滤 ${candidateFilteredCount} 只不符合条件股票`}
              accentColor="warn"
              icon={Target}
              count={candidateList.length}
              stocks={filterStocks(candidateList, keyword)}
              type="candidate"
              emptyText="暂无符合条件的反包炸板候选"
              filteredCount={candidateFilteredCount}
              filteredList={candidateFilteredList}
              showFiltered={showCandidateFiltered}
              onToggleFiltered={() => setShowCandidateFiltered(!showCandidateFiltered)}
            />
          </div>
        )}

        {/* 调试信息面板（可折叠） */}
        <DebugPanel debugInfo={(fanbaoData as any)?.debugInfo as FanbaoDebugInfo | undefined} />

        {/* 自动学习面板 */}
        <AutoLearnPanel
          running={autoLearnRunning}
          positiveCount={positiveCount}
          negativeCount={negativeCount}
          lastRun={lastRun}
          logs={autoLearnLogs}
          open={showAutoLearnPanel}
          onToggle={() => setShowAutoLearnPanel(!showAutoLearnPanel)}
          onRun={handleRunAutoLearn}
        />

        {/* 选股逻辑说明 */}
        <div className="mt-6 rounded-lg border border-border/40 bg-card/30 p-4">
          <div className="mb-2 text-sm font-semibold text-foreground">反包炸板选股逻辑</div>
          <div className="grid grid-cols-1 gap-3 text-xs text-muted-foreground md:grid-cols-2">
            <div>
              <div className="mb-1 font-medium text-[hsl(42_90%_58%)]">入选条件（满足其一）</div>
              <ul className="space-y-0.5 pl-4">
                <li>· 市场情绪冰点或大分歧导致炸板（非个股自身原因）</li>
                <li>· 指数大跌导致被动炸板</li>
                <li>· 板块分歧导致炸板，但个股为板块龙头或人气股</li>
                <li>· 炸板当天量能充沛，承接有力</li>
              </ul>
            </div>
            <div>
              <div className="mb-1 font-medium text-[hsl(42_90%_58%)]">过滤条件</div>
              <ul className="space-y-0.5 pl-4">
                <li>· 剔除 ST / *ST 股票</li>
                <li>· 剔除科创板（688 开头）</li>
                <li>· 剔除创业板（300 开头）</li>
                <li>· 剔除流通市值小于 30 亿的股票</li>
              </ul>
            </div>
          </div>
        </div>

        {/* 负样本学习与风险评估说明 */}
        <div className="mt-4 rounded-lg border border-[#ef4444]/20 bg-[#ef4444]/[0.03] p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldAlert className="size-4 text-[#ef4444]" />
            负样本学习与风险评估
          </div>
          <div className="grid grid-cols-1 gap-4 text-xs text-muted-foreground md:grid-cols-3">
            <div>
              <div className="mb-1 flex items-center gap-1 font-medium text-[#ef4444]">
                <Database className="size-3" />
                训练数据来源
              </div>
              <ul className="space-y-0.5 pl-4">
                <li>· 正样本：反包成功历史案例（连板高收益）</li>
                <li>· 负样本：反包失败 + 诱多陷阱案例</li>
                <li>· 正负样本完全分离，独立计算</li>
                <li>· 训练案例：{FANBAO_FAILURE_STATS.totalCases} 条失败样本</li>
              </ul>
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 font-medium text-[#f59e0b]">
                <AlertTriangle className="size-3" />
                风险评估维度
              </div>
              <ul className="space-y-0.5 pl-4">
                {FANBAO_FAILURE_STATS.topRiskFactors.slice(0, 6).map((f, i) => (
                  <li key={i}>· {f}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 font-medium text-[#22c55e]">
                <Gauge className="size-3" />
                评分修正方式
              </div>
              <ul className="space-y-0.5 pl-4">
                <li>· 正样本相似度 → 提升预测评分</li>
                <li>· 负样本匹配 → 风险扣分（最多35分）</li>
                <li>· 风险等级：低 / 中 / 高 / 极高</li>
                <li>· 最终得分 = 正向得分 − 风险扣分</li>
              </ul>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
