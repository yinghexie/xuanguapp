import { useState, useMemo, useCallback } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { CHART_COLORS } from '@/lib/chart-colors';
import {
  Snowflake, Flame, AlertTriangle, RefreshCw,
  TrendingUp, TrendingDown, Zap, Target,
  ArrowUpRight, ArrowDownRight, DollarSign, Frown,
  Sun, CloudRain, Wind, Thermometer,
  Activity, BarChart3, Clock, PieChart,
  LineChart, Wallet, TrendingUp as TrendingUpIcon,
  ChevronUp, ChevronDown, Calculator,
  Database, Bug,
  ChevronRight, X, Calendar, Award,
} from 'lucide-react';
import { useFetchData, fetchSentimentHistory, fetchSentimentNodes, fetchSentimentDayDetail, type HistorySentimentDebugItem } from '@/services/quoteApi';
import type { SentimentDebugInfo } from '@/services/quoteApi';
import type { ISentimentDay, SentimentStage, ISentimentFactorBreakdown } from '@/data/sentimentdata';
import { getSentimentFactorBreakdown } from '@/data/sentimentdata';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ISentimentNode } from '@/data/sentimentnodes';
import { logger } from '@lark-apaas/client-toolkit-lite';
const STAGE_CONFIG: Record<SentimentStage, {
  label: string;
  subtitle: string;
  icon: typeof Snowflake;
  bgClass: string;
  borderClass: string;
  textClass: string;
  accent: string;
  strategy: string;
}> = {
  ice_point: {
    label: '冰点期',
    subtitle: '寒冬 · 情绪低迷',
    icon: Snowflake,
    bgClass: 'bg-[#0c4a6e]/30',
    borderClass: 'border-[#0ea5e9]/40',
    textClass: 'text-[#38bdf8]',
    accent: '#38bdf8',
    strategy: '重点观察被动炸板和抗跌股票，放入观察池等待回暖信号。空仓或轻仓，不追高不抄底。',
  },
  startup: {
    label: '启动/试探期',
    subtitle: '早春 · 情绪修复',
    icon: Sun,
    bgClass: 'bg-[#14532d]/30',
    borderClass: 'border-[#22c55e]/40',
    textClass: 'text-[#4ade80]',
    accent: '#4ade80',
    strategy: '弱转强的黄金买点。重点关注昨日烂板今日高开的股票，首板换手充分的标的优先。',
  },
  climax: {
    label: '高潮期',
    subtitle: '盛夏 · 情绪亢奋',
    icon: Flame,
    bgClass: 'bg-[#7f1d1d]/30',
    borderClass: 'border-[#ef4444]/40',
    textClass: 'text-[#f87171]',
    accent: '#f87171',
    strategy: '持筹为主，不轻易换股。反包模式成功率高，关注高位核心标的的分歧低吸机会。',
  },
  ebb: {
    label: '退潮期',
    subtitle: '秋杀 · 风险释放',
    icon: Wind,
    bgClass: 'bg-[#78350f]/30',
    borderClass: 'border-[#f59e0b]/40',
    textClass: 'text-[#fbbf24]',
    accent: '#fbbf24',
    strategy: '降低仓位甚至空仓。弱转强和反包大多是骗炮，高标补跌阶段管住手，等待新周期。',
  },
};

// 涨跌颜色
const upColor = CHART_COLORS.up;
const downColor = CHART_COLORS.down;

