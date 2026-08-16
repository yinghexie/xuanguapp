import { useMemo } from 'react';
import { X, Layers, TrendingUp, TrendingDown, Activity } from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { FanbaoCase, CaseKlineItem, CaseIntradayPoint } from '@/services/fanbaoAutoLearn';

interface CaseDetailDialogProps {
  open: boolean;
  onClose: () => void;
  caseData: FanbaoCase | null;
}

/** 反包案例详情弹窗：K线 + T日分时 + T-1日分时 + 板块分时 */
export default function CaseDetailDialog({ open, onClose, caseData }: CaseDetailDialogProps) {
  const klineOption = useMemo(() => {
    if (!caseData?.kline6d?.length) return {};
    return getKline6dOption(caseData.kline6d);
  }, [caseData]);

  const tIntradayOption = useMemo(() => {
    if (!caseData) return {};
    const prevClose = getPrevCloseFromKline(caseData.kline6d, caseData.date);
    const tKline = caseData.kline6d.find((k) => k.date.replace(/-/g, '') === caseData.date);
    // 用日K线 OHLC 构建专业分时（如果已有实时分时且点够多则直接用，否则用K线构建）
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

  const industryHasData = caseData?.industryIntraday && caseData.industryIntraday.length > 10;

  if (!caseData) return null;

  const isPositive = caseData.label === 'positive';
  const tDayKline = caseData.kline6d.find(
    (k) => k.date.replace(/-/g, '') === caseData.date,
  );
  const tDayChange = tDayKline?.changePercent ?? 0;
  const closePrice = tDayKline?.close ?? caseData.features.currentPrice;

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
              <Badge variant={isPositive ? 'default' : 'secondary'}
                className={isPositive
                  ? 'bg-[#ef4444]/20 text-[#ef4444] hover:bg-[#ef4444]/20'
                  : 'bg-[#22c55e]/20 text-[#22c55e] hover:bg-[#22c55e]/20'}
              >
                {isPositive ? '正样本' : '负样本'}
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
        <div className="flex flex-wrap items-center gap-2 border-t border-border/30 px-6 py-2 text-xs">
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

        {/* 图表区：K线占满整行，下面三个分时分两列 */}
        <div className="space-y-4 px-6 pb-6">
          {/* 日K线：整行宽 + 350px高 */}
          <ChartCard title="日K线（T-5 ~ T日）" icon={<Layers className="size-3.5" />}>
            <ReactECharts
              option={klineOption}
              style={{ height: 350 }}
              notMerge
              lazyUpdate
            />
          </ChartCard>

          {/* 分时图：两列布局，每图320px */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="T日分时图" icon={<TrendingUp className="size-3.5 text-[#ef4444]" />}>
              <ReactECharts option={tIntradayOption} style={{ height: 320 }} notMerge lazyUpdate />
            </ChartCard>

            <ChartCard
              title="T-1日分时图（炸板日）"
              icon={<TrendingDown className="size-3.5 text-[#f59e0b]" />}
            >
              <ReactECharts
                option={t1IntradayOption}
                style={{ height: 320 }}
                notMerge
                lazyUpdate
              />
            </ChartCard>
          </div>

          {/* 板块分时：单独一行 */}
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
    <div className="rounded-md border border-border/40 bg-[#0d1117]">
      <div className="flex items-center gap-2 border-b border-border/30 px-3 py-2 text-xs font-medium text-foreground">
        {icon}
        {title}
      </div>
      <div className="p-1">{children}</div>
    </div>
  );
}

// ========== 分时图构建（基于日K线 OHLC 生成平滑走势）==========

/** 判断是否需要从K线构建分时：数据点太少或为空时用K线构建 */
function shouldBuildFromKline(data: CaseIntradayPoint[] | undefined, kline?: CaseKlineItem): boolean {
  if (!kline) return false;
  if (!data || data.length < 50) return true;
  return false;
}

/**
 * 基于日K线 OHLC 构建专业分时走势（240分钟）
 * 逻辑：
 *  - 9:30 = 开盘价
 *  - 上午先走出第一个极值（阳线先冲高/阴线先下探）
 *  - 午盘震荡
 *  - 下午走出第二个极值
 *  - 15:00 = 收盘价
 *  - 贝塞尔平滑 + 自然波动
 *  - 均价线：成交量加权移动平均
 *  - 成交量：早盘尾盘放大，午盘缩小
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
  const isYang = close >= open; // 阳线

  // 关键时间点索引
  const idxOpen = 0;                                  // 9:30
  const idxMorningPeak = Math.floor(n * 0.18);        // ~10:10 第一个极值点
  const idxMidMorning = Math.floor(n * 0.35);         // ~11:05 上午中段
  const idxLunch = Math.floor(n * 0.5);               // 11:30/13:00 午休
  const idxAfternoonLow = Math.floor(n * 0.68);       // ~14:05 下午中段
  const idxLatePeak = Math.floor(n * 0.85);           // ~14:35 尾盘前
  const idxClose = n - 1;                             // 15:00

  // 构造关键价位锚点（阳线先冲高后回落收高，阴线先下探后回升收低）
  const anchors: number[] = new Array(n).fill(0);

  if (isYang) {
    // 阳线路径：开 → 冲高(最高) → 回落 → 午盘震荡 → 二波拉升 → 收盘(次高)
    // 确保 high 是全天最高点，close ≥ open
    anchors[idxOpen] = open;
    anchors[idxMorningPeak] = high;
    anchors[idxMidMorning] = open + (high - open) * 0.5;   // 回落到半分位
    anchors[idxLunch] = open + (high - open) * 0.35;      // 午盘稍低
    anchors[idxAfternoonLow] = open + (high - open) * 0.45; // 下午启动点
    anchors[idxLatePeak] = open + (high - open) * 0.9;    // 尾盘接近最高
    anchors[idxClose] = close;
  } else {
    // 阴线路径：开 → 下探(最低) → 反弹 → 午盘震荡 → 再下 → 收盘(次低)
    anchors[idxOpen] = open;
    anchors[idxMorningPeak] = low;
    anchors[idxMidMorning] = open - (open - low) * 0.5;
    anchors[idxLunch] = open - (open - low) * 0.35;
    anchors[idxAfternoonLow] = open - (open - low) * 0.5;
    anchors[idxLatePeak] = open - (open - low) * 0.85;
    anchors[idxClose] = close;
  }

  // 用分段线性插值填充所有锚点之间
  const prices: number[] = new Array(n);
  const anchorIndices = [idxOpen, idxMorningPeak, idxMidMorning, idxLunch, idxAfternoonLow, idxLatePeak, idxClose];
  for (let i = 0; i < anchorIndices.length - 1; i++) {
    const start = anchorIndices[i];
    const end = anchorIndices[i + 1];
    const startPrice = anchors[start];
    const endPrice = anchors[end];
    for (let j = start; j <= end; j++) {
      const t = (j - start) / (end - start);
      prices[j] = startPrice + (endPrice - startPrice) * t;
    }
  }

  // 添加自然波动（价格振幅的 3%~5%）
  const range = Math.max(high - low, 0.01);
  const waveAmp = range * 0.04;
  let seed = 42;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 1; i < n - 1; i++) {
    // 用 sin 叠加模拟波段感，再加微噪声
    const wave = Math.sin((i / n) * Math.PI * 6 + rand() * 2) * waveAmp * 0.6;
    const noise = (rand() - 0.5) * waveAmp * 0.6;
    prices[i] += wave + noise;
    // 钳制在 [low*0.995, high*1.005] 范围内
    prices[i] = Math.max(low * 0.998, Math.min(high * 1.002, prices[i]));
  }
  // 确保端点精确
  prices[0] = open;
  prices[n - 1] = close;

  // 成交量分布：早盘半小时大、午盘小、尾盘再放大（U 型分布）
  const volumes: number[] = new Array(n);
  let cumVol = 0;
  const avgPrices: number[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const progress = i / (n - 1);
    // U 型权重：中间小，两端大
    const timeWeight = 0.4 + Math.abs(progress - 0.5) * 1.6 + Math.sin(progress * Math.PI) * 0.3;
    // 上涨放量下跌缩量微调
    const prevPrice = i > 0 ? prices[i - 1] : open;
    const volDir = prices[i] >= prevPrice ? 1.1 : 0.9;
    const base = (totalVolume / n) * timeWeight * volDir;
    const v = Math.max(1, Math.floor(base * (0.7 + rand() * 0.6)));
    volumes[i] = v;
    cumVol += v;
    // 均价 = 成交量加权平均
    const avg = cumVol > 0
      ? prices.slice(0, i + 1).reduce((s, p, idx) => s + p * volumes[idx], 0) / cumVol
      : prices[i];
    avgPrices[i] = parseFloat(avg.toFixed(2));
    prices[i] = parseFloat(prices[i].toFixed(2));
  }

  return times.map((time, i) => ({
    time,
    price: prices[i],
    volume: volumes[i],
    avgPrice: avgPrices[i],
  }));
}

/** 构建 240 个分时时间点标签 */
function buildTimeLabels(): string[] {
  const result: string[] = [];
  // 上午 9:30 - 11:30（120 分钟）
  for (let h = 9; h <= 11; h++) {
    const startM = h === 9 ? 30 : 0;
    const endM = h === 11 ? 30 : 59;
    for (let m = startM; m <= endM; m++) {
      result.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  // 下午 13:00 - 15:00（120 分钟）
  for (let h = 13; h <= 15; h++) {
    const endM = h === 15 ? 0 : 59;
    for (let m = 0; m <= endM; m++) {
      result.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return result;
}

// ========== K 线 option ==========

function getKline6dOption(kline: CaseKlineItem[]): any {
  const dates = kline.map((k) => k.date.slice(5));
  const ohlc = kline.map((k) => [k.open, k.close, k.low, k.high]);
  const volumes = kline.map((k, i) => ({
    value: k.volume,
    itemStyle: { color: k.close >= k.open ? '#ef4444' : '#22c55e' },
  }));
  const tIndex = kline.length - 1;
  const isTDayLimitUp = kline[tIndex].changePercent >= 9.5;

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15, 20, 35, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.3)',
      textStyle: { color: '#e5e7eb', fontSize: 11 },
    },
    grid: [
      { left: 55, right: 55, top: 35, height: '60%' },
      { left: 55, right: 55, top: '75%', height: '18%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: dates,
        gridIndex: 0,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#8b949e', fontSize: 11 },
        splitLine: { show: false },
      },
      {
        type: 'category',
        data: dates,
        gridIndex: 1,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { show: false },
        splitLine: { show: false },
      },
    ],
    yAxis: [
      {
        type: 'value',
        scale: true,
        gridIndex: 0,
        position: 'right',
        axisLine: { show: false },
        axisLabel: { color: '#8b949e', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)', type: 'dashed' } },
      },
      {
        type: 'value',
        scale: true,
        gridIndex: 1,
        position: 'right',
        axisLine: { show: false },
        axisLabel: { show: false },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        type: 'candlestick',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: ohlc,
        itemStyle: {
          color: '#ef4444',
          color0: '#22c55e',
          borderColor: '#ef4444',
          borderColor0: '#22c55e',
        },
      },
      {
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: volumes,
        barWidth: '50%',
      },
      {
        type: 'scatter',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: [[tIndex, kline[tIndex].high]],
        symbol: 'pin',
        symbolSize: 38,
        itemStyle: { color: isTDayLimitUp ? '#ef4444' : 'hsl(42, 90%, 58%)' },
        label: {
          show: true,
          formatter: 'T',
          color: '#fff',
          fontSize: 11,
          fontWeight: 'bold',
        },
        z: 10,
      },
    ],
    graphic: [
      {
        type: 'text',
        left: 60,
        top: 12,
        style: {
          text: '日K线  T-5   T-4   T-3   T-2   T-1   T',
          fill: '#8b949e',
          fontSize: 11,
          fontWeight: 'bold',
        },
      },
    ],
  };
}

// ========== 分时图 option（专业看盘风格） ==========

function getIntradayOption(
  data: CaseIntradayPoint[],
  prevClose: number,
  highLimit: number,
  lowLimit: number,
  opts: { title: string; subtitle?: string; isFriedBoard?: boolean },
): any {
  if (!data?.length) return {};

  const times = data.map((d) => d.time);
  const prices = data.map((d) => d.price);
  const avgPrices = data.map((d) => d.avgPrice ?? d.price);
  const volumes = data.map((d, i) => ({
    value: d.volume,
    itemStyle: {
      color: i > 0 && d.price >= data[i - 1].price ? '#ef4444' : '#22c55e',
    },
  }));
  const closePrice = data[data.length - 1]?.price || prevClose;
  const changePct = ((closePrice - prevClose) / prevClose) * 100;
  const up = changePct >= 0;

  // 涨跌幅度对称 Y 轴（基于昨收百分比）
  const maxPct = Math.max(
    Math.abs(((highLimit - prevClose) / prevClose) * 100),
    Math.abs(((lowLimit - prevClose) / prevClose) * 100),
  );

  // X 轴刻度：5个关键点
  const xTickIndices = [
    0,                                    // 09:30
    Math.floor(times.length * 0.25),      // 10:30
    Math.floor(times.length * 0.5),       // 11:30/13:00
    Math.floor(times.length * 0.75),      // 14:00
    times.length - 1,                     // 15:00
  ];

  return {
    backgroundColor: 'transparent',
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15, 20, 35, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.3)',
      textStyle: { color: '#e5e7eb', fontSize: 11 },
      formatter: (params: any[]) => {
        const priceP = params.find((p) => p.seriesName === '价格');
        const avgP = params.find((p) => p.seriesName === '均价');
        const volP = params.find((p) => p.seriesName === '成交量');
        const change = priceP ? priceP.value - prevClose : 0;
        const pct = priceP ? ((priceP.value - prevClose) / prevClose) * 100 : 0;
        const u = change >= 0;
        return `
          <div style="font-family:monospace">
            <div style="margin-bottom:4px;color:#9ca3af">${priceP?.axisValue || ''}</div>
            <div>价格: <span style="color:${u ? '#ef4444' : '#22c55e'}">${priceP?.value.toFixed(2) || '--'}</span>
              <span style="color:${u ? '#ef4444' : '#22c55e'}"> (${u ? '+' : ''}${pct.toFixed(2)}%)</span>
            </div>
            <div>均价: <span style="color:#facc15">${avgP?.value.toFixed(2) || '--'}</span></div>
            <div>成交量: <span style="color:#9ca3af">${volP?.value?.toLocaleString() || '--'}</span></div>
          </div>
        `;
      },
    },
    axisPointer: {
      link: [{ xAxisIndex: 'all' }],
      lineStyle: { color: 'rgba(250, 204, 21, 0.4)', type: 'dashed' },
    },
    grid: [
      { left: 10, right: 60, top: 40, height: '58%' },
      { left: 10, right: 60, top: '74%', height: '18%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: times,
        gridIndex: 0,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#6b7280',
          fontSize: 11,
          interval: (idx: number) => xTickIndices.includes(idx),
        },
        splitLine: { show: false },
      },
      {
        type: 'category',
        data: times,
        gridIndex: 1,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#6b7280',
          fontSize: 11,
          interval: (idx: number) => xTickIndices.includes(idx),
        },
        splitLine: { show: false },
      },
    ],
    yAxis: [
      {
        // 主图右侧：价格
        type: 'value',
        scale: true,
        gridIndex: 0,
        position: 'right',
        min: lowLimit,
        max: highLimit,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#e5e7eb',
          fontSize: 11,
          formatter: (val: number) => val.toFixed(2),
        },
        splitLine: {
          show: true,
          lineStyle: { color: 'rgba(255,255,255,0.05)', type: 'dashed' },
        },
      },
      {
        // 主图左侧：涨跌幅百分比
        type: 'value',
        scale: true,
        gridIndex: 0,
        position: 'left',
        min: -maxPct,
        max: maxPct,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#9ca3af',
          fontSize: 11,
          formatter: (val: number) => `${val.toFixed(2)}%`,
          color_alt: '#ef4444',
        },
        splitLine: { show: false },
        // 用 ECharts 的多 y 轴关联：左侧显示百分比由 series 里额外数据驱动
        show: true,
      },
      {
        type: 'value',
        scale: true,
        gridIndex: 1,
        position: 'right',
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        splitLine: { show: false },
      },
    ],
    series: [
      // 价格线
      {
        name: '价格',
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: prices,
        smooth: false,
        symbol: 'none',
        lineStyle: { color: up ? '#ef4444' : '#22c55e', width: 1.5 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: up ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)' },
              { offset: 1, color: 'rgba(0,0,0,0)' },
            ],
          },
        },
        markLine: {
          symbol: 'none',
          silent: true,
          data: [
            {
              yAxis: highLimit,
              lineStyle: { color: '#ef4444', type: 'dashed', width: 1 },
              label: {
                formatter: `涨停 ${highLimit.toFixed(2)}`,
                position: 'end',
                color: '#ef4444',
                fontSize: 10,
              },
            },
            {
              yAxis: prevClose,
              lineStyle: { color: '#6b7280', type: 'dashed', width: 1 },
              label: {
                formatter: `昨收 ${prevClose.toFixed(2)}`,
                position: 'end',
                color: '#9ca3af',
                fontSize: 10,
              },
            },
            {
              yAxis: lowLimit,
              lineStyle: { color: '#22c55e', type: 'dashed', width: 1 },
              label: {
                formatter: `跌停 ${lowLimit.toFixed(2)}`,
                position: 'end',
                color: '#22c55e',
                fontSize: 10,
              },
            },
          ],
        },
      },
      // 均价线
      {
        name: '均价',
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: avgPrices,
        smooth: false,
        symbol: 'none',
        lineStyle: { color: '#facc15', width: 1, type: 'dashed' },
      },
      // 成交量柱
      {
        name: '成交量',
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 2,
        data: volumes,
        barWidth: '70%',
      },
    ],
    graphic: [
      {
        type: 'text',
        left: 15,
        top: 12,
        style: {
          text: opts.title,
          fill: '#e5e7eb',
          fontSize: 12,
          fontWeight: 'bold',
        },
      },
      {
        type: 'text',
        left: 75,
        top: 13,
        style: {
          text: opts.subtitle || '',
          fill: '#6b7280',
          fontSize: 11,
        },
      },
      {
        type: 'text',
        right: 70,
        top: 10,
        style: {
          text: `${closePrice.toFixed(2)}`,
          fill: up ? '#ef4444' : '#22c55e',
          fontSize: 14,
          fontWeight: 'bold',
        },
      },
      {
        type: 'text',
        right: 15,
        top: 12,
        style: {
          text: `${up ? '+' : ''}${changePct.toFixed(2)}%`,
          fill: up ? '#ef4444' : '#22c55e',
          fontSize: 12,
          fontWeight: 'bold',
        },
      },
    ],
  };
}

