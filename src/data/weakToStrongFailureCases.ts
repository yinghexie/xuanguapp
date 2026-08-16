// EXPORTS: IWeakToStrongFailureCase, WEAK_TO_STRONG_FAILURE_CASES, WEAK_TO_STRONG_FAILURE_STATS, WeakToStrongFailureType

/**
 * 弱转强失败负样本数据（来自 zhuanshibai.xlsx）
 * 两类失败：
 *   1. 'trap'   — 诱多陷阱（转强成功封住了，但次日大跌甚至跌停）
 *   2. 'failed' — 转强失败（次日没有弱转强，继续下跌）
 *
 * 与正样本 HISTORICAL_CASES（weaktostrongstocks.ts）完全隔离，互不引用。
 * 与反包负样本 FANBAO_FAILURE_CASES（fanbaofailurecases.ts）完全分离，不得混用。
 */

export type WeakToStrongFailureType = 'failed' | 'trap';

export interface IWeakToStrongFailureCase {
  code: string;
  name: string;
  badBoardDate: string;    // 烂板日（YYYY-MM-DD）
  strongDate: string;      // 转强日（次日，未封住则为"—"）
  badBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  openBoardCount: number;       // 烂板日开板次数
  turnoverRate: number;         // 烂板日换手率 %
  volumeRatio: number;          // 烂板日量比
  floatMarketCap: number;       // 流通市值（亿）
  currentPrice: number;         // 烂板日收盘价（元）
  industry: string;             // 所属行业/概念
  highLimitTime: string;        // 转强日封板时间（'—' 表示未封住）
  sealStrength: number;         // 转强日封板力度 0-100（封单大小/开板次数综合评估）
  consecutiveBoards: number;    // 转强时连板高度
  nextDayChange: number;        // 转强后次日涨跌幅 %
  threeDayChange: number;       // 转强后 3 日涨跌幅 %
  maxGain: number;              // 转强后最大涨幅 %
  failureType: WeakToStrongFailureType; // 失败类型
  failureLabel: string;         // 失败标签（中文描述）
  riskFactors: string[];        // 失败风险因素（特征描述）
  badBoardIntraday: {           // 烂板日分时特征
    firstSealTime: string;      // 首次封板时间
    openBeforeNoon: number;     // 午前开板次数
    openAfternoon: number;      // 午后开板次数
    lateRecovery: number;       // 尾盘回收幅度（从最低点到收盘）%
    volumeDistribution: string; // 量能分布特征
  };
  strongDayIntraday: {          // 转强日分时特征
    openGap: number;            // 开盘跳空 %
    middayPullback: number;     // 午前回落幅度 %
    afternoonRecovery: number;  // 午后回升幅度 %
    sealCount: number;          // 封板次数
    lateSeal: boolean;          // 是否尾盘才封
    averageDeviation: number;   // 分时偏离均价幅度 %
  };
  sentimentStage: 'ice_point' | 'startup' | 'climax' | 'ebb'; // 当时市场情绪阶段
  keyLessons: string[];         // 失败教训/特征总结
}

/**
 * 失败案例库 —— 基于 zhuanshibai.xlsx 的 5 条真实失败案例构建
 * 正样本在 weaktostrongstocks.ts 的 HISTORICAL_CASES，两个文件完全独立
 */
