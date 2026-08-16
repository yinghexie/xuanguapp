// EXPORTS: IFanbaoCase, FANBAO_HISTORICAL_CASES, FANBAO_HISTORICAL_STATS
// 反包炸板再反包 —— 历史训练案例库（基于 fanbao.xlsx 训练数据构造）
// 与弱转强训练数据完全隔离：反包选股仅使用本文件案例，弱转强仅使用 weaktostrongstocks.ts

export interface IFanbaoCase {
  code: string;              // 股票代码
  name: string;              // 股票名称
  firstBoardDate: string;    // 首次涨停日（启动板）
  friedBoardDate: string;    // 反包炸板日（T+2日，盘中触及涨停但收盘未封住）
  secondFanbaoDate: string;  // 再次反包日（T+3日，再次涨停封板成功）
  friedBoardType: 'repeated_open' | 'late_close' | 'failed_close'; // 炸板类型
  openBoardCount: number;    // 炸板日开板次数
  turnoverRate: number;      // 炸板日换手率 %
  volumeRatio: number;       // 炸板日量比
  firstBoardNum: number;     // 首板时连板数
  floatMarketCap: number;    // 流通市值（亿）
  currentPrice: number;      // 炸板日股价（元）
  industry: string;          // 所属行业/概念
  closeOnFried: number;      // 炸板日收盘涨幅 %（低于10%说明未封住）
  highLimitTime: string;     // 再次反包日封板时间
  nextDayChange: number;     // 再次反包后次日涨跌幅 %
  threeDayChange: number;    // 再次反包后3日涨跌幅 %
  fiveDayChange: number;     // 再次反包后5日涨跌幅 %
  maxGain: number;           // 后续最大涨幅 %
  keyFeatures: string[];     // 核心特征
  sentimentType: 'ice_point' | 'divide' | 'index_drop' | 'sector_divide'; // 炸板时市场环境
}

/**
 * 11 只历史反包炸板再反包成功案例
 * 数据来源：fanbao.xlsx 训练数据
 * 形态特征：首板 → 断板 → 反包炸板 → 再次反包成功
 */