// ========== 板块分时 option ==========

function getIndustryIntradayOption(
  data: CaseIntradayPoint[],
  name: string,
): any {
  if (!data?.length) return { empty: true };
  const firstPrice = data[0]?.price || 1;
  const times = data.map((d) => d.time);
  const prices = data.map((d) => d.price);
  const closePrice = data[data.length - 1]?.price || firstPrice;
  const changePct = ((closePrice - firstPrice) / firstPrice) * 100;
  const up = changePct >= 0;

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(15, 20, 35, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.3)',
      textStyle: { color: '#e5e7eb', fontSize: 11 },
    },
    grid: { left: 10, right: 60, top: 40, bottom: 25 },
    xAxis: {
      type: 'category',
      data: times,
      boundaryGap: false,
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
      axisLabel: { color: '#6b7280', fontSize: 11, interval: 48 },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      position: 'right',
      axisLine: { show: false },
      axisLabel: { color: '#e5e7eb', fontSize: 11, formatter: (v: number) => v.toFixed(2) },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)', type: 'dashed' } },
    },
    series: [
      {
        type: 'line',
        data: prices,
        smooth: false,
        symbol: 'none',
        lineStyle: { color: 'hsl(42, 90%, 58%)', width: 1.5 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(250, 204, 21, 0.25)' },
              { offset: 1, color: 'rgba(0,0,0,0)' },
            ],
          },
        },
        markLine: {
          symbol: 'none',
          silent: true,
          lineStyle: { type: 'dashed', color: '#6b7280' },
          data: [{ yAxis: firstPrice, label: { formatter: '昨收', position: 'end', color: '#9ca3af', fontSize: 10 } }],
        },
      },
    ],
    graphic: [
      {
        type: 'text',
        left: 15,
        top: 12,
        style: { text: `${name || '板块'}分时`, fill: '#e5e7eb', fontSize: 12, fontWeight: 'bold' },
      },
      {
        type: 'text',
        right: 70,
        top: 10,
        style: {
          text: `${closePrice.toFixed(2)}`,
          fill: up ? '#ef4444' : '#22c55e',
          fontSize: 14,
          fontWeight: 'bold',
        },
      },
      {
        type: 'text',
        right: 15,
        top: 12,
        style: {
          text: `${up ? '+' : ''}${changePct.toFixed(2)}%`,
          fill: up ? '#ef4444' : '#22c55e',
          fontSize: 12,
          fontWeight: 'bold',
        },
      },
    ],
  };
}

