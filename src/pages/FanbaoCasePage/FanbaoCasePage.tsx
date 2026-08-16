import { useMemo, useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Layers, TrendingUp, TrendingDown, Activity } from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  getPositiveCases,
  getNegativeCases,
  type FanbaoCase,
  type CaseKlineItem,
  type CaseIntradayPoint,
} from '@/services/fanbaoAutoLearn';

export default function FanbaoCasePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<FanbaoCase | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      return;
    }
    const all = [...getPositiveCases(), ...getNegativeCases()];
    const found = all.find((c) => c.id === id);
    if (found) {
      setCaseData(found);
    } else {
      setNotFound(true);
    }
  }, [id]);

  const klineOption = useMemo(() => {
    if (!caseData?.kline6d?.length) return {};
    return getKline6dOption(caseData.kline6d);
  }, [caseData]);

  const tIntradayOption = useMemo(() => {
    if (!caseData) return {};
    const prevClose = getPrevCloseFromKline(caseData.kline6d, caseData.date);
    const tKline = caseData.kline6d.find((k) => k.date.replace(/-/g, '') === caseData.date);
    const data = shouldBuildFromKline(caseData.intradayT, tKline)
      ? buildIntradayFromKline(tKline!.open, tKline!.high, tKline!.low, tKline!.close, tKline!.volume)
      : caseData.intradayT;
    const highLimit = parseFloat((prevClose * 1.1).toFixed(2));
    const lowLimit = parseFloat((prevClose * 0.9).toFixed(2));
    return getIntradayOption(data, prevClose, highLimit, lowLimit, {
      title: 'T日分时',
      subtitle: `${formatDateCN(caseData.date)} · 反包日`,
    });
  }, [caseData]);

  const t1IntradayOption = useMemo(() => {
    if (!caseData) return {};
    const prevClose = getTMinus1PrevClose(caseData.kline6d, caseData.date);
    const t1Date = getTradingDayBefore(caseData.date, 1);
    const t1Kline = caseData.kline6d.find((k) => k.date.replace(/-/g, '') === t1Date);
    const data = shouldBuildFromKline(caseData.intradayTMinus1, t1Kline)
      ? buildIntradayFromKline(t1Kline!.open, t1Kline!.high, t1Kline!.low, t1Kline!.close, t1Kline!.volume)
      : caseData.intradayTMinus1;
    const highLimit = parseFloat((prevClose * 1.1).toFixed(2));
    const lowLimit = parseFloat((prevClose * 0.9).toFixed(2));
    return getIntradayOption(data, prevClose, highLimit, lowLimit, {
      title: 'T-1日分时',
      subtitle: '炸板日',
      isFriedBoard: true,
    });
  }, [caseData]);

  const industryHasData = !!caseData?.industryIntraday && caseData.industryIntraday.length > 10;

  const isPositive = caseData?.label === 'positive';
  const tDayKline = caseData?.kline6d.find(
    (k) => k.date.replace(/-/g, '') === caseData.date,
  );
  const tDayChange = tDayKline?.changePercent ?? 0;
  const closePrice = tDayKline?.close ?? caseData?.features.currentPrice ?? 0;

  if (notFound) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-lg border border-border/40 bg-card/50 p-12 text-center">
          <div className="text-lg font-semibold text-foreground">案例不存在</div>
          <div className="mt-2 text-sm text-muted-foreground">
            未找到 ID 为「{id}」的案例，可能已被清理或参数错误
          </div>
          <Button
            variant="outline"
            className="mt-6"
            onClick={() => navigate('/fanbao')}
          >
            <ArrowLeft className="mr-1.5 size-4" />
            返回反包选股
          </Button>
        </div>
      </div>
    );
  }

  if (!caseData) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="text-sm text-muted-foreground">加载中...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6 lg:px-8">
        {/* 面包屑 */}
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="mr-1.5 size-4" />
            返回
          </Button>
          <Link
            to="/fanbao"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            反包选股
          </Link>
          <span className="text-xs text-muted-foreground">/</span>
          <span className="text-xs text-foreground">案例详情</span>
        </div>

        {/* 头部信息 */}
        <div className="mb-6 flex flex-wrap items-center gap-4 rounded-lg border border-border/40 bg-card/50 p-4 md:p-5">
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold text-foreground md:text-2xl">{caseData.name}</span>
            <span className="text-sm text-muted-foreground">{caseData.code}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-foreground md:text-3xl">
              {closePrice.toFixed(2)}
            </span>
            <span className={`text-lg font-bold tabular-nums ${tDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
              {tDayChange >= 0 ? '+' : ''}{tDayChange.toFixed(2)}%
            </span>
          </div>
          <Badge
            variant="secondary"
            className={isPositive
              ? 'bg-[#ef4444]/20 text-[#ef4444]'
              : 'bg-[#22c55e]/20 text-[#22c55e]'}
          >
            {isPositive ? '正样本' : '负样本'}
          </Badge>
        </div>

        {/* 基本信息 */}
        <div className="mb-4 rounded-lg border border-border/40 bg-card/50 p-4 md:p-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <InfoItem label="T日日期" value={formatDateCN(caseData.date)} />
            <InfoItem
              label="T日涨幅"
              value={`${tDayChange >= 0 ? '+' : ''}${tDayChange.toFixed(2)}%`}
              valueClass={tDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}
            />
            <InfoItem label="换手率" value={`${caseData.features.turnoverRate.toFixed(1)}%`} />
            <InfoItem label="量比" value={caseData.features.volumeRatio.toFixed(2)} />
            <InfoItem label="开板次数" value={String(caseData.features.openBoardCount)} />
            <InfoItem label="流通市值" value={`${caseData.features.floatMarketCap.toFixed(1)}亿`} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/30 pt-3 text-xs">
            <Badge variant="outline" className="text-[11px]">
              炸板类型：{friedBoardTypeLabel(caseData.features.friedBoardType)}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              所属板块：{caseData.industryName || '—'}
            </Badge>
            {caseData.features.highLimitTime && (
              <Badge variant="outline" className="text-[11px]">
                封板时间：{caseData.features.highLimitTime}
              </Badge>
            )}
          </div>
        </div>

        {/* 图表区 */}
        <div className="space-y-4">
          <ChartCard title="日K线（T-5 ~ T日）" icon={<Layers className="size-3.5" />}>
            <ReactECharts
              option={klineOption}
              style={{ height: 380 }}
              notMerge
              lazyUpdate
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="T日分时图（反包日）" icon={<TrendingUp className="size-3.5 text-[#ef4444]" />}>
              <ReactECharts option={tIntradayOption} style={{ height: 340 }} notMerge lazyUpdate />
            </ChartCard>

            <ChartCard
              title="T-1日分时图（炸板日）"
              icon={<TrendingDown className="size-3.5 text-[#f59e0b]" />}
            >
              <ReactECharts
                option={t1IntradayOption}
                style={{ height: 340 }}
                notMerge
                lazyUpdate
              />
            </ChartCard>
          </div>

          <ChartCard
            title={`${caseData.industryName || '所属板块'}分时图`}
            icon={<Activity className="size-3.5 text-[hsl(42_90%_58%)]" />}
          >
            {!industryHasData ? (
              <div className="flex h-[260px] items-center justify-center text-xs text-muted-foreground">
                历史板块分时数据暂不可用
              </div>
            ) : (
              <ReactECharts
                option={getIndustryIntradayOption(caseData.industryIntraday, caseData.industryName)}
                style={{ height: 260 }}
                notMerge
                lazyUpdate
              />
            )}
          </ChartCard>
        </div>
      </main>
    </div>
  );
}

// ========== 子组件 ==========

function InfoItem({ label, value, valueClass = '' }: { label: string; value: string; valueClass?: string }) {
  return (
    <div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-sm font-semibold tabular-nums ${valueClass}`}>{value}</div>
    </div>
  );
}

function ChartCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border/40 bg-card/50">
      <div className="flex items-center gap-2 border-b border-border/30 px-3 py-2 text-xs font-medium text-foreground">
        {icon}
        {title}
      </div>
      <div className="p-2 md:p-3">{children}</div>
    </div>
  );
}

function friedBoardTypeLabel(type: string): string {
  switch (type) {
    case 'repeated_open':
      return '反复开板';
    case 'late_close':
      return '尾盘回封';
    case 'failed_close':
      return '未能回封';
    default:
      return type;
  }
}

// ========== 日K线图 option ==========

function getKline6dOption(kline: CaseKlineItem[]) {
  const dates = kline.map((k) => k.date.slice(5));
  const ohlc = kline.map((k) => [k.open, k.close, k.low, k.high]);
  const volumes = kline.map((k, i) => ({
    value: k.volume,
    itemStyle: { color: k.close >= k.open ? '#ef4444' : '#22c55e' },
  }));

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15, 23, 42, 0.95)',
      borderColor: 'rgba(251, 191, 36, 0.3)',
      textStyle: { color: '#e2e8f0', fontSize: 11 },
    },
    grid: [
      { left: 50, right: 20, top: 20, height: '60%' },
      { left: 50, right: 20, top: '78%', height: '18%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10 },
        gridIndex: 0,
      },
      {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisLabel: { show: false },
        gridIndex: 1,
      },
    ],
    yAxis: [
      {
        scale: true,
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
        axisLine: { show: false },
        axisLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10 },
        gridIndex: 0,
      },
      {
        scale: true,
        splitLine: { show: false },
        axisLine: { show: false },
        axisLabel: { show: false },
        gridIndex: 1,
      },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: 0, end: 100 },
    ],
    series: [
      {
        name: 'K线',
        type: 'candlestick',
        data: ohlc,
        itemStyle: {
          color: '#ef4444',
          color0: '#22c55e',
          borderColor: '#ef4444',
          borderColor0: '#22c55e',
        },
      },
      {
        name: '成交量',
        type: 'bar',
        data: volumes,
        xAxisIndex: 1,
        yAxisIndex: 1,
      },
    ],
  };
}

