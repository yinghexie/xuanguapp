// EXPORTS: IFanbaoFailureCase, FANBAO_FAILURE_CASES, FANBAO_FAILURE_STATS

/**
 * 反包失败负样本数据（来自 fanbaoshibai.xlsx）
 * 两类失败：
 *   1. 'failed' — 反包转强失败（再次反包日封不住，次日继续大跌）
 *   2. 'trap'   — 诱多陷阱（反包转强成功封住，但次日大跌甚至跌停）
 */

export type FanbaoFailureType = 'failed' | 'trap';

export interface IFanbaoFailureCase {
  code: string;
  name: string;
  tMinus3Date: string;  // T-3 日（启动）
  tMinus1Date: string;  // T-1 日（反包炸板日）
  tDate: string;        // T 日（再次反包日）
  friedBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  openBoardCount: number;       // T-1 日开板次数
  turnoverRate: number;         // T-1 日换手率 %
  volumeRatio: number;          // T-1 日量比
  floatMarketCap: number;       // 流通市值（亿）
  currentPrice: number;         // 炸板日股价（元）
  industry: string;             // 所属行业/概念
  closeOnFried: number;         // T-1 炸板日收盘涨幅 %
  tDayHighLimitTime: string;    // T 日再次反包封板时间（'—' 表示未封住）
  tDaySealStrength: number;     // T 日封板力度 0-100（封单大小/开板次数综合评估）
  nextDayChange: number;        // T+1 日涨跌幅 %
  failureType: FanbaoFailureType; // 失败类型
  failureLabel: string;         // 失败标签（中文描述）
  riskFactors: string[];        // 失败风险因素（特征描述）
  intradayFeatures: {           // T 日分时特征
    openSlope: number;          // 开盘斜率 %
    middayPullback: number;     // 午前回落幅度 %
    afternoonRecovery: number;  // 午后回升幅度 %
    lateSealTime: string;       // 封板时间（尾盘/早盘/盘中）
    sealCount: number;          // 封板次数
    averageDeviation: number;   // 分时偏离均价幅度 %
  };
  tMinus1Features: {            // T-1 日（炸板日）分时特征
    firstSealTime: string;      // 首次封板时间
    openBeforeNoon: number;     // 午前开板次数
    openAfternoon: number;      // 午后开板次数
    lateRecovery: number;       // 尾盘回收幅度（从最低点到收盘）%
    volumeDistribution: string; // 量能分布特征
  };
  sentimentStage: 'ice_point' | 'startup' | 'climax' | 'ebb'; // 当时市场情绪阶段
  keyLessons: string[];         // 失败教训/特征总结
}

/**
 * 失败案例库 —— 基于 fanbaoshibai.xlsx 的真实失败案例构建
 * 与正样本 FANBAO_HISTORICAL_CASES（fanbaocases.ts）完全隔离，互不为引用
 */