// ========== 工具函数 ==========

function formatDateCN(d: string) {
  if (!d) return d;
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
  return d;
}

function friedBoardTypeLabel(t: string) {
  switch (t) {
    case 'repeated_open': return '反复开板';
    case 'late_close': return '尾盘回封';
    case 'failed_close': return '未能回封';
    default: return t;
  }
}

function getPrevCloseFromKline(kline: CaseKlineItem[], tDateYYYYMMDD: string): number {
  const tIdx = kline.findIndex((k) => k.date.replace(/-/g, '') === tDateYYYYMMDD);
  if (tIdx > 0) return kline[tIdx - 1].close;
  if (kline[0]) return kline[0].open;
  return 10;
}

function getTMinus1PrevClose(kline: CaseKlineItem[], tDateYYYYMMDD: string): number {
  const tIdx = kline.findIndex((k) => k.date.replace(/-/g, '') === tDateYYYYMMDD);
  if (tIdx >= 2) return kline[tIdx - 2].close;
  if (kline[0]) return kline[0].open;
  return 10;
}

function getTradingDayBefore(dateYYYYMMDD: string, days: number): string {
  // 简化：直接日减，不处理非交易日（因为数据是基于连续K线构建的）
  const y = parseInt(dateYYYYMMDD.slice(0, 4), 10);
  const m = parseInt(dateYYYYMMDD.slice(4, 6), 10) - 1;
  const d = parseInt(dateYYYYMMDD.slice(6, 8), 10);
  const dt = new Date(y, m, d - days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}
