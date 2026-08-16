import { useState, useMemo, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrainCircuit, ChevronDown, Play, BookOpen, CheckCircle2, XCircle, RefreshCcw, Trash2, ChevronLeft, ChevronRight, XCircle as XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import type { AutoLearnLogEntry, FanbaoCase } from '@/services/fanbaoAutoLearn';
import { getPositiveCases, getNegativeCases, clearAllCases, removeCasesByCodes } from '@/services/fanbaoAutoLearn';

interface AutoLearnPanelProps {
  running: boolean;
  positiveCount: number;
  negativeCount: number;
  lastRun: string | null;
  logs: AutoLearnLogEntry[];
  open: boolean;
  onToggle: () => void;
  onRun: () => void;
}

/** 自动学习面板：展示收集进度、案例统计、执行日志 */
export default function AutoLearnPanel({
  running,
  positiveCount,
  negativeCount,
  lastRun,
  logs,
  open,
  onToggle,
  onRun,
}: AutoLearnPanelProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'stats' | 'positive' | 'negative'>('stats');
  const [removeCodes, setRemoveCodes] = useState('');

  const total = positiveCount + negativeCount;
  const posRate = total > 0 ? Math.round((positiveCount / total) * 100) : 0;

  const handleClear = () => {
    if (confirm('确认清空所有已收集的正/负案例和日志？此操作不可撤销。')) {
      clearAllCases();
      toast.success('已清空所有案例和日志');
      setTimeout(() => window.location.reload(), 500);
    }
  };

  const handleRemoveByCodes = () => {
    const codes = removeCodes
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (codes.length === 0) {
      toast.warning('请输入要清除的股票代码');
      return;
    }
    if (!confirm(`确定要清除以下 ${codes.length} 只股票的案例吗？\n${codes.join('、')}\n此操作不可恢复。`)) return;
    const result = removeCasesByCodes(codes);
    setRemoveCodes('');
    toast.success(
      `已清除 ${result.total} 条案例（正${result.positive} / 负${result.negative}）`,
    );
    setTimeout(() => window.location.reload(), 500);
  };

  const loadCases = (type: 'positive' | 'negative') => {
    return type === 'positive' ? getPositiveCases() : getNegativeCases();
  };

  const formatDateCN = (d: string) => {
    if (!d) return d;
    if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    return d;
  };

  return (
    <Fragment>
      <div className="mt-6 rounded-lg border border-border/40 bg-card/30">
      {/* 头部 */}
      <button
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <BrainCircuit className="size-4 text-[hsl(42_90%_58%)]" />
          <span className="text-sm font-semibold text-foreground">自动学习</span>
          <Badge variant="outline" className="text-[11px]">
            正 {positiveCount} / 负 {negativeCount}
          </Badge>
          {running && (
            <Badge variant="secondary" className="animate-pulse text-[11px]">
              执行中
            </Badge>
          )}
        </div>
        <ChevronDown
          className={`size-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="border-t border-border/40 px-4 py-4">
          {/* 统计卡片 */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-md border border-border/40 bg-background/40 p-3">
              <div className="text-xs text-muted-foreground">已收集正样本</div>
              <div className="mt-1 text-xl font-bold text-[#ef4444] tabular-nums">{positiveCount}</div>
            </div>
            <div className="rounded-md border border-border/40 bg-background/40 p-3">
              <div className="text-xs text-muted-foreground">已收集负样本</div>
              <div className="mt-1 text-xl font-bold text-[#22c55e] tabular-nums">{negativeCount}</div>
            </div>
            <div className="rounded-md border border-border/40 bg-background/40 p-3">
              <div className="text-xs text-muted-foreground">正样本占比</div>
              <div className="mt-1 text-xl font-bold text-[hsl(42_90%_58%)] tabular-nums">{posRate}%</div>
            </div>
            <div className="rounded-md border border-border/40 bg-background/40 p-3">
              <div className="text-xs text-muted-foreground">上次执行</div>
              <div className="mt-1 text-sm font-medium text-foreground">
                {lastRun ? formatDateCN(lastRun) : '尚未执行'}
              </div>
            </div>
          </div>

          {/* 操作按钮 */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={onRun}
              disabled={running}
              className="bg-[hsl(42_90%_58%)] text-[hsl(222_47%_8%)] hover:bg-[hsl(42_90%_68%)]"
            >
              <Play className="mr-1 size-3.5" />
              {running ? '执行中...' : '立即执行'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab(activeTab === 'positive' ? 'stats' : 'positive')}
            >
              <BookOpen className="mr-1 size-3.5" />
              查看正样本 ({positiveCount})
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab(activeTab === 'negative' ? 'stats' : 'negative')}
            >
              <BookOpen className="mr-1 size-3.5" />
              查看负样本 ({negativeCount})
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleClear}
              className="ml-auto text-[#ef4444] hover:bg-[#ef4444]/10 hover:text-[#ef4444]"
            >
              <Trash2 className="mr-1 size-3.5" />
              清空数据
            </Button>
            <div className="ml-2 flex items-center gap-1.5">
              <Input
                type="text"
                value={removeCodes}
                onChange={(e) => setRemoveCodes(e.target.value)}
                placeholder="输入代码清除，多个用逗号分隔"
                className="h-7 w-48 px-2 text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={handleRemoveByCodes}
                className="gap-1.5"
              >
                <XCircle className="size-3.5" />
                清除指定
              </Button>
            </div>
          </div>

          {/* Tab 内容 */}
          <div className="mt-4">
            {activeTab === 'stats' && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground">执行日志（最近 10 条）</div>
                {logs.length === 0 ? (
                  <div className="rounded-md border border-dashed border-border/40 p-6 text-center text-xs text-muted-foreground">
                    暂无执行记录，点击「立即执行」开始收集案例
                  </div>
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto">
                    {logs.slice(0, 10).map((log, idx) => (
                      <div
                        key={idx}
                        className="rounded-md border border-border/40 bg-background/30 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-foreground">
                            [自动学习] {log.time}
                          </span>
                          {log.error ? (
                             <Badge variant="destructive" className="text-[10px]">
                               异常
                             </Badge>
                           ) : log.info ? (
                             <Badge variant="secondary" className="text-[10px]">
                               信息
                             </Badge>
                           ) : (
                             <Badge variant="outline" className="text-[10px]">
                               成功
                             </Badge>
                           )}
                        </div>
                        <div className="mt-1 text-muted-foreground">
                          T-1日={formatDateCN(log.prevDate)} | 找到 {log.successStockCount} 只反包成功
                          {log.successStocks.length > 0 && (
                            <div className="mt-1 space-y-0.5">
                              {log.successStocks.slice(0, 3).map((s, i) => (
                                <div key={i} className="flex items-center gap-2 pl-2">
                                  {s.label === 'positive' ? (
                                    <CheckCircle2 className="size-3 shrink-0 text-[#ef4444]" />
                                  ) : (
                                    <XCircle className="size-3 shrink-0 text-[#22c55e]" />
                                  )}
                                  <span className="tabular-nums">
                                    {s.name} {s.code} | 涨幅
                                    <span
                                      className={s.nextDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}
                                    >
                                      {s.nextDayChange >= 0 ? '+' : ''}
                                      {s.nextDayChange.toFixed(2)}%
                                    </span>
                                    | {s.label === 'positive' ? '正样本' : '负样本'}
                                  </span>
                                </div>
                              ))}
                              {log.successStocks.length > 3 && (
                                <div className="pl-2 text-muted-foreground">
                                  ...... 其余 {log.successStocks.length - 3} 只
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="mt-1 flex gap-3 text-[11px] text-muted-foreground">
                          <span>
                            新增正样本：<span className="text-[#ef4444]">{log.positiveAdded}</span>
                          </span>
                          <span>
                            新增负样本：<span className="text-[#22c55e]">{log.negativeAdded}</span>
                          </span>
                          <span>跳过（已存在）：{log.skipped}</span>
                        </div>
                        {log.info && (
                           <div className="mt-1 text-[11px] text-muted-foreground">{log.info}</div>
                         )}
                        {log.error && (
                           <div className="mt-1 text-[11px] text-[#ef4444]">异常：{log.error}</div>
                         )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

              {(activeTab === 'positive' || activeTab === 'negative') && (
                <CaseList
                  cases={loadCases(activeTab)}
                  type={activeTab}
                  onDetail={(c) => navigate(`/fanbao-case/${c.id}`)}
                />
              )}
          </div>
        </div>
       )}
      </div>
    </Fragment>
  );
}

function getTDayChange(c: FanbaoCase): number {
  const tKline = c.kline6d.find((k) => k.date.replace(/-/g, '') === c.date);
  return tKline?.changePercent ?? 0;
}

function CaseList({
  cases,
  type,
  onDetail,
}: {
  cases: FanbaoCase[];
  type: 'positive' | 'negative';
  onDetail: (c: FanbaoCase) => void;
}) {
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const sorted = useMemo(
    () => [...cases].sort((a, b) => b.date.localeCompare(a.date)),
    [cases],
  );
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const pageNumbers = useMemo(() => {
    const nums: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) nums.push(i);
    } else {
      nums.push(1);
      if (currentPage > 3) nums.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) nums.push(i);
      if (currentPage < totalPages - 2) nums.push('...');
      nums.push(totalPages);
    }
    return nums;
  }, [totalPages, currentPage]);

  if (sorted.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border/40 p-8 text-center text-xs text-muted-foreground">
        暂无{type === 'positive' ? '正' : '负'}样本数据
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-foreground">
        {type === 'positive' ? '正样本' : '负样本'}案例列表（共 {sorted.length} 条）
      </div>
      <div className="overflow-x-auto rounded-md border border-border/30">
        <table className="w-full text-xs">
          <thead className="bg-card/80">
            <tr className="text-left text-muted-foreground">
              <th className="py-2 pl-2 font-medium">股票</th>
              <th className="py-2 font-medium">代码</th>
              <th className="py-2 font-medium">日期</th>
              <th className="py-2 font-medium">T日涨幅</th>
              <th className="py-2 font-medium">换手率</th>
              <th className="py-2 pr-2 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((c) => (
              <tr
                key={c.id}
                className="border-t border-border/30 hover:bg-accent/40"
              >
                <td className="py-2 pl-2 font-medium text-foreground">{c.name}</td>
                <td className="py-2 tabular-nums text-muted-foreground">{c.code}</td>
                <td className="py-2 tabular-nums text-muted-foreground">
                  {c.date.slice(0, 4)}-{c.date.slice(4, 6)}-{c.date.slice(6, 8)}
                </td>
                <td
                  className={`py-2 tabular-nums ${getTDayChange(c) >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}
                >
                  {getTDayChange(c) >= 0 ? '+' : ''}
                  {getTDayChange(c).toFixed(2)}%
                </td>
                <td className="py-2 tabular-nums text-muted-foreground">
                  {c.features.turnoverRate.toFixed(1)}%
                </td>
                <td className="py-2 pr-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => onDetail(c)}
                  >
                    查看详情
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 分页控件 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border/30 pt-2">
          <div className="text-[11px] text-muted-foreground">
            共 {sorted.length} 条，第 {currentPage}/{totalPages} 页
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            {pageNumbers.map((n, i) =>
              n === '...' ? (
                <span key={`dots-${i}`} className="px-1 text-xs text-muted-foreground">...</span>
              ) : (
                <Button
                  key={n}
                  variant={n === currentPage ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 min-w-7 px-2 text-xs"
                  onClick={() => setPage(n as number)}
                >
                  {n}
                </Button>
              ),
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
