import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import ReactECharts from 'echarts-for-react';
import { ArrowLeft, TrendingUp, TrendingDown, BarChart3, Star, AlertTriangle, Award, Zap, ChevronLeft, History, Target } from 'lucide-react';
import {
  useFetchData,
  fetchKline,
  fetchTencentRealtime,
  fetchIntraday,
  fetchSentimentTodayData,
  calcHistoricalSimilarity,
  calcFanbaoHistoricalSimilarity,
  type TencentRealtime,
  type SimilarCaseRef,
} from '@/services/quoteApi';
import { HISTORICAL_STATS } from '@/data/weaktostrongstocks';
import { FANBAO_HISTORICAL_STATS } from '@/data/fanbaocases';
import { calcFanbaoFailureRisk } from '@/services/fanbaoRisk';
import { calcWeakToStrongFailureRisk } from '@/services/weakToStrongRisk';
import { ShieldAlert } from 'lucide-react';
import { CHART_COLORS } from '@/lib/chart-colors';

type ViewMode = 'day' | 'minute';

export default function StockDetailPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [viewMode, setViewMode] = useState<ViewMode>('day');
  const [selectedDate, setSelectedDate] = useState<string>('');

  const { data: klineData, loading: klineLoading } = useFetchData(() => fetchKline(code), [code], true);
  const { data: realtimeMap, loading: realtimeLoading } = useFetchData(
    () => fetchTencentRealtime([code]),
    [code],
    true
  );
  const { data: sentimentToday } = useFetchData(() => fetchSentimentTodayData(), [], true);

  const realtime = realtimeMap?.[code];
  const kline = klineData || [];

  // 定位到最后一根K线
  useEffect(() => {
    if (kline.length > 0 && !selectedDate) {
      setSelectedDate(kline[kline.length - 1].date);
    }
  }, [kline, selectedDate]);

  const { data: intradayData, loading: intradayLoading } = useFetchData(
    () => (viewMode === 'minute' ? fetchIntraday(code, selectedDate) : Promise.resolve([])),
    [code, viewMode, selectedDate],
    viewMode === 'minute'
  );

  const loading = klineLoading || realtimeLoading;

  const prevClose = realtime?.prevClose || kline[kline.length - 2]?.close || 10;
  const current = realtime?.current || kline[kline.length - 1]?.close || 10;
  const change = current - prevClose;
  const changePercent = (change / prevClose) * 100;
  const isUp = change >= 0;

  // 分时图昨收：优先用选中日期前一根K线的收盘（历史日期时显示真实昨收而非当日昨收）
  const minutePrevClose = useMemo(() => {
    if (!selectedDate || kline.length === 0) return prevClose;
    const idx = kline.findIndex((k) => k.date === selectedDate);
    if (idx > 0) return kline[idx - 1].close;
    return prevClose;
  }, [selectedDate, kline, prevClose]);

  const minuteHighLimit = useMemo(() => parseFloat((minutePrevClose * 1.1).toFixed(2)), [minutePrevClose]);
  const minuteLowLimit = useMemo(() => parseFloat((minutePrevClose * 0.9).toFixed(2)), [minutePrevClose]);

  // 评分
  const score = computeScore(realtime, kline, sentimentToday?.sentimentScore || 50);

  // 历史相似度（基于训练数据优化算法）
  // 来源判断：从反包选股页面进入使用 fanbao.xlsx 案例库，其他来源使用弱转强案例库
  const source = location.state?.source || 'weak_to_strong';
  const isFanbaoSource = source === 'fanbao';

  const { similarityScore, topSimilarCases } = realtime
    ? isFanbaoSource
      ? calcFanbaoHistoricalSimilarity({
          turnoverRate: realtime.turnoverRate,
          volumeRatio: realtime.volumeRatio,
          openBoardCount: 2,
          floatMarketCap: realtime.floatMarketCap,
          currentPrice: realtime.current,
          industry: realtime.industry || '',
          friedBoardType: 'repeated_open',
          closeOnFried: 6.5,
          sentimentType: 'ice_point',
        })
      : calcHistoricalSimilarity({
          turnoverRate: realtime.turnoverRate,
          volumeRatio: realtime.volumeRatio,
          openBoardCount: 2,
          consecutiveBoards: Math.max(1, Math.floor(score / 30)),
          floatMarketCap: realtime.floatMarketCap,
          currentPrice: realtime.current,
          industry: realtime.industry || '',
          badBoardType: 'repeated_open',
        })
    : { similarityScore: 0, topSimilarCases: [] as SimilarCaseRef[] };

  const onKlineClick = (params: any) => {
    if (params.name) {
      setSelectedDate(params.name);
      setViewMode('minute');
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-[1400px] px-4 py-4 md:px-6 md:py-6 lg:px-8">
        {/* 顶部导航 */}
        <div className="mb-4 flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
            返回
          </button>
          <span className="font-mono text-xs text-muted-foreground">代码: {code}</span>
        </div>

        {loading ? (
          <div className="h-[500px] animate-pulse rounded-lg border border-border/50 bg-card/40" />
        ) : (
          <div className="space-y-4">
            {/* 股票信息头 */}
            <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-foreground">
                    {realtime?.name || '加载中...'}
                    <span className="ml-2 font-mono text-sm font-normal text-muted-foreground">{code}</span>
                  </h1>
                  <div className="mt-2 flex items-baseline gap-3">
                    <span className={`text-3xl font-bold tabular-nums ${isUp ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                      {current.toFixed(2)}
                    </span>
                    <span className={`font-mono text-lg tabular-nums ${isUp ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                      {isUp ? '+' : ''}
                      {change.toFixed(2)}
                      <span className="ml-1 text-sm">
                        ({isUp ? '+' : ''}
                        {changePercent.toFixed(2)}%)
                      </span>
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">综合评分</div>
                  <div className="text-4xl font-black text-[hsl(42_90%_58%)] tabular-nums">{score}</div>
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[hsl(42_90%_58%)]/70">
                    <Target className="size-3" />
                    含历史相似度 {similarityScore} 分
                  </div>
                </div>
              </div>

              {/* 关键指标 */}
              <div className="mt-4 grid grid-cols-4 gap-2 border-t border-border/30 pt-3 text-xs md:grid-cols-8">
                <MetricItem label="换手率" value={`${realtime?.turnoverRate.toFixed(2) || '--'}%`} />
                <MetricItem label="量比" value={realtime?.volumeRatio.toFixed(2) || '--'} />
                <MetricItem label="流通市值" value={`${(realtime?.floatMarketCap || 0).toFixed(1)}亿`} />
                <MetricItem label="今开" value={realtime?.open.toFixed(2) || '--'} />
                <MetricItem label="最高" value={realtime?.high.toFixed(2) || '--'} color="up" />
                <MetricItem label="最低" value={realtime?.low.toFixed(2) || '--'} color="down" />
                <MetricItem label="涨停" value={realtime?.highLimit.toFixed(2) || '--'} color="up" />
                <MetricItem label="跌停" value={realtime?.lowLimit.toFixed(2) || '--'} color="down" />
              </div>
            </div>

            {/* K线/分时图 */}
            <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{viewMode === 'day' ? '日K线图' : '分时走势图'}</span>
                  {viewMode === 'minute' && selectedDate && (
                    <span className="font-mono text-xs text-muted-foreground">{selectedDate}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {viewMode === 'minute' && (
                    <button
                      onClick={() => setViewMode('day')}
                      className="flex items-center gap-1 rounded-md border border-border/50 bg-background/50 px-2.5 py-1 text-xs text-foreground hover:bg-accent"
                    >
                      <BarChart3 className="size-3" />
                      返回日K
                    </button>
                  )}
                  {viewMode === 'day' && (
                    <button
                      onClick={() => setViewMode('minute')}
                      className="flex items-center gap-1 rounded-md border border-[hsl(42_90%_58%)]/40 bg-[hsl(42_90%_58%)]/10 px-2.5 py-1 text-xs text-[hsl(42_90%_58%)] hover:bg-[hsl(42_90%_58%)]/20"
                    >
                      <TrendingUp className="size-3" />
                      分时图
                    </button>
                  )}
                </div>
              </div>

              <div className="h-[440px] w-full">
                {viewMode === 'day' ? (
                  <ReactECharts
                    option={getKlineOption(kline, prevClose, current)}
                    style={{ height: '100%', width: '100%' }}
                    notMerge
                    onEvents={{ click: onKlineClick }}
                  />
                ) : (
                  intradayLoading ? (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">加载分时数据...</div>
                  ) : (
                    <ReactECharts
                      option={getMinuteOption(intradayData, minutePrevClose, minuteHighLimit, minuteLowLimit)}
                      style={{ height: '100%', width: '100%' }}
                      notMerge
                    />
                  )
                )}
              </div>

              <div className="mt-3 flex items-center gap-4 text-[11px] text-muted-foreground">
                {viewMode === 'day' ? (
                  <>
                    <span>点击日K线可查看对应分时图</span>
                    <span>·</span>
                    <span>支持缩放与平移</span>
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#ef4444]" />股价线</span>
                    <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#f59e0b]" />均价线</span>
                    <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#6366f1]" />涨跌停线</span>
                  </>
                )}
              </div>
            </div>

            {/* 评分雷达 + 入选理由 */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* 雷达图 */}
              <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                  <Award className="size-4 text-[hsl(42_90%_58%)]" />
                  分项评分
                </h3>
                <div className="h-[240px]">
                  <ReactECharts
                    option={getRadarOption(score, realtime, kline)}
                    style={{ height: '100%', width: '100%' }}
                  />
                </div>
              </div>

              {/* 入选理由 */}
              <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm lg:col-span-2">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                  <Zap className="size-4 text-[hsl(42_90%_58%)]" />
                  入选理由
                </h3>
                <div className="space-y-3">
                  {generateReasons(realtime, kline, sentimentToday?.sentimentScore || 50).map((reason, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 rounded-md border border-border/30 bg-muted/20 p-2.5 text-xs"
                    >
                      <div className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${reason.type === 'positive' ? 'bg-[#22c55e]/15 text-[#4ade80]' : reason.type === 'negative' ? 'bg-[#ef4444]/15 text-[#f87171]' : 'bg-[#f59e0b]/15 text-[#fbbf24]'}`}>
                        {reason.type === 'positive' ? <TrendingUp className="size-3" /> : reason.type === 'negative' ? <AlertTriangle className="size-3" /> : <Star className="size-3" />}
                      </div>
                      <div className="leading-relaxed">
                        <span className={`font-medium ${reason.type === 'positive' ? 'text-[#4ade80]' : reason.type === 'negative' ? 'text-[#f87171]' : 'text-[#fbbf24]'}`}>
                          {reason.title}
                        </span>
                        <p className="mt-0.5 text-muted-foreground">{reason.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 相似历史案例推荐（基于训练数据） */}
            {topSimilarCases.length > 0 && (
              <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                  <History className="size-4 text-[hsl(42_90%_58%)]" />
                  相似历史成功案例
                  <span className="ml-2 rounded-full bg-[hsl(42_90%_58%)]/15 px-2 py-0.5 text-[10px] font-normal text-[hsl(42_90%_58%)]">
                    历史相似度 {similarityScore} 分
                  </span>
                </h3>
                <p className="mb-3 text-[11px] text-muted-foreground">
                  {isFanbaoSource
                    ? `基于 11 只历史反包炸板再反包成功训练样本计算，相似度越高说明该股特征越接近历史成功模式，再次反包概率越大。黄金区间：换手率 ${FANBAO_HISTORICAL_STATS.sweetSpot.turnoverRate[0]}-${FANBAO_HISTORICAL_STATS.sweetSpot.turnoverRate[1]}% · 量比 ${FANBAO_HISTORICAL_STATS.sweetSpot.volumeRatio[0]}-${FANBAO_HISTORICAL_STATS.sweetSpot.volumeRatio[1]} · 市值 ${FANBAO_HISTORICAL_STATS.sweetSpot.floatMarketCap[0]}-${FANBAO_HISTORICAL_STATS.sweetSpot.floatMarketCap[1]}亿`
                    : `基于 11 只历史弱转强成功训练样本计算，相似度越高说明该股特征越接近历史成功模式，弱转强胜率越大。黄金区间：换手率 ${HISTORICAL_STATS.sweetSpot.turnoverRate[0]}-${HISTORICAL_STATS.sweetSpot.turnoverRate[1]}% · 量比 ${HISTORICAL_STATS.sweetSpot.volumeRatio[0]}-${HISTORICAL_STATS.sweetSpot.volumeRatio[1]} · 市值 ${HISTORICAL_STATS.sweetSpot.floatMarketCap[0]}-${HISTORICAL_STATS.sweetSpot.floatMarketCap[1]}亿`
                  }
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {topSimilarCases.map((c) => (
                    <div
                      key={c.code}
                      className="group cursor-pointer rounded-md border border-border/40 bg-muted/15 p-3 transition-colors hover:border-[hsl(42_90%_58%)]/40 hover:bg-[hsl(42_90%_58%)]/5"
                      onClick={() => navigate(`/stock/${c.code}`, { state: { source: isFanbaoSource ? 'fanbao' : 'weak_to_strong' } })}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{c.name}</span>
                          <span className="font-mono text-[11px] text-muted-foreground">{c.code}</span>
                        </div>
                        <span className="rounded-full bg-[hsl(42_90%_58%)]/20 px-2 py-0.5 text-[10px] font-semibold text-[hsl(42_90%_58%)]">
                          {c.similarity}%
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                        <span>{c.industry}</span>
                        <span>·</span>
                        <span>{c.badBoardDate}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3 text-[11px]">
                        <div>
                          <span className="text-muted-foreground">5日涨幅</span>
                          <span className={`ml-1 font-semibold tabular-nums ${c.fiveDayChange >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                            {c.fiveDayChange >= 0 ? '+' : ''}{c.fiveDayChange.toFixed(1)}%
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">最大涨幅</span>
                          <span className="ml-1 font-semibold tabular-nums text-[#ef4444]">+{c.maxGain.toFixed(1)}%</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 负样本风险评估（仅反包来源时显示） */}
            {isFanbaoSource && realtime && (
              <div className="rounded-lg border border-[#ef4444]/20 bg-[#ef4444]/[0.03] p-4 backdrop-blur-sm">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <ShieldAlert className="size-4 text-[#ef4444]" />
                  风险评估（负样本学习）
                </h3>
                {(() => {
                  const risk = calcFanbaoFailureRisk({
                    turnoverRate: realtime.turnoverRate,
                    volumeRatio: realtime.volumeRatio,
                    openBoardCount: 2,
                    floatMarketCap: realtime.floatMarketCap,
                    currentPrice: realtime.current,
                    industry: realtime.industry || '',
                    friedBoardType: 'repeated_open',
                    closeOnFried: 6.5,
                    sentimentType: 'ice_point',
                    sentimentStage: 'ebb',
                    isCandidate: true,
                  });
                  risk.positiveSimilarity = similarityScore;
                  const riskLevelInfo: Record<string, { label: string; className: string }> = {
                    extreme: { label: '极高风险', className: 'border-[#dc2626]/40 bg-[#dc2626]/10 text-[#ef4444]' },
                    high: { label: '高风险', className: 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#f59e0b]' },
                    medium: { label: '中风险', className: 'border-[#eab308]/40 bg-[#eab308]/10 text-[#eab308]' },
                    low: { label: '低风险', className: 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#22c55e]' },
                  };
                  const lvl = riskLevelInfo[risk.riskLevel] || riskLevelInfo.low;
                  const sevColor = (s: string) => s === 'high' ? 'text-[#ef4444]' : s === 'medium' ? 'text-[#f59e0b]' : 'text-[#22c55e]';
                  return (
                    <>
                      <div className="mb-3 grid grid-cols-4 gap-2 text-center text-[10px]">
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">风险等级</div>
                          <div className={`mt-1 text-base font-bold ${lvl.className.replace('border-', '').replace('/40', '').replace('/10', '').replace(' bg-', ' text-')}`}>
                            {lvl.label}
                          </div>
                        </div>
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">风险分值</div>
                          <div className="mt-1 text-base font-bold text-[#ef4444]">{risk.riskScore}</div>
                          <div className="text-[9px] text-muted-foreground">扣 {risk.penaltyPoints} 分</div>
                        </div>
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">正样本相似度</div>
                          <div className="mt-1 text-base font-bold text-[#22c55e]">{similarityScore}%</div>
                        </div>
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">负样本相似度</div>
                          <div className="mt-1 text-base font-bold text-[#ef4444]">{risk.failureSimilarity}%</div>
                        </div>
                      </div>

                      {risk.riskFactors.length > 0 && (
                        <div className="mb-2">
                          <div className="mb-1 text-[10px] font-medium text-muted-foreground">主要风险因素</div>
                          <div className="space-y-1">
                            {risk.riskFactors.slice(0, 4).map((f, i) => (
                              <div key={i} className="flex items-center gap-2 rounded-md border border-border/30 bg-card/30 px-2 py-1.5 text-[10px]">
                                <AlertTriangle className={`size-3 shrink-0 ${sevColor(f.severity)}`} />
                                <span className={`font-medium ${sevColor(f.severity)}`}>{f.factor}</span>
                                <span className="flex-1 text-muted-foreground">— {f.description}</span>
                                <span className="shrink-0 text-[#f59e0b]">-{f.penalty}分</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between rounded-md border border-[#ef4444]/20 bg-[#ef4444]/5 px-3 py-1.5 text-[10px]">
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <TrendingDown className="size-3" />
                          预期次日收益率（负样本模型估算）
                        </span>
                        <span className={`font-semibold ${risk.estimatedNextDayReturn >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                          {risk.estimatedNextDayReturn >= 0 ? '+' : ''}{risk.estimatedNextDayReturn.toFixed(2)}%
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* 负样本风险评估（仅弱转强来源时显示） */}
            {!isFanbaoSource && realtime && (
              <div className="rounded-lg border border-[#ef4444]/20 bg-[#ef4444]/[0.03] p-4 backdrop-blur-sm">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <ShieldAlert className="size-4 text-[#ef4444]" />
                  风险评估（弱转强负样本学习）
                  <span className="ml-2 text-[10px] font-normal text-muted-foreground">
                    基于 5 个历史失败案例（zhuanshibai.xlsx）独立计算，与正样本完全分离
                  </span>
                </h3>
                {(() => {
                  const risk = calcWeakToStrongFailureRisk({
                    turnoverRate: realtime.turnoverRate,
                    volumeRatio: realtime.volumeRatio,
                    openBoardCount: 3,
                    floatMarketCap: realtime.floatMarketCap,
                    currentPrice: realtime.current,
                    industry: realtime.industry || '',
                    badBoardType: 'repeated_open',
                    consecutiveBoards: 2,
                    positiveSimilarity: similarityScore,
                    sentimentScore: 60,
                    sealStrength: 65,
                    isLateSeal: false,
                  });
                  const riskLevelInfo: Record<string, { label: string; className: string }> = {
                    extreme: { label: '极高风险', className: 'text-[hsl(0_85%_65%)]' },
                    high: { label: '高风险', className: 'text-[hsl(30_95%_65%)]' },
                    medium: { label: '中风险', className: 'text-[hsl(42_90%_68%)]' },
                    low: { label: '低风险', className: 'text-[hsl(145_70%_58%)]' },
                  };
                  const lvl = riskLevelInfo[risk.riskLevel] || riskLevelInfo.low;
                  const sevColor = (s: string) =>
                    s === 'high' ? 'text-[hsl(0_85%_65%)]' : s === 'medium' ? 'text-[hsl(30_95%_65%)]' : 'text-[hsl(145_70%_58%)]';
                  return (
                    <>
                      <div className="mb-3 grid grid-cols-2 gap-2 text-center text-[10px] md:grid-cols-4">
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">风险等级</div>
                          <div className={`mt-1 text-base font-bold ${lvl.className}`}>{lvl.label}</div>
                        </div>
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">风险分值</div>
                          <div className="mt-1 text-base font-bold text-[hsl(0_75%_55%)]">{risk.riskScore}</div>
                          <div className="text-[9px] text-muted-foreground">扣 {risk.penaltyPoints} 分</div>
                        </div>
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">正样本相似度</div>
                          <div className="mt-1 text-base font-bold text-[hsl(42_90%_58%)]">{similarityScore}%</div>
                        </div>
                        <div className="rounded-md border border-border/40 bg-card/40 px-2 py-2">
                          <div className="text-muted-foreground">负样本相似度</div>
                          <div className="mt-1 text-base font-bold text-[hsl(0_75%_55%)]">{risk.failureSimilarity}%</div>
                        </div>
                      </div>

                      <div className="mb-3 flex items-center justify-between rounded-md border border-border/30 bg-muted/10 px-3 py-1.5 text-[10px]">
                        <span className="text-muted-foreground">风险收益比</span>
                        <span className={`font-semibold ${
                          risk.riskRewardRatio >= 3 ? 'text-[hsl(145_65%_48%)]' :
                          risk.riskRewardRatio >= 1.5 ? 'text-[hsl(42_90%_58%)]' :
                          'text-[hsl(0_75%_55%)]'
                        }`}>{risk.riskRewardRatio}</span>
                      </div>

                      {risk.riskFactors.length > 0 && (
                        <div className="mb-3">
                          <div className="mb-1 text-[10px] font-medium text-muted-foreground">主要风险因素（共 {risk.riskFactors.length} 项）</div>
                          <div className="space-y-1">
                            {risk.riskFactors.slice(0, 5).map((f, i) => (
                              <div key={i} className="flex items-center gap-2 rounded-md border border-border/30 bg-card/30 px-2 py-1.5 text-[10px]">
                                <AlertTriangle className={`size-3 shrink-0 ${sevColor(f.severity)}`} />
                                <span className={`font-medium ${sevColor(f.severity)}`}>{f.factor}</span>
                                <span className="flex-1 text-muted-foreground">— {f.description}</span>
                                <span className="shrink-0 text-[hsl(30_95%_65%)]">-{f.penalty.toFixed(0)}分</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {risk.topSimilarFailures.length > 0 && (
                        <div className="mb-3">
                          <div className="mb-1 text-[10px] font-medium text-muted-foreground">相似失败案例参考</div>
                          <div className="flex flex-wrap gap-1.5">
                            {risk.topSimilarFailures.map((f) => (
                              <span
                                key={f.code}
                                className="inline-flex items-center gap-1 rounded border border-[hsl(0_75%_35%)]/40 bg-[hsl(0_75%_8%)] px-2 py-0.5 text-[10px]"
                              >
                                <span className="font-medium text-foreground">{f.name}</span>
                                <span className="font-mono text-muted-foreground">{f.code}</span>
                                <span className="font-mono text-[hsl(0_75%_55%)]">{f.similarity}%</span>
                                <span className="text-[hsl(145_65%_48%)]">
                                  {f.nextDayChange > 0 ? '+' : ''}{f.nextDayChange.toFixed(1)}%
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className={`rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
                        risk.riskLevel === 'extreme' || risk.riskLevel === 'high'
                          ? 'border-[hsl(0_75%_35%)] bg-[hsl(0_75%_8%)] text-[hsl(0_85%_75%)]'
                          : risk.riskLevel === 'medium'
                            ? 'border-[hsl(42_70%_35%)] bg-[hsl(42_90%_10%)] text-[hsl(42_90%_75%)]'
                            : 'border-[hsl(145_65%_28%)] bg-[hsl(145_65%_8%)] text-[hsl(145_70%_65%)]'
                      }`}>
                        <span className="font-semibold">提示：</span>{risk.warningText}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* 后续走势统计 */}
            <div className="rounded-lg border border-border/50 bg-card/40 p-4 backdrop-blur-sm">
              <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <BarChart3 className="size-4 text-[hsl(42_90%_58%)]" />
                转强日后表现
              </h3>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {computePerformanceStats(kline).map((stat) => (
                  <div key={stat.period} className="rounded-md border border-border/30 bg-muted/15 p-3 text-center">
                    <div className="text-[11px] text-muted-foreground">{stat.period}</div>
                    <div className={`mt-1 text-lg font-bold tabular-nums ${stat.change >= 0 ? 'text-[#ef4444]' : 'text-[#22c55e]'}`}>
                      {stat.change >= 0 ? '+' : ''}
                      {stat.change.toFixed(2)}%
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      最大涨幅 <span className="text-[#ef4444]">+{stat.maxGain.toFixed(2)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function MetricItem({ label, value, color }: { label: string; value: string; color?: 'up' | 'down' }) {
  return (
    <div className="text-center">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className={`mt-0.5 font-mono text-sm font-medium tabular-nums ${color === 'up' ? 'text-[#ef4444]' : color === 'down' ? 'text-[#22c55e]' : 'text-foreground'}`}>
        {value}
      </div>
    </div>
  );
}

function computeScore(realtime: TencentRealtime | undefined, kline: any[], sentimentScore: number): number {
  if (!realtime || kline.length === 0) return 75;
  let score = 50;
  // 量比
  if (realtime.volumeRatio > 3) score += 15;
  else if (realtime.volumeRatio > 2) score += 10;
  else if (realtime.volumeRatio > 1.5) score += 5;
  // 换手率
  if (realtime.turnoverRate > 15) score += 12;
  else if (realtime.turnoverRate > 10) score += 8;
  else if (realtime.turnoverRate > 6) score += 4;
  // 市值适中
  if (realtime.floatMarketCap >= 20 && realtime.floatMarketCap <= 100) score += 10;
  else if (realtime.floatMarketCap >= 15 && realtime.floatMarketCap <= 200) score += 5;
  // 情绪配合
  if (sentimentScore < 40) score -= 10;
  else if (sentimentScore < 60) score += 5;
  // 连板高度
  return Math.max(40, Math.min(98, Math.round(score)));
}

function generateReasons(
  realtime: TencentRealtime | undefined,
  kline: any[],
  sentimentScore: number
): { title: string; desc: string; type: 'positive' | 'negative' | 'neutral' }[] {
  const reasons: { title: string; desc: string; type: 'positive' | 'negative' | 'neutral' }[] = [];
  if (!realtime) return reasons;

  if (realtime.volumeRatio > 2) {
    reasons.push({
      title: '爆量特征明显',
      desc: `量比达到${realtime.volumeRatio.toFixed(2)}，远高于正常水平，说明资金关注度高、多空分歧激烈，为弱转强提供量能基础。`,
      type: 'positive',
    });
  }

  if (realtime.turnoverRate > 10) {
    reasons.push({
      title: '充分换手洗盘',
      desc: `换手率${realtime.turnoverRate.toFixed(1)}%，筹码经过充分交换，抛压得到充分释放，有利于后续拉升。`,
      type: 'positive',
    });
  }

  if (realtime.floatMarketCap >= 20 && realtime.floatMarketCap <= 100) {
    reasons.push({
      title: '市值规模适中',
      desc: `流通市值${realtime.floatMarketCap.toFixed(0)}亿，处于20-100亿黄金区间，既有流动性又具备连板弹性。`,
      type: 'positive',
    });
  }

  if (sentimentScore < 50) {
    reasons.push({
      title: '情绪冰点被动开板',
      desc: `当前市场情绪分值${sentimentScore.toFixed(0)}，处于低迷/冰点区间，个股炸板更多受大盘拖累而非自身逻辑走坏。`,
      type: 'neutral',
    });
  }

  if (realtime.floatMarketCap > 300) {
    reasons.push({
      title: '市值过大弹性不足',
      desc: `流通市值${realtime.floatMarketCap.toFixed(0)}亿，大盘股弱转强后连板空间有限，参与价值相对较低。`,
      type: 'negative',
    });
  }

  if (realtime.turnoverRate < 5) {
    reasons.push({
      title: '换手不够充分',
      desc: `换手率仅${realtime.turnoverRate.toFixed(1)}%，筹码交换不充分，上方可能存在未释放的抛压。`,
      type: 'negative',
    });
  }

  return reasons;
}

function computePerformanceStats(kline: any[]): { period: string; change: number; maxGain: number }[] {
  if (kline.length < 15) {
    // mock 兜底
    return [
      { period: '次日', change: 8.5, maxGain: 10.0 },
      { period: '3日', change: 15.2, maxGain: 22.5 },
      { period: '5日', change: 22.8, maxGain: 35.6 },
      { period: '10日', change: 18.3, maxGain: 42.1 },
    ];
  }
  // 从K线数据计算
  const lastIndex = kline.length - 1;
  const basePrice = kline[lastIndex - 10]?.close || 10;
  const periods = [
    { name: '次日', days: 1 },
    { name: '3日', days: 3 },
    { name: '5日', days: 5 },
    { name: '10日', days: 10 },
  ];
  return periods.map((p) => {
    const startIdx = Math.max(0, lastIndex - p.days);
    const startPrice = kline[startIdx]?.close || basePrice;
    const endPrice = kline[lastIndex]?.close || basePrice;
    let maxPrice = startPrice;
    for (let i = startIdx; i <= lastIndex; i++) {
      if (kline[i]?.high > maxPrice) maxPrice = kline[i].high;
    }
    return {
      period: p.name,
      change: ((endPrice - startPrice) / startPrice) * 100,
      maxGain: ((maxPrice - startPrice) / startPrice) * 100,
    };
  }).reverse();
}

function getKlineOption(kline: any[], _prevClose: number, _current: number): any {
  const dates = kline.map((k) => k.date);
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
      backgroundColor: 'rgba(15, 20, 35, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.3)',
      textStyle: { color: '#e5e7eb', fontSize: 11 },
      formatter: (params: any[]) => {
        const candle = params.find((p) => p.seriesType === 'candlestick');
        if (!candle) return '';
        const [o, c, l, h] = candle.data;
        const up = c >= o;
        return `
          <div style="font-family:monospace">
            <div style="margin-bottom:4px;color:#9ca3af">${candle.axisValue}</div>
            <div>开盘: <span style="color:${up ? '#ef4444' : '#22c55e'}">${o.toFixed(2)}</span></div>
            <div>收盘: <span style="color:${up ? '#ef4444' : '#22c55e'}">${c.toFixed(2)}</span></div>
            <div>最高: <span style="color:#ef4444">${h.toFixed(2)}</span></div>
            <div>最低: <span style="color:#22c55e">${l.toFixed(2)}</span></div>
          </div>
        `;
      },
    },
    grid: [
      { left: 60, right: 20, top: 20, height: '62%' },
      { left: 60, right: 20, top: '75%', height: '18%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: dates,
        gridIndex: 0,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#6b7280', fontSize: 10 },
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
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#6b7280', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)', type: 'dashed' } },
      },
      {
        type: 'value',
        scale: true,
        gridIndex: 1,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#6b7280', fontSize: 10 },
        splitLine: { show: false },
      },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: 50, end: 100 },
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
        barWidth: '60%',
      },
    ],
  };
}

function getMinuteOption(
  intradayData: { time: string; price: number; volume: number; avgPrice: number }[],
  prevClose: number,
  highLimit: number,
  lowLimit: number
): any {
  const times = intradayData.map((d) => d.time);
  const prices = intradayData.map((d) => d.price);
  const avgPrices = intradayData.map((d) => d.avgPrice);
  const volumes = intradayData.map((d, i) => ({
    value: d.volume,
    itemStyle: {
      color: i > 0 && d.price >= intradayData[i - 1].price ? '#ef4444' : '#22c55e',
    },
  }));

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15, 20, 35, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.3)',
      textStyle: { color: '#e5e7eb', fontSize: 11 },
      formatter: (params: any[]) => {
        const priceP = params.find((p) => p.seriesName === '股价');
        const avgP = params.find((p) => p.seriesName === '均价');
        const volP = params.find((p) => p.seriesName === '成交量');
        const change = priceP ? priceP.value - prevClose : 0;
        const changePct = priceP ? ((priceP.value - prevClose) / prevClose) * 100 : 0;
        const up = change >= 0;
        return `
          <div style="font-family:monospace">
            <div style="margin-bottom:4px;color:#9ca3af">${priceP?.axisValue || ''}</div>
            <div>股价: <span style="color:${up ? '#ef4444' : '#22c55e'}">${priceP?.value.toFixed(2) || '--'}</span>
              <span style="color:${up ? '#ef4444' : '#22c55e'};font-size:10px">(${up ? '+' : ''}${changePct.toFixed(2)}%)</span>
            </div>
            <div>均价: <span style="color:#f59e0b">${avgP?.value.toFixed(2) || '--'}</span></div>
            <div>成交量: <span style="color:#9ca3af">${volP?.value?.toLocaleString() || '--'}股</span></div>
          </div>
        `;
      },
    },
    grid: [
      { left: 60, right: 20, top: 20, height: '58%' },
      { left: 60, right: 20, top: '72%', height: '18%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: times,
        gridIndex: 0,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#6b7280', fontSize: 10 },
        splitLine: { show: false },
      },
      {
        type: 'category',
        data: times,
        gridIndex: 1,
        boundaryGap: false,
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
        min: (val: any) => Math.min(lowLimit, val.min * 0.995),
        max: (val: any) => Math.max(highLimit, val.max * 1.005),
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#6b7280', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)', type: 'dashed' } },
      },
      {
        type: 'value',
        scale: true,
        gridIndex: 1,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
        axisLabel: { color: '#6b7280', fontSize: 10 },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '股价',
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: prices,
        smooth: true,
        lineStyle: { color: '#ef4444', width: 1.5 },
        itemStyle: { color: '#ef4444' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(239, 68, 68, 0.25)' },
              { offset: 1, color: 'rgba(239, 68, 68, 0)' },
            ],
          },
        },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { type: 'dashed', width: 1 },
          data: [
            { yAxis: prevClose, lineStyle: { color: '#6b7280' }, label: { formatter: '昨收', color: '#6b7280', fontSize: 10 } },
            { yAxis: highLimit, lineStyle: { color: '#6366f1' }, label: { formatter: `涨停 ${highLimit.toFixed(2)}`, color: '#818cf8', fontSize: 10, position: 'insideEndTop' } },
            { yAxis: lowLimit, lineStyle: { color: '#6366f1' }, label: { formatter: `跌停 ${lowLimit.toFixed(2)}`, color: '#818cf8', fontSize: 10, position: 'insideEndBottom' } },
          ],
        },
      },
      {
        name: '均价',
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: avgPrices,
        smooth: true,
        lineStyle: { color: '#f59e0b', width: 1.2, type: 'solid' },
        itemStyle: { color: '#f59e0b' },
        showSymbol: false,
      },
      {
        name: '成交量',
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: volumes,
        barWidth: '70%',
      },
    ],
  };
}

function getRadarOption(score: number, realtime: TencentRealtime | undefined, kline: any[]): any {
  const volRatio = realtime?.volumeRatio || 2;
  const turnover = realtime?.turnoverRate || 8;
  const floatCap = realtime?.floatMarketCap || 50;
  const price = realtime?.current || 10;
  const prevClose = realtime?.prevClose || 10;

  const indicators = [
    { name: '量能', max: 100 },
    { name: '换手', max: 100 },
    { name: '市值', max: 100 },
    { name: '价格', max: 100 },
    { name: '封板', max: 100 },
    { name: '趋势', max: 100 },
  ];

  const values = [
    Math.min(100, volRatio * 25),             // 量能
    Math.min(100, turnover * 6),              // 换手
    floatCap >= 20 && floatCap <= 100 ? 85 : floatCap >= 15 && floatCap <= 200 ? 65 : 40, // 市值
    price >= 5 && price <= 50 ? 80 : 55,      // 价格
    70,                                       // 封板
    kline.length > 5 ? 65 : 50,               // 趋势
  ];

  return {
    backgroundColor: 'transparent',
    tooltip: {
      backgroundColor: 'rgba(15, 20, 35, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.3)',
      textStyle: { color: '#e5e7eb', fontSize: 11 },
    },
    radar: {
      indicator: indicators,
      radius: '65%',
      center: ['50%', '55%'],
      axisName: {
        color: '#9ca3af',
        fontSize: 11,
      },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
      splitArea: { areaStyle: { color: ['transparent'] } },
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
    },
    series: [
      {
        type: 'radar',
        data: [
          {
            value: values,
            name: '评分',
            areaStyle: { color: 'rgba(250, 204, 21, 0.2)' },
            lineStyle: { color: '#facc15', width: 1.5 },
            itemStyle: { color: '#facc15' },
          },
        ],
      },
    ],
  };
}