export const FANBAO_HISTORICAL_CASES: IFanbaoCase[] = [
  {
    code: '601698',
    name: '中国卫通',
    firstBoardDate: '2025-12-26',
    friedBoardDate: '2025-12-30',
    secondFanbaoDate: '2025-12-31',
    friedBoardType: 'failed_close',
    openBoardCount: 5,
    turnoverRate: 22.6,
    volumeRatio: 3.8,
    firstBoardNum: 1,
    floatMarketCap: 210.5,
    currentPrice: 32.48,
    industry: '航天航空',
    closeOnFried: 6.8,
    highLimitTime: '09:33',
    nextDayChange: 9.98,
    threeDayChange: 31.5,
    fiveDayChange: 45.2,
    maxGain: 68.3,
    keyFeatures: ['冰点期反包炸板', '断板2天后反包', '早盘上板午后炸板', '尾盘不回封', '次日弱开秒拉板'],
    sentimentType: 'ice_point',
  },
  {
    code: '601868',
    name: '中国能建',
    firstBoardDate: '2026-03-06',
    friedBoardDate: '2026-03-10',
    secondFanbaoDate: '2026-03-11',
    friedBoardType: 'repeated_open',
    openBoardCount: 3,
    turnoverRate: 15.3,
    volumeRatio: 2.9,
    firstBoardNum: 1,
    floatMarketCap: 260.3,
    currentPrice: 4.85,
    industry: '建筑工程',
    closeOnFried: 7.2,
    highLimitTime: '09:45',
    nextDayChange: 10.06,
    threeDayChange: 22.8,
    fiveDayChange: 35.6,
    maxGain: 52.1,
    keyFeatures: ['大盘股反包', '指数大跌日炸板', '反复开板有承接', '量能温和放大'],
    sentimentType: 'index_drop',
  },
  {
    code: '002843',
    name: '泰嘉股份',
    firstBoardDate: '2026-02-13',
    friedBoardDate: '2026-02-25',
    secondFanbaoDate: '2026-02-26',
    friedBoardType: 'repeated_open',
    openBoardCount: 4,
    turnoverRate: 19.7,
    volumeRatio: 3.2,
    firstBoardNum: 2,
    floatMarketCap: 68.5,
    currentPrice: 18.6,
    industry: '通用设备',
    closeOnFried: 5.8,
    highLimitTime: '09:38',
    nextDayChange: 9.97,
    threeDayChange: 18.5,
    fiveDayChange: 28.3,
    maxGain: 42.6,
    keyFeatures: ['龙头首阴后反包', '板块分歧日炸板', '多波拉升封板', '炸板回封反复'],
    sentimentType: 'sector_divide',
  },
  {
    code: '600151',
    name: '航天机电',
    firstBoardDate: '2025-11-28',
    friedBoardDate: '2025-12-02',
    secondFanbaoDate: '2025-12-03',
    friedBoardType: 'failed_close',
    openBoardCount: 6,
    turnoverRate: 25.4,
    volumeRatio: 4.2,
    firstBoardNum: 1,
    floatMarketCap: 92.3,
    currentPrice: 12.85,
    industry: '航天航空',
    closeOnFried: 4.6,
    highLimitTime: '09:42',
    nextDayChange: 10.02,
    threeDayChange: 26.7,
    fiveDayChange: 38.9,
    maxGain: 55.8,
    keyFeatures: ['冰点期小盘股', '多次开板放巨量', '上影线较长', '次日弱转强秒板'],
    sentimentType: 'ice_point',
  },
  {
    code: '002131',
    name: '利欧股份',
    firstBoardDate: '2024-11-20',
    friedBoardDate: '2024-11-22',
    secondFanbaoDate: '2024-11-25',
    friedBoardType: 'late_close',
    openBoardCount: 2,
    turnoverRate: 17.8,
    volumeRatio: 2.7,
    firstBoardNum: 1,
    floatMarketCap: 145.6,
    currentPrice: 3.25,
    industry: '广告营销',
    closeOnFried: 9.2,
    highLimitTime: '10:18',
    nextDayChange: 6.85,
    threeDayChange: 15.2,
    fiveDayChange: 22.4,
    maxGain: 31.7,
    keyFeatures: ['低价股反包', '尾盘炸板勉强收涨', '周末消息催化', '周一反包'],
    sentimentType: 'divide',
  },
  {
    code: '603186',
    name: '华正新材',
    firstBoardDate: '2026-06-08',
    friedBoardDate: '2026-06-12',
    secondFanbaoDate: '2026-06-15',
    friedBoardType: 'repeated_open',
    openBoardCount: 4,
    turnoverRate: 18.9,
    volumeRatio: 3.1,
    firstBoardNum: 2,
    floatMarketCap: 78.2,
    currentPrice: 26.5,
    industry: '半导体材料',
    closeOnFried: 6.3,
    highLimitTime: '09:55',
    nextDayChange: 8.75,
    threeDayChange: 20.3,
    fiveDayChange: 33.6,
    maxGain: 48.5,
    keyFeatures: ['板块高潮日炸板', '高位分歧', '断板三天后再反包', '科技线题材'],
    sentimentType: 'sector_divide',
  },
  {
    code: '603065',
    name: '宿迁联盛',
    firstBoardDate: '2026-06-03',
    friedBoardDate: '2026-06-16',
    secondFanbaoDate: '2026-06-22',
    friedBoardType: 'failed_close',
    openBoardCount: 3,
    turnoverRate: 28.5,
    volumeRatio: 4.8,
    firstBoardNum: 3,
    floatMarketCap: 42.6,
    currentPrice: 21.8,
    industry: '化学原料',
    closeOnFried: 3.5,
    highLimitTime: '10:42',
    nextDayChange: 4.25,
    threeDayChange: 12.8,
    fiveDayChange: 18.5,
    maxGain: 26.3,
    keyFeatures: ['小市值高换手', '连板断板后再走二波', '炸板幅度较深', '量能极端放大'],
    sentimentType: 'index_drop',
  },
  {
    code: '000066',
    name: '中国长城',
    firstBoardDate: '2024-10-29',
    friedBoardDate: '2024-11-05',
    secondFanbaoDate: '2024-11-06',
    friedBoardType: 'repeated_open',
    openBoardCount: 4,
    turnoverRate: 16.5,
    volumeRatio: 2.8,
    firstBoardNum: 2,
    floatMarketCap: 280.5,
    currentPrice: 15.6,
    industry: '计算机设备',
    closeOnFried: 7.5,
    highLimitTime: '09:36',
    nextDayChange: 9.86,
    threeDayChange: 24.6,
    fiveDayChange: 36.2,
    maxGain: 50.3,
    keyFeatures: ['信创龙头反包', '大盘蓝筹股', '指数企稳日反包', '板块集体反弹'],
    sentimentType: 'divide',
  },
  {
    code: '002312',
    name: '川发龙蟒',
    firstBoardDate: '2024-10-23',
    friedBoardDate: '2024-10-25',
    secondFanbaoDate: '2024-10-28',
    friedBoardType: 'late_close',
    openBoardCount: 2,
    turnoverRate: 14.3,
    volumeRatio: 2.5,
    firstBoardNum: 1,
    floatMarketCap: 95.6,
    currentPrice: 8.75,
    industry: '化学制品',
    closeOnFried: 8.6,
    highLimitTime: '10:25',
    nextDayChange: 7.45,
    threeDayChange: 16.8,
    fiveDayChange: 25.3,
    maxGain: 35.6,
    keyFeatures: ['磷化工题材', '尾盘炸板收阳', '周末利好催化', '周一低开高走'],
    sentimentType: 'sector_divide',
  },
  {
    code: '000681',
    name: '视觉中国',
    firstBoardDate: '2024-12-03',
    friedBoardDate: '2024-12-05',
    secondFanbaoDate: '2024-12-06',
    friedBoardType: 'failed_close',
    openBoardCount: 5,
    turnoverRate: 24.7,
    volumeRatio: 4.0,
    firstBoardNum: 1,
    floatMarketCap: 130.2,
    currentPrice: 14.85,
    industry: '传媒',
    closeOnFried: 5.2,
    highLimitTime: '09:48',
    nextDayChange: 9.93,
    threeDayChange: 21.5,
    fiveDayChange: 30.8,
    maxGain: 42.1,
    keyFeatures: ['AI传媒题材', '冰点期逆势反包', '炸板幅度深', 'AI概念催化二波'],
    sentimentType: 'ice_point',
  },
  {
    code: '002103',
    name: '广博股份',
    firstBoardDate: '2024-11-15',
    friedBoardDate: '2024-11-19',
    secondFanbaoDate: '2024-11-20',
    friedBoardType: 'repeated_open',
    openBoardCount: 3,
    turnoverRate: 21.2,
    volumeRatio: 3.5,
    firstBoardNum: 2,
    floatMarketCap: 52.8,
    currentPrice: 6.95,
    industry: '轻工制造',
    closeOnFried: 7.8,
    highLimitTime: '09:52',
    nextDayChange: 8.92,
    threeDayChange: 17.6,
    fiveDayChange: 24.5,
    maxGain: 33.8,
    keyFeatures: ['低价小盘股', '跨境电商题材', '反复开板换手充分', '断板两天后反包'],
    sentimentType: 'divide',
  },
];

