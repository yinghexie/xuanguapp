import { scopedStorage } from '@lark-apaas/client-toolkit-lite';
import {
  fetchKline,
  fetchIntraday,
  fetchWeakToStrongPrediction,
  getTradingDayOffset,
  fetchMarketOverview,
  fetchIndustryList,
  fetchHistoryFriedBoardRate,
  fetchHistoryShIndexChange,
  fetchHistoryIndustryList,
  fetchEastmoneyZTPool,
  fetchEastmoneyZBPool,
  type PredictedStock,
  type EastmoneyZTPoolItem,
} from './quoteApi';

/**
 * 弱转强自动学习模块
 * 与反包自动学习完全独立，数据分开存储
 *
 * 三类案例：
 * 1. 诱多案例 (lure)：T-1日是烂板 → 直接归入，不再看T日涨幅
 * 2. 正样本 (positive)：T-1日不是烂板 且 T日涨幅>1%
 * 3. 负样本 (negative)：T-1日不是烂板 且 T日涨幅≤1%
 */

// ========== 类型定义 ==========

/** 单根K线数据 */
export interface CaseKlineItem {
  date: string; // YYYY-MM-DD
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
  changePercent: number;
}

/** 分时数据点 */
export interface CaseIntradayPoint {
  time: string; // HH:mm
  price: number;
  volume: number;
  avgPrice?: number;
}

/** 烂板判断结果 */
export interface BadBoardJudgeResult {
  isBadBoard: boolean;
  finalSealTime: string; // 末封时间
  openBoardCount: number; // 炸板次数
  reason: string; // 判定说明
}

/** 案例标签类型 */
export type WeakCaseLabel = 'lure' | 'positive' | 'negative';

/** 弱转强案例（诱多/正样本/负样本）*/
export interface WeakToStrongCase {
  id: string; // 唯一标识：code_date
  code: string;
  name: string;
  date: string; // T日日期 YYYYMMDD（弱转强成功日）
  tMinus1Date: string; // T-1日（烂板/转强前日）
  tDayChangePercent: number; // T日收盘涨跌幅 %
  label: WeakCaseLabel; // 诱多/正样本/负样本
  // K线数据：T-5 到 T日，共6根
  kline6d: CaseKlineItem[];
  // 分时数据
  intradayT: CaseIntradayPoint[]; // T日分时
  intradayTMinus1: CaseIntradayPoint[]; // T-1日分时
  // 板块与大盘数据
  industryName: string; // 所属板块名称
  industryChangePercent: number; // 所属板块当日涨幅
  friedBoardRate: number | null; // T-1日全市场炸板率 %，null表示数据暂缺
  shIndexChange: number | null; // T-1日上证指数收盘涨跌幅 %，null表示数据暂缺
  topIndustryName: string; // T-1日涨幅最高板块名称
  topIndustryChange: number; // T-1日涨幅最高板块涨幅 %
  // 转强类型
  strengthenType: 'bad_board' | 'high_position_fried';
  // 烂板判断结果（T-1日）
  badBoardJudge: BadBoardJudgeResult;
  // 特征快照（用于评分计算时快速比对）
  features: {
    turnoverRate: number; // 换手率 %
    volumeRatio: number; // 量比
    openBoardCount: number; // 开板次数
    floatMarketCap: number; // 流通市值（亿元）
    currentPrice: number; // 收盘价
    badBoardType: 'repeated_open' | 'late_close' | 'failed_close';
    consecutiveBoards: number; // 连板数
    highLimitTime?: string; // 封板时间
  };
  // 截图（base64，可选，渲染后缓存）
  screenshots?: {
    kline6d?: string;
    intradayTMinus1?: string;
  };
  collectedAt: number; // 采集时间戳
}

/** 自动学习执行日志 */
export interface WtsAutoLearnLogEntry {
  time: string; // 执行时间 YYYY-MM-DD HH:mm
  queryDate: string; // 查询日期 (T日) YYYYMMDD
  prevDate: string; // T-1日 YYYYMMDD
  successStockCount: number; // T-1日弱转强成功股票数量
  successStocks: Array<{
    code: string;
    name: string;
    tDayChange: number;
    label: WeakCaseLabel;
    isBadBoard: boolean;
    openBoardCount: number;
    firstSealTime: string;
    finalSealTime: string;
    badBoardType: string;
    badBoardReason?: string;
    badBoardRule?: string;
    badBoardJudgeSource?: string;
  }>;
  lureAdded: number; // 新增诱多案例数
  positiveAdded: number; // 新增正样本数
  negativeAdded: number; // 新增负样本数
  skipped: number; // 跳过（已存在）数量
  error?: string; // 错误信息（真正的异常，如接口失败）
  info?: string; // 普通信息（如列表为空，属于正常现象）
}