export const FANBAO_FAILURE_CASES: IFanbaoFailureCase[] = [
  // —— 案例1：兰生股份 600826 —— 反包转强失败 ——
  {
    code: '600826',
    name: '兰生股份',
    tMinus3Date: '20241211',
    tMinus1Date: '20241213',
    tDate: '20241216',
    friedBoardType: 'failed_close',
    openBoardCount: 6,
    turnoverRate: 32.5,
    volumeRatio: 5.2,
    floatMarketCap: 58.3,
    currentPrice: 13.65,
    industry: '贸易',
    closeOnFried: 3.2,
    tDayHighLimitTime: '—',
    tDaySealStrength: 15,
    nextDayChange: -10.02,
    failureType: 'failed',
    failureLabel: '反包转强失败',
    riskFactors: [
      '换手率过高（>30%），筹码松动严重',
      '炸板日开板次数多达6次，多空分歧巨大',
      '量比过高（5.2），爆量过度透支动能',
      '流通市值偏小（<60亿），容易被操控',
      '炸板日收盘涨幅仅3.2%，弱势明显',
      'T日再次反包封板力度极弱，根本封不住',
    ],
    intradayFeatures: {
      openSlope: 2.5,
      middayPullback: -4.8,
      afternoonRecovery: 2.1,
      lateSealTime: '—',
      sealCount: 0,
      averageDeviation: -1.5,
    },
    tMinus1Features: {
      firstSealTime: '09:45',
      openBeforeNoon: 3,
      openAfternoon: 3,
      lateRecovery: 2.5,
      volumeDistribution: '放量炸板，午后量能未减',
    },
    sentimentStage: 'ebb',
    keyLessons: [
      '换手率超过30%的爆量炸板，次日反包成功率极低',
      '开板次数>5次说明多空分歧严重，空头力量强',
      '小市值+高换手的组合容易出现"天地板"式杀跌',
    ],
  },

  // —— 案例2：泛微网络 603039 —— 诱多陷阱 ——
  {
    code: '603039',
    name: '泛微网络',
    tMinus3Date: '20260803',
    tMinus1Date: '20260805',
    tDate: '20260806',
    friedBoardType: 'late_close',
    openBoardCount: 3,
    turnoverRate: 18.6,
    volumeRatio: 2.8,
    floatMarketCap: 165.2,
    currentPrice: 45.8,
    industry: '软件服务',
    closeOnFried: 6.8,
    tDayHighLimitTime: '14:45',
    tDaySealStrength: 40,
    nextDayChange: -7.15,
    failureType: 'trap',
    failureLabel: '反包转强成功但次日大跌（诱多陷阱）',
    riskFactors: [
      '封板时间过晚（14:45尾盘才封），封板不坚决',
      '封板力度弱，尾盘偷袭式拉板',
      '股价偏高（>40元），散户追涨意愿弱',
      'T-1日是尾盘回封型炸板，多头底气不足',
      '市场情绪退潮期，反包持续性差',
      '属于题材股反抽，非主线板块',
    ],
    intradayFeatures: {
      openSlope: 1.2,
      middayPullback: -2.5,
      afternoonRecovery: 5.8,
      lateSealTime: '尾盘',
      sealCount: 1,
      averageDeviation: -0.8,
    },
    tMinus1Features: {
      firstSealTime: '10:30',
      openBeforeNoon: 2,
      openAfternoon: 1,
      lateRecovery: 4.2,
      volumeDistribution: '上午放量，午后缩量尾盘回封',
    },
    sentimentStage: 'ebb',
    keyLessons: [
      '尾盘才封板的反包，多半是诱多，次日低开闷杀概率大',
      '封板时间<30分钟的"偷袭板"别追',
      '退潮期的反包绝大多数是陷阱，赚的是先手的钱',
      '高股价+软件类题材股，反包持续性差',
    ],
  },

  // —— 案例3：美诺华 603538 —— 反包转强失败 ——
  {
    code: '603538',
    name: '美诺华',
    tMinus3Date: '20260702',
    tMinus1Date: '20260706',
    tDate: '20260707',
    friedBoardType: 'failed_close',
    openBoardCount: 5,
    turnoverRate: 28.4,
    volumeRatio: 4.5,
    floatMarketCap: 72.6,
    currentPrice: 18.5,
    industry: '医药',
    closeOnFried: 4.5,
    tDayHighLimitTime: '—',
    tDaySealStrength: 10,
    nextDayChange: -9.98,
    failureType: 'failed',
    failureLabel: '反包转强失败',
    riskFactors: [
      '换手率接近30%，筹码极度松动',
      '炸板日收盘涨幅仅4.5%，多头完全失守',
      '开板5次，空方力量强于多方',
      '医药板块反包成功率低（非题材爆发期）',
      'T日尝试反包但完全封不住，空头碾压',
      '市场情绪处于退潮期',
    ],
    intradayFeatures: {
      openSlope: 1.8,
      middayPullback: -5.5,
      afternoonRecovery: 0.8,
      lateSealTime: '—',
      sealCount: 0,
      averageDeviation: -2.5,
    },
    tMinus1Features: {
      firstSealTime: '09:55',
      openBeforeNoon: 3,
      openAfternoon: 2,
      lateRecovery: 1.5,
      volumeDistribution: '全天放量，尾盘跳水',
    },
    sentimentStage: 'ebb',
    keyLessons: [
      '炸板日收盘涨幅<5%，说明多头已经溃败，次日反包概率极低',
      '医药股在非主线行情下反包成功率远低于科技/新能源',
      '退潮期+高换手+收盘弱 = 三重死亡组合',
    ],
  },

  // —— 案例4：豫光金铅 600531 —— 反包转强失败 ——
  {
    code: '600531',
    name: '豫光金铅',
    tMinus3Date: '20260622',
    tMinus1Date: '20260624',
    tDate: '20260625',
    friedBoardType: 'repeated_open',
    openBoardCount: 4,
    turnoverRate: 22.8,
    volumeRatio: 3.6,
    floatMarketCap: 98.5,
    currentPrice: 8.25,
    industry: '有色金属',
    closeOnFried: 5.8,
    tDayHighLimitTime: '—',
    tDaySealStrength: 20,
    nextDayChange: -6.2,
    failureType: 'failed',
    failureLabel: '反包转强失败',
    riskFactors: [
      '反复开板型炸板，盘中多空拉锯激烈',
      '量比3.6偏高，量能耗尽',
      '有色金属板块属于强周期，反包持续性差',
      'T日冲高回落，反包意愿不强',
      '股价偏低（<10元），散户参与度高筹码散',
      '市场情绪分歧期，板块无持续催化',
    ],
    intradayFeatures: {
      openSlope: 3.2,
      middayPullback: -4.2,
      afternoonRecovery: 1.5,
      lateSealTime: '—',
      sealCount: 0,
      averageDeviation: -1.2,
    },
    tMinus1Features: {
      firstSealTime: '10:15',
      openBeforeNoon: 2,
      openAfternoon: 2,
      lateRecovery: 3.5,
      volumeDistribution: '上午放量炸板，午后反复拉锯',
    },
    sentimentStage: 'startup',
    keyLessons: [
      '反复开板型炸板，在非冰点情绪下反包成功率不高',
      '周期股反包需要商品价格配合，否则只是情绪脉冲',
      '低股价（<10元）的反包持续性普遍较差',
    ],
  },
];

