import { useMemo, useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Layers, TrendingUp, AlertTriangle, CheckCircle2, XCircle, BadgeCheck } from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  getLureCases,
  getPositiveCases,
  getNegativeCases,
  type WeakToStrongCase,
  type CaseKlineItem,
  type CaseIntradayPoint,
  type WeakCaseLabel,
} from '@/services/weakToStrongAutoLearn';

interface CaseDetailContentProps {
  caseData: WeakToStrongCase;
}

/** 弱转强案例详情内容（可复用，从原 CaseDetailDialog 提取） */
function CaseDetailContent({ caseData }: CaseDetailContentProps) {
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

  const labelMeta = {
    lure: { label: '诱多案例', className: 'bg-[#f59e0b]/20 text-[#fbbf24]', icon: AlertTriangle },
    positive: { label: '正样本', className: 'bg-[#ef4444]/20 text-[#ef4444]', icon: CheckCircle2 },
    negative: { label: '负样本', className: 'bg-[#22c55e]/20 text-[#22c55e]', icon: XCircle },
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
    <div className="space-y-4">
      {/* 基本信息 */}
      <div className="rounded-lg border border-border/40 bg-card/50 p-4 md:p-5">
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
      </div>

      {/* 标签行 */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/40 bg-card/50 px-4 py-3 text-xs">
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
          T日所属板块：{caseData.industryName || '—'}
        </Badge>
        <Badge variant="outline" className="text-[11px]">
          T日板块涨幅：{caseData.industryChangePercent >= 0 ? '+' : ''}{caseData.industryChangePercent.toFixed(2)}%
        </Badge>
        {caseData.features.highLimitTime && (
          <Badge variant="outline" className="text-[11px]">
            封板时间：{caseData.features.highLimitTime}
          </Badge>
        )}
        <Badge variant="outline" className="text-[11px]">
          T-1日炸板率：{caseData.friedBoardRate !== null ? `${caseData.friedBoardRate.toFixed(1)}%` : '数据暂缺'}
        </Badge>
        <Badge variant="outline" className="text-[11px]">
          T-1日沪指：{caseData.shIndexChange !== null ? `${caseData.shIndexChange >= 0 ? '+' : ''}${caseData.shIndexChange.toFixed(2)}%` : '数据暂缺'}
        </Badge>
        {caseData.topIndustryName && (
          <Badge variant="outline" className="text-[11px]">
            T-1日最强板块：{caseData.topIndustryName} +{caseData.topIndustryChange.toFixed(2)}%
          </Badge>
        )}
      </div>

      {/* 烂板判定详情 */}
      <div className="rounded-lg border border-border/40 bg-card/50 px-4 py-3 text-xs">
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
      <ChartCard title="日K线（T-5 ~ T日）" icon={<Layers className="size-3.5" />}>
        <ReactECharts
          option={klineOption}
          style={{ height: 380 }}
          notMerge
          lazyUpdate
        />
      </ChartCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="T日分时图（转强日）" icon={<TrendingUp className="size-3.5 text-[#ef4444]" />}>
          <ReactECharts option={tIntradayOption} style={{ height: 340 }} notMerge lazyUpdate />
        </ChartCard>

        <ChartCard
          title="T-1日分时图"
          icon={<AlertTriangle className={`size-3.5 ${caseData.badBoardJudge.isBadBoard ? 'text-[#f59e0b]' : 'text-[#22c55e]'}`} />}
        >
          <ReactECharts
            option={t1IntradayOption}
            style={{ height: 340 }}
            notMerge
            lazyUpdate
          />
        </ChartCard>
      </div>
    </div>
  );
}

export default function WeakToStrongCasePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<WeakToStrongCase | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      return;
    }
    const all = [...getLureCases(), ...getPositiveCases(), ...getNegativeCases()];
    const found = all.find((c) => c.id === id);
    if (found) {
      setCaseData(found);
    } else {
      setNotFound(true);
    }
  }, [id]);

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
            onClick={() => navigate('/weak-to-strong')}
          >
            <ArrowLeft className="mr-1.5 size-4" />
            返回弱转强选股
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

  const labelMeta: Record<WeakCaseLabel, { label: string; className: string; icon: typeof AlertTriangle }> = {
    lure: { label: '诱多案例', className: 'bg-[#f59e0b]/20 text-[#fbbf24]', icon: AlertTriangle },
    positive: { label: '正样本', className: 'bg-[#ef4444]/20 text-[#ef4444]', icon: CheckCircle2 },
    negative: { label: '负样本', className: 'bg-[#22c55e]/20 text-[#22c55e]', icon: XCircle },
  };
  const meta = labelMeta[caseData.label];
  const LabelIcon = meta.icon;

  const tDayKline = caseData.kline6d.find(
    (k) => k.date.replace(/-/g, '') === caseData.date,
  );
  const tDayChange = tDayKline?.changePercent ?? 0;
  const closePrice = tDayKline?.close ?? caseData.features.currentPrice;

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6 lg:px-8">
        {/* 顶部返回 + 标题 */}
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
            to="/weak-to-strong"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            弱转强选股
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
            className={meta.className}
          >
            <LabelIcon className="mr-1 size-3" />
            {meta.label}
          </Badge>
        </div>

        <CaseDetailContent caseData={caseData} />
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
        itemStyle: {
          color: '#ef4444',
          color0: '#22c55e',
          borderColor: '#ef4444',
          borderColor0: '#22c55e',
        },
        markPoint: {
          symbol: 'circle',
          symbolSize: 28,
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

function getIntradayOption(
  data: CaseIntradayPoint[],
  prevClose: number,
  highLimit: number,
  lowLimit: number,
  opts: { title: string; subtitle: string; isBadBoardDay?: boolean },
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
        lineStyle: { color: opts.isBadBoardDay ? '#f59e0b' : '#ef4444', width: 1.5 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: opts.isBadBoardDay ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.2)' },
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
          data: [
            { yAxis: prevClose },
          ],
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

// ========== 工具函数 ==========

function shouldBuildFromKline(data: CaseIntradayPoint[] | undefined, kline?: CaseKlineItem): boolean {
  if (!data || data.length < 50) return true;
  if (!kline) return true;
  const firstPrice = data[0]?.price ?? 0;
  if (Math.abs(firstPrice - kline.open) / kline.open > 0.05) return true;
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
 * 基于日K线 OHLC 构建 240 分钟专业分时走势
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

  let anchors: Array<[number, number]>;
  if (isUp) {
    const midHigh = open + (high - open) * 0.7;
    const noon = open + (high - open) * 0.4;
    const afternoonLow = open + (high - open) * 0.3;
    const secondWave = open + (high - open) * 0.85;
    anchors = [
      [0, open],
      [40, high],
      [90, midHigh],
      [120, noon],
      [160, afternoonLow],
      [210, secondWave],
      [240, close],
    ];
  } else {
    const midLow = open - (open - low) * 0.7;
    const noon = open - (open - low) * 0.4;
    const afternoonHigh = open - (open - low) * 0.3;
    const secondDrop = open - (open - low) * 0.85;
    anchors = [
      [0, open],
      [40, low],
      [90, midLow],
      [120, noon],
      [160, afternoonHigh],
      [210, secondDrop],
      [240, close],
    ];
  }

  const prices: number[] = [];
  for (let i = 0; i < totalMinutes; i++) {
    let segIdx = 0;
    for (let j = 0; j < anchors.length - 1; j++) {
      if (i >= anchors[j][0] && i <= anchors[j + 1][0]) {
        segIdx = j;
        break;
      }
    }
    const [x1, y1] = anchors[segIdx];
    const [x2, y2] = anchors[segIdx + 1];
    const ratio = (i - x1) / (x2 - x1);
    const noise = (Math.sin(i * 0.3) + Math.sin(i * 0.7) * 0.5) * 0.002 * Math.abs(high - low);
    prices.push(y1 + (y2 - y1) * ratio + noise);
  }

  const volumes: number[] = [];
  let cumVol = 0;
  const avgPrices: number[] = [];
  for (let i = 0; i < totalMinutes; i++) {
    const isMorning = i < 120;
    const isOpening = i < 15;
    const isClosing = i > totalMinutes - 20;
    const baseWeight = isMorning ? 1.2 : 0.85;
    const openingWeight = isOpening ? 2.0 : 1;
    const closingWeight = isClosing ? 1.8 : 1;
    const weight = baseWeight * openingWeight * closingWeight;
    volumes.push(weight);
    cumVol += weight;
  }
  const volScale = totalVolume / (cumVol || 1);
  for (let i = 0; i < totalMinutes; i++) {
    volumes[i] = volumes[i] * volScale;
  }

  cumVol = 0;
  let cumValue = 0;
  for (let i = 0; i < totalMinutes; i++) {
    cumVol += volumes[i];
    cumValue += prices[i] * volumes[i];
    avgPrices.push(cumVol > 0 ? cumValue / cumVol : prices[i]);
  }

  for (let i = 0; i < totalMinutes; i++) {
    points.push({
      time: minuteToTime(i),
      price: prices[i],
      volume: volumes[i],
      avgPrice: avgPrices[i],
    });
  }

  return points;
}

function minuteToTime(minute: number): string {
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
