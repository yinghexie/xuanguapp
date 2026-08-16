// EXPORTS: isFanbaoFriedBoard, classifyFanbaoFriedBoardType, filterFanbaoCandidatesFromRealtime
// 反包炸板判断逻辑 —— 独立模块
// 核心：股票当天尝试反包涨停，但收盘没有封住（收盘价 < 涨停价）
// 与弱转强烂板完全不同：弱转强看"涨停板内的强弱"，反包炸板看"结果有没有封住"

import type { EastmoneyZTPoolItem, TencentRealtime } from '@/services/quoteApi';

/**
 * 从涨停池中提取股票代码 → 行业板块名称的映射
 * 东方财富涨停池 hybk 字段存的就是中文行业板块名称（如"半导体""医药商业"）
 */
export function buildIndustryMap(pools: EastmoneyZTPoolItem[][]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const pool of pools) {
    for (const item of pool) {
      if (item.hybk && !map[item.c]) {
        map[item.c] = item.hybk;
      }
    }
  }
  return map;
}

/**
 * 判断一只股票是否为「反包炸板」
 *
 * 反包炸板的唯一判断标准：
 *   1. 盘中触及过涨停价（有反包动作，存在于涨停池或历史有涨停记录）
 *   2. 收盘价 < 涨停价（收盘没封住）
 *
 * 注意：
 *   - 涨停池中的股票都是收盘封住涨停的，因此「已经在涨停池里的 = 没炸板」
 *   - 真炸板的股票不会出现在涨停池中，需要从实时行情中判断
 *
 * @param currentPrice  当前收盘价
 * @param highLimitPrice 涨停价
 * @param highPrice   当日最高价（用于确认曾触及涨停）
 */
export function isFanbaoFriedBoard(
  currentPrice: number,
  highLimitPrice: number,
  highPrice: number,
): boolean {
  // 曾触及涨停（最高价 >= 涨停价 * 0.995，允许微小误差）
  const touchedLimit = highPrice >= highLimitPrice * 0.995;
  // 收盘未封住（收盘价 < 涨停价 * 0.995）
  const notClosed = currentPrice < highLimitPrice * 0.995;
  return touchedLimit && notClosed;
}

/**
 * 反包炸板类型分类（基于收盘涨幅相对涨停价的差距）
 *   failed_close   —— 未能回封（收盘涨幅离涨停差距较大，≥ 2%）
 *   repeated_open  —— 反复开板（收盘接近涨停但没封住，差距 < 2%）
 *   late_close     —— 尾盘回封（极少数情况：收盘刚好封住，不应被判为炸板）
 */
export function classifyFanbaoFriedBoardType(
  currentPrice: number,
  highLimitPrice: number,
): 'failed_close' | 'repeated_open' | 'late_close' {
  const gapPercent = ((highLimitPrice - currentPrice) / highLimitPrice) * 100;
  if (gapPercent >= 2) return 'failed_close';
  if (gapPercent > 0) return 'repeated_open';
  return 'late_close'; // 封住了的（理论上不会走这个分支）
}

/**
 * 从今日涨停池 + 实时行情 反向筛选「反包炸板股」
 *
 * 逻辑：
 *   - 涨停池中包含了「今日曾经涨停」的所有股票（包括封死的和反复开板最终封住的）
 *   - 真炸板 = 曾经在涨停池出现过（或在池内但炸板次数 > 0），且实时行情显示收盘 < 涨停价
 *   - 由于东方财富涨停池只包含收盘封住的股票，真炸板股可能不在池内；
 *     但炸板后又回封的（有开板记录）会在池内且 zbc > 0。
 *   - 严格判定需要结合实时行情的最高价（high）和涨停价（highLimit）。
 *
 * 此函数从「曾在涨停池且有炸板记录」的股票中，用实时行情确认是否收盘没封住。
 *
 * @param poolToday    今日涨停池
 * @param poolT1       T-1 日涨停池（启动板来源，反包需要有前涨停）
 * @param poolT        T 日涨停池（断板日必须不在池内 = 连板排除）
 * @param realtimeMap  实时行情，用于确认当前价是否 < 涨停价
 */