// ========== 存储键（与反包完全隔离） ==========

const LURE_KEY = 'weak_to_strong_lure_cases';
const POSITIVE_KEY = 'weak_to_strong_positive_cases';
const NEGATIVE_KEY = 'weak_to_strong_negative_cases';
const LAST_RUN_KEY = 'weak_to_strong_last_learn_date';
const LOG_KEY = 'weak_to_strong_autolearn_logs';

const MAX_CASES = 200; // 每个分类最大存储案例数
const MAX_LOGS = 50; // 最多保留日志条数

// ========== 存储工具 ==========

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = scopedStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    scopedStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 忽略存储失败（如 quota 超限）
  }
}

// ========== 案例 CRUD ==========

export function getLureCases(): WeakToStrongCase[] {
  return safeRead<WeakToStrongCase[]>(LURE_KEY, []);
}

export function getPositiveCases(): WeakToStrongCase[] {
  return safeRead<WeakToStrongCase[]>(POSITIVE_KEY, []);
}

export function getNegativeCases(): WeakToStrongCase[] {
  return safeRead<WeakToStrongCase[]>(NEGATIVE_KEY, []);
}

export function getAutoLearnLogs(): WtsAutoLearnLogEntry[] {
  return safeRead<WtsAutoLearnLogEntry[]>(LOG_KEY, []);
}

export function getLastRunDate(): string | null {
  return safeRead<string | null>(LAST_RUN_KEY, null);
}

function caseId(code: string, date: string): string {
  return `${code}_${date}`;
}

/** 根据 label 获取对应的存储 key */
function getKeyForLabel(label: WeakCaseLabel): string {
  switch (label) {
    case 'lure':
      return LURE_KEY;
    case 'positive':
      return POSITIVE_KEY;
    case 'negative':
      return NEGATIVE_KEY;
  }
}

/**
 * 一票否决校验（与页面筛选逻辑完全对齐）
 * 用于自动学习前的二次校验，防止非主板/ST/小市值/低价股等被错误写入
 */
function isVetoed(stock: PredictedStock): { vetoed: boolean; reason?: string } {
  if (/ST/i.test(stock.name)) return { vetoed: true, reason: 'ST股' };
  if (stock.code.startsWith('688')) return { vetoed: true, reason: '科创板688' };
  if (stock.code.startsWith('300') || stock.code.startsWith('301')) return { vetoed: true, reason: '创业板300/301' };
  if (!stock.code.startsWith('60') && !stock.code.startsWith('00')) {
    return { vetoed: true, reason: '非主板股票' };
  }
  if (stock.floatMarketCap < 20) return { vetoed: true, reason: '市值<20亿' };
  if (stock.currentPrice < 4) return { vetoed: true, reason: '股价<4元' };
  return { vetoed: false };
}

/**
 * 清除指定股票代码的案例（从三个分类中全部移除）
 * @param codes 股票代码数组
 * @returns 各分类删除数量
 */
export function removeCasesByCodes(codes: string[]): { lure: number; positive: number; negative: number; total: number } {
  const codeSet = new Set(codes.map((c) => c.trim().toUpperCase()));
  let lureRemoved = 0;
  let positiveRemoved = 0;
  let negativeRemoved = 0;

  const keys: [WeakCaseLabel, string][] = [
    ['lure', LURE_KEY],
    ['positive', POSITIVE_KEY],
    ['negative', NEGATIVE_KEY],
  ];

  for (const [label, key] of keys) {
    const list = safeRead<WeakToStrongCase[]>(key, []);
    const before = list.length;
    const filtered = list.filter((c) => !codeSet.has(c.code.trim().toUpperCase()));
    const removed = before - filtered.length;
    if (removed > 0) safeWrite(key, filtered);
    if (label === 'lure') lureRemoved = removed;
    else if (label === 'positive') positiveRemoved = removed;
    else negativeRemoved = removed;
  }

  return {
    lure: lureRemoved,
    positive: positiveRemoved,
    negative: negativeRemoved,
    total: lureRemoved + positiveRemoved + negativeRemoved,
  };
}

