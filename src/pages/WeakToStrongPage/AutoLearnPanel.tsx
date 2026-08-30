import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Brain,
  Play,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BarChart3,
  Calendar,
  History,
  Trash2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  getLureCases,
  getPositiveCases,
  getNegativeCases,
  getLastRunDate,
  runAutoLearn,
  clearAllCases,
  removeCasesByCodes,
  calcCaseSimilarity,
  shouldAutoRun,
  runBacktest,
  getAutoLearnLogs,
  type WeakToStrongCase,
  type WeakCaseLabel,
  type WtsAutoLearnLogEntry,
} from '@/services/weakToStrongAutoLearn';
import type { PredictedStock } from '@/services/quoteApi';
import type { WtsFailureRiskResult } from '@/services/weakToStrongRisk';
import { Bug, Info } from 'lucide-react';

interface AutoLearnPanelProps {
  stock?: PredictedStock;
  riskResult?: WtsFailureRiskResult | null;
  onRecalcRisk?: () => void;
}

const LABEL_META: Record<WeakCaseLabel, { label: string; color: string; icon: typeof AlertTriangle }> = {
  lure: { label: '诱多案例', color: 'text-[#fbbf24]', icon: AlertTriangle },
  positive: { label: '正样本', color: 'text-[#ef4444]', icon: CheckCircle2 },
  negative: { label: '负样本', color: 'text-[#22c55e]', icon: XCircle },
};

