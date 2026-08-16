import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpDown, ChevronDown, ChevronUp } from 'lucide-react';
import type { IWeakToStrongStock } from '@/data/weaktostrongstocks';

interface StockListSectionProps {
  stocks: IWeakToStrongStock[];
  activeTab: 'candidates' | 'backtest';
}

type SortKey = 'score' | 'turnoverRate' | 'volumeRatio' | 'consecutiveBoards';
type SortOrder = 'asc' | 'desc';

export default function StockListSection({ stocks }: StockListSectionProps) {
  const navigate = useNavigate();
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [expandedCode, setExpandedCode] = useState<string | null>(null);

  const sortedStocks = useMemo(() => {
    return [...stocks].sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      return sortOrder === 'desc' ? bVal - aVal : aVal - bVal;
    });
  }, [stocks, sortKey, sortOrder]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc');
    } else {
      setSortKey(key);
      setSortOrder('desc');
    }
  };

  const getBadBoardTypeLabel = (type: string) => {
    const map: Record<string, string> = {
      repeated_open: '反复开板',
      late_close: '尾盘回封',
      failed_close: '未能回封',
    };
    return map[type] || type;
  };

  const getBadBoardTypeColor = (type: string) => {
    const map: Record<string, string> = {
      repeated_open: 'bg-[#ef4444]/10 text-[#ef4444] border-[#ef4444]/30',
      late_close: 'bg-[#f59e0b]/10 text-[#f59e0b] border-[#f59e0b]/30',
      failed_close: 'bg-[#64748b]/10 text-[#94a3b8] border-[#64748b]/30',
    };
    return map[type] || '';
  };

  const getPerformanceLabel = (perf: string) => {
    const map: Record<string, string> = {
      limit_up: '涨停',
      big_up: '大涨',
      flat: '平盘',
      down: '下跌',
    };
    return map[perf] || perf;
  };

  const getPerformanceColor = (perf: string) => {
    const map: Record<string, string> = {
      limit_up: 'text-[#ef4444]',
      big_up: 'text-[#fb923c]',
      flat: 'text-muted-foreground',
      down: 'text-[#22c55e]',
    };
    return map[perf] || '';
  };

  const getScoreColor = (score: number) => {
    if (score >= 85) return 'text-[#ef4444]';
    if (score >= 70) return 'text-[#f5b841]';
    return 'text-muted-foreground';
  };

  const SortHeader = ({ label, field }: { label: string; field: SortKey }) => {
    const isActive = sortKey === field;
    return (
      <th
        className="cursor-pointer select-none px-3 py-2 text-right font-medium transition-colors hover:text-foreground"
        onClick={() => handleSort(field)}
      >
        <span className="inline-flex items-center gap-0.5">
          {label}
          <ArrowUpDown className={`size-3 ${isActive ? 'text-[hsl(42_90%_58%)]' : 'opacity-50'}`} />
        </span>
      </th>
    );
  };

  return (
    <div className="overflow-hidden rounded-lg border border-border/50 bg-card/30 backdrop-blur-sm">
      <div className="w-full overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 text-left font-medium">股票代码</th>
              <th className="px-3 py-2.5 text-left font-medium">股票名称</th>
              <th className="px-3 py-2.5 text-left font-medium">烂板日</th>
              <th className="px-3 py-2.5 text-left font-medium">烂板类型</th>
              <SortHeader label="换手率" field="turnoverRate" />
              <SortHeader label="量比" field="volumeRatio" />
              <th className="px-3 py-2.5 text-left font-medium">次日表现</th>
              <SortHeader label="连板数" field="consecutiveBoards" />
              <SortHeader label="入选评分" field="score" />
            </tr>
          </thead>
          <tbody>
            {sortedStocks.map((stock) => (
              <tbody key={stock.code} className="border-t border-border/30">
                <tr
                  onClick={() => {
                    setExpandedCode(expandedCode === stock.code ? null : stock.code);
                  }}
                  className="cursor-pointer transition-colors hover:bg-[hsl(42_90%_58%)]/5"
                >
                  <td className="px-3 py-3 font-mono text-xs text-muted-foreground">{stock.code}</td>
                  <td className="px-3 py-3 font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      {stock.name}
                      {stock.caseName && (
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-normal text-[hsl(42_90%_58%)] bg-[hsl(42_90%_58%)]/15">
                          {stock.caseName}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-muted-foreground">{stock.badBoardDate}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] ${getBadBoardTypeColor(stock.badBoardType)}`}
                    >
                      {getBadBoardTypeLabel(stock.badBoardType)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#fb923c]">
                    {stock.turnoverRate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#f5b841]">
                    {stock.volumeRatio.toFixed(1)}
                  </td>
                  <td className={`px-3 py-3 text-left font-medium ${getPerformanceColor(stock.nextDayPerformance)}`}>
                    {getPerformanceLabel(stock.nextDayPerformance)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#a855f7]">
                    {stock.consecutiveBoards > 0 ? `${stock.consecutiveBoards}板` : '—'}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <span className={`font-mono text-base font-bold tabular-nums ${getScoreColor(stock.score)}`}>
                        {stock.score}
                      </span>
                      {expandedCode === stock.code ? (
                        <ChevronUp className="size-3 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-3 text-muted-foreground" />
                      )}
                    </div>
                  </td>
                </tr>
                {expandedCode === stock.code && (
                  <tr className="bg-card/50">
                    <td colSpan={9} className="px-4 py-3">
                      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div>
                          <div className="mb-1.5 text-xs font-medium text-muted-foreground">入选理由</div>
                          <div className="flex flex-wrap gap-1.5">
                            {stock.reasons.map((r, i) => (
                              <span
                                key={i}
                                className="rounded bg-[hsl(42_90%_58%)]/10 px-2 py-1 text-xs text-[hsl(42_90%_58%)]"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/stock/${stock.code}`, { state: { source: 'weak_to_strong' } });
                          }}
                          className="shrink-0 rounded-md bg-[hsl(42_90%_58%)] px-3 py-1.5 text-xs font-medium text-[hsl(222_47%_8%)] transition-colors hover:bg-[hsl(42_90%_65%)]"
                        >
                          查看K线详情 →
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