// ========== 分时图 option ==========

function getIntradayOption(
  data: CaseIntradayPoint[],
  prevClose: number,
  highLimit: number,
  lowLimit: number,
  opts: { title: string; subtitle: string; isFriedBoard?: boolean },
) {
  const times = data.map((d) => d.time);
  const prices = data.map((d) => d.price);
  const volumes = data.map((d, i) => ({
    value: d.volume,
    itemStyle: {
      color: i > 0 && d.price >= data[i - 1].price ? 'rgba(239, 68, 68, 0.6)' : 'rgba(34, 197, 94, 0.6)',
    },
  }));
  const avgPrices = data.map((d) => d.avgPrice || 0);

  const lineColor = opts.isFriedBoard ? '#f59e0b' : '#ef4444';

  return {
    backgroundColor: 'transparent',
    title: {
      text: opts.title,
      subtext: opts.subtitle,
      textStyle: { color: 'rgba(226, 232, 240, 0.9)', fontSize: 12, fontWeight: 'normal' },
      subtextStyle: { color: 'rgba(148, 163, 184, 0.7)', fontSize: 10 },
      left: 10,
      top: 6,
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15, 23, 42, 0.95)',
      borderColor: 'rgba(251, 191, 36, 0.3)',
      textStyle: { color: '#e2e8f0', fontSize: 11 },
    },
    grid: [
      { left: 50, right: 50, top: 40, height: '55%' },
      { left: 50, right: 50, top: '75%', height: '18%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: times,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisLabel: {
          color: 'rgba(255,255,255,0.5)',
          fontSize: 9,
          interval: Math.floor(times.length / 6),
        },
        gridIndex: 0,
      },
      {
        type: 'category',
        data: times,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisLabel: {
          color: 'rgba(255,255,255,0.5)',
          fontSize: 9,
          interval: Math.floor(times.length / 6),
        },
        gridIndex: 1,
      },
    ],
    yAxis: [
      {
        type: 'value',
        scale: true,
        min: (value: { min: number }) => Math.min(value.min, lowLimit),
        max: (value: { max: number }) => Math.max(value.max, highLimit),
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
        axisLine: { show: false },
        axisLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10 },
        gridIndex: 0,
      },
      {
        type: 'value',
        scale: true,
        min: (value: { min: number }) => {
          const pctMin = ((value.min - prevClose) / prevClose) * 100;
          return Math.min(pctMin, -10);
        },
        max: (value: { max: number }) => {
          const pctMax = ((value.max - prevClose) / prevClose) * 100;
          return Math.max(pctMax, 10);
        },
        position: 'right',
        splitLine: { show: false },
        axisLine: { show: false },
        axisLabel: {
          color: 'rgba(255,255,255,0.5)',
          fontSize: 10,
          formatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
        },
        gridIndex: 0,
      },
      {
        type: 'value',
        splitLine: { show: false },
        axisLine: { show: false },
        axisLabel: { show: false },
        gridIndex: 1,
      },
    ],
    series: [
      {
        name: '价格',
        type: 'line',
        data: prices,
        smooth: true,
        symbol: 'none',
        lineStyle: { color: lineColor, width: 1.5 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: opts.isFriedBoard ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.2)' },
              { offset: 1, color: 'rgba(0, 0, 0, 0)' },
            ],
          },
        },
        xAxisIndex: 0,
        yAxisIndex: 0,
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: 'rgba(255,255,255,0.2)', type: 'dashed', width: 1 },
          label: { show: false },
          data: [{ yAxis: prevClose }],
        },
      },
      {
        name: '均价',
        type: 'line',
        data: avgPrices.filter((p) => p > 0),
        smooth: true,
        symbol: 'none',
        lineStyle: { color: 'rgba(251, 191, 36, 0.6)', width: 1, type: 'dashed' },
        xAxisIndex: 0,
        yAxisIndex: 0,
      },
      {
        name: '成交量',
        type: 'bar',
        data: volumes,
        xAxisIndex: 1,
        yAxisIndex: 2,
      },
    ],
  };
}