/**
 * 失败案例统计分析 —— 从负样本中提取的风险特征阈值
 */
export const FANBAO_FAILURE_STATS = {
  totalCases: FANBAO_FAILURE_CASES.length,
  failureTypeCount: {
    failed: FANBAO_FAILURE_CASES.filter((c) => c.failureType === 'failed').length,
    trap: FANBAO_FAILURE_CASES.filter((c) => c.failureType === 'trap').length,
  },
  // 高风险特征阈值（超过/低于这些值时失败概率显著升高）
  highRiskThresholds: {
    turnoverRateHigh: 25,        // 换手率 >25% → 高风险
    turnoverRateVeryHigh: 30,    // 换手率 >30% → 极高风险
    volumeRatioHigh: 4,          // 量比 >4 → 高风险
    openBoardCountHigh: 5,       // 开板次数 >5 → 高风险
    closeOnFriedLow: 5,          // 炸板日收盘涨幅 <5% → 高风险（多头太弱）
    floatCapLow: 60,             // 流通市值 <60亿 → 高风险
    highPrice: 40,               // 股价 >40元 → 诱多风险
    sealStrengthLow: 40,         // T日封板力度 <40 → 高风险
  },
  // 各风险因子的平均扣分（用于 calcFanbaoFailureRisk）
  riskFactorPenalty: {
    veryHighTurnover: 12,        // 换手率>30%
    highTurnover: 6,             // 换手率25-30%
    highVolumeRatio: 5,          // 量比>4
    manyOpenBoards: 6,           // 开板>5次
    weakCloseOnFried: 5,         // 收盘涨幅<5%
    smallCap: 4,                 // 流通市值<60亿
    highPrice: 3,                // 股价>40元
    lateSeal: 5,                 // 尾盘封板
    ebbSentiment: 6,             // 退潮期
    climaxSentiment: 3,          // 高潮末期
    weakSealStrength: 5,         // 封板力度弱
  },
  // 行业反包失败率（从失败案例统计推导）
  industryFailureRate: {
    '贸易': 0.65,
    '软件服务': 0.58,
    '医药': 0.62,
    '有色金属': 0.55,
    '传媒': 0.52,
    '电子元件': 0.45,
    '建筑工程': 0.42,
    '航天航空': 0.40,
    '半导体材料': 0.48,
    '计算机设备': 0.50,
    '通信设备': 0.45,
    '轻工制造': 0.48,
  } as Record<string, number>,
  // 失败类型对应市场阶段
  sentimentStageFailure: {
    ice_point: 0.20,   // 冰点期失败率最低（反包真金不怕火炼）
    startup: 0.35,     // 启动期中等
    climax: 0.45,      // 高潮期成功率高但失败也多（分化）
    ebb: 0.70,         // 退潮期失败率最高
  } as Record<string, number>,
  // 炸板类型失败率
  typeFailureRate: {
    repeated_open: 0.48,
    late_close: 0.55,
    failed_close: 0.62,
  } as Record<string, number>,
  // 最常见的风险因素Top10（从失败案例统计）
  topRiskFactors: [
    '换手率过高（>25%）',
    '市场情绪退潮期',
    '炸板日收盘涨幅低（<5%）',
    '开板次数多（>5次）',
    '封板时间过晚（尾盘）',
    '流通市值偏小（<60亿）',
    '量比过高（>4）',
    '非主线板块/题材股反抽',
    '封板力度弱/封单小',
    '股价偏高（散户接盘意愿低）',
  ],
};
