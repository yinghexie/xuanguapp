import { useState, useMemo } from 'react';
import { ChevronDown, Bug, AlertCircle, Search, X } from 'lucide-react';
import type { WeakToStrongDebugInfo } from '@/services/quoteApi';

interface DebugPanelProps {
  debugInfo?: WeakToStrongDebugInfo;
}

export default function DebugPanel({ debugInfo }: DebugPanelProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // 搜索：所有 hooks 必须在 early return 之前
  const searchLower = searchQuery.trim().toLowerCase();
  const isSearching = searchLower.length > 0;

  const successFilterLog = debugInfo?.successFilterLog ?? [];
  const candidateFilterLog = debugInfo?.candidateFilterLog ?? [];
  const ztPoolTodaySample = debugInfo?.ztPoolTodaySample ?? [];
  const ztPoolYesterdaySample = debugInfo?.ztPoolYesterdaySample ?? [];
  const ztPoolTwoDaysAgoSample = debugInfo?.ztPoolTwoDaysAgoSample ?? [];
  const ztPoolThreeDaysAgoSample = debugInfo?.ztPoolThreeDaysAgoSample ?? [];
  const ztPoolFourDaysAgoSample = debugInfo?.ztPoolFourDaysAgoSample ?? [];
  const ztPoolFiveDaysAgoSample = debugInfo?.ztPoolFiveDaysAgoSample ?? [];
  const zbPoolTodaySample = debugInfo?.zbPoolTodaySample ?? [];
  const zbPoolYesterdaySample = debugInfo?.zbPoolYesterdaySample ?? [];

  // 搜索命中的股票：从所有已知数据源中查找
  const searchMatch = useMemo(() => {
    if (!isSearching) return null;
    const allSources = [
      ...ztPoolTodaySample.map(p => ({ ...p, source: '今日涨停池' })),
      ...ztPoolYesterdaySample.map(p => ({ ...p, source: '昨日涨停池' })),
      ...ztPoolTwoDaysAgoSample.map(p => ({ ...p, source: '前日涨停池' })),
      ...ztPoolThreeDaysAgoSample.map(p => ({ ...p, source: '大前日涨停池' })),
      ...ztPoolFourDaysAgoSample.map(p => ({ ...p, source: 'T-4涨停池' })),
      ...ztPoolFiveDaysAgoSample.map(p => ({ ...p, source: 'T-5涨停池' })),
      ...zbPoolTodaySample.map(p => ({ ...p, source: '今日炸板池' })),
      ...zbPoolYesterdaySample.map(p => ({ ...p, source: '昨日炸板池' })),
    ];
    const matched = allSources.filter(p =>
      p.code.toLowerCase().includes(searchLower) ||
      p.name.toLowerCase().includes(searchLower)
    );
    const codeMap = new Map<string, typeof matched[number] & { sources: string[] }>();
    for (const m of matched) {
      const existing = codeMap.get(m.code);
      if (existing) {
        existing.sources.push(m.source);
      } else {
        codeMap.set(m.code, { ...m, sources: [m.source] });
      }
    }
    return Array.from(codeMap.values());
  }, [isSearching, searchLower, ztPoolTodaySample, ztPoolYesterdaySample, ztPoolTwoDaysAgoSample, ztPoolThreeDaysAgoSample, ztPoolFourDaysAgoSample, ztPoolFiveDaysAgoSample, zbPoolTodaySample, zbPoolYesterdaySample]);

  // 搜索命中的筛选日志
  const searchSuccessLog = useMemo(() => {
    if (!isSearching) return successFilterLog;
    return successFilterLog.filter(l =>
      l.code.toLowerCase().includes(searchLower) ||
      l.name.toLowerCase().includes(searchLower)
    );
  }, [isSearching, searchLower, successFilterLog]);

  const searchCandidateLog = useMemo(() => {
    if (!isSearching) return candidateFilterLog;
    return candidateFilterLog.filter(l =>
      l.code.toLowerCase().includes(searchLower) ||
      l.name.toLowerCase().includes(searchLower)
    );
  }, [isSearching, searchLower, candidateFilterLog]);

  if (!debugInfo) return null;

  const {
    targetDate,
    today,
    yesterday,
    twoDaysAgo,
    threeDaysAgo,
    fourDaysAgo,
    fiveDaysAgo,
    ztPoolTodayCount,
    ztPoolYesterdayCount,
    ztPoolTwoDaysAgoCount,
    ztPoolThreeDaysAgoCount,
    ztPoolFourDaysAgoCount,
    ztPoolFiveDaysAgoCount,
    badBoardYesterdayCount,
    badBoardTodayCount,
    zbPoolTodayCount,
    zbPoolYesterdayCount,
    highPositionZBYesterdayCount,
    highPositionZBTopayCount,
    zbHighPositionTotal,
    zbHighPositionPassed,
    zbHighPositionByLbc,
    filterReasonStats,
    specialStockCode,
    specialStockInZtToday,
    specialStockInZtYesterday,
    specialStockInZtTwoDaysAgo,
    specialStockInZtThreeDaysAgo,
    specialStockInZtFourDaysAgo,
    specialStockInZtFiveDaysAgo,
    specialStockInBadBoardYesterday,
    specialStockInBadBoardToday,
    specialStockInZbToday,
    specialStockInZbYesterday,
    specialStockKline,
  } = debugInfo;

  const successPassCount = successFilterLog.filter(l => l.passed).length;
  const candidatePassCount = candidateFilterLog.filter(l => l.passed).length;

  const specialSuccessLog = successFilterLog.find(l => l.code === specialStockCode);
  const specialCandidateLog = candidateFilterLog.find(l => l.code === specialStockCode);

  // 搜索匹配：代码或名称模糊匹配

  const fmtTime = (fbt?: number) => {
    if (fbt === undefined || fbt === 0) return '-';
    const s = String(fbt).padStart(6, '0');
    return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`;
  };

  return (
    <div className="mt-6 rounded-lg border border-[hsl(200_85%_40%)]/40 bg-[hsl(200_85%_12%)]/20 p-4">
      <button
        className="flex w-full items-center justify-between text-left"
        onClick={() => setOpen(!open)}
      >
        <div className="flex items-center gap-2">
          <Bug className="h-4 w-4 text-[hsl(200_90%_68%)]" />
          <span className="text-sm font-semibold text-foreground">
            调试信息 · 弱转强筛选过程
          </span>
          <span className="text-xs text-muted-foreground">
            （目标日期：{targetDate}）
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="mt-4 space-y-5 text-xs">
          {/* 搜索框 */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索股票代码或名称，快速定位筛选状态..."
              className="w-full rounded-md border border-border/60 bg-card/60 py-2 pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary/40"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                aria-label="清除搜索"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 搜索结果 */}
          {isSearching && searchMatch && searchMatch.length > 0 && (
            <div className="rounded-md border border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_12%)]/20 p-3">
              <div className="mb-2 text-sm font-medium text-[hsl(42_90%_58%)]">
                搜索结果 · 找到 {searchMatch.length} 只匹配股票
              </div>
              <div className="space-y-2">
                {searchMatch.slice(0, 10).map(stock => {
                  const sLog = successFilterLog.find(l => l.code === stock.code);
                  const cLog = candidateFilterLog.find(l => l.code === stock.code);
                  return (
                    <div key={stock.code} className="rounded bg-black/30 p-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {stock.code}
                          </span>
                          <span className="text-xs font-medium text-foreground">{stock.name}</span>
                          <span className="rounded bg-accent/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            连板 {stock.lbc}
                          </span>
                        </div>
                        <div className="flex gap-1">
                          {sLog && (
                            <span className={`text-[10px] font-semibold ${sLog.passed ? 'text-green-400' : 'text-red-400'}`}>
                              成功{sLog.passed ? '✓' : '✗'}
                            </span>
                          )}
                          {cLog && (
                            <span className={`text-[10px] font-semibold ${cLog.passed ? 'text-green-400' : 'text-red-400'}`}>
                              候选{cLog.passed ? '✓' : '✗'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {stock.sources.map(src => (
                          <span
                            key={src}
                            className="rounded border border-border/40 bg-card/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          >
                            {src}
                          </span>
                        ))}
                      </div>
                      {(sLog || cLog) && (
                        <div className="mt-2 space-y-0.5 font-mono text-[10px] text-muted-foreground">
                          {(sLog || cLog)!.steps.map((s, i) => (
                            <div key={i} className="flex gap-1.5">
                              <span className={s.pass ? 'text-green-400' : 'text-red-400'}>
                                {s.pass ? '✓' : '✗'}
                              </span>
                              <span className="min-w-[100px]">{s.check}</span>
                              <span className="text-foreground">→ {s.result}</span>
                            </div>
                          ))}
                          {(sLog || cLog)!.failedAt && (
                            <div className="text-red-400">失败原因：{(sLog || cLog)!.failedAt}</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {searchMatch.length > 10 && (
                  <div className="text-[10px] text-muted-foreground">
                    仅显示前 10 只，共 {searchMatch.length} 只匹配
                  </div>
                )}
              </div>
            </div>
          )}

          {isSearching && (!searchMatch || searchMatch.length === 0) && (
            <div className="rounded-md border border-border/40 bg-card/40 p-4 text-center text-xs text-muted-foreground">
              未找到匹配「{searchQuery}」的股票
            </div>
          )}

          {/* 数据概览 */}
          <div>
            <div className="mb-2 text-sm font-medium text-[hsl(42_90%_58%)]">
              各数据源股票数量
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
              <StatCard label={`今日涨停池 (${today})`} value={ztPoolTodayCount} tone="red" />
              <StatCard label={`昨日涨停池 (${yesterday})`} value={ztPoolYesterdayCount} tone="red" />
              <StatCard label={`前日涨停池 (${twoDaysAgo})`} value={ztPoolTwoDaysAgoCount} tone="red" />
              <StatCard label={`大前日涨停池 (${threeDaysAgo})`} value={ztPoolThreeDaysAgoCount} tone="red" />
              <StatCard label={`T-4涨停池 (${fourDaysAgo})`} value={ztPoolFourDaysAgoCount} tone="red" />
              <StatCard label={`T-5涨停池 (${fiveDaysAgo})`} value={ztPoolFiveDaysAgoCount} tone="red" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
              <StatCard label="今日烂板池" value={badBoardTodayCount} tone="orange" />
              <StatCard label="昨日烂板池" value={badBoardYesterdayCount} tone="orange" />
              <StatCard label="今日炸板池" value={zbPoolTodayCount} tone="orange" />
              <StatCard label="昨日炸板池" value={zbPoolYesterdayCount} tone="orange" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
              <StatCard label="今日高位炸板(涨停池)" value={highPositionZBTopayCount} tone="red" />
              <StatCard label="昨日高位炸板(涨停池)" value={highPositionZBYesterdayCount} tone="red" />
              <StatCard label="炸板池总数" value={zbPoolTodayCount} tone="orange" />
              <StatCard label="炸板池lbc≥5" value={zbHighPositionByLbc} tone="orange" />
              <StatCard label="炸板池通过验证" value={typeof zbHighPositionPassed === 'number' ? `${zbHighPositionPassed}/${zbHighPositionTotal}` : '-'} tone="orange" />
              <StatCard label="候选列表通过" value={candidatePassCount} tone="green" />
            </div>
            {/* K线性能统计 */}
            {debugInfo.klinePerf && (
              <div className="mt-3 rounded-md border border-border/40 bg-card/30 p-3">
                <div className="mb-2 text-sm font-medium text-[hsl(42_90%_58%)]">K线兜底性能</div>
                <div className="grid grid-cols-2 gap-2 text-[11px] md:grid-cols-5">
                  <div className="rounded bg-muted/30 p-2">
                    <div className="text-muted-foreground">兜底状态</div>
                    <div className={`mt-1 font-semibold ${debugInfo.klinePerf.klineFallbackEnabled ? 'text-[hsl(30_95%_65%)]' : 'text-[hsl(145_70%_58%)]'}`}>
                      {debugInfo.klinePerf.klineFallbackEnabled ? '已触发(历史)' : '未触发(近7天)'}
                    </div>
                  </div>
                  <div className="rounded bg-muted/30 p-2">
                    <div className="text-muted-foreground">距当前</div>
                    <div className="mt-1 font-semibold tabular-nums text-foreground">{debugInfo.klinePerf.tradingDayOffset} 个交易日前</div>
                  </div>
                  <div className="rounded bg-muted/30 p-2">
                    <div className="text-muted-foreground">K线请求 / 命中</div>
                    <div className="mt-1 font-semibold tabular-nums text-foreground">{debugInfo.klinePerf.klineRequestCount} / {debugInfo.klinePerf.klineCacheHitCount}</div>
                  </div>
                  <div className="rounded bg-muted/30 p-2">
                    <div className="text-muted-foreground">并发批次数</div>
                    <div className="mt-1 font-semibold tabular-nums text-foreground">{debugInfo.klinePerf.klineBatchCount} 批</div>
                  </div>
                  <div className="rounded bg-muted/30 p-2">
                    <div className="text-muted-foreground">总耗时</div>
                    <div className="mt-1 font-semibold tabular-nums text-foreground">{debugInfo.klinePerf.totalDurationMs} ms</div>
                  </div>
                </div>
                <div className="mt-2 text-[11px] text-muted-foreground">
                  💡 近7个交易日内接口数据完整，K线兜底自动跳过；历史日期通过并发批量请求 + 内存缓存加速
                </div>
              </div>
            )}
            <div className="mt-2 text-[11px] text-muted-foreground">
              💡 炸板池K线补充：今日 +{(debugInfo.zbPoolTodayKlineSupplementCount ?? 0)}只 / 昨日 +{(debugInfo.zbPoolYesterdayKlineSupplementCount ?? 0)}只（历史日期接口无数据时，用日K线最高价从涨停池中识别炸板股）
              <br />
              💡 连板兜底：涨停池数据不全时，自动用日K线涨跌幅≥9.8%辅助判断连板（日志中标注 (K)）
            </div>
          </div>

          {/* 过滤原因统计 */}
          <div className="rounded-md border border-border/40 bg-card/40 p-3">
            <div className="mb-2 text-sm font-medium text-[hsl(42_90%_58%)]">
              过滤原因统计
            </div>
            <div className="flex flex-wrap gap-2">
              {filterReasonStats.length === 0 ? (
                <span className="text-xs text-muted-foreground">暂无被过滤股票</span>
              ) : (
                filterReasonStats.map(s => (
                  <div
                    key={s.reason}
                    className="rounded-md border border-[#ef4444]/30 bg-[#ef4444]/10 px-2 py-1 text-[11px]"
                  >
                    <span className="text-[#f87171]">{s.label}</span>
                    <span className="ml-1 font-mono text-[#fca5a5]">{s.count}只</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 重点股票跟踪 */}
          <div className="rounded-md border border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_12%)]/20 p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[hsl(42_90%_58%)]">
              <AlertCircle className="h-4 w-4" />
              重点跟踪：{specialStockCode}
              {specialSuccessLog ? (
                <span className="text-xs text-green-400">
                  · 成功列表{specialSuccessLog.passed ? '✅通过' : '❌过滤'}
                </span>
              ) : specialCandidateLog ? (
                <span className="text-xs text-green-400">
                  · 候选列表{specialCandidateLog.passed ? '✅通过' : '❌过滤'}
                </span>
              ) : (
                <span className="text-xs text-red-400">· 未出现在任何池中</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono md:grid-cols-3 lg:grid-cols-6">
              <Chip label="今日涨停池" pass={specialStockInZtToday} />
              <Chip label="昨日涨停池" pass={specialStockInZtYesterday} />
              <Chip label="前日涨停池(T-2)" pass={specialStockInZtTwoDaysAgo} />
              <Chip label="大前日涨停池(T-3)" pass={specialStockInZtThreeDaysAgo} />
              <Chip label="T-4涨停池" pass={specialStockInZtFourDaysAgo} />
              <Chip label="T-5涨停池" pass={specialStockInZtFiveDaysAgo} />
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 font-mono md:grid-cols-4">
              <Chip label="今日烂板池" pass={specialStockInBadBoardToday} />
              <Chip label="昨日烂板池" pass={specialStockInBadBoardYesterday} />
              <Chip label="今日炸板池" pass={specialStockInZbToday} />
              <Chip label="昨日炸板池" pass={specialStockInZbYesterday} />
            </div>

            {specialStockKline && specialStockKline.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <div className="mb-1 text-[11px] font-medium text-[hsl(42_90%_58%)]">日K线明细（涨幅≥9.8%视为涨停 · 最高价触及涨停价视为炸板 · 验证数据完整性）：</div>
                <table className="w-full min-w-[500px] font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-border/40 text-left text-muted-foreground">
                      <th className="py-1 pr-2">日期</th>
                      <th className="py-1 pr-2 text-right">开盘</th>
                      <th className="py-1 pr-2 text-right">最高</th>
                      <th className="py-1 pr-2 text-right">最低</th>
                      <th className="py-1 pr-2 text-right">收盘</th>
                      <th className="py-1 pr-2 text-right">涨跌幅</th>
                      <th className="py-1 pr-2 text-right">K线判断</th>
                      <th className="py-1 pr-2 text-right">涨停池</th>
                      <th className="py-1 text-right">炸板池</th>
                    </tr>
                  </thead>
                  <tbody>
                    {specialStockKline.map((k, i) => (
                      <tr key={i} className="border-b border-border/20">
                        <td className="py-1 pr-2">{k.date}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{k.open.toFixed(2)}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{k.high.toFixed(2)}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{k.low.toFixed(2)}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{k.close.toFixed(2)}</td>
                        <td className={`py-1 pr-2 text-right tabular-nums font-medium ${k.changePercent >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                          {k.changePercent >= 0 ? '+' : ''}{k.changePercent.toFixed(2)}%
                        </td>
                        <td className={`py-1 pr-2 text-right font-medium ${k.isLimitUp ? 'text-red-400' : k.isFriedBoard ? 'text-orange-400' : 'text-muted-foreground'}`}>
                          {k.isLimitUp ? '✓ 涨停' : k.isFriedBoard ? '⚠ 炸板' : '—'}
                        </td>
                        <td className="py-1 pr-2 text-right">
                          {k.inZtPool ? <span className="text-red-400">✓</span> : <span className="text-muted-foreground">✗</span>}
                        </td>
                        <td className="py-1 text-right">
                          {k.inZbPool ? <span className="text-orange-400">✓{k.zbFromKline ? '(K)' : ''}</span> : <span className="text-muted-foreground">✗</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(specialCandidateLog || specialSuccessLog) && (
              <div className="mt-3 rounded-md bg-black/30 p-2 font-mono text-[11px]">
                <div className="mb-1 text-[hsl(42_90%_58%)]">筛选步骤：</div>
                {(specialCandidateLog || specialSuccessLog)!.steps.map((s, i) => (
                  <div key={i} className="flex gap-2">
                    <span className={s.pass ? 'text-green-400' : 'text-red-400'}>
                      {s.pass ? '✓' : '✗'}
                    </span>
                    <span className="text-muted-foreground">{s.check}</span>
                    <span className="text-foreground">→ {s.result}</span>
                  </div>
                ))}
                {(specialCandidateLog || specialSuccessLog)!.failedAt && (
                  <div className="mt-1 text-red-400">
                    失败原因：{(specialCandidateLog || specialSuccessLog)!.failedAt}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 成功列表筛选日志 */}
          <DebugLogTable
            title={`成功列表筛选日志（昨日烂板/高位炸板 ∧ 今日涨停 → 已弱转强成功）：${successPassCount} 通过 / ${successFilterLog.length} 总计${isSearching ? ` · 搜索匹配 ${searchSuccessLog.length} 条` : ''}`}
            logs={searchSuccessLog}
          />

          {/* 候选列表筛选日志 */}
          <DebugLogTable
            title={`候选列表筛选日志（今日烂板/高位炸板 → 预测次日弱转强）：${candidatePassCount} 通过 / ${candidateFilterLog.length} 总计${isSearching ? ` · 搜索匹配 ${searchCandidateLog.length} 条` : ''}`}
            logs={searchCandidateLog}
          />

          {/* 今日涨停池明细 */}
          <PoolTable
            title={`今日涨停池明细 (${today}) · 前 ${Math.min(50, ztPoolTodaySample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
              { key: 'zbc', label: '炸板次', width: 'w-14', align: 'right' },
              { key: 'fbt', label: '首封时间', width: 'w-20', align: 'right', render: (v: any) => fmtTime(v as number) },
              { key: 'hybk', label: '行业' },
            ]}
            rows={ztPoolTodaySample}
          />

          {/* 昨日涨停池明细 */}
          <PoolTable
            title={`昨日涨停池明细 (${yesterday}) · 前 ${Math.min(50, ztPoolYesterdaySample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
              { key: 'zbc', label: '炸板次', width: 'w-14', align: 'right' },
              { key: 'fbt', label: '首封时间', width: 'w-20', align: 'right', render: (v: any) => fmtTime(v as number) },
              { key: 'hybk', label: '行业' },
            ]}
            rows={ztPoolYesterdaySample}
          />

          {/* 前日涨停池明细 */}
          <PoolTable
            title={`前日涨停池明细 (${twoDaysAgo}) · 前 ${Math.min(50, ztPoolTwoDaysAgoSample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
              { key: 'hybk', label: '行业' },
            ]}
            rows={ztPoolTwoDaysAgoSample}
          />

          {/* 大前日涨停池明细 */}
          <PoolTable
            title={`大前日涨停池明细 (${threeDaysAgo}) · 前 ${Math.min(50, ztPoolThreeDaysAgoSample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
              { key: 'hybk', label: '行业' },
            ]}
            rows={ztPoolThreeDaysAgoSample}
          />
          <PoolTable
            title={`T-4涨停池明细 (${fourDaysAgo}) · 前 ${Math.min(50, ztPoolFourDaysAgoSample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
              { key: 'hybk', label: '行业' },
            ]}
            rows={ztPoolFourDaysAgoSample}
          />
          <PoolTable
            title={`T-5涨停池明细 (${fiveDaysAgo}) · 前 ${Math.min(50, ztPoolFiveDaysAgoSample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
              { key: 'hybk', label: '行业' },
            ]}
            rows={ztPoolFiveDaysAgoSample}
           />
         </div>
       )}

       {/* 炸板池明细 */}
       {
         <div className="mt-4 space-y-2">
           <PoolTable
             title={`今日炸板池明细 (${today}) · 前 ${Math.min(50, zbPoolTodaySample.length)} 只 ${(debugInfo?.zbPoolTodayKlineSupplementCount ?? 0) > 0 ? `(K线补充+${debugInfo.zbPoolTodayKlineSupplementCount})` : ''}`}
             columns={[
               { key: 'code', label: '代码', width: 'w-20' },
               { key: 'name', label: '名称', width: 'w-28' },
               { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
               { key: 'zbc', label: '炸板次', width: 'w-14', align: 'right' },
               { key: 'zdp', label: '涨幅%', width: 'w-16', align: 'right' },
               { key: 'hybk', label: '行业' },
               { key: 'src', label: '来源', width: 'w-16', align: 'right' },
             ]}
             rows={zbPoolTodaySample.map(p => ({ ...p, src: p.fromKline ? 'K线补' : '接口' }))}
           />

           <PoolTable
             title={`昨日炸板池明细 (${yesterday}) · 前 ${Math.min(50, zbPoolYesterdaySample.length)} 只 ${(debugInfo?.zbPoolYesterdayKlineSupplementCount ?? 0) > 0 ? `(K线补充+${debugInfo.zbPoolYesterdayKlineSupplementCount})` : ''}`}
             columns={[
               { key: 'code', label: '代码', width: 'w-20' },
               { key: 'name', label: '名称', width: 'w-28' },
               { key: 'lbc', label: '连板', width: 'w-12', align: 'right' },
               { key: 'zbc', label: '炸板次', width: 'w-14', align: 'right' },
               { key: 'zdp', label: '涨幅%', width: 'w-16', align: 'right' },
               { key: 'hybk', label: '行业' },
               { key: 'src', label: '来源', width: 'w-16', align: 'right' },
             ]}
             rows={zbPoolYesterdaySample.map(p => ({ ...p, src: p.fromKline ? 'K线补' : '接口' }))}
           />
         </div>
       }
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number | string; tone: 'red' | 'orange' | 'green' }) {
  const color = tone === 'red'
    ? 'text-[hsl(0_85%_65%)]'
    : tone === 'orange'
      ? 'text-[hsl(30_95%_65%)]'
      : 'text-[hsl(145_70%_58%)]';
  return (
    <div className="rounded-md border border-border/40 bg-card/40 p-2">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

function Chip({ label, pass }: { label: string; pass?: boolean }) {
  return (
    <div
      className={`rounded border px-2 py-1 text-center text-[11px] ${
        pass
          ? 'border-green-500/40 bg-green-500/10 text-green-400'
          : 'border-red-500/40 bg-red-500/10 text-red-400'
      }`}
    >
      <div className="font-sans text-[10px] text-muted-foreground">{label}</div>
      <div className="font-mono font-semibold">{pass ? '✓ 在' : '✗ 不在'}</div>
    </div>
  );
}

function DebugLogTable({ title, logs }: { title: string; logs: WeakToStrongDebugInfo['successFilterLog'] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-md border border-border/40 bg-card/40 p-2">
      <button
        className="flex w-full items-center justify-between text-left"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="text-xs font-medium text-foreground">{title}</span>
        <ChevronDown
          className={`h-3 w-3 text-muted-foreground transition-transform ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>
      {expanded && (
        <div className="mt-2 max-h-72 overflow-y-auto">
          <div className="space-y-1.5">
            {logs.map(log => (
              <div
                key={log.code}
                className={`rounded p-2 ${
                  log.passed
                    ? 'bg-green-500/5 border border-green-500/20'
                    : 'bg-red-500/5 border border-red-500/20'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {log.code}
                    </span>
                    <span className="text-xs font-medium text-foreground">{log.name}</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold ${
                      log.passed ? 'text-green-400' : 'text-red-400'
                    }`}
                  >
                    {log.passed ? '✓ 通过' : `✗ ${log.failedAt || '过滤'}`}
                  </span>
                </div>
                <div className="mt-1 space-y-0.5 font-mono text-[10px] text-muted-foreground">
                  {log.steps.map((s, i) => (
                    <div key={i} className="flex gap-1.5">
                      <span className={s.pass ? 'text-green-400' : 'text-red-400'}>
                        {s.pass ? '✓' : '✗'}
                      </span>
                      <span className="min-w-[120px]">{s.check}</span>
                      <span className="text-foreground">→ {s.result}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface PoolColumn {
  key: string;
  label: string;
  width?: string;
  align?: 'left' | 'right';
  render?: (value: any) => string;
}

function PoolTable({ title, columns, rows }: { title: string; columns: PoolColumn[]; rows: any[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-md border border-border/40 bg-card/40 p-2">
      <button
        className="flex w-full items-center justify-between text-left"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="text-xs font-medium text-foreground">{title}</span>
        <ChevronDown
          className={`h-3 w-3 text-muted-foreground transition-transform ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>
      {expanded && (
        <div className="mt-2 max-h-64 overflow-x-auto overflow-y-auto">
          <table className="w-full min-w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-border/40 text-muted-foreground">
                {columns.map(c => (
                  <th
                    key={c.key}
                    className={`px-2 py-1.5 font-medium ${c.align === 'right' ? 'text-right' : 'text-left'} ${c.width || ''}`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.code || i} className="border-b border-border/20 hover:bg-accent/20">
                  {columns.map(c => (
                    <td
                      key={c.key}
                      className={`px-2 py-1 font-mono ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {c.render ? c.render(row[c.key]) : row[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
