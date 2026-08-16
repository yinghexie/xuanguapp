import { scopedStorage } from '@lark-apaas/client-toolkit-lite';
import { fetchKline, fetchIntraday, fetchFanbaoPrediction, getTradingDayOffset, type FanbaoStock } from './quoteApi';

/**
 * 反包自动学习模块
 * 每个交易日收盘后自动收集反包成功案例，按T日涨幅分类为正/负样本，用于评分优化
 */

// ========== 类型定义 ==========

/** 单根K线数据 */
export interface CaseKlineItem {
  date: string;     // YYYY-MM-DD
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
  changePercent: number;
}

/** 分时数据点 */
export interface CaseIntradayPoint {
  time: string;     // HH:mm
  price: number;
  volume: number;
  avgPrice?: number;
}

/** 反包案例（正样本 / 负样本）*/
export interface FanbaoCase {
  id: string;                 // 唯一标识：code_date
  code: string;               // 股票代码
  name: string;               // 股票名称
  date: string;               // T日日期 YYYYMMDD（再次反包成功日）
  nextDate: string;           // T+1日（用于判断涨跌幅分类）
  nextDayChangePercent: number; // T+1日收盘涨跌幅 %
  label: 'positive' | 'negative'; // 正/负样本
  // K线数据：T-5 到 T日，共6根
  kline6d: CaseKlineItem[];
  // 分时数据
  intradayT: CaseIntradayPoint[];     // T日分时
  intradayTMinus1: CaseIntradayPoint[]; // T-1日分时
  // 板块数据（可选）
  industryName: string;       // 所属板块名称
  industryIntraday: CaseIntradayPoint[]; // 板块指数分时（暂无则为空）
  // 特征快照（用于评分计算时快速比对）
  features: {
    turnoverRate: number;     // 换手率 %
    volumeRatio: number;      // 量比
    openBoardCount: number;   // 开板次数
    floatMarketCap: number;   // 流通市值（亿元）
    currentPrice: number;     // 收盘价
    friedBoardType: 'repeated_open' | 'late_close' | 'failed_close';
    highLimitTime?: string;   // 封板时间
    sealStrength?: number;    // 封板力度
  };
  // 截图（base64，可选，渲染后缓存）
  screenshots?: {
    kline6d?: string;
    intradayT?: string;
    intradayTMinus1?: string;
  };
  collectedAt: number;        // 采集时间戳
}

/** 自动学习执行日志 */
export interface AutoLearnLogEntry {
  time: string;               // 执行时间 YYYY-MM-DD HH:mm
  queryDate: string;          // 查询日期 (T日) YYYYMMDD
  prevDate: string;           // T-1日 YYYYMMDD
  successStockCount: number;  // T-1日反包成功股票数量
  successStocks: Array<{ code: string; name: string; nextDayChange: number; label: 'positive' | 'negative' }>;
  positiveAdded: number;      // 新增正样本数
  negativeAdded: number;      // 新增负样本数
  skipped: number;            // 跳过（已存在）数量
  error?: string;             // 错误信息（真正的异常，如接口失败）
  info?: string;              // 普通信息（如列表为空，属于正常现象）
}

// ========== 存储键 ==========

const POSITIVE_KEY = 'fanbao_positive_cases';
const NEGATIVE_KEY = 'fanbao_negative_cases';
const LAST_RUN_KEY = 'fanbao_autolearn_last_run';
const LOG_KEY = 'fanbao_autolearn_logs';

const MAX_CASES = 200;     // 每个分类最大存储案例数
const MAX_LOGS = 50;       // 最多保留日志条数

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

/**
 * 一票否决校验（与页面筛选逻辑完全对齐）
 * 用于自动学习前的二次校验，防止非主板/ST/小市值/低价股等被错误写入
 */
