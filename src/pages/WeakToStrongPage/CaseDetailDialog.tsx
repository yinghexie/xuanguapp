import { useMemo } from 'react';
import { X, Layers, TrendingUp, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type {
  WeakToStrongCase,
  CaseKlineItem,
  CaseIntradayPoint,
} from '@/services/weakToStrongAutoLearn';

interface CaseDetailDialogProps {
  open: boolean;
  onClose: () => void;
  caseData: WeakToStrongCase | null;
}

/** 弱转强案例详情弹窗：K线 + T日分时 + T-1日分时 */
export default function CaseDetailDialog({ open, onClose, caseData }: CaseDetailDialogProps) {
  const klineOption = useMemo(() => {
    if (!caseData?.kline6d?.length) return {};
    return getKline6dOption(caseData.kline6d, caseData.date);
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
      subtitle: `${formatDateCN(caseData.date)} · 转强日`,
    });
  }, [caseData]);

  const t1IntradayOption = useMemo(() => {
    if (!caseData) return {};
    const prevClose = getTMinus1PrevClose(caseData.kline6d, caseData.date);
    const t1Date = caseData.tMinus1Date;
    const t1Kline = caseData.kline6d.find((k) => k.date.replace(/-/g, '') === t1Date);
    const data = shouldBuildFromKline(caseData.intradayTMinus1, t1Kline)
      ? buildIntradayFromKline(t1Kline!.open, t1Kline!.high, t1Kline!.low, t1Kline!.close, t1Kline!.volume)
      : caseData.intradayTMinus1;
    const highLimit = parseFloat((prevClose * 1.1).toFixed(2));
    const lowLimit = parseFloat((prevClose * 0.9).toFixed(2));
    return getIntradayOption(data, prevClose, highLimit, lowLimit, {
      title: 'T-1日分时',
      subtitle: '前日（烂板/强势日）',
      isBadBoardDay: caseData.badBoardJudge.isBadBoard,
    });
  }, [caseData]);

  if (!caseData) return null;

  const labelMeta = {
    lure: { label: '诱多案例', className: 'bg-[#f59e0b]/20 text-[#fbbf24] hover:bg-[#f59e0b]/20', icon: AlertTriangle },
    positive: { label: '正样本', className: 'bg-[#ef4444]/20 text-[#ef4444] hover:bg-[#ef4444]/20', icon: CheckCircle2 },
    negative: { label: '负样本', className: 'bg-[#22c55e]/20 text-[#22c55e] hover:bg-[#22c55e]/20', icon: XCircle },
  };
  const meta = labelMeta[caseData.label];
  const LabelIcon = meta.icon;

  const tDayKline = caseData.kline6d.find(
    (k) => k.date.replace(/-/g, '') === caseData.date,
  );
  const tDayChange = tDayKline?.changePercent ?? 0;
  const closePrice = tDayKline?.close ?? caseData.features.currentPrice;

  const strengthenTypeLabel =
    caseData.strengthenType === 'bad_board' ? '烂板转强' : '高位炸板转强';

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-[1200px] border-border/40 bg-card p-0 text-foreground">
        <DialogHeader className="border-b border-border/40 px-6 py-4">
          <div className="flex items-center justify-between">
            <DialogTitle className="flex items-center gap-3">
              <span className="text-lg font-bold">{caseData.name}</span>
              <span className="text-sm font-normal text-muted-foreground">{caseData.code}</span>
              <span className="text-2xl font-bold tabular-nums text-foreground">
                {closePrice.toFixed(2)}
              </span>
              <span className={`text-lg font-bold tabular-nums ${tDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                {tDayChange >= 0 ? '+' : ''}{tDayChange.toFixed(2)}%
              </span>
              <Badge
                variant="secondary"
                className={meta.className}
              >
                <LabelIcon className="mr-1 size-3" />
                {meta.label}
              </Badge>
            </DialogTitle>
            <button
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground"
              aria-label="关闭"
            >
              <X className="size-5" />
            </button>
          </div>
        </DialogHeader>

        {/* 基本信息 */}
        <div className="grid grid-cols-2 gap-3 px-6 py-3 md:grid-cols-4 lg:grid-cols-6">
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

        {/* 标签行 */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border/30 px-6 py-2 text-xs">
          <Badge variant="outline" className="text-[11px]">
            烂板类型：{badBoardTypeLabel(caseData.features.badBoardType)}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            转强类型：{strengthenTypeLabel}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            连板数：{caseData.features.consecutiveBoards}板
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            所属板块：{caseData.industryName || '—'}
          </Badge>
          {caseData.features.highLimitTime && (
            <Badge variant="outline" className="text-[11px]">
              封板时间：{caseData.features.highLimitTime}
            </Badge>
          )}
          <Badge variant="outline" className="text-[11px]">
            T-1日炸板率：{caseData.friedBoardRate.toFixed(1)}%
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            T-1日沪指：{caseData.shIndexChange >= 0 ? '+' : ''}{caseData.shIndexChange.toFixed(2)}%
          </Badge>
        </div>

        {/* 烂板判定详情 */}
        <div className="border-t border-border/30 px-6 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">烂板判定：</span>
            <span className={caseData.badBoardJudge.isBadBoard ? 'text-[#f59e0b]' : 'text-[#22c55e]'}>
              {caseData.badBoardJudge.isBadBoard ? '是烂板' : '不是烂板'}
            </span>
            <span className="text-muted-foreground">·</span>
            <span>末封时间：{caseData.badBoardJudge.finalSealTime}</span>
            <span className="text-muted-foreground">·</span>
            <span>炸板次数：{caseData.badBoardJudge.openBoardCount}次</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{caseData.badBoardJudge.reason}</span>
          </div>
        </div>

        {/* 图表区 */}
        <div className="space-y-4 px-6 pb-6">
          <ChartCard title="日K线（T-5 ~ T日）" icon={<Layers className="size-3.5" />}>
            <ReactECharts
              option={klineOption}
              style={{ height: 350 }}
              notMerge
              lazyUpdate
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="T日分时图（转强日）" icon={<TrendingUp className="size-3.5 text-[#ef4444]" />}>
              <ReactECharts option={tIntradayOption} style={{ height: 320 }} notMerge lazyUpdate />
            </ChartCard>

            <ChartCard
              title="T-1日分时图"
              icon={<AlertTriangle className={`size-3.5 ${caseData.badBoardJudge.isBadBoard ? 'text-[#f59e0b]' : 'text-[#22c55e]'}`} />}
            >
              <ReactECharts
                option={t1IntradayOption}
                style={{ height: 320 }}
                notMerge
                lazyUpdate
              />
            </ChartCard>
          </div>
        </div>
      </DialogContent>
    </Dialog>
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
    <div className="rounded-md border border-border/40 bg-background/40">
      <div className="flex items-center gap-2 border-b border-border/30 px-3 py-2 text-xs font-medium text-foreground">
        {icon}
        {title}
      </div>
      <div className="p-2">{children}</div>
    </div>
  );
}

// ========== 烂板类型标签 ==========

function badBoardTypeLabel(type: string): string {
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

function getKline6dOption(kline: CaseKlineItem[], tDate: string) {
  const dates = kline.map((k) => k.date.slice(5));
  const ohlc = kline.map((k) => [k.open, k.close, k.low, k.high]);
  const volumes = kline.map((k, i) => ({
    value: k.volume,
    itemStyle: { color: k.close >= k.open ? '#ef4444' : '#22c55e' },
  }));

  // 找到 T 日的索引，添加标记
  const tIdx = kline.findIndex((k) => k.date.replace(/-/g, '') === tDate);
  const tMinus1Idx = kline.findIndex((k) => k.date.replace(/-/g, '') === getTradingDayBefore(tDate, 1));

  const markPoints: unknown[] = [];
  if (tIdx >= 0) {
    markPoints.push({
      coord: [tIdx, kline[tIdx].high],
      name: 'T日',
      value: '强',
      itemStyle: { color: '#ef4444' },
      label: { color: '#fff', fontSize: 10 },
    });
  }
  if (tMinus1Idx >= 0) {
    markPoints.push({
      coord: [tMinus1Idx, kline[tMinus1Idx].high],
      name: 'T-1日',
      value: '烂',
      itemStyle: { color: '#f59e0b' },
      label: { color: '#fff', fontSize: 10 },
    });
  }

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
        xAxisIndex: 0,
        yAxisIndex: 0,
        itemStyle: {
          color: '#ef4444',
          color0: '#22c55e',
          borderColor: '#ef4444',
          borderColor0: '#22c55e',
        },
        markPoint: {
          symbol: 'circle',
          symbolSize: 30,
          data: markPoints,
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

interface IntradayOpts {
  title: string;
  subtitle?: string;
  isBadBoardDay?: boolean;
}

function getIntradayOption(
  data: CaseIntradayPoint[],
  prevClose: number,
  highLimit: number,
  lowLimit: number,
  opts: IntradayOpts,
) {
  const times = data.map((d) => d.time);
  const prices = data.map((d) => d.price);
  const avgPrices = data.map((d) => d.avgPrice ?? d.price);
  const volumes = data.map((d) => ({
    value: d.volume,
    itemStyle: {
      color:
        d.price >= prevClose
          ? 'rgba(239, 68, 68, 0.6)'
          : 'rgba(34, 197, 94, 0.6)',
    },
  }));

  const yMin = lowLimit * 0.995;
  const yMax = highLimit * 1.005;

  return {
    backgroundColor: 'transparent',
    title: {
      text: opts.title,
      subtext: opts.subtitle,
      textStyle: { color: '#e2e8f0', fontSize: 12, fontWeight: 'normal' },
      subtextStyle: { color: 'rgba(255,255,255,0.4)', fontSize: 10 },
      left: 10,
      top: 5,
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(15, 23, 42, 0.95)',
      borderColor: 'rgba(251, 191, 36, 0.3)',
      textStyle: { color: '#e2e8f0', fontSize: 11 },
    },
    grid: [
      { left: 55, right: 15, top: 45, height: '55%' },
      { left: 55, right: 15, top: '72%', height: '20%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: times,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisLabel: {
          color: 'rgba(255,255,255,0.4)',
          fontSize: 9,
          interval: 29,
        },
        splitLine: { show: false },
        gridIndex: 0,
      },
      {
        type: 'category',
        data: times,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisLabel: { show: false },
        gridIndex: 1,
      },
    ],
    yAxis: [
      {
        min: yMin,
        max: yMax,
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
        axisLine: { show: false },
        axisLabel: {
          color: 'rgba(255,255,255,0.5)',
          fontSize: 10,
          formatter: (v: number) => v.toFixed(2),
        },
        gridIndex: 0,
      },
      {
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
        xAxisIndex: 0,
        yAxisIndex: 0,
        symbol: 'none',
        lineStyle: { color: '#fbbf24', width: 1.5 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(251, 191, 36, 0.2)' },
              { offset: 1, color: 'rgba(251, 191, 36, 0.02)' },
            ],
          },
        },
        markLine: {
          silent: true,
          symbol: 'none',
          data: [
            {
              yAxis: prevClose,
              lineStyle: { color: 'rgba(255,255,255,0.3)', type: 'dashed' },
              label: { show: false },
            },
            {
              yAxis: highLimit,
              lineStyle: { color: 'rgba(239, 68, 68, 0.5)', type: 'dashed' },
              label: {
                position: 'end',
                formatter: '涨停',
                color: '#ef4444',
                fontSize: 10,
              },
            },
            {
              yAxis: lowLimit,
              lineStyle: { color: 'rgba(34, 197, 94, 0.5)', type: 'dashed' },
              label: {
                position: 'end',
                formatter: '跌停',
                color: '#22c55e',
                fontSize: 10,
              },
            },
          ],
        },
      },
      {
        name: '均价',
        type: 'line',
        data: avgPrices,
        xAxisIndex: 0,
        yAxisIndex: 0,
        symbol: 'none',
        lineStyle: { color: '#60a5fa', width: 1, type: 'dashed' },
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

// ========== 工具函数 ==========

function shouldBuildFromKline(data: CaseIntradayPoint[] | undefined, kline?: CaseKlineItem): boolean {
  if (!data || data.length < 50) return true;
  if (!kline) return true;
  // 如果第一个价格和K线开盘价差距很大，可能数据不对，也从K线构建
  const firstPrice = data[0]?.price ?? 0;
  if (Math.abs(firstPrice - kline.open) / kline.open > 0.05) return true;
  return false;
}

function getPrevCloseFromKline(kline6d: CaseKlineItem[], date: string): number {
  const idx = kline6d.findIndex((k) => k.date.replace(/-/g, '') === date);
  if (idx <= 0) {
    const first = kline6d[0];
    if (!first) return 0;
    // 没有前一天，用当天开盘价前推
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
  // 简单版：用 getTradingDayOffset 风格，但避免循环依赖
  // YYYYMMDD 日期减法（非交易日不严格处理，案例展示用）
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
 * 基于日K线 OHLC 构建 240 分钟专业分时走势
 * 阳线：开 → 冲高 → 回落 → 午盘震荡 → 二波拉升 → 收盘
 * 阴线：开 → 下探 → 反弹 → 午盘震荡 → 再下 → 收盘
 */
function buildIntradayFromKline(
  open: number,
  high: number,
  low: number,
  close: number,
  totalVolume: number,
): CaseIntradayPoint[] {
  const totalMinutes = 240;
  const points: CaseIntradayPoint[] = [];
  const isUp = close >= open;

  // 7 个锚点（分钟位置, 价格）
  // 09:30=0, 10:00=30, 10:30=60, 11:00=90, 11:30=120, 13:00=150, 14:00=210, 15:00=240
  let anchors: Array<[number, number]>;
  if (isUp) {
    // 阳线路径：开 → 冲高 → 小幅回落 → 横盘 → 二波 → 收盘次高
    const midHigh = open + (high - open) * 0.7;
    const noon = open + (high - open) * 0.4;
    const afternoonLow = open + (high - open) * 0.3;
    const secondWave = open + (high - open) * 0.85;
    anchors = [
      [0, open],
      [40, high], // 第一波冲高
      [90, midHigh], // 上午回落
      [120, noon], // 午盘
      [160, afternoonLow], // 午后下探
      [210, secondWave], // 二波拉升
      [240, close], // 收盘
    ];
  } else {
    // 阴线路径：开 → 下探 → 反弹 → 横盘 → 再下 → 收盘
    const midLow = open - (open - low) * 0.7;
    const noon = open - (open - low) * 0.4;
    const afternoonHigh = open - (open - low) * 0.3;
    const secondDrop = open - (open - low) * 0.85;
    anchors = [
      [0, open],
      [45, low], // 下探
      [90, midLow], // 上午反弹
      [120, noon], // 午盘
      [160, afternoonHigh], // 午后反弹
      [210, secondDrop], // 二次下探
      [240, close], // 收盘
    ];
  }

  // 分段线性插值 + sin 波段 + 微噪声
  for (let i = 0; i < anchors.length - 1; i++) {
    const [startMin, startPrice] = anchors[i];
    const [endMin, endPrice] = anchors[i + 1];
    const span = endMin - startMin;
    for (let m = 0; m < span; m++) {
      const minute = startMin + m;
      if (minute >= totalMinutes) break;
      const t = m / span;
      // 基础线性
      let price = startPrice + (endPrice - startPrice) * t;
      // sin 波段震荡
      const wave = (high - low) * 0.03 * Math.sin(t * Math.PI * 3 + i);
      price += wave;
      // 微噪声
      const noise = (high - low) * 0.01 * (Math.sin(minute * 0.7) + Math.cos(minute * 1.3)) * 0.5;
      price += noise;
      // 边界钳制
      price = Math.max(low * 0.998, Math.min(high * 1.002, price));

      points.push({
        time: minuteToTime(minute),
        price: parseFloat(price.toFixed(2)),
        volume: 0,
      });
    }
  }
  // 补最后一个点
  if (points.length < totalMinutes) {
    points.push({
      time: '15:00',
      price: close,
      volume: 0,
    });
  }

  // 成交量：U 型分布（早盘尾盘放量，午盘缩小）
  let cumVol = 0;
  const volWeights: number[] = [];
  for (let i = 0; i < points.length; i++) {
    // U 型：两端高，中间低
    const t = i / points.length;
    const uShape = 0.3 + 2 * Math.pow(t - 0.5, 2);
    // 涨跌方向微调（放量拉升/放量下跌）
    const dirBoost = isUp ? 1 + (points[i].price - open) / (high - low + 0.01) * 0.3 : 1;
    const w = uShape * dirBoost;
    volWeights.push(w);
    cumVol += w;
  }

  let cumAvg = 0;
  let cumAmount = 0;
  for (let i = 0; i < points.length; i++) {
    const vol = (volWeights[i] / cumVol) * totalVolume;
    points[i].volume = Math.round(vol);
    cumAmount += points[i].price * vol;
    cumAvg += vol;
    points[i].avgPrice = parseFloat((cumAmount / (cumAvg || 1)).toFixed(2));
  }

  return points;
}

function minuteToTime(minute: number): string {
  // 上午 9:30-11:30 (120分钟)，下午 13:00-15:00 (120分钟)
  if (minute < 120) {
    const h = 9 + Math.floor((minute + 30) / 60);
    const m = (minute + 30) % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const pmMin = minute - 120;
  const h = 13 + Math.floor(pmMin / 60);
  const m = pmMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