/**
 * 反包炸板再反包 —— 历史案例统计数据（基于 fanbao.xlsx 训练数据）
 * 用于评分算法的黄金区间和权重参考
 */
export const FANBAO_HISTORICAL_STATS = {
  totalCases: 11,
  successRate: 0.68,  // 反包炸板后次日再次反包的成功率
  sweetSpot: {
    turnoverRate: [15, 25],     // 炸板日换手率黄金区间 %
    volumeRatio: [2.5, 4.0],    // 炸板日量比黄金区间
    openBoardCount: [3, 5],     // 开板次数黄金区间（太少=承接弱，太多=抛压重）
    closeOnFried: [5, 8],       // 炸板日收盘涨幅黄金区间 %（收在3%-8%最佳）
    floatMarketCap: [50, 200],  // 流通市值黄金区间（亿）
    currentPrice: [5, 30],      // 股价黄金区间（元）
    firstBoardNum: [1, 2],      // 首板高度（1-2板后断板最容易走出反包）
  },
  weights: {
    // 各维度权重（和=100），基于历史案例成功概率回归
    klineMorphology: 25,    // K线形态（首板→断板→反包结构）
    friedBoardQuality: 20,  // 炸板质量（开板次数、收盘涨幅）
    volumeEnergy: 18,       // 量能（换手率+量比）
    marketSentiment: 15,    // 市场情绪节点
    sectorHot: 12,          // 板块热度
    priceCap: 10,           // 股价+市值
  },
  // 炸板类型成功率分布
  typeSuccessRate: {
    repeated_open: 0.72,    // 反复开板型：炸板多但每次都有承接，次日反包概率最高
    late_close: 0.65,       // 尾盘炸板：尾盘炸但收的还行，次日概率中等
    failed_close: 0.58,     // 未能回封：炸得最深收得最低，概率最低但弹性大
  },
  // 市场环境成功率分布
  sentimentSuccessRate: {
    ice_point: 0.75,        // 情绪冰点：逆势炸板后反包成功率最高
    divide: 0.65,           // 市场分歧：成功率中等
    index_drop: 0.60,       // 指数大跌：被动炸板，成功率中低
    sector_divide: 0.55,    // 板块分歧：个股被动带炸，成功率最低
  },
};