function isVetoed(stock: FanbaoStock): { vetoed: boolean; reason?: string } {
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
 * 清除指定股票代码的案例（从正/负样本分类中全部移除）
 * @param codes 股票代码数组
 * @returns 各分类删除数量
 */
export function removeCasesByCodes(codes: string[]): { positive: number; negative: number; total: number } {
  const codeSet = new Set(codes.map((c) => c.trim().toUpperCase()));
  let positiveRemoved = 0;
  let negativeRemoved = 0;

  const keys: [('positive' | 'negative'), string][] = [
    ['positive', POSITIVE_KEY],
    ['negative', NEGATIVE_KEY],
  ];

  for (const [label, key] of keys) {
    const list = safeRead<FanbaoCase[]>(key, []);
    const before = list.length;
    const filtered = list.filter((c) => !codeSet.has(c.code.trim().toUpperCase()));
    const removed = before - filtered.length;
    if (removed > 0) safeWrite(key, filtered);
    if (label === 'positive') positiveRemoved = removed;
    else negativeRemoved = removed;
  }

  return {
    positive: positiveRemoved,
    negative: negativeRemoved,
    total: positiveRemoved + negativeRemoved,
  };
}

// ========== 案例 CRUD ==========

export function getPositiveCases(): FanbaoCase[] {
  return safeRead<FanbaoCase[]>(POSITIVE_KEY, []);
}

export function getNegativeCases(): FanbaoCase[] {
  return safeRead<FanbaoCase[]>(NEGATIVE_KEY, []);
}

export function getAutoLearnLogs(): AutoLearnLogEntry[] {
  return safeRead<AutoLearnLogEntry[]>(LOG_KEY, []);
}

export function getLastRunDate(): string | null {
  return safeRead<string | null>(LAST_RUN_KEY, null);
}

function caseId(code: string, date: string): string {
  return `${code}_${date}`;
}

/** 添加案例，自动去重 + 数量限制（FIFO 淘汰旧的）*/
function addCase(caseItem: FanbaoCase, key: string): boolean {
  const list = safeRead<FanbaoCase[]>(key, []);
  if (list.some(c => c.id === caseItem.id)) return false;
  list.push(caseItem);
  if (list.length > MAX_CASES) list.splice(0, list.length - MAX_CASES);
  safeWrite(key, list);
  return true;
}

function addLog(log: AutoLearnLogEntry): void {
  const logs = safeRead<AutoLearnLogEntry[]>(LOG_KEY, []);
  logs.unshift(log);
  if (logs.length > MAX_LOGS) logs.splice(MAX_LOGS);
  safeWrite(LOG_KEY, logs);
}

function setLastRun(dateStr: string): void {
  safeWrite(LAST_RUN_KEY, dateStr);
}

// ========== 核心：执行一次自动学习 ==========

/**
 * 执行一次自动学习
 * @param targetDate T日（再次反包成功日），默认最近交易日
 * @returns 执行结果日志
 */
export async function runAutoLearn(targetDate?: string): Promise<AutoLearnLogEntry> {
  const today = targetDate || getLatestTradingDaySimple();
  const prevDate = getTradingDayOffset(today, -1); // T-1

  const now = new Date();
  const timeStr = `${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6, 8)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const log: AutoLearnLogEntry = {
    time: timeStr,
    queryDate: today,
    prevDate,
    successStockCount: 0,
    successStocks: [],
    positiveAdded: 0,
    negativeAdded: 0,
    skipped: 0,
  };

  try {
    // 1. 查询 T-1 日的反包成功列表（即"再次反包成功"列表）
    //    注意：fetchFanbaoPrediction 的 targetDate 是"今日"，成功列表是昨日反包→今日再次反包成功
    //    所以要查 prevDate 的"成功列表"，传 prevDate 作为 targetDate
    const result = await fetchFanbaoPrediction(50, 0.5, false, prevDate);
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
      log.info = '反包成功列表为空，无需记录';
      addLog(log);
      setLastRun(today);
      return log;
    }

    // 2. 获取每只股票T日（today）的收盘涨跌幅，分类为正/负样本
    const tasks = successList.slice(0, 30).map(async (stock) => {
      try {
        const nextDayChange = await getDayChangePercent(stock.code, today);
        const label: 'positive' | 'negative' = nextDayChange > 1 ? 'positive' : 'negative';

        log.successStocks.push({
          code: stock.code,
          name: stock.name,
          nextDayChange,
          label,
        });

        // 构造完整案例数据
        const caseItem = await buildCase(stock, prevDate, today, nextDayChange, label);

        const key = label === 'positive' ? POSITIVE_KEY : NEGATIVE_KEY;
        const added = addCase(caseItem, key);
        if (added) {
          if (label === 'positive') log.positiveAdded++;
          else log.negativeAdded++;
        } else {
          log.skipped++;
        }
      } catch (err) {
        log.successStocks.push({
          code: stock.code,
          name: stock.name,
          nextDayChange: 0,
          label: 'negative',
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

interface StockLite {
  code: string;
  name: string;
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  currentPrice: number;
  badBoardType?: 'repeated_open' | 'late_close' | 'failed_close';
  strengthenType?: string;
  highLimitTime?: string;
  industry?: string;
}

async function buildCase(
  stock: StockLite,
  tMinus1Date: string,   // 反包炸板日（T-1）
  tDate: string,         // 再次反包成功日（T）
  nextDayChange: number, // T+1 日涨跌幅
  label: 'positive' | 'negative',
): Promise<FanbaoCase> {
  const code = stock.code;

  // 1. 获取日K线（T-5 到 T，共6根）
  const kline6d = await get6dKline(code, tDate);

  // 2. 获取分时数据
  const [intradayT, intradayTMinus1] = await Promise.all([
    fetchIntraday(code, formatDateForIntraday(tDate)).catch(() => []),
    fetchIntraday(code, formatDateForIntraday(tMinus1Date)).catch(() => []),
  ]);

  const friedBoardType = (stock.badBoardType || 'failed_close') as 'repeated_open' | 'late_close' | 'failed_close';

  return {
    id: caseId(code, tDate),
    code,
    name: stock.name,
    date: tDate,
    nextDate: getTradingDayOffset(tDate, 1),
    nextDayChangePercent: nextDayChange,
    label,
    kline6d,
    intradayT,
    intradayTMinus1,
    industryName: stock.industry || '',
    industryIntraday: [],
    features: {
      turnoverRate: stock.turnoverRate || 0,
      volumeRatio: stock.volumeRatio || 0,
      openBoardCount: stock.openBoardCount || 0,
      floatMarketCap: stock.floatMarketCap || 0,
      currentPrice: stock.currentPrice || 0,
      friedBoardType,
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
    const k = kline.find(item => item.date === d);
    const prev = i > 0 ? result[i - 1] : null;
    const changePercent = prev && prev.close > 0
      ? ((k?.close ?? 0) - prev.close) / prev.close * 100
      : 0;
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
  const target = kline.find(k => k.date === formatDateForIntraday(dateStr));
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

// ========== 评分应用：案例特征相似度 ==========

/**
 * 计算候选股票与已收集案例的相似度
 * 返回：正样本平均相似度、负样本平均相似度（0-100）
 * 用于在 calcFanbaoFailureRisk 中调整风险评分
 */
export function calcCaseSimilarity(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  friedBoardType: 'repeated_open' | 'late_close' | 'failed_close';
}): { positiveSimilarity: number; negativeSimilarity: number; positiveCount: number; negativeCount: number } {
  const positives = getPositiveCases();
  const negatives = getNegativeCases();

  const positiveSim = avgSimilarity(params, positives);
  const negativeSim = avgSimilarity(params, negatives);

  return {
    positiveSimilarity: positiveSim,
    negativeSimilarity: negativeSim,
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
    friedBoardType: string;
  },
  cases: FanbaoCase[],
): number {
  if (cases.length === 0) return 0;
  let total = 0;
  for (const c of cases) {
    const f = c.features;
    // 换手率相似度（权重 30%）
    const hsSim = similarityRatio(params.turnoverRate, f.turnoverRate, 20);
    // 量比相似度（权重 25%）
    const lbSim = similarityRatio(params.volumeRatio, f.volumeRatio, 3);
    // 开板次数相似度（权重 25%）
    const kbSim = similarityRatio(params.openBoardCount, f.openBoardCount, 10);
    // 流通市值相似度（权重 10%）
    const szSim = similarityRatio(params.floatMarketCap, f.floatMarketCap, 200);
    // 炸板类型匹配（权重 10%）
    const typeMatch = params.friedBoardType === f.friedBoardType ? 1 : 0;

    const sim = hsSim * 0.3 + lbSim * 0.25 + kbSim * 0.25 + szSim * 0.1 + typeMatch * 0.1;
    total += Math.max(0, Math.min(100, sim * 100));
  }
  return total / cases.length;
}

function similarityRatio(a: number, b: number, range: number): number {
  if (range <= 0) return 0;
  const diff = Math.abs(a - b);
  return Math.max(0, 1 - diff / range);
}

// ========== 清除所有案例（调试用）==========
export function clearAllCases(): void {
  scopedStorage.removeItem(POSITIVE_KEY);
  scopedStorage.removeItem(NEGATIVE_KEY);
  scopedStorage.removeItem(LAST_RUN_KEY);
  scopedStorage.removeItem(LOG_KEY);
}
