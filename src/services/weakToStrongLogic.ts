// EXPORTS: isWeakToStrongBadBoard, classifyWeakToStrongBadBoardType, filterWeakToStrongBadBoardPool
// 弱转强「烂板」判断逻辑 —— 独立模块
// 核心：股票当天涨停了，但封板不坚决，盘中反复开板
// 关注的是「涨停板内的强弱转换」

import type { EastmoneyZTPoolItem } from '@/services/quoteApi';

/**
 * 判断一只涨停股是否为「烂板」（弱转强语境）
 *
 * 烂板判定标准（以末封时间 lbt 为核心）：
 *   - 末封时间 < 10:30 → 不算烂板（早盘分歧后快速回封，之后封死，强势）
 *   - 末封时间 >= 10:30 且 炸板次数 >= 1 → 烂板
 *   - 炸板次数 = 0 → 不算烂板（一字板/完全没开板）
 *   - 尾盘回封（末封 >= 14:30）→ 算烂板（late_close 类型）
 *
 * 注意：
 *   - 此函数只适用于涨停池中的股票（收盘封住了的）
 *   - 炸板池中的股票（收盘没封住的）走高位炸板路径，不走此烂板判定
 *   - 不依赖 lbc（连板数）字段，炸板池中 lbc 可能为空
 */
export function isWeakToStrongBadBoard(item: EastmoneyZTPoolItem): boolean {
  // 完全没开板 → 不是烂板
  if (!item.zbc || item.zbc === 0) return false;

  // 末封时间存在且 < 10:30 → 早盘分歧后快速回封，之后封死 → 强势，不是烂板
  // 例：宝鼎科技002552，首封9:25，炸板3次，末封10:16 → 不算烂板
  if (item.lbt && item.lbt < 103000) return false;

  // 有开板且末封在 10:30 之后 → 烂板
  return item.zbc >= 1;
}

/**
 * 烂板类型分类
 *   repeated_open  —— 反复开板（炸板次数多，封板不坚决）
 *   late_close     —— 尾盘回封（最后封板时间晚）
 */
export function classifyWeakToStrongBadBoardType(
  item: EastmoneyZTPoolItem,
): 'repeated_open' | 'late_close' {
  // 末封时间在尾盘 → 尾盘回封
  if ((item.lbt ?? 0) >= 140000 || item.fbt >= 140000) return 'late_close';
  // 炸板次数多 → 反复开板
  if (item.zbc >= 3) return 'repeated_open';
  if (item.fbt >= 100000 && item.zbc >= 2) return 'repeated_open';
  // 默认按反复开板处理
  return 'repeated_open';
}

/**
 * 从涨停池中筛选出所有「烂板股」
 */
export function filterWeakToStrongBadBoardPool(
  pool: EastmoneyZTPoolItem[],
): EastmoneyZTPoolItem[] {
  return pool.filter((item) => isWeakToStrongBadBoard(item));
}