function fmtPct(v: number, digits = 2): string {
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}%`;
}

export default function SentimentPage() {
  const { data: historyResult, loading: historyLoading, refresh } = useFetchData<{ history: ISentimentDay[]; todayDebug: SentimentDebugInfo | null; historyDebug: HistorySentimentDebugItem[] }>(
    () => fetchSentimentHistory(15),
    [],
    true
  );
  const { data: nodesData } = useFetchData<ISentimentNode[]>(() => fetchSentimentNodes(), []);

  const historyData = historyResult?.history ?? [];
  const todayDebug = historyResult?.todayDebug ?? null;
  const historyDebug: HistorySentimentDebugItem[] = historyResult?.historyDebug ?? [];

  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [showFactorDetail, setShowFactorDetail] = useState(false);
  const [showDebugPanel, setShowDebugPanel] = useState(false);

  // 日期详情弹窗
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    date: string;
    highBoardStocks: { code: string; name: string; lbc: number; industry: string; change: number }[];
  } | null>(null);

  const today = historyData?.[0];
  const yesterday = historyData?.[1];

  const stageCfg = today ? STAGE_CONFIG[today.stage] : null;
  const StageIcon = stageCfg?.icon ?? Thermometer;

  // 情绪因子分解
  const factorBreakdown: ISentimentFactorBreakdown | null = useMemo(() => {
    if (!today) return null;
    return getSentimentFactorBreakdown({
      limitUpCount: today.limitUpCount,
      friedBoardRate: today.friedBoardRate,
      maxConsecutiveBoard: today.maxConsecutiveBoard,
      promotionRate: today.promotionRate,
      prevLimitUpChange: today.prevLimitUpChange,
      indexAvgChange: today.indices.avgChange,
      aaChange: today.indices.aaChange,
    });
  }, [today]);

  // —— 情绪周期曲线 option ——
  const chartOption: EChartsOption = useMemo(() => {
    if (!historyData || historyData.length === 0) return {};

    const ordered = [...historyData].reverse();
    const dates = ordered.map((d) => d.date.slice(5));
    const limitUp = ordered.map((d) => d.limitUpCount);
    const limitDown = ordered.map((d) => d.limitDownCount);
    const friedRate = ordered.map((d) => d.friedBoardRate);
    const maxBoard = ordered.map((d) => d.maxConsecutiveBoard);
    const sentiment = ordered.map((d) => d.sentimentScore);

    const icePoints: number[][] = [];
    const climaxPoints: number[][] = [];
    const ebbPoints: number[][] = [];
    ordered.forEach((d, i) => {
      if (d.stage === 'ice_point') icePoints.push([i, d.limitUpCount]);
      if (d.stage === 'climax') climaxPoints.push([i, d.limitUpCount]);
      if (d.stage === 'ebb') ebbPoints.push([i, d.limitUpCount]);
    });

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross' },
        backgroundColor: CHART_COLORS.bgCard,
        borderColor: CHART_COLORS.gridLine,
        textStyle: { color: CHART_COLORS.textPrimary, fontSize: 12 },
      },
      legend: {
        data: ['涨停数', '跌停数', '炸板率', '连板高度', '情绪温度'],
        textStyle: { color: CHART_COLORS.textSecondary, fontSize: 11 },
        top: 0,
      },
      grid: { left: '3%', right: '4%', bottom: '10%', top: '12%', containLabel: true },
      xAxis: {
        type: 'category',
        data: dates,
        boundaryGap: true,
        axisLine: { lineStyle: { color: CHART_COLORS.gridLine } },
        axisLabel: { color: CHART_COLORS.textSecondary, fontSize: 10 },
        axisTick: { show: false },
      },
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        {
          type: 'slider',
          height: 20,
          bottom: 4,
          borderColor: 'transparent',
          backgroundColor: 'rgba(148,163,184,0.08)',
          fillerColor: 'rgba(245,184,65,0.15)',
          handleStyle: { color: CHART_COLORS.gold },
          textStyle: { color: CHART_COLORS.textSecondary, fontSize: 9 },
        },
      ],
      yAxis: [
        {
          type: 'value',
          name: '数量',
          nameTextStyle: { color: CHART_COLORS.textSecondary, fontSize: 10 },
          position: 'left',
          splitLine: { lineStyle: { color: CHART_COLORS.gridLine, type: 'dashed' } },
          axisLine: { show: false },
          axisLabel: { color: CHART_COLORS.textSecondary, fontSize: 10 },
        },
        {
          type: 'value',
          name: '比率 / 温度',
          nameTextStyle: { color: CHART_COLORS.textSecondary, fontSize: 10 },
          position: 'right',
          min: 0,
          max: 100,
          splitLine: { show: false },
          axisLine: { show: false },
          axisLabel: { color: CHART_COLORS.textSecondary, fontSize: 10 },
        },
      ],
      series: [
        {
          name: '涨停数',
          type: 'bar',
          data: limitUp,
          itemStyle: { color: upColor, opacity: 0.85 },
          barWidth: '30%',
        },
        {
          name: '跌停数',
          type: 'bar',
          data: limitDown,
          itemStyle: { color: downColor, opacity: 0.85 },
          barWidth: '30%',
        },
        {
          name: '炸板率',
          type: 'line',
          yAxisIndex: 1,
          data: friedRate,
          lineStyle: { color: CHART_COLORS.gold, width: 2 },
          itemStyle: { color: CHART_COLORS.gold },
          smooth: true,
          symbol: 'circle',
          symbolSize: 5,
        },
        {
          name: '连板高度',
          type: 'line',
          yAxisIndex: 1,
          data: maxBoard,
          lineStyle: { color: CHART_COLORS.purple, width: 2, type: 'dashed' },
          itemStyle: { color: CHART_COLORS.purple },
          smooth: true,
          symbol: 'diamond',
          symbolSize: 6,
        },
        {
          name: '情绪温度',
          type: 'line',
          yAxisIndex: 1,
          data: sentiment,
          lineStyle: { color: '#f97316', width: 2.5 },
          itemStyle: { color: '#f97316' },
          smooth: true,
          symbol: 'none',
          areaStyle: {
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(249, 115, 22, 0.25)' },
                { offset: 1, color: 'rgba(249, 115, 22, 0)' },
              ],
            },
          },
          z: 5,
        },
        {
          name: '冰点',
          type: 'scatter',
          data: icePoints,
          symbolSize: 14,
          itemStyle: { color: CHART_COLORS.blue, borderColor: '#fff', borderWidth: 2 },
          z: 10,
        },
        {
          name: '高潮',
          type: 'scatter',
          data: climaxPoints,
          symbolSize: 14,
          itemStyle: { color: upColor, borderColor: '#fff', borderWidth: 2 },
          z: 10,
        },
        {
          name: '退潮',
          type: 'scatter',
          data: ebbPoints,
          symbol: 'triangle',
          symbolSize: 12,
          itemStyle: { color: CHART_COLORS.gold, borderColor: '#fff', borderWidth: 2 },
          z: 10,
        },
      ],
    };
  }, [historyData]);

  // 点击曲线上的点 → 打开当日详情弹窗
  const onChartClick = useCallback(async (params: unknown) => {
    const p = params as { dataIndex?: number; name?: string };
    if (p.dataIndex === undefined || !historyData.length) return;
    const ordered = [...historyData].reverse();
    const day = ordered[p.dataIndex];
    if (!day) return;
    setDetailDate(day.date);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const compact = day.date.replace(/-/g, '');
      const res = await fetchSentimentDayDetail(compact);
      if (res) {
        setDetailData(res);
      }
    } catch (e) {
      logger.error('历史日详情获取失败:', String(e));
    } finally {
      setDetailLoading(false);
    }
  }, [historyData]);

  // —— 情绪温度计 gauge option ——
  const gaugeOption: EChartsOption = useMemo(() => {
    if (!today) return {};
    const score = today.sentimentScore;
    const color =
      score < 20 ? CHART_COLORS.blue
        : score < 40 ? '#4ade80'
        : score < 70 ? CHART_COLORS.gold
        : upColor;
    const label = score < 20 ? '冰点' : score < 40 ? '启动' : score < 70 ? '高潮' : '过热';

    return {
      series: [{
        type: 'gauge',
        startAngle: 210,
        endAngle: -30,
        min: 0,
        max: 100,
        progress: { show: true, width: 12, itemStyle: { color } },
        pointer: { length: '60%', width: 4, itemStyle: { color } },
        axisLine: {
          lineStyle: {
            width: 12,
            color: [
              [0.2, CHART_COLORS.blue],
              [0.4, '#4ade80'],
              [0.7, CHART_COLORS.gold],
              [1, upColor],
            ],
          },
        },
        axisTick: { distance: -16, length: 5, lineStyle: { color: 'rgba(255,255,255,0.25)', width: 1 } },
        splitLine: { distance: -20, length: 8, lineStyle: { color: 'rgba(255,255,255,0.4)', width: 2 } },
        axisLabel: { distance: -28, color: CHART_COLORS.textSecondary, fontSize: 9 },
        anchor: { show: true, size: 10, itemStyle: { color } },
        title: { offsetCenter: [0, '55%'], fontSize: 12, color: CHART_COLORS.textSecondary },
        detail: {
          valueAnimation: true,
          offsetCenter: [0, '10%'],
          fontSize: 36,
          fontWeight: 'bold',
          color,
          formatter: '{value}',
        },
        data: [{ value: score, name: label }],
      }],
    };
  }, [today]);

  const sortedNodes = useMemo(() => {
    const nodes = nodesData || [];
    return [...nodes].sort((a, b) => sortDir === 'desc'
      ? b.date.localeCompare(a.date)
      : a.date.localeCompare(b.date));
  }, [nodesData, sortDir]);

  const turnoverChange = today && yesterday
    ? ((today.totalTurnover - yesterday.totalTurnover) / yesterday.totalTurnover) * 100
    : 0;

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6 md:py-8 lg:px-8">
        {/* 顶部：标题 + 刷新 + 阶段横幅 */}
        <div className="mb-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-foreground">
                  <span className="text-[hsl(42_90%_58%)]">情绪</span>分析
                </h1>
                <span className="inline-flex items-center gap-1 rounded-md border border-border/50 bg-card/40 px-2 py-0.5 text-[10px] text-muted-foreground">
                  <Database className="size-3" />
                  数据来源：东方财富 + 腾讯财经
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                市场情绪周期追踪 · 冰点高潮节点识别 · 辅助仓位决策
                {today && <span className="ml-2 text-[11px]">数据日期：{today.date}</span>}
              </p>
            </div>
            <button
              onClick={refresh}
              disabled={historyLoading}
              className="flex h-8 items-center gap-1.5 rounded-md border border-border/50 bg-card/40 px-3 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              刷新数据
            </button>
          </div>

          {/* 情绪阶段横幅 */}
          {stageCfg && !historyLoading && (
            <div
              className={`flex flex-col gap-3 rounded-lg border ${stageCfg.borderClass} ${stageCfg.bgClass} p-4 md:flex-row md:items-center md:justify-between md:gap-6 backdrop-blur-sm`}
            >
              <div className="flex items-center gap-3">
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-md"
                  style={{ backgroundColor: `${stageCfg.accent}22`, color: stageCfg.accent }}
                >
                  <StageIcon className="size-6" />
                </div>
                <div>
                  <div className={`text-lg font-bold ${stageCfg.textClass}`}>
                    当前情绪阶段：{stageCfg.label}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {stageCfg.subtitle} · 情绪温度 {today.sentimentScore}°
                  </div>
                </div>
              </div>
              <div className="min-w-0 flex-1 md:max-w-xl">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  <Target className="size-3.5" />
                  操作建议
                </div>
                <p className={`text-sm leading-relaxed ${stageCfg.textClass}`}>
                  {stageCfg.strategy}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* —— 四大指数涨跌幅卡片 —— */}
        <div className="mb-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            <BarChart3 className="mr-1.5 inline size-4 text-primary" />
            四大指数表现
          </h2>
          {today && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <IndexCard name="上证指数" code="sh000001" change={today.indices.shChange} />
              <IndexCard name="深证成指" code="sz399001" change={today.indices.szChange} />
              <IndexCard name="创业板指" code="sz399006" change={today.indices.cybChange} />
              <IndexCard name="科创50" code="sh000688" change={today.indices.kcChange} />
              <IndexCard name="全A等权" code="883957" change={today.indices.aaChange} accent />
            </div>
          )}
        </div>

        {/* —— 核心情绪指标卡片 —— */}
        <div className="mb-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            <Activity className="mr-1.5 inline size-4 text-primary" />
            涨跌家数与打板生态
          </h2>
          {today && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
              <KpiCard icon={TrendingUp} label="涨停家数" value={today.limitUpCount.toString()} unit="只" color={upColor} warn={today.limitUpCount < 40} />
              <KpiCard icon={TrendingDown} label="跌停家数" value={today.limitDownCount.toString()} unit="只" color={downColor} warn={today.limitDownCount > 25} />
              <KpiCard icon={ArrowUpRight} label="上涨家数" value={today.upCount.toLocaleString()} unit="只" color={upColor} subtle />
              <KpiCard icon={ArrowDownRight} label="下跌家数" value={today.downCount.toLocaleString()} unit="只" color={downColor} subtle />
              <KpiCard icon={Zap} label="炸板率" value={today.friedBoardRate.toFixed(1)} unit="%" color={today.friedBoardRate > 35 ? upColor : CHART_COLORS.gold} warn={today.friedBoardRate > 35} />
              <KpiCard icon={Target} label="连板高度" value={today.maxConsecutiveBoard.toString()} unit="板" color={CHART_COLORS.purple} />
              <KpiCard icon={TrendingUpIcon} label="晋级率" value={today.promotionRate.toFixed(1)} unit="%" color={today.promotionRate < 25 ? downColor : upColor} warn={today.promotionRate < 25} />
              <KpiCard icon={Sun} label="昨涨停指数" value={fmtPct(today.prevLimitUpChange, 2)} unit="" color={today.prevLimitUpChange >= 0 ? upColor : downColor} warn={today.prevLimitUpChange < 0} />
            </div>
          )}
        </div>

        {/* —— 资金面 + 亏钱效应 —— */}
        <div className="mb-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            <Wallet className="mr-1.5 inline size-4 text-primary" />
            资金与筹码博弈
          </h2>
          {today && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
              <KpiCard
                icon={DollarSign}
                label="全市场成交额"
                value={(today.totalTurnover / 10000).toFixed(2)}
                unit="万亿"
                color={today.totalTurnover < 8000 ? downColor : CHART_COLORS.gold}
                warn={today.totalTurnover < 8000}
                sub={yesterday ? `较昨日 ${turnoverChange >= 0 ? '+' : ''}${turnoverChange.toFixed(1)}%` : ''}
                subColor={turnoverChange >= 0 ? upColor : downColor}
              />
              <KpiCard
                icon={LineChart}
                label="北向资金"
                value={fmtPct(today.fundFlow.northboundFlow, 2).replace('%', '')}
                unit="亿"
                color={today.fundFlow.northboundFlow >= 0 ? upColor : downColor}
                warn={today.fundFlow.northboundFlow < -50}
              />
              <KpiCard
                icon={PieChart}
                label="主力资金"
                value={fmtPct(today.fundFlow.mainFundFlow, 2).replace('%', '')}
                unit="亿"
                color={today.fundFlow.mainFundFlow >= 0 ? upColor : downColor}
                warn={today.fundFlow.mainFundFlow < -200}
              />
              <KpiCard
                icon={Wallet}
                label="合计净流入"
                value={fmtPct(today.fundFlow.totalNetFlow, 2).replace('%', '')}
                unit="亿"
                color={today.fundFlow.totalNetFlow >= 0 ? upColor : downColor}
                warn={today.fundFlow.totalNetFlow < -300}
              />
              <KpiCard
                icon={Frown}
                label="大面数量"
                value={today.bigLossCount.toString()}
                unit="只"
                color={today.bigLossCount > 15 ? upColor : CHART_COLORS.textSecondary}
                warn={today.bigLossCount > 15}
              />
              <KpiCard
                icon={CloudRain}
                label="市场宽度"
                value={((today.upCount / (today.upCount + today.downCount)) * 100).toFixed(1)}
                unit="%"
                color={today.upCount > today.downCount ? upColor : downColor}
              />
            </div>
          )}
        </div>

        {/* —— 指数分时特征 —— */}
        <div className="mb-4">
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            <Clock className="mr-1.5 inline size-4 text-primary" />
            指数日内分时特征（沪指）
          </h2>
          {today && <IntradayPanel data={today.intraday} />}
        </div>

        {/* —— 主区：左图表 + 右信息面板 —— */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold">近15日情绪周期曲线</h2>
                <span className="text-[10px] text-muted-foreground">
                  点击任意数据点可查看当日详情
                </span>
              </div>
              {historyLoading ? (
                <div className="h-[420px] animate-pulse" />
              ) : (
                <ReactECharts
                  option={chartOption}
                  theme="dark"
                  className="h-[420px] w-full cursor-pointer"
                  onEvents={{ click: onChartClick }}
                />
              )}
            </div>
          </div>

          <div className="space-y-4">
            {/* 情绪温度计 */}
            <div className="rounded-lg border border-border/50 bg-card/40 p-3 backdrop-blur-sm">
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-sm font-semibold">情绪温度计</h3>
                <button
                  onClick={() => setShowFactorDetail(!showFactorDetail)}
                  className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  <Calculator className="size-3" />
                  计算明细
                </button>
              </div>
              {historyLoading ? (
                <div className="h-[200px] animate-pulse" />
              ) : (
                <ReactECharts option={gaugeOption} theme="dark" className="h-[200px]" />
              )}
              {/* 温度区间说明 */}
              <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[10px]">
                <div>
                  <div className="h-1 rounded" style={{ background: CHART_COLORS.blue }} />
                  <span className="mt-1 block text-muted-foreground">冰点</span>
                </div>
                <div>
                  <div className="h-1 rounded" style={{ background: '#4ade80' }} />
                  <span className="mt-1 block text-muted-foreground">启动</span>
                </div>
                <div>
                  <div className="h-1 rounded" style={{ background: CHART_COLORS.gold }} />
                  <span className="mt-1 block text-muted-foreground">高潮</span>
                </div>
                <div>
                  <div className="h-1 rounded" style={{ background: upColor }} />
                  <span className="mt-1 block text-muted-foreground">过热</span>
                </div>
              </div>

              {/* 温度计算明细 */}
              {showFactorDetail && factorBreakdown && (
                <FactorBreakdownPanel breakdown={factorBreakdown} />
              )}
            </div>

            {/* 情绪阶段分布 */}
            <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
              <h3 className="mb-3 text-sm font-semibold">近15日阶段分布</h3>
              {historyLoading ? (
                <div className="h-24 animate-pulse" />
              ) : (
                <StageDistribution data={historyData} />
              )}
            </div>

            {/* 成交额分布 */}
            {today && (
              <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
                <h3 className="mb-3 text-sm font-semibold">市场成交额分布</h3>
                <div className="space-y-2">
                  <TurnoverRow label="沪市" value={today.indices.shTurnover} pct={today.indices.shTurnover / today.totalTurnover} color="#60a5fa" />
                  <TurnoverRow label="深市" value={today.indices.szTurnover} pct={today.indices.szTurnover / today.totalTurnover} color="#34d399" />
                  <TurnoverRow label="创业板" value={today.indices.cybTurnover} pct={today.indices.cybTurnover / today.totalTurnover} color="#f59e0b" />
                  <TurnoverRow label="科创板" value={today.indices.kcTurnover} pct={today.indices.kcTurnover / today.totalTurnover} color="#a855f7" />
                  <div className="mt-2 flex items-center justify-between border-t border-border/40 pt-2">
                    <span className="text-xs text-muted-foreground">合计</span>
                    <span className="font-mono text-sm font-bold text-primary tabular-nums">
                      {today.totalTurnover.toLocaleString()} 亿
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* 阶段警示 */}
            {today && today.stage === 'ice_point' && (
              <div className="flex items-start gap-2 rounded-md border border-[#0ea5e9]/30 bg-[#0c4a6e]/30 p-3 text-xs text-[#38bdf8]">
                <Snowflake className="mt-0.5 size-4 shrink-0" />
                <span>情绪冰点信号出现，建议空仓或轻仓控制风险，等待情绪回暖信号再进场。</span>
              </div>
            )}
            {today && today.stage === 'climax' && (
              <div className="flex items-start gap-2 rounded-md border border-[#ef4444]/30 bg-[#7f1d1d]/30 p-3 text-xs text-[#fca5a5]">
                <Flame className="mt-0.5 size-4 shrink-0" />
                <span>情绪处于高潮区域，注意分化风险，不宜追高，持筹为主。</span>
              </div>
            )}
            {today && today.stage === 'ebb' && (
              <div className="flex items-start gap-2 rounded-md border border-[#f59e0b]/30 bg-[#78350f]/30 p-3 text-xs text-[#fbbf24]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>退潮期风险加大，高标补跌、中位股杀跌，建议降低仓位或空仓观望。</span>
              </div>
            )}
          </div>
        </div>

        {/* 情绪节点列表 */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">历史情绪节点</h2>
            <button
              onClick={() => setSortDir(sortDir === 'desc' ? 'asc' : 'desc')}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              日期 {sortDir === 'desc' ? '↓' : '↑'}
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-border/50 bg-card/40 backdrop-blur-sm">
            <div className="w-full overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">日期</th>
                    <th className="px-4 py-2.5 text-left font-medium">类型</th>
                    <th className="px-4 py-2.5 text-left font-medium">市场特征</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedNodes.map((node) => (
                    <tr key={node.date} className="border-t border-border/30">
                      <td className="px-4 py-3 font-mono text-xs">{node.date}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs ${
                            node.type === 'ice_point'
                              ? 'bg-[#3b82f6]/15 text-[#60a5fa]'
                              : 'bg-[#ef4444]/15 text-[#fca5a5]'
                          }`}
                        >
                          {node.type === 'ice_point' ? (
                            <Snowflake className="size-3" />
                          ) : (
                            <Flame className="size-3" />
                          )}
                          {node.type === 'ice_point' ? '冰点' : '高潮'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className="size-3 shrink-0 text-[#f5b841]" />
                          <span>{node.features.join('；')}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 调试信息面板 */}
        <div className="mt-8">
          <button
            onClick={() => setShowDebugPanel((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg border border-border/30 bg-card/20 p-3 text-left transition hover:bg-card/40"
          >
            <div className="flex items-center gap-2">
              <Bug className="size-4 text-muted-foreground" />
              <span className="text-sm text-foreground">调试信息面板</span>
              <span className="text-[11px] text-muted-foreground">
                {todayDebug ? `${todayDebug.dataSources.length} 个数据源 · 更新于 ${todayDebug.updateTime}` : '暂无调试数据'}
              </span>
            </div>
            <ChevronRight
              className={`size-4 text-muted-foreground transition-transform ${showDebugPanel ? 'rotate-90' : ''}`}
            />
          </button>

          {showDebugPanel && (
            <div className="mt-2 space-y-4">
              <DebugPanel debug={todayDebug} />
              <HistoryDebugPanel items={historyDebug} />
            </div>
          )}
        </div>

        {/* 数据声明 */}
        <div className="mt-8 rounded-lg border border-border/30 bg-card/20 p-4 text-center text-[11px] text-muted-foreground">
          <div className="flex items-center justify-center gap-1.5">
            <Database className="size-3.5" />
            <span>数据来源：东方财富涨停/跌停/炸板池 + 东方财富ulist多指数行情 + 腾讯财经指数行情</span>
          </div>
          <div className="mt-1">涨停/跌停/炸板/连板高度均来自东方财富真实接口；指数涨跌幅、涨跌家数、成交额为估算值</div>
          <div className="mt-1">近 30 个交易日历史数据通过东方财富接口并发请求获取，点击曲线上任意点可查看当日详情</div>
        </div>

      </main>

      {/* 历史日详情弹窗 */}
      <Dialog open={detailDate !== null} onOpenChange={(v) => { if (!v) setDetailDate(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="size-4 text-primary" />
              <span>{detailDate || ''} 情绪详情</span>
            </DialogTitle>
          </DialogHeader>
          {detailLoading ? (
            <div className="space-y-3">
              <div className="h-4 w-32 animate-pulse rounded bg-muted/40" />
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded bg-muted/40" />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded bg-muted/20" />
            </div>
          ) : detailData ? (
            <DayDetailContent
              data={detailData}
              dayItem={historyData.find((d) => d.date === detailDate)}
            />
          ) : (
            <div className="py-8 text-center text-sm text-muted-foreground">
              未获取到当日数据
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// —— 指数卡片 ——
function IndexCard({ name, code, change, accent }: { name: string; code: string; change: number; accent?: boolean }) {
  const isUp = change >= 0;
  const color = isUp ? upColor : downColor;
  const Icon = isUp ? ChevronUp : ChevronDown;

  return (
    <div className={`rounded-lg border bg-card/40 p-3 backdrop-blur-sm transition-all hover:bg-card/60 ${
      accent ? 'border-primary/40' : 'border-border/50'
    }`}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">{name}</span>
        {accent && <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[9px] text-primary">全A</span>}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1">
        <span className="font-mono text-xl font-bold tabular-nums" style={{ color }}>
          {fmtPct(change, 2)}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-1">
        <Icon className="size-3" style={{ color }} />
        <span className="font-mono text-[10px] text-muted-foreground">{code}</span>
      </div>
    </div>
  );
}

// —— KPI 卡片组件 ——
function KpiCard({
  icon: Icon,
  label,
  value,
  unit,
  color,
  warn,
  subtle,
  sub,
  subColor,
}: {
  icon: typeof Zap;
  label: string;
  value: string;
  unit: string;
  color: string;
  warn?: boolean;
  subtle?: boolean;
  sub?: string;
  subColor?: string;
}) {
  return (
    <div
      className={`rounded-lg border bg-card/40 p-3 backdrop-blur-sm transition-all hover:bg-card/60 ${
        warn ? 'border-border/80' : 'border-border/50'
      }`}
    >
      <div className="flex items-center gap-2">
        <Icon className="size-3.5 shrink-0" style={{ color, opacity: subtle ? 0.6 : 1 }} />
        <span className="text-[11px] text-muted-foreground">{label}</span>
      </div>
      <div className="mt-1.5 flex items-baseline gap-1">
        <span
          className="font-mono text-lg font-bold tabular-nums"
          style={{ color, opacity: subtle ? 0.85 : 1 }}
        >
          {value}
        </span>
        <span className="text-[10px] text-muted-foreground">{unit}</span>
      </div>
      {sub && (
        <div className="mt-0.5 font-mono text-[10px] tabular-nums" style={{ color: subColor || color }}>
          {sub}
        </div>
      )}
    </div>
  );
}

// —— 分时特征面板 ——
function IntradayPanel({ data }: { data: ISentimentDay['intraday'] }) {
  const items = [
    { label: '开盘涨跌幅', value: fmtPct(data.openChange, 2), icon: Activity, color: data.openChange >= 0 ? upColor : downColor },
    { label: '开盘斜率', value: fmtPct(data.openSlope, 2), icon: TrendingUp, color: data.openSlope >= 0 ? upColor : downColor, hint: '9:30-9:45' },
    { label: '日内强弱', value: `${data.intradayStrength.toFixed(0)}%`, icon: Target, color: data.intradayStrength >= 50 ? upColor : downColor, hint: '均价线上方占比' },
    { label: '午后变化', value: fmtPct(data.afternoonChange, 2), icon: Sun, color: data.afternoonChange >= 0 ? upColor : downColor, hint: '13:00-14:00' },
    { label: '尾盘动向', value: fmtPct(data.lateChange, 2), icon: Clock, color: data.lateChange >= 0 ? upColor : downColor, hint: '14:30-15:00' },
    { label: '振幅', value: `${data.amplitude.toFixed(2)}%`, icon: BarChart3, color: CHART_COLORS.textSecondary },
    { label: '最大回撤', value: `${data.maxDrawdown.toFixed(2)}%`, icon: TrendingDown, color: downColor, hint: '盘中恐慌程度' },
    { label: '收盘位置', value: `${(data.closePosition * 100).toFixed(0)}%`, icon: Target, color: data.closePosition >= 0.5 ? upColor : downColor, hint: '1=光头阳 0=光脚阴' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
      {items.map((it) => {
        const IconCmp = it.icon;
        return (
          <div key={it.label} className="rounded-lg border border-border/50 bg-card/40 p-3 backdrop-blur-sm">
            <div className="flex items-center gap-1.5">
              <IconCmp className="size-3.5 shrink-0" style={{ color: it.color }} />
              <span className="text-[11px] text-muted-foreground">{it.label}</span>
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums" style={{ color: it.color }}>
              {it.value}
            </div>
            {it.hint && (
              <div className="mt-0.5 text-[10px] text-muted-foreground/70">{it.hint}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// —— 阶段分布条 ——
function StageDistribution({ data }: { data: ISentimentDay[] }) {
  const stats = useMemo(() => {
    const count = { ice_point: 0, startup: 0, climax: 0, ebb: 0 };
    data.forEach((d) => { count[d.stage]++; });
    const total = data.length || 1;
    return {
      ice: { count: count.ice_point, pct: (count.ice_point / total) * 100 },
      startup: { count: count.startup, pct: (count.startup / total) * 100 },
      climax: { count: count.climax, pct: (count.climax / total) * 100 },
      ebb: { count: count.ebb, pct: (count.ebb / total) * 100 },
    };
  }, [data]);

  const items = [
    { key: 'ice', label: '冰点', count: stats.ice.count, pct: stats.ice.pct, color: CHART_COLORS.blue },
    { key: 'startup', label: '启动', count: stats.startup.count, pct: stats.startup.pct, color: '#4ade80' },
    { key: 'climax', label: '高潮', count: stats.climax.count, pct: stats.climax.pct, color: CHART_COLORS.gold },
    { key: 'ebb', label: '退潮', count: stats.ebb.count, pct: stats.ebb.pct, color: upColor },
  ];

  return (
    <div className="space-y-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted/30">
        {items.map((it) => (
          <div
            key={it.key}
            className="h-full transition-all"
            style={{ width: `${it.pct}%`, backgroundColor: it.color }}
            title={`${it.label} ${it.count}天`}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        {items.map((it) => (
          <div key={it.key} className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="size-2 rounded-sm" style={{ backgroundColor: it.color }} />
              <span className="text-muted-foreground">{it.label}</span>
            </div>
            <span className="font-mono tabular-nums" style={{ color: it.color }}>
              {it.count}天
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// —— 成交额分布行 ——
function TurnoverRow({ label, value, pct, color }: { label: string; value: number; pct: number; color: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono tabular-nums" style={{ color }}>
          {value.toLocaleString()} 亿
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/30">
        <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

// —— 情绪温度计算明细面板 ——
function FactorBreakdownPanel({ breakdown }: { breakdown: ISentimentFactorBreakdown }) {
  const items: { key: keyof ISentimentFactorBreakdown; label: string; score: number; weight: number; color: string }[] = [
    { key: 'limitUp', label: breakdown.limitUp.label, score: breakdown.limitUp.score, weight: breakdown.limitUp.weight, color: upColor },
    { key: 'friedBoard', label: breakdown.friedBoard.label, score: breakdown.friedBoard.score, weight: breakdown.friedBoard.weight, color: CHART_COLORS.gold },
    { key: 'consecutive', label: breakdown.consecutive.label, score: breakdown.consecutive.score, weight: breakdown.consecutive.weight, color: CHART_COLORS.purple },
    { key: 'promotion', label: breakdown.promotion.label, score: breakdown.promotion.score, weight: breakdown.promotion.weight, color: '#4ade80' },
    { key: 'prevZt', label: breakdown.prevZt.label, score: breakdown.prevZt.score, weight: breakdown.prevZt.weight, color: CHART_COLORS.textPrimary },
    { key: 'indexAvg', label: breakdown.indexAvg.label, score: breakdown.indexAvg.score, weight: breakdown.indexAvg.weight, color: '#60a5fa' },
    { key: 'aaEqual', label: breakdown.aaEqual.label, score: breakdown.aaEqual.score, weight: breakdown.aaEqual.weight, color: '#f472b6' },
  ];

  return (
    <div className="mt-3 space-y-1.5 border-t border-border/40 pt-3">
      {items.map((it) => (
        <div key={it.key} className="space-y-0.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-muted-foreground">
              {it.label} <span className="text-muted-foreground/60">({(it.weight * 100).toFixed(0)}%)</span>
            </span>
            <span className="font-mono tabular-nums" style={{ color: it.color }}>
              {it.score.toFixed(1)}
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-muted/30">
            <div
              className="h-full rounded-full"
              style={{ width: `${it.score}%`, backgroundColor: it.color }}
            />
          </div>
        </div>
      ))}
      <div className="mt-2 flex items-center justify-between border-t border-border/40 pt-2">
        <span className="text-[11px] text-muted-foreground">综合得分</span>
        <span className="font-mono text-base font-bold text-primary tabular-nums">
          {breakdown.total.toFixed(1)}
        </span>
      </div>
    </div>
  );
}

// —— 调试信息面板 ——
function DebugPanel({ debug }: { debug: SentimentDebugInfo | null }) {
  if (!debug) {
    return (
      <div className="mt-2 rounded-lg border border-border/30 bg-card/30 p-4 text-center text-xs text-muted-foreground">
        暂无调试数据（接口调用失败或使用 mock 数据）
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-3 rounded-lg border border-border/30 bg-card/30 p-4">
      {/* 更新时间 + 数据源 */}
      <div className="space-y-1 border-b border-border/30 pb-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Clock className="size-3" />
          <span>数据更新时间：{debug.updateTime}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {debug.dataSources.map((s, i) => (
            <span key={i} className="rounded-full border border-border/40 bg-background/40 px-2 py-0.5 text-[10px] text-muted-foreground">
              {s}
            </span>
          ))}
        </div>
      </div>

      {/* 1. 涨跌停/炸板池 */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-foreground">① 打板池子原始数据</div>
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <DebugStat label="涨停数" value={`${debug.ztPool.total} 只`} source={debug.ztPool.sourceUrl} color="text-[hsl(0_85%_65%)]" />
          <DebugStat label="跌停数" value={`${debug.dtPool.total} 只`} source={debug.dtPool.sourceUrl} color="text-[hsl(145_70%_58%)]" extra={debug.dtPool.rawTc !== undefined ? `原始tc ${debug.dtPool.rawTc} · pool ${debug.dtPool.poolLength ?? 0}条${debug.dtPool.requestUrl ? ` · ${debug.dtPool.requestUrl.includes('fbt') ? '⚠️fbt排序' : 'fund排序'}` : ''}` : undefined} />
          {debug.dtPool.requestUrl && (
            <div className="col-span-3 mt-0.5 rounded border border-border/30 bg-background/20 px-2 py-1 font-mono text-[9px] text-muted-foreground/70 break-all">
              请求URL: {debug.dtPool.requestUrl}
            </div>
          )}
          <DebugStat label="炸板数" value={`${debug.zbPool.total} 只`} source={debug.zbPool.sourceUrl} color="text-[hsl(30_95%_65%)]" />
        </div>
      </div>

      {/* 2. 涨跌家数（ulist） */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-foreground">② 涨跌家数计算明细</div>
        {debug.ulist ? (
          <div className="space-y-2">
            <div className="overflow-x-auto rounded border border-border/40">
              <table className="w-full min-w-[480px] text-[11px]">
                <thead className="bg-muted/30 text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-medium">指数</th>
                    <th className="px-2 py-1.5 text-left font-medium">代码</th>
                    <th className="px-2 py-1.5 text-right font-medium">上涨(f104)</th>
                    <th className="px-2 py-1.5 text-right font-medium">下跌(f105)</th>
                    <th className="px-2 py-1.5 text-right font-medium">平盘(f106)</th>
                    <th className="px-2 py-1.5 text-right font-medium">成交额(f6)</th>
                  </tr>
                </thead>
                <tbody>
                  {debug.ulist.items.map((it) => (
                    <tr key={it.code} className="border-t border-border/30">
                      <td className="px-2 py-1 text-foreground">{it.name}</td>
                      <td className="px-2 py-1 font-mono tabular-nums text-muted-foreground">{it.code}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums text-[hsl(0_85%_65%)]">{it.f104}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums text-[hsl(145_70%_58%)]">{it.f105}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums text-muted-foreground">{it.f106}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums text-primary">{it.f6}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rounded bg-muted/20 p-2 font-mono text-[11px] text-muted-foreground">
              <div>↑ {debug.ulist.upCountCalc}</div>
              <div>↓ {debug.ulist.downCountCalc}</div>
              <div className="mt-1 text-[hsl(200_90%_68%)]">接口：{debug.ulist.sourceUrl}</div>
            </div>
          </div>
        ) : (
          <div className="rounded bg-muted/20 p-2 text-[11px] text-muted-foreground">
            未获取到 ulist 数据，回退使用腾讯行情 f54/f56 字段
          </div>
        )}
      </div>

      {/* 3. 成交额 */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-foreground">③ 全市场成交额计算</div>
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <DebugStat label="沪市成交额" value={`${debug.turnover.shTurnover.toLocaleString()} 亿`} color="text-foreground" />
          <DebugStat label="深市成交额" value={`${debug.turnover.szTurnover.toLocaleString()} 亿`} color="text-foreground" />
          <DebugStat label="全市场合计" value={`${debug.turnover.totalTurnover.toLocaleString()} 亿`} color="text-primary" />
        </div>
        <div className="rounded bg-muted/20 p-2 font-mono text-[11px] text-muted-foreground">
          {debug.turnover.calcFormula}
        </div>
      </div>

      {/* 4. 晋级率 */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-foreground">④ 连板晋级率计算</div>
        {debug.promotion ? (
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-2 text-[11px]">
              <DebugStat label="昨日涨停" value={`${debug.promotion.yesterdayZtCount} 只`} color="text-foreground" />
              <DebugStat label="今日涨停" value={`${debug.promotion.todayZtCount} 只`} color="text-foreground" />
              <DebugStat label="晋级数量" value={`${debug.promotion.overlapCount} 只`} color="text-primary" />
              <DebugStat label="晋级率" value={`${debug.promotion.rate}%`} color="text-[hsl(0_85%_65%)]" />
            </div>
            <div className="rounded bg-muted/20 p-2 font-mono text-[11px] text-muted-foreground">
              <div className="text-primary">{debug.promotion.calcFormula}</div>
              <div className="mt-1 text-[hsl(200_90%_68%)]">数据来源：{debug.promotion.source}</div>
            </div>
            {debug.promotion.overlapStocks.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] text-muted-foreground">晋级个股（前{Math.min(20, debug.promotion.overlapStocks.length)}只）：</div>
                <div className="flex flex-wrap gap-1">
                  {debug.promotion.overlapStocks.slice(0, 20).map((s) => (
                    <span
                      key={s.code}
                      className="rounded border border-[hsl(0_75%_35%)] bg-[hsl(0_75%_12%)] px-1.5 py-0.5 text-[10px] text-[hsl(0_85%_65%)]"
                    >
                      {s.name} <span className="font-mono">{s.code}</span>
                      {s.lbc > 1 && <span className="text-primary"> ({s.lbc}板)</span>}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded bg-muted/20 p-2 text-[11px] text-muted-foreground">
            历史涨停池不可用，晋级率使用连板高度估算公式
          </div>
        )}
      </div>

      {/* 5. 昨日涨停指数 */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-foreground">⑤ 昨日涨停指数表现</div>
        {debug.prevZtIndex ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <DebugStat label="昨日涨停股" value={`${debug.prevZtIndex.yesterdayZtCount} 只`} color="text-foreground" />
              <DebugStat label="有效行情" value={`${debug.prevZtIndex.validQuoteCount} 只`} color="text-foreground" />
              <DebugStat
                label="平均涨跌幅"
                value={`${debug.prevZtIndex.avgChange >= 0 ? '+' : ''}${debug.prevZtIndex.avgChange}%`}
                color={debug.prevZtIndex.avgChange >= 0 ? 'text-[hsl(0_85%_65%)]' : 'text-[hsl(145_70%_58%)]'}
              />
            </div>
            <div className="rounded bg-muted/20 p-2 font-mono text-[11px] text-muted-foreground">
              <div className="text-primary">{debug.prevZtIndex.calcFormula}</div>
              <div className="mt-1 text-[hsl(200_90%_68%)]">数据来源：{debug.prevZtIndex.source}</div>
            </div>
            {debug.prevZtIndex.samples.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] text-muted-foreground">样本明细（前{debug.prevZtIndex.samples.length}只）：</div>
                <div className="grid grid-cols-2 gap-1 md:grid-cols-3">
                  {debug.prevZtIndex.samples.map((s) => (
                    <div
                      key={s.code}
                      className="flex items-center justify-between rounded border border-border/30 bg-background/30 px-2 py-1 text-[10px]"
                    >
                      <span className="truncate text-foreground">{s.name}</span>
                      <span className={`ml-2 shrink-0 font-mono tabular-nums ${s.change >= 0 ? 'text-[hsl(0_85%_65%)]' : 'text-[hsl(145_70%_58%)]'}`}>
                        {s.change >= 0 ? '+' : ''}{s.change.toFixed(2)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded bg-muted/20 p-2 text-[11px] text-muted-foreground">
            历史涨停池不可用，昨涨停指数使用涨停/炸板估算公式
          </div>
        )}
      </div>
    </div>
  );
}

function DebugStat({ label, value, source, color, extra }: { label: string; value: string; source?: string; color?: string; extra?: string }) {
  return (
    <div className="rounded border border-border/40 bg-background/30 p-2">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className={`font-mono text-sm font-semibold tabular-nums ${color || ''}`}>{value}</div>
      {source && <div className="mt-0.5 truncate text-[9px] text-muted-foreground/70" title={source}>{source}</div>}
      {extra && <div className="mt-0.5 text-[9px] text-muted-foreground/60">{extra}</div>}
    </div>
  );
}

// —— 历史每日数据调试面板 ——
function HistoryDebugPanel({ items }: { items: HistorySentimentDebugItem[] }) {
  if (!items || items.length === 0) {
    return (
      <div className="rounded-lg border border-border/30 bg-card/30 p-4 text-center text-xs text-muted-foreground">
        暂无历史数据调试信息
      </div>
    );
  }

  const successCount = items.filter((i) => i.status === 'success').length;
  const failCount = items.length - successCount;

  return (
    <div className="space-y-2 rounded-lg border border-border/30 bg-card/30 p-4">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold text-foreground">历史数据拉取状态（{items.length} 日）</div>
        <div className="flex gap-3 text-[11px]">
          <span className="text-[hsl(145_70%_58%)]">成功 {successCount}</span>
          <span className="text-[hsl(0_85%_65%)]">失败 {failCount}</span>
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto rounded border border-border/30">
        <table className="w-full text-[11px]">
          <thead className="sticky top-0 bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">日期</th>
              <th className="px-2 py-1.5 text-center font-medium">状态</th>
              <th className="px-2 py-1.5 text-right font-medium">涨停</th>
              <th className="px-2 py-1.5 text-right font-medium">跌停</th>
              <th className="px-2 py-1.5 text-right font-medium">炸板率</th>
              <th className="px-2 py-1.5 text-right font-medium">连板高</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.date} className="border-t border-border/30">
                <td className="px-2 py-1 font-mono tabular-nums text-foreground">
                  {item.date.slice(0, 4)}-{item.date.slice(4, 6)}-{item.date.slice(6, 8)}
                </td>
                <td className="px-2 py-1 text-center">
                  {item.status === 'success' ? (
                    <span className="text-[hsl(145_70%_58%)]">✓ 成功</span>
                  ) : (
                    <span className="text-[hsl(0_85%_65%)]">✗ 失败</span>
                  )}
                </td>
                <td className="px-2 py-1 text-right font-mono tabular-nums text-[hsl(0_85%_65%)]">{item.limitUpCount}</td>
                <td className="px-2 py-1 text-right font-mono tabular-nums text-[hsl(145_70%_58%)]">{item.limitDownCount}</td>
                <td className="px-2 py-1 text-right font-mono tabular-nums text-[hsl(30_95%_65%)]">{item.friedBoardRate.toFixed(1)}%</td>
                <td className="px-2 py-1 text-right font-mono tabular-nums text-[#a78bfa]">{item.maxBoard}板</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-[10px] text-muted-foreground">
        数据来源：东方财富 push2ex 接口 getTopicZTPool / getTopicDTPool / getTopicZBPool，按日期并发请求
      </div>
    </div>
  );
}

// —— 日期详情弹窗内容 ——
function DayDetailContent({
  data,
  dayItem,
}: {
  data: { date: string; highBoardStocks: { code: string; name: string; lbc: number; industry: string; change: number }[] };
  dayItem?: ISentimentDay;
}) {
  if (!dayItem) {
    return (
      <div className="py-6 text-center text-sm text-muted-foreground">
        当日无情绪数据
      </div>
    );
  }

  const stats = [
    { label: '涨停数', value: `${dayItem.limitUpCount}`, color: 'text-[hsl(0_85%_65%)]' },
    { label: '跌停数', value: `${dayItem.limitDownCount}`, color: 'text-[hsl(145_70%_58%)]' },
    { label: '炸板率', value: `${dayItem.friedBoardRate.toFixed(1)}%`, color: 'text-[hsl(30_95%_65%)]' },
    { label: '连板高度', value: `${dayItem.maxConsecutiveBoard}板`, color: 'text-[#a78bfa]' },
    { label: '晋级率', value: `${dayItem.promotionRate.toFixed(1)}%`, color: 'text-[#4ade80]' },
    { label: '昨涨停指数', value: `${dayItem.prevLimitUpChange >= 0 ? '+' : ''}${dayItem.prevLimitUpChange.toFixed(2)}%`, color: dayItem.prevLimitUpChange >= 0 ? 'text-[hsl(0_85%_65%)]' : 'text-[hsl(145_70%_58%)]' },
    { label: '情绪分值', value: `${dayItem.sentimentScore}°`, color: 'text-primary' },
    { label: '成交额', value: `${dayItem.totalTurnover}亿`, color: 'text-foreground' },
  ];

  const displayStocks = data.highBoardStocks.slice(0, 15);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-border/40 bg-card/40 p-2">
            <div className="text-[10px] text-muted-foreground">{s.label}</div>
            <div className={`font-mono text-base font-bold tabular-nums ${s.color}`}>
              {s.value}
            </div>
          </div>
        ))}
      </div>

      <div>
        <div className="mb-2 flex items-center gap-2">
          <Award className="size-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">高连板股票（Top {displayStocks.length}）</span>
          <span className="text-[10px] text-muted-foreground">来源：东方财富涨停池</span>
        </div>
        <div className="max-h-72 overflow-y-auto rounded-lg border border-border/30">
          <table className="w-full text-[11px]">
            <thead className="sticky top-0 bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">代码</th>
                <th className="px-3 py-1.5 text-left font-medium">名称</th>
                <th className="px-3 py-1.5 text-center font-medium">连板</th>
                <th className="px-3 py-1.5 text-right font-medium">涨幅</th>
                <th className="px-3 py-1.5 text-left font-medium">行业</th>
              </tr>
            </thead>
            <tbody>
              {displayStocks.map((s) => (
                <tr key={s.code} className="border-t border-border/30 hover:bg-accent/30">
                  <td className="px-3 py-1.5 font-mono tabular-nums text-muted-foreground">{s.code}</td>
                  <td className="px-3 py-1.5 font-medium text-foreground">{s.name}</td>
                  <td className="px-3 py-1.5 text-center">
                    <span className="inline-flex min-w-[2rem] justify-center rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      {s.lbc}板
                    </span>
                  </td>
                  <td className={`px-3 py-1.5 text-right font-mono tabular-nums ${s.change >= 0 ? 'text-[hsl(0_85%_65%)]' : 'text-[hsl(145_70%_58%)]'}`}>
                    {s.change >= 0 ? '+' : ''}{s.change.toFixed(2)}%
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">{s.industry || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="text-[10px] text-muted-foreground">
        数据日期：{dayItem.date} · 来源：东方财富涨停/跌停/炸板池
      </div>
    </div>
  );
}