/**
 * 清除全部案例（调试/重置用）
 * 清除案例数据 + 学习日志 + 最近学习时间
 */
export function clearAllCases(): void {
  scopedStorage.removeItem(LURE_KEY);
  scopedStorage.removeItem(POSITIVE_KEY);
  scopedStorage.removeItem(NEGATIVE_KEY);
  scopedStorage.removeItem(LAST_RUN_KEY);
  scopedStorage.removeItem(LOG_KEY);
}

/** 添加案例，自动去重 + 数量限制（FIFO 淘汰旧的）*/
function addCase(caseItem: WeakToStrongCase): boolean {
  const key = getKeyForLabel(caseItem.label);
  const list = safeRead<WeakToStrongCase[]>(key, []);
  if (list.some((c) => c.id === caseItem.id)) return false;
  list.push(caseItem);
  if (list.length > MAX_CASES) list.splice(0, list.length - MAX_CASES);
  safeWrite(key, list);
  return true;
}

function addLog(log: WtsAutoLearnLogEntry): void {
  const logs = safeRead<WtsAutoLearnLogEntry[]>(LOG_KEY, []);
  logs.unshift(log);
  if (logs.length > MAX_LOGS) logs.splice(MAX_LOGS);
  safeWrite(LOG_KEY, logs);
}

function setLastRun(dateStr: string): void {
  safeWrite(LAST_RUN_KEY, dateStr);
}

// ========== 烂板判断逻辑（与页面筛选使用同一规则：isWeakToStrongBadBoard）==========

/**
 * 烂板判断详细结果
 * 规则与页面 isWeakToStrongBadBoard 完全对齐，并按严格顺序判断：
 *
 * 不算烂板（满足任一）：
 *   1. 炸板次数 = 0 → 不是烂板
 *   2. 10点前封板（首封 < 10:00）且炸板次数 < 2 → 不是烂板
 *   3. 9:40 后没有再开板（炸板次数=0，已被第1条覆盖）
 *
 * 算烂板（满足任一，按顺序判定）：
 *   1. 炸板次数 ≥ 2 → 烂板
 *   2. 10点后才封板（首封 ≥ 10:00）且有炸板（zbc ≥ 1）→ 烂板
 *   3. 末封时间 ≥ 10:30 且炸板次数 ≥ 1 → 烂板
 *   4. 尾盘（14:00 后）才回封或不回封 → 烂板
 *
 * 注意：判断必须先于 T 日涨幅分类；只要 T-1 日是烂板就归入诱多案例。
 */
export interface BadBoardJudgeResult {
  isBadBoard: boolean;
  firstSealTime: string;    // 首封时间 HH:MM
  finalSealTime: string;    // 末封时间 HH:MM
  openBoardCount: number;   // 炸板次数
  badBoardType?: 'repeated_open' | 'late_close' | 'failed_close';
  reason: string;           // 判断理由
  ruleMatched: string;      // 命中的规则编号
}