export function filterFanbaoCandidatesFromZTPool(
  poolToday: EastmoneyZTPoolItem[],
  poolT1: EastmoneyZTPoolItem[],
  poolT: EastmoneyZTPoolItem[],
  realtimeMap: Record<string, TencentRealtime>,
): Array<{ code: string; item?: EastmoneyZTPoolItem; realtime?: TencentRealtime; industry: string }> {
  const t1Codes = new Set(poolT1.map((p) => p.c));
  const tCodes = new Set(poolT.map((p) => p.c));
  const industryMap = buildIndustryMap([poolToday, poolT1, poolT]);

  const results: Array<{ code: string; item?: EastmoneyZTPoolItem; realtime?: TencentRealtime; industry: string }> = [];

  // 从涨停池中有开板记录的股票里筛（zbc > 0 = 炸过板）
  for (const item of poolToday) {
    if (item.lbc !== 1) continue;            // 必须首板（反包性质）
    if (item.zbc < 1) continue;              // 至少开过一次板
    if (tCodes.has(item.c)) continue;        // 昨日也涨停 → 连板，不是断板反包
    if (!t1Codes.has(item.c)) continue;      // 前日没涨停 → 没有启动板

    const rt = realtimeMap[item.c];
    // 有实时行情时，用收盘价严格判断是否真炸板
    if (rt) {
      if (!isFanbaoFriedBoard(rt.current, rt.highLimit, rt.high)) continue;
    }
    // 无实时行情时，保守用炸板次数 >= 2 近似（多次开板→大概率没封住或封得不牢靠）
    else if (item.zbc < 2) {
      continue;
    }

    const industry = item.hybk || industryMap[item.c] || '';
    results.push({ code: item.c, item, realtime: rt, industry });
  }

  return results;
}

/**
 * 从昨日涨停池 + 今日实时行情 找出「反包炸板成功」的股票
 *   即：昨日反包炸板（收盘没封住） + 今日涨停封住了 = 再次反包成功
 *
 * @param poolT2       T-2 日涨停池（启动板）
 * @param poolT1       T-1 日涨停池（用于排除连板）
 * @param poolToday    今日涨停池（今日封住涨停的）
 * @param realtimeT1   T-1 日的收盘行情（用于确认 T-1 是真炸板）
 *                     注意：实际场景需要 T-1 日的历史行情，这里通过接口传入
 */
export function filterFanbaoSuccessFromRealtime(
  poolT2: EastmoneyZTPoolItem[],
  poolT1: EastmoneyZTPoolItem[],
  poolToday: EastmoneyZTPoolItem[],
  realtimeT1: Record<string, { current: number; highLimit: number; high: number }>,
): EastmoneyZTPoolItem[] {
  const t2Codes = new Set(poolT2.map((p) => p.c));
  const t1Codes = new Set(poolT1.map((p) => p.c));

  return poolToday.filter((item) => {
    // 条件1：大前日有涨停（启动板）
    if (!t2Codes.has(item.c)) return false;
    // 条件2：前日未涨停（断板）—— 注意这里 T-1 是炸板日，不是涨停日
    //   反包炸板日不会出现在涨停池中（因为没封住），所以不在 poolT1 里 = 断板
    if (t1Codes.has(item.c)) return false;
    // 条件3：昨日（T-1）是真炸板（收盘 < 涨停价）
    const rt = realtimeT1[item.c];
    if (!rt) return false;
    if (!isFanbaoFriedBoard(rt.current, rt.highLimit, rt.high)) return false;
    // 条件4：今日涨停封住（已在 poolToday 里，天然满足）
    return true;
  });
}
