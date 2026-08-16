import { useState, useMemo } from 'react';
import { ChevronDown, Bug, AlertCircle, Search, X } from 'lucide-react';
import type { FanbaoDebugInfo } from '@/services/quoteApi';

interface DebugPanelProps {
  debugInfo?: FanbaoDebugInfo;
}

export default function DebugPanel({ debugInfo }: DebugPanelProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // hooks 必须在 early return 之前
  const searchLower = searchQuery.trim().toLowerCase();
  const isSearching = searchLower.length > 0;

  const zbPoolTodaySample = debugInfo?.zbPoolTodaySample ?? [];
  const zbPoolYesterdaySample = debugInfo?.zbPoolYesterdaySample ?? [];
  const zbPoolTwoDaysAgoSample = debugInfo?.zbPoolTwoDaysAgoSample ?? [];
  const zbPoolThreeDaysAgoSample = debugInfo?.zbPoolThreeDaysAgoSample ?? [];
  const ztPoolTodaySample = debugInfo?.ztPoolTodaySample ?? [];
  const ztPoolYesterdaySample = debugInfo?.ztPoolYesterdaySample ?? [];
  const ztPoolTwoDaysAgoSample = debugInfo?.ztPoolTwoDaysAgoSample ?? [];
  const ztPoolThreeDaysAgoSample = debugInfo?.ztPoolThreeDaysAgoSample ?? [];
  const candidateFilterLog = debugInfo?.candidateFilterLog ?? [];
  const successFilterLog = debugInfo?.successFilterLog ?? [];

  // 搜索命中：合并所有池子数据
  const searchMatch = useMemo(() => {
    if (!isSearching) return null;
    const allSources = [
      ...zbPoolTodaySample.map(p => ({ ...p, source: '今日炸板池' })),
      ...zbPoolYesterdaySample.map(p => ({ ...p, source: '昨日炸板池' })),
      ...zbPoolTwoDaysAgoSample.map(p => ({ ...p, source: '前日炸板池' })),
      ...zbPoolThreeDaysAgoSample.map(p => ({ ...p, source: '大前日炸板池' })),
      ...ztPoolTodaySample.map(p => ({ ...p, source: '今日涨停池' })),
      ...ztPoolYesterdaySample.map(p => ({ ...p, source: '昨日涨停池' })),
      ...ztPoolTwoDaysAgoSample.map(p => ({ ...p, source: '前日涨停池' })),
      ...ztPoolThreeDaysAgoSample.map(p => ({ ...p, source: '大前日涨停池' })),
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
  }, [isSearching, searchLower, zbPoolTodaySample, zbPoolYesterdaySample, zbPoolTwoDaysAgoSample, zbPoolThreeDaysAgoSample, ztPoolTodaySample, ztPoolYesterdaySample, ztPoolTwoDaysAgoSample, ztPoolThreeDaysAgoSample]);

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
    zbPoolTodayCount,
    zbPoolYesterdayCount,
    zbPoolTwoDaysAgoCount,
    zbPoolThreeDaysAgoCount,
    ztPoolTodayCount,
    ztPoolYesterdayCount,
    ztPoolTwoDaysAgoCount,
    ztPoolThreeDaysAgoCount,
    specialStockCode,
    specialStockInZbToday,
    specialStockInZbYesterday,
    specialStockInZbTwoDaysAgo,
    specialStockInZbThreeDaysAgo,
    specialStockInZtToday,
    specialStockInZtYesterday,
    specialStockInZtTwoDaysAgo,
    specialStockInZtThreeDaysAgo,
  } = debugInfo;

  const candidatePassCount = candidateFilterLog.filter(l => l.passed).length;
  const successPassCount = successFilterLog.filter(l => l.passed).length;

  const specialCandidateLog = candidateFilterLog.find(l => l.code === specialStockCode);
  const specialSuccessLog = successFilterLog.find(l => l.code === specialStockCode);

  return (
    <div className="mt-6 rounded-lg border border-[hsl(200_85%_40%)]/40 bg-[hsl(200_85%_12%)]/20 p-4">
      <button
        className="flex w-full items-center justify-between text-left"
        onClick={() => setOpen(!open)}
      >
        <div className="flex items-center gap-2">
          <Bug className="h-4 w-4 text-[hsl(200_90%_68%)]" />
          <span className="text-sm font-semibold text-foreground">
            调试信息 · 反包选股筛选过程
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
                  const cLog = candidateFilterLog.find(l => l.code === stock.code);
                  const sLog = successFilterLog.find(l => l.code === stock.code);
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
                      {(cLog || sLog) && (
                        <div className="mt-2 space-y-0.5 font-mono text-[10px] text-muted-foreground">
                          {(cLog || sLog)!.steps.map((s, i) => (
                            <div key={i} className="flex gap-1.5">
                              <span className={s.pass ? 'text-green-400' : 'text-red-400'}>
                                {s.pass ? '✓' : '✗'}
                              </span>
                              <span className="min-w-[100px]">{s.check}</span>
                              <span className="text-foreground">→ {s.result}</span>
                            </div>
                          ))}
                          {(cLog || sLog)!.failedAt && (
                            <div className="text-red-400">失败原因：{(cLog || sLog)!.failedAt}</div>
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
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <StatCard label={`今日炸板池 (${today})`} value={zbPoolTodayCount} tone="orange" />
              <StatCard label={`昨日炸板池 (${yesterday})`} value={zbPoolYesterdayCount} tone="orange" />
              <StatCard label={`前日炸板池 (${twoDaysAgo})`} value={zbPoolTwoDaysAgoCount} tone="orange" />
              <StatCard label={`大前日炸板池 (${threeDaysAgo})`} value={zbPoolThreeDaysAgoCount} tone="orange" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
              <StatCard label={`今日涨停池 (${today})`} value={ztPoolTodayCount} tone="red" />
              <StatCard label={`昨日涨停池 (${yesterday})`} value={ztPoolYesterdayCount} tone="red" />
              <StatCard label={`前日涨停池 (${twoDaysAgo})`} value={ztPoolTwoDaysAgoCount} tone="red" />
              <StatCard label={`大前日涨停池 (${threeDaysAgo})`} value={ztPoolThreeDaysAgoCount} tone="red" />
            </div>
          </div>

          {/* 江南新材特别跟踪 */}
          <div className="rounded-md border border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_12%)]/20 p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[hsl(42_90%_58%)]">
              <AlertCircle className="h-4 w-4" />
              重点跟踪：{specialStockCode}
              {specialCandidateLog ? (
                <span className="text-xs text-green-400">
                  · 候选列表{specialCandidateLog.passed ? '✅通过' : '❌过滤'}
                </span>
              ) : specialSuccessLog ? (
                <span className="text-xs text-green-400">
                  · 成功列表{specialSuccessLog.passed ? '✅通过' : '❌过滤'}
                </span>
              ) : (
                <span className="text-xs text-red-400">· 未出现在任何池中</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono md:grid-cols-4">
              <Chip label="今日炸板池" pass={specialStockInZbToday} />
              <Chip label="昨日炸板池" pass={specialStockInZbYesterday} />
              <Chip label="前日炸板池(T-2)" pass={specialStockInZbTwoDaysAgo} />
              <Chip label="大前日炸板池(T-3)" pass={specialStockInZbThreeDaysAgo} />
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 font-mono md:grid-cols-4">
              <Chip label="今日涨停池" pass={specialStockInZtToday} />
              <Chip label="昨日涨停池" pass={specialStockInZtYesterday} />
              <Chip label="前日涨停池(T-2)" pass={specialStockInZtTwoDaysAgo} />
              <Chip label="大前日涨停池(T-3)" pass={specialStockInZtThreeDaysAgo} />
            </div>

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

          {/* 候选列表筛选日志 */}
          <DebugLogTable
            title={`候选列表筛选日志（今日炸板池 → 预测次日反包）：${candidatePassCount} 通过 / ${candidateFilterLog.length} 总计${isSearching ? ` · 搜索匹配 ${searchCandidateLog.length} 条` : ''}`}
            logs={searchCandidateLog}
          />

          {/* 成功列表筛选日志 */}
          <DebugLogTable
            title={`成功列表筛选日志（今日涨停池 → 再次反包成功）：${successPassCount} 通过 / ${successFilterLog.length} 总计${isSearching ? ` · 搜索匹配 ${searchSuccessLog.length} 条` : ''}`}
            logs={searchSuccessLog}
          />

          {/* 今日炸板池明细 */}
          <PoolTable
            title={`今日炸板池明细 (${today}) · 前 ${Math.min(50, zbPoolTodaySample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'zbc', label: '炸板次数', width: 'w-20', align: 'right' },
              { key: 'lbc', label: '连板数', width: 'w-16', align: 'right' },
              { key: 'zdp', label: '涨跌幅%', width: 'w-20', align: 'right' },
              { key: 'hybk', label: '行业板块' },
            ]}
            rows={zbPoolTodaySample}
          />

          {/* 昨日炸板池明细 */}
          <PoolTable
            title={`昨日炸板池明细 (${yesterday}) · 前 ${Math.min(50, zbPoolYesterdaySample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'zbc', label: '炸板次数', width: 'w-20', align: 'right' },
              { key: 'lbc', label: '连板数', width: 'w-16', align: 'right' },
              { key: 'zdp', label: '涨跌幅%', width: 'w-20', align: 'right' },
              { key: 'hybk', label: '行业板块' },
            ]}
            rows={zbPoolYesterdaySample}
          />

          {/* 今日涨停池明细 */}
          <PoolTable
            title={`今日涨停池明细 (${today}) · 前 ${Math.min(50, ztPoolTodaySample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板数', width: 'w-20', align: 'right' },
              { key: 'hybk', label: '行业板块' },
            ]}
            rows={ztPoolTodaySample}
          />

          {/* 昨日涨停池明细 */}
          <PoolTable
            title={`昨日涨停池明细 (${yesterday}) · 前 ${Math.min(50, ztPoolYesterdaySample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板数', width: 'w-20', align: 'right' },
              { key: 'hybk', label: '行业板块' },
            ]}
            rows={ztPoolYesterdaySample}
          />

          {/* 前日涨停池明细 */}
          <PoolTable
            title={`前日涨停池明细 (${twoDaysAgo}) · 前 ${Math.min(50, ztPoolTwoDaysAgoSample.length)} 只`}
            columns={[
              { key: 'code', label: '代码', width: 'w-20' },
              { key: 'name', label: '名称', width: 'w-28' },
              { key: 'lbc', label: '连板数', width: 'w-20', align: 'right' },
              { key: 'hybk', label: '行业板块' },
            ]}
            rows={ztPoolTwoDaysAgoSample}
          />
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone: 'red' | 'orange' }) {
  const color = tone === 'red' ? 'text-[hsl(0_85%_65%)]' : 'text-[hsl(30_95%_65%)]';
  return (
    <div className="rounded-md border border-border/40 bg-card/40 p-2">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

function Chip({ label, pass }: { label: string; pass: boolean }) {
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

function DebugLogTable({ title, logs }: { title: string; logs: FanbaoDebugInfo['candidateFilterLog'] }) {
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
                      <span className="shrink-0">{s.check} →</span>
                      <span className="text-foreground">{s.result}</span>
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
}

function PoolTable({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: PoolColumn[];
  rows: Record<string, any>[];
}) {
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
      {expanded && rows.length > 0 && (
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-[11px]">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                {columns.map(c => (
                  <th
                    key={c.key}
                    className={`px-1.5 py-1 font-medium ${c.width || ''} ${
                      c.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono text-foreground">
              {rows.map((row, i) => (
                <tr
                  key={`${row.code || i}`}
                  className="border-t border-border/20 hover:bg-accent/20"
                >
                  {columns.map(c => (
                    <td
                      key={c.key}
                      className={`px-1.5 py-1 ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {row[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {expanded && rows.length === 0 && (
        <div className="mt-2 text-[11px] text-muted-foreground">暂无数据</div>
      )}
    </div>
  );
}