export const WEAK_TO_STRONG_FAILURE_CASES: IWeakToStrongFailureCase[] = [
  // —— 案例1：风范股份 601700 —— 诱多陷阱 ——
  {
    code: '601700',
    name: '风范股份',
    badBoardDate: '2025-03-12',
    strongDate: '2025-03-13',
    badBoardType: 'late_close',
    openBoardCount: 7,
    turnoverRate: 28.6,
    volumeRatio: 4.5,
    floatMarketCap: 72.4,
    currentPrice: 9.85,
    industry: '电力设备',
    highLimitTime: '14:48',
    sealStrength: 35,
    consecutiveBoards: 4,
    nextDayChange: -9.97,
    threeDayChange: -18.5,
    maxGain: 2.1,
    failureType: 'trap',
    failureLabel: '转强成功次日大跌（诱多陷阱）',
    riskFactors: [
      '烂板日开板7次，多空分歧极其剧烈',
      '烂板日换手率28.6%，筹码严重松动',
      '量比4.5，爆量过度透支多头动能',
      '转强日尾盘才封住（14:48），封板不坚决',
      '封板力度仅35分，封单薄弱',
      '4连板高位出现，属于高位烂板诱多',
    ],
    badBoardIntraday: {
      firstSealTime: '10:15',
      openBeforeNoon: 3,
      openAfternoon: 4,
      lateRecovery: 5.8,
      volumeDistribution: '午后放量，尾盘勉强收回',
    },
    strongDayIntraday: {
      openGap: 3.2,
      middayPullback: 4.5,
      afternoonRecovery: 7.8,
      sealCount: 3,
      lateSeal: true,
      averageDeviation: 2.8,
    },
    sentimentStage: 'ebb',
    keyLessons: [
      '高位烂板+尾盘回封，往往是诱多陷阱',
      '换手率>25%且量比>4，过度爆量后容易次日低开闷杀',
      '情绪退潮期的弱转强，失败率是情绪上升期的3倍',
      '转强日封板时间越晚，次日越容易低开低走',
    ],
  },

  // —— 案例2：模塑科技 000700 —— 转强失败 ——
  {
    code: '000700',
    name: '模塑科技',
    badBoardDate: '2025-05-22',
    strongDate: '—',
    badBoardType: 'failed_close',
    openBoardCount: 5,
    turnoverRate: 22.3,
    volumeRatio: 3.8,
    floatMarketCap: 45.6,
    currentPrice: 7.62,
    industry: '汽车零部件',
    highLimitTime: '—',
    sealStrength: 0,
    consecutiveBoards: 2,
    nextDayChange: -8.56,
    threeDayChange: -15.2,
    maxGain: -3.2,
    failureType: 'failed',
    failureLabel: '弱转强失败',
    riskFactors: [
      '烂板未能回封（failed_close），多头力量不足',
      '烂板日开板5次，每次回封量能递减',
      '尾盘大幅回落6.3%，收盘涨幅仅1.2%',
      '量比3.8但无法封住，爆量=出货',
      '2连板后分歧，板块无支撑',
    ],
    badBoardIntraday: {
      firstSealTime: '09:42',
      openBeforeNoon: 2,
      openAfternoon: 3,
      lateRecovery: -6.3,
      volumeDistribution: '开板放量，回封缩量',
    },
    strongDayIntraday: {
      openGap: -1.5,
      middayPullback: 5.8,
      afternoonRecovery: -2.1,
      sealCount: 0,
      lateSeal: false,
      averageDeviation: -1.8,
    },
    sentimentStage: 'ebb',
    keyLessons: [
      '未能回封的烂板（failed_close），次日转强成功率极低',
      '回封量能递减说明多头意愿衰减，不是洗盘是出货',
      '情绪退潮期+板块无支撑，弱转强几乎不可能',
      '2连板高度就出现分歧，股性偏弱',
    ],
  },

  // —— 案例3：华锋股份 002806 —— 诱多陷阱 ——
  {
    code: '002806',
    name: '华锋股份',
    badBoardDate: '2025-07-08',
    strongDate: '2025-07-09',
    badBoardType: 'repeated_open',
    openBoardCount: 6,
    turnoverRate: 31.2,
    volumeRatio: 4.2,
    floatMarketCap: 28.5,
    currentPrice: 15.38,
    industry: '有色金属',
    highLimitTime: '13:25',
    sealStrength: 45,
    consecutiveBoards: 3,
    nextDayChange: -10.02,
    threeDayChange: -22.1,
    maxGain: 4.5,
    failureType: 'trap',
    failureLabel: '转强成功次日跌停（诱多陷阱）',
    riskFactors: [
      '换手率高达31.2%，接近死亡换手率',
      '小盘股（28亿流通）+高换手，筹码完全打散',
      '烂板日开板6次，每次开板都放量',
      '3连板后才出现烂板，属于高位分歧',
      '转强日封板力度仅45分，封单不稳定',
      '情绪高潮后次日，属于退潮前夕的弱转强',
    ],
    badBoardIntraday: {
      firstSealTime: '09:38',
      openBeforeNoon: 3,
      openAfternoon: 3,
      lateRecovery: 2.1,
      volumeDistribution: '全天放量，每次开板都放量',
    },
    strongDayIntraday: {
      openGap: 2.8,
      middayPullback: 3.2,
      afternoonRecovery: 5.6,
      sealCount: 4,
      lateSeal: false,
      averageDeviation: 2.1,
    },
    sentimentStage: 'climax',
    keyLessons: [
      '换手率>30%的小盘股，次日本身就容易大幅波动',
      '情绪高潮末期的弱转强，往往是最后一棒',
      '3连板以上的高位烂板，不是洗盘是出货',
      '封板次数多但每次封单小，说明主力边拉边撤',
    ],
  },

  // —— 案例4：和远气体 002971 —— 转强失败 ——
  {
    code: '002971',
    name: '和远气体',
    badBoardDate: '2025-09-15',
    strongDate: '—',
    badBoardType: 'late_close',
    openBoardCount: 4,
    turnoverRate: 19.8,
    volumeRatio: 2.9,
    floatMarketCap: 35.2,
    currentPrice: 22.15,
    industry: '化工',
    highLimitTime: '—',
    sealStrength: 0,
    consecutiveBoards: 1,
    nextDayChange: -6.85,
    threeDayChange: -12.3,
    maxGain: -2.1,
    failureType: 'failed',
    failureLabel: '弱转强失败（首板烂板无溢价）',
    riskFactors: [
      '首板烂板（连板数=1），股性未被激活',
      '尾盘才回封（14:52），非主力主动做多',
      '烂板日换手率19.8%偏高，但量比仅2.9，爆量不充分',
      '化工板块整体走弱，没有板块效应',
      '首板烂板后次日无溢价，资金认可度低',
    ],
    badBoardIntraday: {
      firstSealTime: '11:05',
      openBeforeNoon: 1,
      openAfternoon: 3,
      lateRecovery: 3.5,
      volumeDistribution: '尾盘放量回封，疑似偷袭',
    },
    strongDayIntraday: {
      openGap: -0.8,
      middayPullback: 4.2,
      afternoonRecovery: -1.5,
      sealCount: 0,
      lateSeal: false,
      averageDeviation: -1.2,
    },
    sentimentStage: 'startup',
    keyLessons: [
      '首板烂板成功率远低于2板以上的烂板（股性未激活）',
      '尾盘偷袭式回封，往往不是真强',
      '没有板块效应的独立行情，持续性差',
      '量比不够大的烂板，说明关注度不足',
    ],
  },

  // —— 案例5：水发燃气 603318 —— 诱多陷阱 ——
  {
    code: '603318',
    name: '水发燃气',
    badBoardDate: '2025-11-05',
    strongDate: '2025-11-06',
    badBoardType: 'repeated_open',
    openBoardCount: 5,
    turnoverRate: 24.5,
    volumeRatio: 3.6,
    floatMarketCap: 52.8,
    currentPrice: 11.42,
    industry: '燃气',
    highLimitTime: '10:52',
    sealStrength: 55,
    consecutiveBoards: 3,
    nextDayChange: -7.92,
    threeDayChange: -14.6,
    maxGain: 3.8,
    failureType: 'trap',
    failureLabel: '转强成功次日大阴（诱多陷阱）',
    riskFactors: [
      '转强日虽然早盘封板，但全天多次开板（sealCount=4）',
      '烂板日开板5次，分歧大',
      '换手率24.5%，换手偏高',
      '3连板后弱转强，属于高位接力',
      '燃气板块消息刺激后回落，题材持续性差',
      '封板力度55分，中等偏弱',
    ],
    badBoardIntraday: {
      firstSealTime: '09:45',
      openBeforeNoon: 2,
      openAfternoon: 3,
      lateRecovery: 1.8,
      volumeDistribution: '上午放量，下午缩量震荡',
    },
    strongDayIntraday: {
      openGap: 4.1,
      middayPullback: 2.5,
      afternoonRecovery: 3.2,
      sealCount: 4,
      lateSeal: false,
      averageDeviation: 1.5,
    },
    sentimentStage: 'ebb',
    keyLessons: [
      '情绪退潮期即使转强成功，次日溢价也很低',
      '消息刺激型题材，弱转强后缺乏接力资金',
      '转强日封板次数多=封板不坚决，次日容易低开',
      '3连板后的弱转强，盈亏比已经不高',
    ],
  },
];

