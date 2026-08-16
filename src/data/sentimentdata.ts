// EXPORTS: ISentimentDay, IIndexSnapshot, IIntradayFeatures, IFundFlow, MOCK_SENTIMENT_DATA, calcSentimentScore, getSentimentStage, getSentimentFactorBreakdown

export type SentimentStage = 'ice_point' | 'startup' | 'climax' | 'ebb';

/** 四大指数 + 全A等权快照 */
export interface IIndexSnapshot {
  shChange: number;      // 沪指涨跌幅 %
  szChange: number;      // 深成指涨跌幅 %
  cybChange: number;     // 创业板指涨跌幅 %
  kcChange: number;      // 科创50涨跌幅 %
  aaChange: number;      // 全A等权(883957)涨跌幅 %
  avgChange: number;     // 四大指数平均涨跌幅 %
  shTurnover: number;    // 沪市成交额（亿）
  szTurnover: number;    // 深市成交额（亿）
  cybTurnover: number;   // 创业板成交额（亿）
  kcTurnover: number;    // 科创板成交额（亿）
}

/** 指数日内分时特征 */
export interface IIntradayFeatures {
  openChange: number;     // 开盘涨跌幅 %
  openSlope: number;      // 开盘斜率（9:30-9:45 涨跌幅）%
  intradayStrength: number; // 日内强弱：分时在均价线上方占比 0~100%
  afternoonChange: number; // 午后变化（13:00-14:00）%
  lateChange: number;     // 尾盘动向（14:30-15:00）%
  amplitude: number;      // 振幅 %
  maxDrawdown: number;    // 日内最大回撤 %
  closePosition: number;  // 收盘位置 0~1（1=光头光脚阳）
}

/** 资金面指标 */
export interface IFundFlow {
  northboundFlow: number;   // 北向资金净流入（亿）
  mainFundFlow: number;     // 主力资金净流入（亿）
  totalNetFlow: number;     // 合计净流入（亿）
  financingChange: number;  // 融资余额变化（亿）
}

export interface ISentimentDay {
  date: string
  limitUpCount: number       // 涨停家数
  limitDownCount: number     // 跌停家数
  upCount: number            // 上涨家数
  downCount: number          // 下跌家数
  friedBoardRate: number     // 炸板率 %
  maxConsecutiveBoard: number // 连板高度（空间板）
  promotionRate: number      // 涨停晋级率 %
  prevLimitUpChange: number  // 昨日涨停指数涨跌幅 %
  totalTurnover: number      // 全市场成交额（亿）
  bigLossCount: number       // 大面数量（跌幅>8%的强势股）
  indices: IIndexSnapshot    // 指数快照
  intraday: IIntradayFeatures // 分时特征
  fundFlow: IFundFlow        // 资金面
  sentimentScore: number     // 情绪分值 0-100
  stage: SentimentStage      // 情绪阶段
}

/**
 * 情绪因子分解（用于页面展示计算明细）
 */
export interface ISentimentFactorBreakdown {
  limitUp: { score: number; weight: number; label: string };
  friedBoard: { score: number; weight: number; label: string };
  consecutive: { score: number; weight: number; label: string };
  promotion: { score: number; weight: number; label: string };
  prevZt: { score: number; weight: number; label: string };
  indexAvg: { score: number; weight: number; label: string };
  aaEqual: { score: number; weight: number; label: string };
  total: number;
}

/**
 * 情绪温度新权重（7因子）：
 *   涨停家数 15%  炸板率 20%  连板高度 15%  晋级率 15%
 *   昨涨停指数 10%  四大指数平均 15%  全A等权 10%
 */
const WEIGHTS = {
  zt: 0.15,     // 涨停家数
  zb: 0.20,     // 炸板率（反向）
  lb: 0.15,     // 连板高度
  jj: 0.15,     // 晋级率
  zzt: 0.10,    // 昨涨停指数
  idxAvg: 0.15, // 四大指数平均涨跌幅
  aa: 0.10,     // 全A等权指数
};

/**
 * 计算情绪温度总分及因子明细
 */
