import { useNavigate } from 'react-router-dom';
import { ArrowRight, Trophy, RefreshCw } from 'lucide-react';
import { useFetchData, fetchWeakToStrongStocks } from '@/services/quoteApi';
import type { IWeakToStrongStock } from '@/data/weaktostrongstocks';

export default function TopCandidatesSection() {
  const navigate = useNavigate();
  const { data, loading, refresh } = useFetchData<IWeakToStrongStock[]>(
    () => fetchWeakToStrongStocks(),
    [],
    true
  );

  const top5 = [...(data || [])]
    .filter((s) => s.isTodayCandidate)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const getBadBoardTypeLabel = (type: string) => {
    const map: Record<string, string> = {
      repeated_open: '反复开板',
      late_close: '尾盘回封',
      failed_close: '未能回封',
    };
    return map[type] || type;
  };

  const getScoreColor = (score: number) => {
    if (score >= 85) return 'text-[#ef4444]';
    if (score >= 70) return 'text-[#f5b841]';
    return 'text-muted-foreground';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">
          <span className="mr-2 text-[hsl(42_90%_58%)]">◆</span>
          今日弱转强候选 Top5
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={refresh}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => navigate('/weak-to-strong')}
            className="flex items-center gap-1 text-xs text-[hsl(42_90%_58%)] hover:underline"
          >
            查看全部 <ArrowRight className="size-3" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border/50 bg-card/40 backdrop-blur-sm">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">排名</th>
              <th className="px-3 py-2 text-left font-medium">代码</th>
              <th className="px-3 py-2 text-left font-medium">名称</th>
              <th className="px-3 py-2 text-left font-medium hidden md:table-cell">烂板类型</th>
              <th className="px-3 py-2 text-right font-medium">评分</th>
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-t border-border/30">
                    <td className="px-3 py-3">
                      <div className="h-5 w-5 animate-pulse rounded bg-card/60" />
                    </td>
                    <td colSpan={3} className="px-3 py-3">
                      <div className="h-4 w-32 animate-pulse rounded bg-card/60" />
                    </td>
                    <td className="px-3 py-3">
                      <div className="ml-auto h-5 w-12 animate-pulse rounded bg-card/60" />
                    </td>
                  </tr>
                ))
              : top5.map((stock, idx) => (
                  <tr
                    key={stock.code}
                    onClick={() => navigate(`/stock/${stock.code}`, { state: { source: 'weak_to_strong' } })}
                    className="cursor-pointer border-t border-border/40 transition-colors hover:bg-[hsl(42_90%_58%)]/5"
                  >
                    <td className="px-3 py-2.5">
                      <span
                        className={`flex size-5 items-center justify-center rounded text-xs font-bold ${
                          idx === 0
                            ? 'bg-[#f5b841] text-[hsl(222_47%_8%)]'
                            : idx < 3
                              ? 'bg-[#ef4444]/20 text-[#ef4444]'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{stock.code}</td>
                    <td className="px-3 py-2.5 font-medium">{stock.name}</td>
                    <td className="px-3 py-2.5 hidden text-xs text-muted-foreground md:table-cell">
                      {getBadBoardTypeLabel(stock.badBoardType)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums ${getScoreColor(stock.score)}`}>
                      <Trophy className="mr-1 inline size-3" />
                      {stock.score}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {!loading && top5.length === 0 && (
          <div className="py-8 text-center text-xs text-muted-foreground">
            今日暂无符合条件的弱转强候选股票
          </div>
        )}
      </div>
    </div>
  );
}