function formatTimeHm(t: number): string {
  const h = Math.floor(t / 10000);
  const m = Math.floor((t % 10000) / 100);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function judgeBadBoardFromZTPool(
  item: EastmoneyZTPoolItem,
  fallbackBadBoardType?: 'repeated_open' | 'late_close' | 'failed_close',
): BadBoardJudgeResult {
  const zbc = item.zbc ?? 0;
  const fbt = item.fbt ?? 0;
  const lbt = item.lbt ?? 0;
  const firstSeal = formatTimeHm(fbt);
  const finalSeal = lbt > 0 ? formatTimeHm(lbt) : '--:--';

  const baseResult: Omit<BadBoardJudgeResult, 'isBadBoard' | 'reason' | 'ruleMatched' | 'badBoardType'> = {
    firstSealTime: firstSeal,
    finalSealTime: finalSeal,
    openBoardCount: zbc,
  };

  // 不算烂板 1：炸板次数 = 0 → 完全没开板，强势封板
  if (zbc === 0) {
    return {
      ...baseResult,
      isBadBoard: false,
      reason: '炸板次数=0，一字/强势封板',
      ruleMatched: '不算烂板-规则1',
    };
  }

  // 不算烂板 2：10点前首封 + 炸板次数 < 2 → 早盘快速回封，强势
  if (fbt < 100000 && zbc < 2) {
    return {
      ...baseResult,
      isBadBoard: false,
      reason: `首封${firstSeal}（10点前）+ 炸板${zbc}次 < 2，早盘快速回封，不算烂板`,
      ruleMatched: '不算烂板-规则2',
    };
  }

  // 算烂板 1：炸板次数 ≥ 2
  if (zbc >= 2) {
    const typeLabel: BadBoardJudgeResult['badBoardType'] =
      fallbackBadBoardType ?? (zbc >= 3 ? 'repeated_open' : 'repeated_open');
    return {
      ...baseResult,
      isBadBoard: true,
      badBoardType: typeLabel,
      reason: `炸板${zbc}次 ≥ 2，属于烂板`,
      ruleMatched: '烂板-规则1(zbc≥2)',
    };
  }

  // 算烂板 2：10点后才首封 且 有炸板（zbc ≥ 1）
  if (fbt >= 100000 && zbc >= 1) {
    return {
      ...baseResult,
      isBadBoard: true,
      badBoardType: fallbackBadBoardType ?? 'repeated_open',
      reason: `首封${firstSeal}（10点后）+ 炸板${zbc}次，属于烂板`,
      ruleMatched: '烂板-规则2(首封≥10点+zbc≥1)',
    };
  }

  // 算烂板 3：末封时间 ≥ 10:30 且 炸板次数 ≥ 1
  if (lbt >= 103000 && zbc >= 1) {
    return {
      ...baseResult,
      isBadBoard: true,
      badBoardType: fallbackBadBoardType ?? 'repeated_open',
      reason: `末封${finalSeal} ≥ 10:30 + 炸板${zbc}次，属于烂板`,
      ruleMatched: '烂板-规则3(末封≥10:30+zbc≥1)',
    };
  }

  // 算烂板 4：尾盘（14:00 后）才回封或不回封
  if ((lbt > 0 && lbt >= 140000) || (lbt === 0 && fbt >= 140000)) {
    return {
      ...baseResult,
      isBadBoard: true,
      badBoardType: 'late_close',
      reason: `尾盘${lbt > 0 ? finalSeal : firstSeal}才${lbt > 0 ? '回封' : '封板'}，属于烂板`,
      ruleMatched: '烂板-规则4(尾盘)',
    };
  }

  // 兜底：有炸板但未命中以上 → 按烂板处理（更保守）
  return {
    ...baseResult,
    isBadBoard: true,
    badBoardType: fallbackBadBoardType ?? 'repeated_open',
    reason: `炸板${zbc}次（兜底判定为烂板）`,
    ruleMatched: '烂板-兜底',
  };
}

/** 兼容旧调用：从 PredictedStock 判断烂板（不推荐使用，会因 highLimitTime 字段错误导致误判）*/
export function judgeBadBoard(stock: PredictedStock): BadBoardJudgeResult {
  const { openBoardCount, badBoardType, highLimitTime = '09:30' } = stock;

  // 炸板次数为 0 → 不是烂板
  if (openBoardCount <= 0) {
    return {
      isBadBoard: false,
      firstSealTime: highLimitTime,
      finalSealTime: highLimitTime,
      openBoardCount: 0,
      reason: '炸板次数为0，强势封板',
      ruleMatched: '兼容-非烂板',
    };
  }

  // 解析封板时间
  const [hourStr, minStr] = highLimitTime.split(':');
  const sealHour = parseInt(hourStr || '0', 10);
  const sealMin = parseInt(minStr || '0', 10);
  const sealMinutes = sealHour * 60 + sealMin;

  // 10:00 前封板且炸板次数 < 2 → 不是烂板（强势快速回封）
  if (sealMinutes < 10 * 60 && openBoardCount < 2) {
    return {
      isBadBoard: false,
      firstSealTime: highLimitTime,
      finalSealTime: highLimitTime,
      openBoardCount,
      reason: '10点前封板且炸板次数<2，强势快速回封',
      ruleMatched: '兼容-非烂板',
    };
  }

  // 末封时间 < 10:30 → 不是烂板（早盘快速回封）
  if (sealMinutes < 10 * 60 + 30) {
    return {
      isBadBoard: false,
      firstSealTime: highLimitTime,
      finalSealTime: highLimitTime,
      openBoardCount,
      reason: '10:30前完成回封，早盘强势回封',
      ruleMatched: '兼容-非烂板',
    };
  }

  // 14:00 后才回封 → 烂板（尾盘偷袭）
  if (sealMinutes >= 14 * 60) {
    return {
      isBadBoard: true,
      firstSealTime: highLimitTime,
      finalSealTime: highLimitTime,
      openBoardCount,
      badBoardType,
      reason: '14:00后才回封，属于尾盘偷袭式烂板',
      ruleMatched: '兼容-烂板-尾盘',
    };
  }

  // 末封时间 ≥ 10:30 且炸板次数 ≥ 1 → 烂板
  if (openBoardCount >= 1) {
    return {
      isBadBoard: true,
      firstSealTime: highLimitTime,
      finalSealTime: highLimitTime,
      openBoardCount,
      badBoardType,
      reason: `末封时间${highLimitTime}≥10:30且炸板${openBoardCount}次`,
      ruleMatched: '兼容-烂板',
    };
  }

  return {
    isBadBoard: false,
    firstSealTime: highLimitTime,
    finalSealTime: highLimitTime,
    openBoardCount,
    reason: '不符合烂板条件',
    ruleMatched: '兼容-非烂板',
  };
}

// ========== 核心：执行一次自动学习 ==========

/**
 * 执行一次自动学习
 * @param targetDate T日（弱转强成功日），默认最近交易日
 * @returns 执行结果日志
 */
export async function runAutoLearn(targetDate?: string): Promise<WtsAutoLearnLogEntry> {
  const today = targetDate || getLatestTradingDaySimple();
  const prevDate = getTradingDayOffset(today, -1); // T-1

  const now = new Date();
  const timeStr = `${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6, 8)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const log: WtsAutoLearnLogEntry = {
    time: timeStr,
    queryDate: today,
    prevDate,
    successStockCount: 0,
    successStocks: [],
    lureAdded: 0,
    positiveAdded: 0,
    negativeAdded: 0,
    skipped: 0,
  };

  try {
    // 1. 查询 T-1 日的弱转强成功列表（即"昨日烂板 → 今日转强成功"列表）
    //    注意：fetchWeakToStrongPrediction 的 targetDate 是"今日"，成功列表是昨日烂板→今日转强成功
    //    所以要查 prevDate 的"成功列表"，传 prevDate 作为 targetDate
    const result = await fetchWeakToStrongPrediction(50, 0, false, prevDate);
    let successList = result.successList || [];
    log.successStockCount = successList.length;

    // 二次校验：与页面一票否决完全对齐，防止K线兜底/mock fallback等路径漏网
    const beforeFilterCount = successList.length;
    successList = successList.filter((s) => {
      const v = isVetoed(s);
      return !v.vetoed;
    });
    log.successStockCount = successList.length;
    const filteredOutCount = beforeFilterCount - successList.length;
    if (filteredOutCount > 0 && !log.info) {
      log.info = `二次一票否决过滤 ${filteredOutCount} 只（非主板/ST/小市值/低价等）`;
    }

    if (successList.length === 0) {
      log.info = '弱转强成功列表为空，无需记录';
      addLog(log);
      setLastRun(today);
      return log;
    }

    // 2. 获取T日和T-1日的大盘、板块数据（注意日期归属）
    //    T日数据：所属板块 + 板块涨幅（用于记录T日板块环境）
    //    T-1日数据：炸板率、沪指涨跌幅、涨幅最高板块（用于记录T-1日市场环境）
    let tDayIndustryList: Awaited<ReturnType<typeof fetchIndustryList>> | null = null;
    let tMinus1FriedBoardRate: number | null = null;
    let tMinus1ShIndexChange: number | null = null;
    let tMinus1TopIndustry: { name: string; changePercent: number } | null = null;
    try {
      const [tDayInd, t1Fbr, t1ShIdx, t1Ind] = await Promise.all([
        fetchIndustryList().catch(() => []),
        fetchHistoryFriedBoardRate(prevDate),
        fetchHistoryShIndexChange(prevDate),
        fetchHistoryIndustryList(prevDate),
      ]);
      tDayIndustryList = tDayInd;
      tMinus1FriedBoardRate = t1Fbr;
      tMinus1ShIndexChange = t1ShIdx;
      tMinus1TopIndustry = t1Ind.length > 0
        ? { name: t1Ind[0].name, changePercent: t1Ind[0].changePercent }
        : null;
    } catch {
      // 忽略，数据缺失时用默认值
    }

    // 3. 拉取 T-1 日涨停池，用于每只股票的烂板判断（真实 fbt/lbt/zbc）
    let tMinus1ZTPool: EastmoneyZTPoolItem[] = [];
    try {
      const ztData = await fetchEastmoneyZTPool(prevDate);
      tMinus1ZTPool = ztData?.pool ?? [];
    } catch {
      // 失败则回退到基于 PredictedStock 的兼容判断
    }
    const tMinus1ZTMap = new Map<string, EastmoneyZTPoolItem>();
    for (const item of tMinus1ZTPool) {
      tMinus1ZTMap.set(item.c, item);
    }

    // 4. 获取每只股票T日（today）的收盘涨跌幅，并按规则分类
    const tasks = successList.slice(0, 30).map(async (stock) => {
      try {
        const tDayChange = await getDayChangePercent(stock.code, today);

        // 判断 T-1 日是否是烂板：优先用 T-1 日涨停池的真实 fbt/lbt/zbc 判断
        // 这样保证与页面筛选使用同一套烂板规则（isWeakToStrongBadBoard 的严格版本）
        const tMinus1Item = tMinus1ZTMap.get(stock.code);
        let badBoardJudge: BadBoardJudgeResult;
        if (tMinus1Item) {
          // 使用 T-1 日涨停池真实数据判断（推荐路径）
          badBoardJudge = judgeBadBoardFromZTPool(tMinus1Item, stock.badBoardType);
        } else {
          // 兜底：用 PredictedStock 兼容判断（T-1 日涨停池查不到时的 fallback）
          badBoardJudge = judgeBadBoard(stock);
          badBoardJudge.reason += '（T-1日涨停池未命中，兼容判断）';
        }

        // 严格顺序：先判断烂板，烂板 → 诱多；非烂板才看 T 日涨幅
        let label: WeakCaseLabel;
        if (badBoardJudge.isBadBoard) {
          // T-1日是烂板 → 诱多案例
          label = 'lure';
        } else if (tDayChange > 1) {
          // T-1日不是烂板 且 T日涨幅>1% → 正样本
          label = 'positive';
        } else {
          // T-1日不是烂板 且 T日涨幅≤1% → 负样本
          label = 'negative';
        }

        // 查找股票T日所属板块的涨幅（T日的板块数据）
        let industryChange = 0;
        if (stock.industry && tDayIndustryList) {
          const matched = tDayIndustryList.find(
            (ind) =>
              ind.name === stock.industry ||
              stock.industry.includes(ind.name) ||
              ind.name.includes(stock.industry),
          );
          if (matched) industryChange = matched.changePercent;
        }

        log.successStocks.push({
          code: stock.code,
          name: stock.name,
          tDayChange,
          label,
          isBadBoard: badBoardJudge.isBadBoard,
          openBoardCount: badBoardJudge.openBoardCount,
          firstSealTime: badBoardJudge.firstSealTime,
          finalSealTime: badBoardJudge.finalSealTime,
          badBoardType: stock.badBoardType,
          badBoardReason: badBoardJudge.reason,
          badBoardRule: badBoardJudge.ruleMatched,
          badBoardJudgeSource: tMinus1Item ? 'T-1日涨停池' : 'PredictedStock兼容',
        });

        // 构造完整案例数据
        const caseItem = await buildCase({
          stock,
          tMinus1Date: prevDate,
          tDate: today,
          tDayChange,
          label,
          badBoardJudge,
            industryChangePercent: industryChange,
          friedBoardRate: tMinus1FriedBoardRate,
          shIndexChange: tMinus1ShIndexChange,
          topIndustryName: tMinus1TopIndustry?.name || '',
          topIndustryChange: tMinus1TopIndustry?.changePercent || 0,
        });

        const added = addCase(caseItem);
        if (added) {
          if (label === 'lure') log.lureAdded++;
          else if (label === 'positive') log.positiveAdded++;
          else log.negativeAdded++;
        } else {
          log.skipped++;
        }
      } catch (err) {
        log.successStocks.push({
          code: stock.code,
          name: stock.name,
          tDayChange: 0,
          label: 'negative',
          isBadBoard: false,
          openBoardCount: 0,
          firstSealTime: '--:--',
          finalSealTime: '--:--',
          badBoardType: 'failed_close',
          badBoardReason: '获取T日涨跌幅失败，默认归入负样本',
          badBoardRule: '异常兜底',
        });
        log.skipped++;
      }
    });

    // 并发执行，限制在 5 个一批
    const concurrency = 5;
    for (let i = 0; i < tasks.length; i += concurrency) {
      await Promise.all(tasks.slice(i, i + concurrency));
    }
  } catch (err) {
    log.error = err instanceof Error ? err.message : String(err);
  }

  addLog(log);
  setLastRun(today);
  return log;
}

// ========== 案例数据构造 ==========

interface BuildCaseInput {
  stock: PredictedStock;
  tMinus1Date: string;
  tDate: string;
  tDayChange: number;
  label: WeakCaseLabel;
  badBoardJudge: BadBoardJudgeResult;
  industryChangePercent: number;
  friedBoardRate: number | null;
  shIndexChange: number | null;
  topIndustryName: string;
  topIndustryChange: number;
}

async function buildCase(input: BuildCaseInput): Promise<WeakToStrongCase> {
  const {
    stock,
    tMinus1Date,
    tDate,
    tDayChange,
    label,
    badBoardJudge,
    industryChangePercent,
    friedBoardRate,
    shIndexChange,
    topIndustryName,
    topIndustryChange,
  } = input;

  const code = stock.code;

  // 1. 获取日K线（T-5 到 T，共6根）
  const kline6d = await get6dKline(code, tDate);

  // 2. 获取分时数据
  const [intradayT, intradayTMinus1] = await Promise.all([
    fetchIntraday(code, formatDateForIntraday(tDate)).catch(() => []),
    fetchIntraday(code, formatDateForIntraday(tMinus1Date)).catch(() => []),
  ]);

  return {
    id: caseId(code, tDate),
    code,
    name: stock.name,
    date: tDate,
    tMinus1Date,
    tDayChangePercent: tDayChange,
    label,
    kline6d,
    intradayT,
    intradayTMinus1,
    industryName: stock.industry || '',
    industryChangePercent,
    friedBoardRate,
    shIndexChange,
    topIndustryName,
    topIndustryChange,
    strengthenType: stock.strengthenType,
    badBoardJudge,
    features: {
      turnoverRate: stock.turnoverRate || 0,
      volumeRatio: stock.volumeRatio || 0,
      openBoardCount: stock.openBoardCount || 0,
      floatMarketCap: stock.floatMarketCap || 0,
      currentPrice: stock.currentPrice || 0,
      badBoardType: stock.badBoardType,
      consecutiveBoards: stock.consecutiveBoards || 0,
      highLimitTime: stock.highLimitTime,
    },
    collectedAt: Date.now(),
  };
}

async function get6dKline(code: string, endDate: string): Promise<CaseKlineItem[]> {
  const dates: string[] = [];
  for (let i = 5; i >= 0; i--) {
    dates.push(getTradingDayOffset(endDate, -i));
  }
  const kline = await fetchKline(code);
  const result: CaseKlineItem[] = [];
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i].replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
    const k = kline.find((item) => item.date === d);
    const prev = i > 0 ? result[i - 1] : null;
    const changePercent =
      prev && prev.close > 0 ? ((k?.close ?? 0) - prev.close) / prev.close * 100 : 0;
    result.push({
      date: d,
      open: k?.open ?? 0,
      close: k?.close ?? 0,
      high: k?.high ?? 0,
      low: k?.low ?? 0,
      volume: k?.volume ?? 0,
      changePercent,
    });
  }
  return result;
}

async function getDayChangePercent(code: string, dateStr: string): Promise<number> {
  const kline = await fetchKline(code);
  const target = kline.find((k) => k.date === formatDateForIntraday(dateStr));
  if (!target) return 0;
  const idx = kline.indexOf(target);
  const prev = kline[idx - 1];
  if (!prev || prev.close <= 0) return 0;
  return ((target.close - prev.close) / prev.close) * 100;
}

// ========== 自动触发检测 ==========

/**
 * 检查是否需要自动执行学习
 * - 今天是交易日（周一到周五）
 * - 当前时间 >= 15:30
 * - 今天还没执行过
 */
export function shouldAutoRun(): boolean {
  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return false; // 周末不执行

  const hours = now.getHours();
  const minutes = now.getMinutes();
  if (hours < 15 || (hours === 15 && minutes < 30)) return false;

  const today = getLatestTradingDaySimple();
  const lastRun = getLastRunDate();
  return lastRun !== today;
}

/** 简化版获取最近交易日（仅基于当前日期，周末回退）*/
function getLatestTradingDaySimple(): string {
  const d = new Date();
  let day = d.getDay();
  while (day === 0 || day === 6) {
    d.setDate(d.getDate() - 1);
    day = d.getDay();
  }
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateForIntraday(dateStr: string): string {
  // YYYYMMDD → YYYY-MM-DD
  return `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
}

// ========== 回溯：批量执行历史日期 ==========

/**
 * 回溯指定日期范围的学习（按顺序执行）
 * @param dates 日期数组 YYYYMMDD，按升序排列（T日）
 * @returns 所有执行日志
 */
export async function runBacktest(dates: string[]): Promise<WtsAutoLearnLogEntry[]> {
  const results: WtsAutoLearnLogEntry[] = [];
  for (const date of dates) {
    const log = await runAutoLearn(date);
    results.push(log);
  }
  return results;
}

// ========== 评分应用：案例特征相似度 ==========

/**
 * 计算候选股票与已收集三类案例的相似度
 * 返回：诱多/正/负样本平均相似度（0-100）
 * 用于在 calcWeakToStrongFailureRisk 中调整风险评分
 */
export function calcCaseSimilarity(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  badBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  consecutiveBoards: number;
}): {
  lureSimilarity: number;
  positiveSimilarity: number;
  negativeSimilarity: number;
  lureCount: number;
  positiveCount: number;
  negativeCount: number;
} {
  const lures = getLureCases();
  const positives = getPositiveCases();
  const negatives = getNegativeCases();

  const lureSim = avgSimilarity(params, lures);
  const positiveSim = avgSimilarity(params, positives);
  const negativeSim = avgSimilarity(params, negatives);

  return {
    lureSimilarity: lureSim,
    positiveSimilarity: positiveSim,
    negativeSimilarity: negativeSim,
    lureCount: lures.length,
    positiveCount: positives.length,
    negativeCount: negatives.length,
  };
}