function getIndustryIntradayOption(data: CaseIntradayPoint[], name: string) {
  const times = data.map((d) => d.time);
  const prices = data.map((d) => d.price);
  const firstPrice = prices[0] || 1;

  return {
    backgroundColor: 'transparent',
    title: {
      text: `${name} 指数`,
      textStyle: { color: 'rgba(226, 232, 240, 0.9)', fontSize: 12, fontWeight: 'normal' },
      left: 10,
      top: 6,
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(15, 23, 42, 0.95)',
      borderColor: 'rgba(251, 191, 36, 0.3)',
      textStyle: { color: '#e2e8f0', fontSize: 11 },
    },
    grid: { left: 50, right: 20, top: 40, bottom: 20 },
    xAxis: {
      type: 'category',
      data: times,
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
      axisLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10, interval: Math.floor(times.length / 8) },
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
      axisLine: { show: false },
      axisLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10 },
    },
    series: [{
      type: 'line',
      data: prices,
      smooth: true,
      symbol: 'none',
      lineStyle: { color: 'hsl(42 90% 58%)', width: 1.5 },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(251, 191, 36, 0.15)' },
            { offset: 1, color: 'rgba(0, 0, 0, 0)' },
          ],
        },
      },
      markLine: {
        silent: true,
        symbol: 'none',
        lineStyle: { color: 'rgba(255,255,255,0.2)', type: 'dashed', width: 1 },
        label: { show: false },
        data: [{ yAxis: firstPrice }],
      },
    }],
  };
}

// ========== 工具函数 ==========

function shouldBuildFromKline(data: CaseIntradayPoint[] | undefined, kline?: CaseKlineItem): boolean {
  if (!kline) return false;
  if (!data || data.length < 50) return true;
  return false;
}

function getPrevCloseFromKline(kline6d: CaseKlineItem[], date: string): number {
  const idx = kline6d.findIndex((k) => k.date.replace(/-/g, '') === date);
  if (idx <= 0) {
    const first = kline6d[0];
    if (!first) return 0;
    return first.open;
  }
  return kline6d[idx - 1].close;
}

function getTMinus1PrevClose(kline6d: CaseKlineItem[], date: string): number {
  const tMinus1Date = getTradingDayBefore(date, 1);
  const idx = kline6d.findIndex((k) => k.date.replace(/-/g, '') === tMinus1Date);
  if (idx <= 0) {
    const first = kline6d[0];
    if (!first) return 0;
    return first.open;
  }
  return kline6d[idx - 1].close;
}