export function calcSentimentScore(d: {
  limitUpCount: number;
  friedBoardRate: number;
  maxConsecutiveBoard: number;
  promotionRate: number;
  prevLimitUpChange: number;
  indexAvgChange: number;
  aaChange: number;
}): number {
  return Math.round(Math.max(2, Math.min(98, calcFactorBreakdown(d).total)));
}

/**
 * 返回各因子详细得分，用于页面展示"情绪温度计算明细"
 */
export function getSentimentFactorBreakdown(d: {
  limitUpCount: number;
  friedBoardRate: number;
  maxConsecutiveBoard: number;
  promotionRate: number;
  prevLimitUpChange: number;
  indexAvgChange: number;
  aaChange: number;
}): ISentimentFactorBreakdown {
  // 涨停家数：0~150 → 0~100
  const ztScore = Math.min(100, (d.limitUpCount / 150) * 100);
  // 炸板率（反向）：60%→0  10%→100
  const zbScore = Math.max(0, Math.min(100, ((60 - d.friedBoardRate) / 50) * 100));
  // 连板高度：1板→10  9板→100
  const lbScore = Math.max(0, Math.min(100, ((d.maxConsecutiveBoard - 1) / 8) * 100));
  // 晋级率：0→0  80%→100
  const jjScore = Math.max(0, Math.min(100, (d.promotionRate / 80) * 100));
  // 昨涨停指数：-5%→0  +6%→100
  const zztScore = Math.max(0, Math.min(100, ((d.prevLimitUpChange + 5) / 11) * 100));
  // 四大指数平均：-5%→0  +5%→100
  const idxAvgScore = Math.max(0, Math.min(100, ((d.indexAvgChange + 5) / 10) * 100));
  // 全A等权指数：-6%→0  +6%→100
  const aaScore = Math.max(0, Math.min(100, ((d.aaChange + 6) / 12) * 100));

  const total = ztScore * WEIGHTS.zt + zbScore * WEIGHTS.zb + lbScore * WEIGHTS.lb
    + jjScore * WEIGHTS.jj + zztScore * WEIGHTS.zzt + idxAvgScore * WEIGHTS.idxAvg + aaScore * WEIGHTS.aa;

  return {
    limitUp: { score: Math.round(ztScore * 10) / 10, weight: WEIGHTS.zt, label: '涨停家数' },
    friedBoard: { score: Math.round(zbScore * 10) / 10, weight: WEIGHTS.zb, label: '炸板率(反向)' },
    consecutive: { score: Math.round(lbScore * 10) / 10, weight: WEIGHTS.lb, label: '连板高度' },
    promotion: { score: Math.round(jjScore * 10) / 10, weight: WEIGHTS.jj, label: '晋级率' },
    prevZt: { score: Math.round(zztScore * 10) / 10, weight: WEIGHTS.zzt, label: '昨涨停指数' },
    indexAvg: { score: Math.round(idxAvgScore * 10) / 10, weight: WEIGHTS.idxAvg, label: '四大指数平均' },
    aaEqual: { score: Math.round(aaScore * 10) / 10, weight: WEIGHTS.aa, label: '全A等权指数' },
    total: Math.round(total * 10) / 10,
  };
}

// 兼容旧调用（5因子）
export function calcFactorBreakdown(d: {
  limitUpCount: number;
  friedBoardRate: number;
  maxConsecutiveBoard: number;
  promotionRate: number;
  prevLimitUpChange: number;
  indexAvgChange?: number;
  aaChange?: number;
}): ISentimentFactorBreakdown {
  return getSentimentFactorBreakdown({
    limitUpCount: d.limitUpCount,
    friedBoardRate: d.friedBoardRate,
    maxConsecutiveBoard: d.maxConsecutiveBoard,
    promotionRate: d.promotionRate,
    prevLimitUpChange: d.prevLimitUpChange,
    indexAvgChange: d.indexAvgChange ?? 0,
    aaChange: d.aaChange ?? 0,
  });
}