function avgSimilarity(
  params: {
    turnoverRate: number;
    volumeRatio: number;
    openBoardCount: number;
    floatMarketCap: number;
    badBoardType: string;
    consecutiveBoards: number;
  },
  cases: WeakToStrongCase[],
): number {
  if (cases.length === 0) return 0;
  let total = 0;
  for (const c of cases) {
    const f = c.features;
    // 换手率相似度（权重 25%）
    const hsSim = similarityRatio(params.turnoverRate, f.turnoverRate, 20);
    // 量比相似度（权重 20%）
    const lbSim = similarityRatio(params.volumeRatio, f.volumeRatio, 3);
    // 开板次数相似度（权重 20%）
    const kbSim = similarityRatio(params.openBoardCount, f.openBoardCount, 10);
    // 流通市值相似度（权重 10%）
    const szSim = similarityRatio(params.floatMarketCap, f.floatMarketCap, 200);
    // 烂板类型匹配（权重 15%）
    const typeMatch = params.badBoardType === f.badBoardType ? 1 : 0;
    // 连板数相似度（权重 10%）
    const lbBoardSim = similarityRatio(params.consecutiveBoards, f.consecutiveBoards, 5);

    const sim =
      hsSim * 0.25 +
      lbSim * 0.2 +
      kbSim * 0.2 +
      szSim * 0.1 +
      typeMatch * 0.15 +
      lbBoardSim * 0.1;
    total += Math.max(0, Math.min(100, sim * 100));
  }
  return total / cases.length;
}

function similarityRatio(a: number, b: number, range: number): number {
  if (range <= 0) return 0;
  const diff = Math.abs(a - b);
  return Math.max(0, 1 - diff / range);
}

// ========== 清除所有案例（调试用）已移至文件前部 ==========