function getTradingDayBefore(dateStr: string, days: number): string {
  const year = parseInt(dateStr.slice(0, 4), 10);
  const month = parseInt(dateStr.slice(4, 6), 10) - 1;
  const day = parseInt(dateStr.slice(6, 8), 10);
  const d = new Date(year, month, day);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateCN(d: string): string {
  if (!d || d.length < 8) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

/**
 * 基于日K线 OHLC 构建专业分时走势（240分钟）
 */
function buildIntradayFromKline(
  open: number,
  high: number,
  low: number,
  close: number,
  totalVolume: number,
): CaseIntradayPoint[] {
  const times = buildTimeLabels();
  const n = times.length;
  const isYang = close >= open;

  const idxMorningPeak = Math.floor(n * 0.18);
  const idxMidMorning = Math.floor(n * 0.35);
  const idxLunch = Math.floor(n * 0.5);
  const idxAfternoonTrough = Math.floor(n * 0.7);
  const idxLate = Math.floor(n * 0.88);

  const priceCurve: number[] = new Array(n).fill(0);
  if (isYang) {
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      let val: number;
      if (i < idxMorningPeak) {
        const ratio = i / idxMorningPeak;
        val = open + (high - open) * Math.pow(ratio, 0.7);
      } else if (i < idxLunch) {
        const ratio = (i - idxMorningPeak) / (idxLunch - idxMorningPeak);
        const pullback = (high - open) * 0.4 * ratio;
        val = high - pullback;
      } else if (i < idxAfternoonTrough) {
        const ratio = (i - idxLunch) / (idxAfternoonTrough - idxLunch);
        val = (high - (high - open) * 0.4) + (close - (high - (high - open) * 0.4)) * ratio * 0.6;
      } else if (i < idxLate) {
        const ratio = (i - idxAfternoonTrough) / (idxLate - idxAfternoonTrough);
        val = (high - (high - open) * 0.3) + (high - (high - (high - open) * 0.3)) * Math.pow(ratio, 0.8);
      } else {
        const ratio = (i - idxLate) / (n - 1 - idxLate);
        val = high + (close - high) * ratio;
      }
      priceCurve[i] = val + Math.sin(i * 0.4) * (high - low) * 0.01;
    }
  } else {
    for (let i = 0; i < n; i++) {
      let val: number;
      if (i < idxMorningPeak) {
        const ratio = i / idxMorningPeak;
        val = open - (open - low) * Math.pow(ratio, 0.7);
      } else if (i < idxLunch) {
        const ratio = (i - idxMorningPeak) / (idxLunch - idxMorningPeak);
        const rebound = (open - low) * 0.35 * ratio;
        val = low + rebound;
      } else if (i < idxAfternoonTrough) {
        const ratio = (i - idxLunch) / (idxAfternoonTrough - idxLunch);
        val = (low + (open - low) * 0.35) - ((low + (open - low) * 0.35) - low) * ratio * 0.5;
      } else if (i < idxLate) {
        const ratio = (i - idxAfternoonTrough) / (idxLate - idxAfternoonTrough);
        val = (low + (open - low) * 0.2) - ((low + (open - low) * 0.2) - low) * Math.pow(ratio, 0.8);
      } else {
        const ratio = (i - idxLate) / (n - 1 - idxLate);
        val = low + (close - low) * ratio;
      }
      priceCurve[i] = val + Math.sin(i * 0.35) * (high - low) * 0.012;
    }
  }

  // 成交量分布
  const volumes: number[] = [];
  let cumVol = 0;
  const avgPrices: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    const opening = i < 20 ? 2.2 - (i / 20) * 1.2 : 1;
    const closing = i > n - 25 ? 1.5 + ((i - (n - 25)) / 25) * 0.8 : 1;
    const morning = i < idxLunch ? 1.2 : 0.8;
    const weight = opening * closing * morning;
    volumes.push(weight);
    cumVol += weight;
  }
  const volScale = totalVolume / (cumVol || 1);
  for (let i = 0; i < n; i++) {
    volumes[i] = volumes[i] * volScale;
  }

  cumVol = 0;
  let cumValue = 0;
  for (let i = 0; i < n; i++) {
    cumVol += volumes[i];
    cumValue += priceCurve[i] * volumes[i];
    avgPrices.push(cumVol > 0 ? cumValue / cumVol : priceCurve[i]);
  }

  const points: CaseIntradayPoint[] = [];
  for (let i = 0; i < n; i++) {
    points.push({
      time: times[i],
      price: priceCurve[i],
      volume: volumes[i],
      avgPrice: avgPrices[i],
    });
  }
  return points;
}

function buildTimeLabels(): string[] {
  const labels: string[] = [];
  for (let h = 9; h <= 11; h++) {
    const start = h === 9 ? 30 : 0;
    const end = h === 11 ? 30 : 59;
    for (let m = start; m <= end; m++) {
      labels.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  for (let h = 13; h <= 15; h++) {
    const end = h === 15 ? 0 : 59;
    for (let m = 0; m <= end; m++) {
      labels.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return labels;
}