/**
 * 根据多维度数据判断情绪四阶段：冰点 / 启动 / 高潮 / 退潮
 * 核心改动：加入指数平均涨跌幅因子，指数大涨日更容易判定为高潮
 */
export function getSentimentStage(d: {
  limitUpCount: number;
  limitDownCount: number;
  friedBoardRate: number;
  maxConsecutiveBoard: number;
  prevLimitUpChange: number;
  bigLossCount: number;
  indexAvgChange: number;
  aaChange: number;
}): SentimentStage {
  const bigUpDay = d.indexAvgChange >= 1.5 && d.aaChange >= 1.5; // 指数普涨日
  const bigDownDay = d.indexAvgChange <= -1.5 && d.aaChange <= -1.5; // 指数普跌日

  // 高潮期：涨停>100 且 炸板率<25% 且 (连板≥7 或 指数大涨)
  if (
    d.limitUpCount >= 100
    && d.friedBoardRate < 25
    && (d.maxConsecutiveBoard >= 7 || bigUpDay)
    && d.prevLimitUpChange > 2
  ) {
    return 'climax';
  }

  // 冰点期：涨停<45 且 跌停>25 且 炸板率>40% 且 (连板≤3 或 指数普跌)
  if (
    d.limitUpCount < 45
    && d.limitDownCount > 25
    && d.friedBoardRate > 40
    && (d.maxConsecutiveBoard <= 3 || bigDownDay)
  ) {
    return 'ice_point';
  }

  // 退潮期：炸板率≥35% 且 大面≥15 且 昨涨停<1% 且 指数弱势
  if (d.friedBoardRate >= 35 && d.bigLossCount >= 15 && d.prevLimitUpChange < 1 && d.indexAvgChange < 0.5) {
    return 'ebb';
  }

  // 其余为启动/修复期
  return 'startup';
}