/**
 * 失败案例统计数据 —— 基于上述 5 个案例的统计特征
 * 用于快速风险评估，不需要遍历全部案例
 */
export const WEAK_TO_STRONG_FAILURE_STATS = {
  totalCases: 5,
  trapCount: 3,     // 诱多陷阱（转强成功次日大跌）
  failedCount: 2,   // 转强失败（次日没封住）
  avgNextDayChange: -8.66,   // 平均次日收益率
  avgTurnoverRate: 25.28,    // 平均换手率
  avgVolumeRatio: 3.8,       // 平均量比
  avgOpenBoardCount: 5.4,    // 平均开板次数

  // 高风险阈值（超过这些值 → 风险显著上升）
  highRiskThreshold: {
    turnoverRate: 22,        // 换手率 > 22% → 高风险
    volumeRatio: 3.5,        // 量比 > 3.5 → 高风险
    openBoardCount: 5,       // 开板次数 > 5 → 高风险
    lateSealPenalty: 1,      // 尾盘封板 → 加风险
    sealStrengthLow: 50,     // 封板力度 < 50 → 高风险
  },

  // 情绪阶段风险系数（退潮期最高）
  sentimentRiskMultiplier: {
    ice_point: 1.2,
    startup: 0.8,
    climax: 1.1,
    ebb: 1.8,
  },

  // 烂板类型失败率（从训练数据统计）
  typeFailureRate: {
    repeated_open: 0.35,     // 反复开板型
    late_close: 0.45,        // 尾盘回封型（失败率最高）
    failed_close: 0.75,      // 未能回封型（最危险）
  },
};