export default function AutoLearnPanel({ stock, riskResult, onRecalcRisk }: AutoLearnPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [cases, setCases] = useState<WeakToStrongCase[]>([]);
  const [lastDate, setLastDate] = useState('');
  const [lastLog, setLastLog] = useState<WtsAutoLearnLogEntry | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [isLearning, setIsLearning] = useState(false);
  const navigate = useNavigate();

  const loadData = useCallback(() => {
    const lure = getLureCases();
    const pos = getPositiveCases();
    const neg = getNegativeCases();
    setCases([...lure, ...pos, ...neg]);
    setLastDate(getLastRunDate() || '');
    const logs = getAutoLearnLogs();
    setLastLog(logs[0] ?? null);
  }, []);

  useEffect(() => {
    loadData();
    // 自动执行：收盘后且今日未学习过
    if (shouldAutoRun()) {
      // 延迟 2 秒执行，避免页面刚加载时阻塞
      const timer = setTimeout(() => {
        handleRunLearn();
      }, 2000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunLearn = async () => {
    setIsLearning(true);
    try {
      const result = await runAutoLearn();
      toast.success(
        `自动学习完成：新增${result.lureAdded + result.positiveAdded + result.negativeAdded}个案例 ` +
        `（诱多${result.lureAdded} / 正${result.positiveAdded} / 负${result.negativeAdded}）`,
      );
      loadData();
      if (onRecalcRisk) onRecalcRisk();
    } catch (error) {
      toast.error(`学习失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLearning(false);
    }
  };

  const handleClearAll = () => {
    if (!confirm('确定要清空所有已收集的弱转强案例吗？此操作不可恢复。')) return;
    clearAllCases();
    loadData();
    if (onRecalcRisk) onRecalcRisk();
    toast.success('已清空全部弱转强案例');
  };

  const [removeCodes, setRemoveCodes] = useState('');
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
    loadData();
    if (onRecalcRisk) onRecalcRisk();
    toast.success(
      `已清除 ${result.total} 条案例（诱多${result.lure} / 正${result.positive} / 负${result.negative}）`,
    );
  };

  const handleBacktest = async () => {
    // 回溯最近 5 个交易日
    const dates = getRecentTradingDays(5);
    if (!confirm(`确定要回溯最近 ${dates.length} 个交易日的案例吗？\n${dates.map(formatDateCN).join('、')}\n预计需要 30-60 秒`)) return;

    setIsLearning(true);
    toast.info(`开始回溯 ${dates.length} 个交易日...`);
    try {
      const logs = await runBacktest(dates);
      let totalLure = 0;
      let totalPos = 0;
      let totalNeg = 0;
      let totalSkip = 0;
      for (const log of logs) {
        totalLure += log.lureAdded;
        totalPos += log.positiveAdded;
        totalNeg += log.negativeAdded;
        totalSkip += log.skipped;
      }
      toast.success(
        `回溯完成：新增${totalLure + totalPos + totalNeg}个案例` +
        `（诱多${totalLure} / 正${totalPos} / 负${totalNeg}），跳过${totalSkip}个`,
      );
      loadData();
      if (onRecalcRisk) onRecalcRisk();
    } catch (error) {
      toast.error(`回溯失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLearning(false);
    }
  };

  const handleViewCase = (c: WeakToStrongCase) => {
    navigate(`/weak-learn-case/${c.id}`);
  };

  const lureCases = cases.filter((c) => c.label === 'lure');
  const positiveCases = cases.filter((c) => c.label === 'positive');
  const negativeCases = cases.filter((c) => c.label === 'negative');

  const total = cases.length;
  const hasEnoughSamples = positiveCases.length >= 1 || negativeCases.length >= 1;

  return (
    <TooltipProvider delayDuration={200}>
      <Card className="border-border/40 bg-card/60 backdrop-blur">
        <CardHeader
          className="cursor-pointer select-none py-3"
          onClick={() => setExpanded((v) => !v)}
        >
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Brain className="size-4 text-primary" />
              弱转强自动学习
              <Badge
                variant="secondary"
                className="text-[10px] font-normal"
              >
                {total} 例
              </Badge>
              {hasEnoughSamples ? (
                <Badge
                  variant="secondary"
                  className="text-[10px] font-normal bg-[#22c55e]/20 text-[#22c55e]"
                >
                  <Sparkles className="mr-0.5 size-2.5" />
                  评分已启用
                </Badge>
              ) : (
                <Badge
                  variant="secondary"
                  className="text-[10px] font-normal bg-muted text-muted-foreground"
                >
                  样本不足未启用
                </Badge>
              )}
            </CardTitle>
            <div className="flex items-center gap-2 text-muted-foreground">
              {lastDate && (
                <span className="text-xs">
                  最近学习：{formatDateCN(lastDate)}
                </span>
              )}
              {expanded ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )}
            </div>
          </div>
        </CardHeader>

          <div
            className={
              'overflow-hidden transition-all duration-200 ' +
              (expanded ? 'max-h-[3000px] opacity-100' : 'max-h-0 opacity-0')
            }
          >
              <CardContent className="space-y-4 pb-4 pt-0">
                {/* 统计行 */}
                <div className="grid grid-cols-3 gap-3">
                  <StatCard
                    label="诱多案例"
                    count={lureCases.length}
                    color="text-[#fbbf24]"
                    icon={AlertTriangle}
                    desc="T-1烂板，次日转强为假突破"
                  />
                  <StatCard
                    label="正样本"
                    count={positiveCases.length}
                    color="text-[#ef4444]"
                    icon={CheckCircle2}
                    desc="次日涨幅 > 1%，成功转强"
                  />
                  <StatCard
                    label="负样本"
                    count={negativeCases.length}
                    color="text-[#22c55e]"
                    icon={XCircle}
                    desc="次日涨幅 ≤ 1%，转强失败"
                  />
                </div>

                {/* 操作栏 */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={handleRunLearn}
                    disabled={isLearning}
                    className="gap-1.5"
                  >
                    {isLearning ? (
                      <RotateCcw className="size-3.5 animate-spin" />
                    ) : (
                      <Play className="size-3.5" />
                    )}
                    {isLearning ? '学习中...' : '执行自动学习'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleBacktest}
                    disabled={isLearning}
                    className="gap-1.5"
                  >
                    <History className="size-3.5" />
                    回溯近5日
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleClearAll}
                    className="gap-1.5"
                  >
                    <Trash2 className="size-3.5" />
                    清空案例
                  </Button>
                  <div className="ml-auto flex items-center gap-1.5">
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
                  <div className="ml-auto text-xs text-muted-foreground">
                    样本数 ≥ 3 时自动启用案例匹配评分调整
                  </div>
                </div>

                {/* 本次学习烂板判断调试表 */}
                {lastLog && lastLog.successStocks.length > 0 && (
                  <div className="mt-2">
                    <button
                      onClick={() => setShowDebug((v) => !v)}
                      className="flex w-full items-center justify-between rounded-md border border-border/30 bg-card/30 px-3 py-2 text-left transition hover:bg-card/50"
                    >
                      <div className="flex items-center gap-2 text-xs text-foreground">
                        <Bug className="size-3.5 text-muted-foreground" />
                        <span>本次学习明细（{lastLog.successStocks.length} 只）</span>
                        <span className="text-[10px] text-muted-foreground">
                          含烂板判断过程
                        </span>
                      </div>
                      <ChevronDown
                        className={`size-4 text-muted-foreground transition-transform ${showDebug ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {showDebug && (
                      <div className="mt-2 max-h-96 overflow-x-auto overflow-y-auto rounded-md border border-border/30 bg-background/30">
                        <table className="w-full min-w-[720px] text-[11px]">
                          <thead className="sticky top-0 z-10 bg-muted/60 text-muted-foreground backdrop-blur-sm">
                            <tr>
                              <th className="px-2 py-1.5 text-left font-medium">股票</th>
                              <th className="px-2 py-1.5 text-center font-medium">分类</th>
                              <th className="px-2 py-1.5 text-right font-medium">T日涨幅</th>
                              <th className="px-2 py-1.5 text-center font-medium">炸板次</th>
                              <th className="px-2 py-1.5 text-center font-medium">首封</th>
                              <th className="px-2 py-1.5 text-center font-medium">末封</th>
                              <th className="px-2 py-1.5 text-center font-medium">烂板</th>
                              <th className="px-2 py-1.5 text-left font-medium">命中规则</th>
                              <th className="px-2 py-1.5 text-left font-medium">数据来源</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lastLog.successStocks.map((s) => (
                              <tr key={s.code} className="border-t border-border/20 hover:bg-accent/20">
                                <td className="px-2 py-1 whitespace-nowrap">
                                  <span className="font-medium text-foreground">{s.name}</span>
                                  <span className="ml-1 font-mono text-[10px] text-muted-foreground">{s.code}</span>
                                </td>
                                <td className="px-2 py-1 text-center">
                                  <span
                                    className={
                                      s.label === 'lure'
                                        ? 'text-[#fbbf24]'
                                        : s.label === 'positive'
                                          ? 'text-[#ef4444]'
                                          : 'text-[#22c55e]'
                                    }
                                  >
                                    {s.label === 'lure' ? '诱多' : s.label === 'positive' ? '正' : '负'}
                                  </span>
                                </td>
                                <td
                                  className={`px-2 py-1 text-right font-mono tabular-nums ${
                                    s.tDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'
                                  }`}
                                >
                                  {s.tDayChange >= 0 ? '+' : ''}{s.tDayChange.toFixed(2)}%
                                </td>
                                <td className="px-2 py-1 text-center font-mono tabular-nums text-foreground">
                                  {s.openBoardCount}
                                </td>
                                <td className="px-2 py-1 text-center font-mono tabular-nums text-muted-foreground">
                                  {s.firstSealTime}
                                </td>
                                <td className="px-2 py-1 text-center font-mono tabular-nums text-muted-foreground">
                                  {s.finalSealTime}
                                </td>
                                <td className="px-2 py-1 text-center">
                                  {s.isBadBoard ? (
                                    <span className="text-[#f97316]">是</span>
                                  ) : (
                                    <span className="text-[#22c55e]">否</span>
                                  )}
                                </td>
                                <td className="px-2 py-1 text-muted-foreground" title={s.badBoardReason}>
                                  <div className="truncate max-w-[180px]" title={s.badBoardRule}>
                                    {s.badBoardRule || '-'}
                                  </div>
                                </td>
                                <td className="px-2 py-1 text-muted-foreground">
                                  {s.badBoardJudgeSource || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <div className="px-2 py-1.5 text-[10px] text-muted-foreground">
                          规则说明：烂板判断优先使用 T-1 日涨停池真实 fbt/lbt/zbc 数据，按顺序：
                          zbc≥2 → 烂板 | 首封≥10点+zbc≥1 → 烂板 | 末封≥10:30+zbc≥1 → 烂板 | 尾盘 → 烂板
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 当前股票案例匹配（如有） */}
                {stock && riskResult && (
                  <CurrentMatchCard riskResult={riskResult} />
                )}

                {/* 案例列表 Tabs */}
                <Tabs defaultValue="lure" className="w-full">
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="lure" className="text-xs">
                      诱多案例 ({lureCases.length})
                    </TabsTrigger>
                    <TabsTrigger value="positive" className="text-xs">
                      正样本 ({positiveCases.length})
                    </TabsTrigger>
                    <TabsTrigger value="negative" className="text-xs">
                      负样本 ({negativeCases.length})
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="lure" className="mt-3">
                    <CaseList
                      cases={lureCases}
                      label="lure"
                      onView={handleViewCase}
                    />
                  </TabsContent>
                  <TabsContent value="positive" className="mt-3">
                    <CaseList
                      cases={positiveCases}
                      label="positive"
                      onView={handleViewCase}
                    />
                  </TabsContent>
                  <TabsContent value="negative" className="mt-3">
                    <CaseList
                      cases={negativeCases}
                      label="negative"
                      onView={handleViewCase}
                    />
                  </TabsContent>
                </Tabs>
              </CardContent>
          </div>
        </Card>
      </TooltipProvider>
    );
}

// ========== 当前股票匹配卡 ==========

function CurrentMatchCard({ riskResult }: { riskResult: WtsFailureRiskResult }) {
  const {
    collectedLureSimilarity = 0,
    collectedPositiveSimilarity = 0,
    collectedNegativeSimilarity = 0,
    collectedLureCount = 0,
    collectedPositiveCount = 0,
    collectedNegativeCount = 0,
    collectedCasesEnabled = false,
  } = riskResult;

  return (
    <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary">
        <BarChart3 className="size-3.5" />
        当前股票与收集案例匹配度
        {collectedCasesEnabled ? (
          <Badge
            variant="secondary"
            className="ml-auto text-[10px] bg-[#22c55e]/20 text-[#22c55e]"
          >
            已应用
          </Badge>
        ) : (
          <Badge
            variant="secondary"
            className="ml-auto text-[10px] bg-muted text-muted-foreground"
          >
            未启用
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3 text-center">
        <MatchBar
          label="诱多案例"
          value={collectedLureSimilarity}
          count={collectedLureCount}
          color="#fbbf24"
        />
        <MatchBar
          label="正样本"
          value={collectedPositiveSimilarity}
          count={collectedPositiveCount}
          color="#ef4444"
        />
        <MatchBar
          label="负样本"
          value={collectedNegativeSimilarity}
          count={collectedNegativeCount}
          color="#22c55e"
        />
      </div>
    </div>
  );
}

function MatchBar({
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
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">{label}</span>
        <span className="text-[11px] tabular-nums" style={{ color }}>
          {value.toFixed(0)}%
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${value}%`, backgroundColor: color }}
        />
      </div>
      <div className="mt-1 text-[10px] text-muted-foreground">
        {count} 例样本
      </div>
    </div>
  );
}

// ========== 统计卡 ==========

function StatCard({
  label,
  count,
  color,
  icon: Icon,
  desc,
}: {
  label: string;
  count: number;
  color: string;
  icon: typeof AlertTriangle;
  desc: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="rounded-md border border-border/40 bg-background/40 p-3 transition-colors hover:bg-background/70">
          <div className="flex items-center gap-2">
            <Icon className={`size-4 ${color}`} />
            <span className="text-xs text-muted-foreground">{label}</span>
          </div>
          <div className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>
            {count}
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">
        {desc}
      </TooltipContent>
    </Tooltip>
  );
}

// ========== 案例列表 ==========

function CaseList({
  cases,
  label,
  onView,
}: {
  cases: WeakToStrongCase[];
  label: WeakCaseLabel;
  onView: (c: WeakToStrongCase) => void;
}) {
  const meta = LABEL_META[label];
  const Icon = meta.icon;

  // 分页 hooks 必须在任何 early return 之前
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // 按日期倒序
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

  if (cases.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border/40 py-8 text-center">
        <Icon className={`mb-2 size-8 ${meta.color} opacity-40`} />
        <div className="text-sm text-muted-foreground">
          暂无{meta.label}
        </div>
        <div className="mt-1 text-xs text-muted-foreground/70">
          点击「执行自动学习」收集历史案例
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="space-y-2">
        {pageItems.map((c) => {
        const tDayKline = c.kline6d?.find(
          (k) => k.date.replace(/-/g, '') === c.date,
        );
        const change = tDayKline?.changePercent ?? 0;
        return (
          <div
            key={c.id}
            className="w-full rounded-md border border-border/40 bg-background/40 p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-background/80"
          >
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.code}</span>
                  <Badge
                    variant="secondary"
                    className={`text-[10px] ${
                      label === 'lure'
                        ? 'bg-[#f59e0b]/20 text-[#fbbf24]'
                        : label === 'positive'
                        ? 'bg-[#ef4444]/20 text-[#ef4444]'
                        : 'bg-[#22c55e]/20 text-[#22c55e]'
                    }`}
                  >
                    {label === 'positive'
                      ? `+${change.toFixed(2)}%`
                      : label === 'negative'
                      ? `${change.toFixed(2)}%`
                      : '诱多'}
                  </Badge>
                </div>
                <div className="mt-0.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Calendar className="size-3" />
                    {formatDateCN(c.date)}
                  </span>
                  <span>换手率 {c.features.turnoverRate.toFixed(1)}%</span>
                  <span>量比 {c.features.volumeRatio.toFixed(2)}</span>
                  <span>炸板 {c.features.openBoardCount}次</span>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 shrink-0 px-2 text-[11px]"
                onClick={() => onView(c)}
              >
                查看详情
              </Button>
            </div>
          </div>
        );
      })}
      </div>

      {/* 分页控件 */}
      {totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between border-t border-border/30 pt-2">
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

// 工具：从 weakToStrongAutoLearn 导出的 calcCaseSimilarity 辅助
export { calcCaseSimilarity };

function formatDateCN(d: string): string {
  if (!d) return d;
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
  return d;
}

/** 获取最近 N 个交易日（YYYYMMDD，倒序） */
function getRecentTradingDays(n: number): string[] {
  const result: string[] = [];
  const d = new Date();
  while (result.length < n) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) {
      result.push(
        `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`,
      );
    }
    d.setDate(d.getDate() - 1);
  }
  // runBacktest 要求按升序（从早到晚）
  return result.reverse();
}