// ============== Mock 数据构造 ==============
// 最新交易日：2026-08-08（周五），8-09/8-10 周末非交易日
function buildMockData(): ISentimentDay[] {
  const raw = [
    // —— 08-08 最新：指数普涨日（模拟8月7日那种大涨） ——
    {
      date: '2026-08-08',
      limitUpCount: 128, limitDownCount: 8, upCount: 3420, downCount: 1480,
      friedBoardRate: 15, maxConsecutiveBoard: 7, promotionRate: 58, prevLimitUpChange: 3.8,
      totalTurnover: 0, // 后面用明细加总
      bigLossCount: 3,
      indices: {
        shChange: 1.02, szChange: 1.42, cybChange: 1.35, kcChange: 3.35,
        aaChange: 2.15, avgChange: 0,
        shTurnover: 5620, szTurnover: 4850, cybTurnover: 1680, kcTurnover: 720,
      },
      intraday: {
        openChange: 0.45, openSlope: 0.55, intradayStrength: 78,
        afternoonChange: 0.35, lateChange: 0.12,
        amplitude: 1.85, maxDrawdown: 0.6, closePosition: 0.92,
      },
      fundFlow: {
        northboundFlow: 98.5, mainFundFlow: 215.8, totalNetFlow: 0, financingChange: 62.3,
      },
    },
    {
      date: '2026-08-07',
      limitUpCount: 72, limitDownCount: 30, upCount: 2100, downCount: 2730,
      friedBoardRate: 40, maxConsecutiveBoard: 3, promotionRate: 22, prevLimitUpChange: -1.5,
      totalTurnover: 0,
      bigLossCount: 20,
      indices: {
        shChange: -0.85, szChange: -1.12, cybChange: -1.45, kcChange: -2.18,
        aaChange: -1.62, avgChange: 0,
        shTurnover: 4580, szTurnover: 3920, cybTurnover: 1320, kcTurnover: 520,
      },
      intraday: {
        openChange: -0.35, openSlope: -0.42, intradayStrength: 32,
        afternoonChange: -0.55, lateChange: -0.18,
        amplitude: 2.2, maxDrawdown: 1.85, closePosition: 0.15,
      },
      fundFlow: {
        northboundFlow: -65.2, mainFundFlow: -320.5, totalNetFlow: 0, financingChange: -28.6,
      },
    },
    {
      date: '2026-08-06',
      limitUpCount: 58, limitDownCount: 42, upCount: 1750, downCount: 3080,
      friedBoardRate: 48, maxConsecutiveBoard: 2, promotionRate: 15, prevLimitUpChange: -3.2,
      totalTurnover: 0,
      bigLossCount: 35,
      indices: {
        shChange: -1.58, szChange: -2.15, cybChange: -2.42, kcChange: -3.25,
        aaChange: -2.85, avgChange: 0,
        shTurnover: 4250, szTurnover: 3680, cybTurnover: 1250, kcTurnover: 480,
      },
      intraday: {
        openChange: -0.78, openSlope: -0.95, intradayStrength: 22,
        afternoonChange: -0.82, lateChange: -0.35,
        amplitude: 2.95, maxDrawdown: 2.65, closePosition: 0.08,
      },
      fundFlow: {
        northboundFlow: -125.8, mainFundFlow: -485.2, totalNetFlow: 0, financingChange: -55.2,
      },
    },
    {
      date: '2026-08-05',
      limitUpCount: 85, limitDownCount: 18, upCount: 2300, downCount: 2530,
      friedBoardRate: 25, maxConsecutiveBoard: 4, promotionRate: 36, prevLimitUpChange: 0.5,
      totalTurnover: 0,
      bigLossCount: 9,
      indices: {
        shChange: 0.25, szChange: 0.42, cybChange: 0.65, kcChange: 0.82,
        aaChange: 0.18, avgChange: 0,
        shTurnover: 4980, szTurnover: 4320, cybTurnover: 1480, kcTurnover: 620,
      },
      intraday: {
        openChange: 0.12, openSlope: 0.18, intradayStrength: 55,
        afternoonChange: 0.08, lateChange: 0.05,
        amplitude: 1.25, maxDrawdown: 0.78, closePosition: 0.58,
      },
      fundFlow: {
        northboundFlow: 28.5, mainFundFlow: 65.8, totalNetFlow: 0, financingChange: 12.5,
      },
    },
    {
      date: '2026-08-04',
      limitUpCount: 68, limitDownCount: 35, upCount: 1950, downCount: 2880,
      friedBoardRate: 42, maxConsecutiveBoard: 3, promotionRate: 20, prevLimitUpChange: -2.5,
      totalTurnover: 0,
      bigLossCount: 25,
      indices: {
        shChange: -1.05, szChange: -1.55, cybChange: -1.82, kcChange: -2.55,
        aaChange: -2.15, avgChange: 0,
        shTurnover: 4420, szTurnover: 3780, cybTurnover: 1280, kcTurnover: 500,
      },
      intraday: {
        openChange: -0.48, openSlope: -0.62, intradayStrength: 30,
        afternoonChange: -0.45, lateChange: -0.22,
        amplitude: 2.1, maxDrawdown: 1.92, closePosition: 0.22,
      },
      fundFlow: {
        northboundFlow: -78.3, mainFundFlow: -385.6, totalNetFlow: 0, financingChange: -35.8,
      },
    },
    {
      date: '2026-08-01',
      limitUpCount: 45, limitDownCount: 55, upCount: 1420, downCount: 3410,
      friedBoardRate: 52, maxConsecutiveBoard: 2, promotionRate: 8, prevLimitUpChange: -4.8,
      totalTurnover: 0,
      bigLossCount: 48,
      indices: {
        shChange: -2.25, szChange: -2.95, cybChange: -3.25, kcChange: -4.15,
        aaChange: -3.85, avgChange: 0,
        shTurnover: 3850, szTurnover: 3350, cybTurnover: 1120, kcTurnover: 420,
      },
      intraday: {
        openChange: -1.05, openSlope: -1.25, intradayStrength: 15,
        afternoonChange: -1.15, lateChange: -0.45,
        amplitude: 3.5, maxDrawdown: 3.15, closePosition: 0.05,
      },
      fundFlow: {
        northboundFlow: -185.2, mainFundFlow: -658.3, totalNetFlow: 0, financingChange: -85.6,
      },
    },
    {
      date: '2026-07-31',
      limitUpCount: 75, limitDownCount: 28, upCount: 2180, downCount: 2650,
      friedBoardRate: 32, maxConsecutiveBoard: 4, promotionRate: 28, prevLimitUpChange: -0.8,
      totalTurnover: 0,
      bigLossCount: 14,
      indices: {
        shChange: -0.35, szChange: -0.55, cybChange: -0.78, kcChange: -1.12,
        aaChange: -0.65, avgChange: 0,
        shTurnover: 4850, szTurnover: 4180, cybTurnover: 1420, kcTurnover: 580,
      },
      intraday: {
        openChange: 0.08, openSlope: -0.12, intradayStrength: 45,
        afternoonChange: -0.25, lateChange: -0.08,
        amplitude: 1.45, maxDrawdown: 1.05, closePosition: 0.35,
      },
      fundFlow: {
        northboundFlow: -15.2, mainFundFlow: -85.6, totalNetFlow: 0, financingChange: -5.2,
      },
    },
    {
      date: '2026-07-30',
      limitUpCount: 98, limitDownCount: 14, upCount: 2680, downCount: 2150,
      friedBoardRate: 22, maxConsecutiveBoard: 5, promotionRate: 45, prevLimitUpChange: 2.0,
      totalTurnover: 0,
      bigLossCount: 6,
      indices: {
        shChange: 0.78, szChange: 1.05, cybChange: 1.25, kcChange: 1.85,
        aaChange: 0.95, avgChange: 0,
        shTurnover: 5420, szTurnover: 4680, cybTurnover: 1580, kcTurnover: 680,
      },
      intraday: {
        openChange: 0.32, openSlope: 0.42, intradayStrength: 68,
        afternoonChange: 0.22, lateChange: 0.08,
        amplitude: 1.65, maxDrawdown: 0.55, closePosition: 0.82,
      },
      fundFlow: {
        northboundFlow: 55.8, mainFundFlow: 158.2, totalNetFlow: 0, financingChange: 28.5,
      },
    },
    {
      date: '2026-07-29',
      limitUpCount: 115, limitDownCount: 9, upCount: 2980, downCount: 1850,
      friedBoardRate: 16, maxConsecutiveBoard: 7, promotionRate: 58, prevLimitUpChange: 3.8,
      totalTurnover: 0,
      bigLossCount: 3,
      indices: {
        shChange: 1.55, szChange: 1.85, cybChange: 2.15, kcChange: 2.95,
        aaChange: 2.45, avgChange: 0,
        shTurnover: 6250, szTurnover: 5420, cybTurnover: 1820, kcTurnover: 780,
      },
      intraday: {
        openChange: 0.65, openSlope: 0.85, intradayStrength: 82,
        afternoonChange: 0.45, lateChange: 0.15,
        amplitude: 2.05, maxDrawdown: 0.45, closePosition: 0.95,
      },
      fundFlow: {
        northboundFlow: 125.5, mainFundFlow: 285.6, totalNetFlow: 0, financingChange: 45.8,
      },
    },
    {
      date: '2026-07-28',
      limitUpCount: 128, limitDownCount: 7, upCount: 3200, downCount: 1630,
      friedBoardRate: 13, maxConsecutiveBoard: 8, promotionRate: 70, prevLimitUpChange: 4.9,
      totalTurnover: 0,
      bigLossCount: 1,
      indices: {
        shChange: 2.15, szChange: 2.55, cybChange: 2.95, kcChange: 3.85,
        aaChange: 3.25, avgChange: 0,
        shTurnover: 6850, szTurnover: 5980, cybTurnover: 2050, kcTurnover: 880,
      },
      intraday: {
        openChange: 0.85, openSlope: 1.05, intradayStrength: 88,
        afternoonChange: 0.55, lateChange: 0.22,
        amplitude: 2.45, maxDrawdown: 0.35, closePosition: 0.98,
      },
      fundFlow: {
        northboundFlow: 168.2, mainFundFlow: 385.5, totalNetFlow: 0, financingChange: 62.5,
      },
    },
    {
      date: '2026-07-25',
      limitUpCount: 105, limitDownCount: 16, upCount: 2800, downCount: 2030,
      friedBoardRate: 23, maxConsecutiveBoard: 6, promotionRate: 48, prevLimitUpChange: 2.5,
      totalTurnover: 0,
      bigLossCount: 7,
      indices: {
        shChange: 0.95, szChange: 1.25, cybChange: 1.55, kcChange: 2.15,
        aaChange: 1.15, avgChange: 0,
        shTurnover: 5580, szTurnover: 4850, cybTurnover: 1650, kcTurnover: 720,
      },
      intraday: {
        openChange: 0.28, openSlope: 0.38, intradayStrength: 62,
        afternoonChange: 0.32, lateChange: 0.12,
        amplitude: 1.55, maxDrawdown: 0.65, closePosition: 0.78,
      },
      fundFlow: {
        northboundFlow: 45.2, mainFundFlow: 125.8, totalNetFlow: 0, financingChange: 18.5,
      },
    },
    {
      date: '2026-07-24',
      limitUpCount: 90, limitDownCount: 20, upCount: 2480, downCount: 2350,
      friedBoardRate: 27, maxConsecutiveBoard: 5, promotionRate: 40, prevLimitUpChange: 1.2,
      totalTurnover: 0,
      bigLossCount: 10,
      indices: {
        shChange: 0.42, szChange: 0.65, cybChange: 0.85, kcChange: 1.25,
        aaChange: 0.38, avgChange: 0,
        shTurnover: 5120, szTurnover: 4420, cybTurnover: 1520, kcTurnover: 650,
      },
      intraday: {
        openChange: 0.15, openSlope: 0.22, intradayStrength: 52,
        afternoonChange: 0.15, lateChange: 0.05,
        amplitude: 1.18, maxDrawdown: 0.72, closePosition: 0.52,
      },
      fundFlow: {
        northboundFlow: 18.5, mainFundFlow: 78.2, totalNetFlow: 0, financingChange: 8.5,
      },
    },
    {
      date: '2026-07-23',
      limitUpCount: 80, limitDownCount: 24, upCount: 2250, downCount: 2580,
      friedBoardRate: 33, maxConsecutiveBoard: 4, promotionRate: 30, prevLimitUpChange: -0.3,
      totalTurnover: 0,
      bigLossCount: 16,
      indices: {
        shChange: -0.25, szChange: -0.42, cybChange: -0.65, kcChange: -0.95,
        aaChange: -0.48, avgChange: 0,
        shTurnover: 4780, szTurnover: 4120, cybTurnover: 1420, kcTurnover: 600,
      },
      intraday: {
        openChange: 0.05, openSlope: -0.08, intradayStrength: 42,
        afternoonChange: -0.18, lateChange: -0.06,
        amplitude: 1.05, maxDrawdown: 0.92, closePosition: 0.38,
      },
      fundFlow: {
        northboundFlow: -22.8, mainFundFlow: -105.5, totalNetFlow: 0, financingChange: -8.2,
      },
    },
    {
      date: '2026-07-22',
      limitUpCount: 100, limitDownCount: 13, upCount: 2750, downCount: 2080,
      friedBoardRate: 21, maxConsecutiveBoard: 5, promotionRate: 46, prevLimitUpChange: 2.2,
      totalTurnover: 0,
      bigLossCount: 5,
      indices: {
        shChange: 0.85, szChange: 1.15, cybChange: 1.45, kcChange: 2.05,
        aaChange: 1.05, avgChange: 0,
        shTurnover: 5450, szTurnover: 4720, cybTurnover: 1620, kcTurnover: 700,
      },
      intraday: {
        openChange: 0.22, openSlope: 0.32, intradayStrength: 60,
        afternoonChange: 0.28, lateChange: 0.08,
        amplitude: 1.42, maxDrawdown: 0.58, closePosition: 0.72,
      },
      fundFlow: {
        northboundFlow: 38.5, mainFundFlow: 135.6, totalNetFlow: 0, financingChange: 22.5,
      },
    },
    {
      date: '2026-07-21',
      limitUpCount: 120, limitDownCount: 8, upCount: 3100, downCount: 1730,
      friedBoardRate: 15, maxConsecutiveBoard: 7, promotionRate: 65, prevLimitUpChange: 4.2,
      totalTurnover: 0,
      bigLossCount: 2,
      indices: {
        shChange: 1.85, szChange: 2.25, cybChange: 2.65, kcChange: 3.45,
        aaChange: 2.85, avgChange: 0,
        shTurnover: 6450, szTurnover: 5650, cybTurnover: 1920, kcTurnover: 820,
      },
      intraday: {
        openChange: 0.75, openSlope: 0.95, intradayStrength: 85,
        afternoonChange: 0.52, lateChange: 0.18,
        amplitude: 2.25, maxDrawdown: 0.4, closePosition: 0.94,
      },
      fundFlow: {
        northboundFlow: 145.2, mainFundFlow: 325.8, totalNetFlow: 0, financingChange: 52.3,
      },
    },
    {
      date: '2026-07-18',
      limitUpCount: 135, limitDownCount: 5, upCount: 3350, downCount: 1480,
      friedBoardRate: 10, maxConsecutiveBoard: 9, promotionRate: 75, prevLimitUpChange: 5.5,
      totalTurnover: 0,
      bigLossCount: 1,
      indices: {
        shChange: 2.65, szChange: 3.15, cybChange: 3.65, kcChange: 4.55,
        aaChange: 3.95, avgChange: 0,
        shTurnover: 7250, szTurnover: 6380, cybTurnover: 2250, kcTurnover: 980,
      },
      intraday: {
        openChange: 1.05, openSlope: 1.35, intradayStrength: 92,
        afternoonChange: 0.65, lateChange: 0.25,
        amplitude: 2.85, maxDrawdown: 0.3, closePosition: 0.99,
      },
      fundFlow: {
        northboundFlow: 198.5, mainFundFlow: 458.2, totalNetFlow: 0, financingChange: 78.5,
      },
    },
    {
      date: '2026-07-17',
      limitUpCount: 112, limitDownCount: 11, upCount: 2920, downCount: 1910,
      friedBoardRate: 19, maxConsecutiveBoard: 6, promotionRate: 52, prevLimitUpChange: 3.0,
      totalTurnover: 0,
      bigLossCount: 4,
      indices: {
        shChange: 1.25, szChange: 1.55, cybChange: 1.85, kcChange: 2.55,
        aaChange: 1.65, avgChange: 0,
        shTurnover: 5850, szTurnover: 5120, cybTurnover: 1750, kcTurnover: 750,
      },
      intraday: {
        openChange: 0.48, openSlope: 0.62, intradayStrength: 72,
        afternoonChange: 0.38, lateChange: 0.12,
        amplitude: 1.75, maxDrawdown: 0.52, closePosition: 0.85,
      },
      fundFlow: {
        northboundFlow: 75.5, mainFundFlow: 185.2, totalNetFlow: 0, financingChange: 32.5,
      },
    },
    {
      date: '2026-07-16',
      limitUpCount: 95, limitDownCount: 17, upCount: 2600, downCount: 2230,
      friedBoardRate: 25, maxConsecutiveBoard: 5, promotionRate: 42, prevLimitUpChange: 1.8,
      totalTurnover: 0,
      bigLossCount: 8,
      indices: {
        shChange: 0.55, szChange: 0.75, cybChange: 1.05, kcChange: 1.55,
        aaChange: 0.62, avgChange: 0,
        shTurnover: 5250, szTurnover: 4550, cybTurnover: 1550, kcTurnover: 660,
      },
      intraday: {
        openChange: 0.18, openSlope: 0.25, intradayStrength: 55,
        afternoonChange: 0.22, lateChange: 0.06,
        amplitude: 1.28, maxDrawdown: 0.68, closePosition: 0.58,
      },
      fundFlow: {
        northboundFlow: 25.2, mainFundFlow: 95.6, totalNetFlow: 0, financingChange: 12.8,
      },
    },
    {
      date: '2026-07-15',
      limitUpCount: 78, limitDownCount: 26, upCount: 2220, downCount: 2610,
      friedBoardRate: 36, maxConsecutiveBoard: 4, promotionRate: 28, prevLimitUpChange: -0.8,
      totalTurnover: 0,
      bigLossCount: 18,
      indices: {
        shChange: -0.55, szChange: -0.82, cybChange: -1.15, kcChange: -1.65,
        aaChange: -0.95, avgChange: 0,
        shTurnover: 4680, szTurnover: 4050, cybTurnover: 1380, kcTurnover: 560,
      },
      intraday: {
        openChange: -0.15, openSlope: -0.22, intradayStrength: 38,
        afternoonChange: -0.32, lateChange: -0.12,
        amplitude: 1.55, maxDrawdown: 1.35, closePosition: 0.28,
      },
      fundFlow: {
        northboundFlow: -35.6, mainFundFlow: -155.8, totalNetFlow: 0, financingChange: -12.5,
      },
    },
    {
      date: '2026-07-14',
      limitUpCount: 62, limitDownCount: 35, upCount: 1850, downCount: 2980,
      friedBoardRate: 44, maxConsecutiveBoard: 3, promotionRate: 18, prevLimitUpChange: -2.0,
      totalTurnover: 0,
      bigLossCount: 30,
      indices: {
        shChange: -1.25, szChange: -1.75, cybChange: -2.05, kcChange: -2.85,
        aaChange: -2.25, avgChange: 0,
        shTurnover: 4350, szTurnover: 3780, cybTurnover: 1280, kcTurnover: 500,
      },
      intraday: {
        openChange: -0.55, openSlope: -0.72, intradayStrength: 25,
        afternoonChange: -0.55, lateChange: -0.25,
        amplitude: 2.45, maxDrawdown: 2.15, closePosition: 0.18,
      },
      fundFlow: {
        northboundFlow: -95.8, mainFundFlow: -385.2, totalNetFlow: 0, financingChange: -32.5,
      },
    },
  ];

  // 填充计算字段
  const filled = raw.map((d) => {
    const totalTurnover = d.indices.shTurnover + d.indices.szTurnover + d.indices.cybTurnover + d.indices.kcTurnover;
    const avgChange = (d.indices.shChange + d.indices.szChange + d.indices.cybChange + d.indices.kcChange) / 4;
    const indices = { ...d.indices, avgChange: Math.round(avgChange * 100) / 100 };
    const totalNetFlow = Math.round((d.fundFlow.northboundFlow + d.fundFlow.mainFundFlow) * 10) / 10;
    const fundFlow = { ...d.fundFlow, totalNetFlow };
    const indexAvgChange = indices.avgChange;
    const aaChange = d.indices.aaChange;
    const sentimentScore = calcSentimentScore({
      limitUpCount: d.limitUpCount,
      friedBoardRate: d.friedBoardRate,
      maxConsecutiveBoard: d.maxConsecutiveBoard,
      promotionRate: d.promotionRate,
      prevLimitUpChange: d.prevLimitUpChange,
      indexAvgChange,
      aaChange,
    });
    const stage = getSentimentStage({
      limitUpCount: d.limitUpCount,
      limitDownCount: d.limitDownCount,
      friedBoardRate: d.friedBoardRate,
      maxConsecutiveBoard: d.maxConsecutiveBoard,
      prevLimitUpChange: d.prevLimitUpChange,
      bigLossCount: d.bigLossCount,
      indexAvgChange,
      aaChange,
    });
    return {
      ...d,
      totalTurnover,
      indices,
      fundFlow,
      sentimentScore,
      stage,
    };
  });

  return filled;
}

export const MOCK_SENTIMENT_DATA: ISentimentDay[] = buildMockData();
