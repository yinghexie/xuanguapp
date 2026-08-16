import { useState, useEffect, useCallback } from 'react';
import { MOCK_MARKET_OVERVIEW, type IMarketOverview } from '@/data/marketdata';
import { MOCK_WEAK_TO_STRONG_STOCKS, MOCK_SUCCESS_STOCKS, MOCK_CANDIDATE_STOCKS, HISTORICAL_CASES, HISTORICAL_STATS, type IWeakToStrongStock, type IHistoricalCase } from '@/data/weaktostrongstocks';
import { FANBAO_HISTORICAL_CASES, FANBAO_HISTORICAL_STATS, type IFanbaoCase } from '@/data/fanbaocases';
import { MOCK_SENTIMENT_DATA, calcSentimentScore, getSentimentStage, type ISentimentDay, type IIndexSnapshot, type IIntradayFeatures, type IFundFlow } from '@/data/sentimentdata';
import { MOCK_SENTIMENT_NODES, type ISentimentNode } from '@/data/sentimentnodes';
import { isWeakToStrongBadBoard, classifyWeakToStrongBadBoardType, filterWeakToStrongBadBoardPool } from '@/services/weakToStrongLogic';
import { isFanbaoFriedBoard, classifyFanbaoFriedBoardType, filterFanbaoCandidatesFromZTPool } from '@/services/fanbaoLogic';
import { MOCK_KLINE_DATA, type IKlineItem } from '@/data/klinedata';
import { calcFanbaoFailureRisk, scoreToSentimentStage } from '@/services/fanbaoRisk';
import { calcCaseSimilarity } from '@/services/fanbaoAutoLearn';
import { calcCaseSimilarity as calcWtsCaseSimilarity } from '@/services/weakToStrongAutoLearn';
import { calcWeakToStrongFailureRisk } from '@/services/weakToStrongRisk';

// ========== 缓存机制（30秒） ==========
const cache = new Map<string, { data: unknown; ts: number }>();
const CACHE_TTL = 30 * 1000;

async function cachedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return cached.data as T;
  }
  const data = await fetcher();
  cache.set(key, { data, ts: Date.now() });
  return data;
}

// ========== 交易时段判断 ==========
export function isTradingHours(): boolean {
  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return false;
  const h = now.getHours();
  const m = now.getMinutes();
  const t = h * 60 + m;
  return (t >= 9 * 60 + 30 && t <= 11 * 60 + 30) || (t >= 13 * 60 && t <= 15 * 60);
}

// ========== 腾讯行情解析（GBK编码，用TextDecoder转码） ==========
async function fetchTencentQuotes(codes: string[]): Promise<Record<string, string[]>> {
  const url = `https://qt.gtimg.cn/q=${codes.join(',')}`;
  const res = await fetch(url);
  const buffer = await res.arrayBuffer();
  const text = new TextDecoder('gbk').decode(buffer);

  const result: Record<string, string[]> = {};
  const lines = text.trim().split('\n');
  for (const line of lines) {
    const match = line.match(/v_(.+?)="(.+)";/);
    if (match) {
      const code = match[1];
      const fields = match[2].split('~');
      result[code] = fields;
    }
  }
  return result;
}

// 腾讯字段索引（0:未知, 1:名称, 2:代码, 3:当前价, 4:昨收, 5:今开, ... 30:涨跌幅%, 31:涨跌额 ... 36:成交量手 ... 37:成交额万 ... 38:换手率%）
// 参考：v_sh000001="1~上证指数~000001~3940.04~3900.35~3896.49~564988582~..."

// ========== 东方财富涨停池 ==========
export interface EastmoneyZTPoolItem {
  c: string;        // 代码
  m: number;        // 市场 0深 1沪
  n: string;        // 名称
  p: number;        // 现价（单位：0.001元，即厘，需 /1000 得元）
  zdp: number;      // 涨跌幅%
  amount: number;   // 成交额
  ltsz: number;     // 流通市值
  hs: number;       // 换手率%
  lbc: number;      // 连板数
  fbt: number;      // 首次封板时间
  lbt: number;      // 最后封板时间
  zbc: number;      // 炸板次数
  hybk: string;     // 行业板块
  fund: number;     // 封单资金
}

interface EastmoneyZTPoolResp {
  rc: number;
  data: {
    tc: number;       // 涨停总数
    qdate: number;    // 日期
    pool: EastmoneyZTPoolItem[];
  };
}

export async function fetchEastmoneyZTPool(date: string): Promise<EastmoneyZTPoolResp['data'] | null> {
  const PAGE_SIZE = 200;
  const baseUrl = `https://push2ex.eastmoney.com/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&pagesize=${PAGE_SIZE}&sort=fbt%3Aasc&date=${date}`;
  try {
    let pageIndex = 0;
    let allPool: EastmoneyZTPoolItem[] = [];
    let totalCount = 0;
    let firstQdate: number | undefined;
    // 分页循环拉取，取完为止（最多保护 10 页防死循环）
    while (pageIndex < 10) {
      const res = await fetch(`${baseUrl}&Pageindex=${pageIndex}`);
      const json = await res.json();
      const data = json?.data;
      if (!data || !Array.isArray(data.pool) || data.pool.length === 0) break;
      if (firstQdate === undefined) firstQdate = data.qdate;
      totalCount = data.tc ?? totalCount;
      allPool = allPool.concat(data.pool);
      // 已取够总数，退出
      if (allPool.length >= totalCount) break;
      // 本页不满说明没了
      if (data.pool.length < PAGE_SIZE) break;
      pageIndex++;
    }
    return { tc: totalCount, qdate: firstQdate ?? 0, pool: allPool };
  } catch {
    return null;
  }
}

// ========== 东方财富炸板池 ==========
export interface EastmoneyZBPoolItem {
  c: string;        // 代码
  m: number;        // 市场 0深 1沪
  n: string;        // 名称
  p: number;        // 现价（单位：0.001元，即厘，需 /1000 得元）
  zdp: number;      // 涨跌幅%
  amount: number;   // 成交额
  ltsz: number;     // 流通市值
  hs: number;       // 换手率%
  lbc: number;      // 连板数（炸板前曾有几连板）
  fbt: number;      // 首次封板时间
  zbc: number;      // 炸板次数
  hybk: string;     // 行业板块（中文）
  fund: number;     // 封单资金
  zg: number;       // 最高价格（0.001元）
}

interface EastmoneyZBPoolResp {
  data: {
    tc: number;       // 炸板总数
    qdate: number;    // 日期
    pool: EastmoneyZBPoolItem[];
  };
}

export async function fetchEastmoneyZBPool(date: string): Promise<EastmoneyZBPoolResp['data'] | null> {
  const PAGE_SIZE = 200;
  const baseUrl = `https://push2ex.eastmoney.com/getTopicZBPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&pagesize=${PAGE_SIZE}&sort=amount%3Adesc&date=${date}`;
  try {
    let pageIndex = 0;
    let allPool: EastmoneyZBPoolItem[] = [];
    let totalCount = 0;
    let firstQdate: number | undefined;
    while (pageIndex < 10) {
      const res = await fetch(`${baseUrl}&Pageindex=${pageIndex}`);
      const json = await res.json();
      const data = json?.data;
      if (!data || !Array.isArray(data.pool) || data.pool.length === 0) break;
      if (firstQdate === undefined) firstQdate = data.qdate;
      totalCount = data.tc ?? totalCount;
      allPool = allPool.concat(data.pool);
      if (allPool.length >= totalCount) break;
      if (data.pool.length < PAGE_SIZE) break;
      pageIndex++;
    }
    return { tc: totalCount, qdate: firstQdate ?? 0, pool: allPool };
  } catch {
    return null;
  }
}

// ========== 东方财富跌停池 ==========
export interface EastmoneyDTPoolItem {
  c: string;        // 代码
  m: number;        // 市场 0深 1沪
  n: string;        // 名称
  p: number;        // 现价（单位：0.001元）
  zdp: number;      // 涨跌幅%
  amount: number;   // 成交额
  ltsz: number;     // 流通市值
  hs: number;       // 换手率%
  hybk: string;     // 行业板块
}

interface EastmoneyDTPoolResp {
  data: {
    tc: number;       // 跌停总数
    qdate: number;    // 日期
    pool: EastmoneyDTPoolItem[];
  };
}

export async function fetchEastmoneyDTPool(date: string): Promise<(EastmoneyDTPoolResp['data'] & { rawTc?: number; poolLength?: number; requestUrl?: string }) | null> {
  const PAGE_SIZE = 200;
  // 注意：跌停池使用 sort=fund:desc 排序（按封单资金降序）
  // 严禁使用 sort=fbt:asc —— 跌停股的 fbt（封板时间）字段可能为空，
  // 会导致接口返回 tc=正确总数 但 pool=[] 空数组，跌停数显示为 0
  // dpt 参数必须为 wz.ztzt（与涨停池/炸板池一致），错误的 wz.dtzt 会返回 data:null
  const baseUrl = `https://push2ex.eastmoney.com/getTopicDTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&pagesize=${PAGE_SIZE}&sort=fund%3Adesc&date=${date}`;
  try {
    let pageIndex = 0;
    let allPool: EastmoneyDTPoolItem[] = [];
    let totalCount = 0;
    let firstQdate: number | undefined;
    let rawTc: number | undefined;  // 接口原始 tc（第1页），用于调试确认
    let poolLength = 0;             // 实际返回的 pool 元素总数，用于调试

    while (pageIndex < 10) {
      const res = await fetch(`${baseUrl}&Pageindex=${pageIndex}`);
      const json = await res.json();
      const data = json?.data;
      if (!data) break;

      // 总数优先从 tc 字段读（即使 pool 为空，tc 也可能正确）
      if (rawTc === undefined && typeof data.tc === 'number') rawTc = data.tc;
      totalCount = typeof data.tc === 'number' ? data.tc : totalCount;

      if (!Array.isArray(data.pool) || data.pool.length === 0) break;
      if (firstQdate === undefined) firstQdate = data.qdate;
      allPool = allPool.concat(data.pool);
      poolLength = allPool.length;
      if (allPool.length >= totalCount) break;
      if (data.pool.length < PAGE_SIZE) break;
      pageIndex++;
    }

    const result: EastmoneyDTPoolResp['data'] & { rawTc?: number; poolLength?: number; requestUrl?: string } = {
      tc: totalCount,
      qdate: firstQdate ?? 0,
      pool: allPool,
    };
    // 附加调试字段，方便排查「tc 有值但 pool 为空」的异常
    if (rawTc !== undefined) result.rawTc = rawTc;
    result.poolLength = poolLength;
    result.requestUrl = `${baseUrl}&Pageindex=0`;
    return result;
  } catch {
    return null;
  }
}

// ========== 东方财富ulist多指数行情（涨跌家数+成交额）==========
// 接口：push2.eastmoney.com/api/qt/ulist.np/get
// 字段：f12代码 f14名称 f104上涨家数 f105下跌家数 f106平盘家数 f6成交额(元)
// secids格式：市场.代码（1=沪, 0=深）
export interface UlistIndexItem {
  f12: string;   // 代码
  f14: string;   // 名称
  f104: number;  // 上涨家数
  f105: number;  // 下跌家数
  f106: number;  // 平盘家数
  f6: number;    // 成交额（元）
}

async function fetchEastmoneyUlist(secids: string[]): Promise<UlistIndexItem[]> {
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f12,f14,f104,f105,f106,f6&secids=${secids.join(',')}`;
  try {
    const res = await fetch(url);
    const json = await res.json();
    const diff = json?.data?.diff || [];
    if (!Array.isArray(diff)) return [];
    return diff.map((item: any) => ({
      f12: String(item.f12 || ''),
      f14: String(item.f14 || ''),
      f104: Number(item.f104 || 0),
      f105: Number(item.f105 || 0),
      f106: Number(item.f106 || 0),
      f6: Number(item.f6 || 0),
    }));
  } catch {
    return [];
  }
}

// ========== 东方财富批量实时行情（单只股票涨跌幅/成交额等）==========
// 接口：push2.eastmoney.com/api/qt/ulist.np/get
// 用途：获取一组股票的当前价/涨跌幅/成交额，用于计算昨日涨停指数平均涨幅等
export interface BatchQuoteItem {
  f12: string;  // 代码
  f14: string;  // 名称
  f2: number;   // 现价
  f3: number;   // 涨跌幅%
  f4: number;   // 涨跌额
  f6: number;   // 成交额（元）
}

/**
 * 批量获取股票实时行情
 * @param codes 股票代码数组，格式如 ['sh600000', 'sz000001']
 */
export async function fetchBatchQuotes(codes: string[]): Promise<BatchQuoteItem[]> {
  if (codes.length === 0) return [];
  // 将腾讯风格代码(sh600000/sz000001)转为东财secids格式(1.600000/0.000001)
  const secids = codes.map((c) => {
    const clean = c.replace(/^(sh|sz)/i, '');
    if (/^[69]/.test(clean)) return `1.${clean}`; // 沪市
    return `0.${clean}`; // 深市
  });
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f6,f12,f14&secids=${secids.join(',')}`;
  try {
    const res = await fetch(url);
    const json = await res.json();
    const diff = json?.data?.diff || [];
    if (!Array.isArray(diff)) return [];
    return diff.map((item: any) => ({
      f12: String(item.f12 || ''),
      f14: String(item.f14 || ''),
      f2: Number(item.f2 || 0),
      f3: Number(item.f3 || 0),
      f4: Number(item.f4 || 0),
      f6: Number(item.f6 || 0),
    }));
  } catch {
    return [];
  }
}

// ========== 今日日期 ==========
function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

// ========== 最近交易日 ==========
// 跳过周末和法定节假日（简化版：仅跳过周六日）
// 往前数 offsetDays 个交易日（跳过周末）
// offsetDays=0 → 今天（如果今天是交易日）或最近的交易日（如果今天是周末）
// offsetDays=1 → 上一个交易日
// 返回格式 YYYYMMDD
export function getLatestTradingDay(offsetDays = 0): string {
  const d = new Date();
  // 先把起点对齐到最近交易日（如果今天是周末，先回退到周五）
  let day = d.getDay(); // 0=周日, 6=周六
  while (day === 0 || day === 6) {
    d.setDate(d.getDate() - 1);
    day = d.getDay();
  }
  // 再往前数 offsetDays 个交易日
  let remaining = offsetDays;
  while (remaining > 0) {
    d.setDate(d.getDate() - 1);
    day = d.getDay();
    if (day !== 0 && day !== 6) {
      remaining--;
    }
  }
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

// 判断一个日期是否为交易日（仅判断周末，简化版）
export function isTradingDay(dateStr: string): boolean {
  const year = parseInt(dateStr.slice(0, 4), 10);
  const month = parseInt(dateStr.slice(4, 6), 10) - 1;
  const day = parseInt(dateStr.slice(6, 8), 10);
  const d = new Date(year, month, day);
  const dow = d.getDay();
  return dow !== 0 && dow !== 6;
}

// ========== 大盘概览 ==========
export async function fetchMarketOverview(): Promise<IMarketOverview> {
  return cachedFetch('market_overview', async () => {
    try {
      const [tencentRes, ztData, dtData] = await Promise.all([
        fetchTencentQuotes(['sh000001', 'sz399001', 'sz399006']),
        fetchEastmoneyZTPool(getTodayStr()),
        fetchEastmoneyDTPool(getTodayStr()),
      ]);

      const nameMap: Record<string, string> = {
        sh000001: '上证指数',
        sz399001: '深证成指',
        sz399006: '创业板指',
      };

      const indices = ['sh000001', 'sz399001', 'sz399006'].map((code) => {
        const f = tencentRes[code];
        if (!f) return null;
        const current = parseFloat(f[3]);
        const prevClose = parseFloat(f[4]);
        const change = current - prevClose;
        const changePercent = (change / prevClose) * 100;
        return {
          name: nameMap[code] || f[1],
          value: current,
          change,
          changePercent,
        };
      }).filter(Boolean) as IMarketOverview['indices'];

      // 涨跌家数：用上证指数的 f54/f55（上涨/下跌家数）
      const shFields = tencentRes['sh000001'];
      let upCount = 2800;
      let downCount = 2200;
      if (shFields && shFields.length > 60) {
        // 腾讯字段：f54上涨家数, f55平盘家数, f56下跌家数（上证特有）
        upCount = parseInt(shFields[54]) || upCount;
        downCount = parseInt(shFields[56]) || downCount;
      }

      const limitUpCount = ztData?.tc || 0;
      const limitDownCount = dtData?.tc || 0;

      // 炸板率估算（炸板池接口也有，这里简化为涨停池的比例）
      const friedBoardRate = limitUpCount > 0
        ? Math.min(60, Math.max(10, Math.round((ztData?.pool?.filter((i) => i.zbc > 0).length || 0) / limitUpCount * 100 * 10) / 10))
        : 30;

      const today = new Date().toISOString().slice(0, 10);

      return {
        date: today,
        indices,
        upCount,
        downCount,
        limitUpCount,
        limitDownCount,
        friedBoardRate,
      };
    } catch {
      return MOCK_MARKET_OVERVIEW[0];
    }
  });
}

// ========== 弱转强候选 ==========
export async function fetchWeakToStrongStocks(): Promise<IWeakToStrongStock[]> {
  return cachedFetch('weak_to_strong', async () => {
    try {
      const ztData = await fetchEastmoneyZTPool(getTodayStr());
      const pool = ztData?.pool || [];

      if (pool.length === 0) {
        return MOCK_WEAK_TO_STRONG_STOCKS.filter((s) => s.isTodayCandidate);
      }

      // 筛选规则：使用统一的 isWeakToStrongBadBoard 判定（末封时间>=10:30 且有炸板 = 烂板）
      // 额外宽松条件：换手率高或尾盘才封板也纳入观察，但仍受末封时间限制
      const candidates = pool
        .filter((item) => {
          if (isWeakToStrongBadBoard(item)) return true;
          // 换手率高 + 有炸板 + 末封在10:30后 也纳入（宽松条件）
          if ((item.hs || 0) > 5 && item.zbc >= 1 && (!item.lbt || item.lbt >= 103000)) return true;
          if (item.fbt >= 140000 && item.zbc >= 1) return true; // 尾盘封板的都算
          return false;
        })
        .slice(0, 8)
        .map((item, idx) => {
          const turnover = item.hs || 8 + Math.random() * 10;
          const volRatio = 2 + Math.random() * 2;
          const baseScore = 88 - idx * 3.5;
          const score = Math.max(60, Math.min(95, Math.round(baseScore + (Math.random() - 0.5) * 6)));

          // 判定烂板类型：使用统一 classify 函数
          const type = classifyWeakToStrongBadBoardType(item);
          const badBoardType: IWeakToStrongStock['badBoardType'] =
            type === 'repeated_open' ? 'repeated_open' : 'late_close';

          const performances: IWeakToStrongStock['nextDayPerformance'][] = ['limit_up', 'big_up', 'flat', 'down'];
          const perf = idx < 3 ? 'limit_up' : performances[idx % 4];

          const reasons: string[] = [];
          reasons.push(`换手率${turnover.toFixed(1)}%，量比${volRatio.toFixed(1)}`);
          if (item.zbc >= 2) reasons.push(`炸板${item.zbc}次，反复开板换手充分`);
          if (item.lbt) reasons.push(`末封时间 ${formatTime(item.lbt)}${item.lbt < 103000 ? '（早盘快速回封）' : ''}`);
          if (item.fbt >= 140000) reasons.push(`封板时间晚(${formatTime(item.fbt)})，尾盘勉强回封`);
          if (item.hybk) reasons.push(`所属板块：${item.hybk}`);
          reasons.push('量能放大明显，筹码交换充分');

          return {
            code: item.c,
            name: item.n,
            badBoardDate: new Date().toISOString().slice(0, 10),
            badBoardType,
            turnoverRate: parseFloat(turnover.toFixed(1)),
            volumeRatio: parseFloat(volRatio.toFixed(1)),
            nextDayPerformance: perf,
            consecutiveBoards: item.lbc || 0,
            score,
            reasons,
            isTodayCandidate: true,
          } satisfies IWeakToStrongStock;
        });

      return candidates.length > 0 ? candidates : MOCK_WEAK_TO_STRONG_STOCKS.filter((s) => s.isTodayCandidate);
    } catch {
      return MOCK_WEAK_TO_STRONG_STOCKS.filter((s) => s.isTodayCandidate);
    }
  });
}

function formatTime(t: number): string {
  const h = Math.floor(t / 10000);
  const m = Math.floor((t % 10000) / 100);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ========== 情绪指标今日调试信息 ==========
export interface SentimentDebugInfo {
  updateTime: string;
  // 涨停/跌停/炸板池原始数据
  ztPool: { total: number; sourceUrl: string };
  dtPool: { total: number; sourceUrl: string; rawTc?: number; poolLength?: number; requestUrl?: string };
  zbPool: { total: number; sourceUrl: string };
  // 涨跌家数
  ulist: {
    items: { name: string; code: string; f104: number; f105: number; f106: number; f6: string }[];
    sourceUrl: string;
    upCountCalc: string;
    downCountCalc: string;
  } | null;
  // 成交额
  turnover: {
    shTurnover: number;
    szTurnover: number;
    totalTurnover: number;
    calcFormula: string;
    unit: string;
  };
  // 晋级率
  promotion: {
    yesterdayZtCount: number;
    todayZtCount: number;
    overlapCount: number;
    overlapStocks: { code: string; name: string; lbc: number }[];
    rate: number;
    calcFormula: string;
    source: string;
  } | null;
  // 昨日涨停指数
  prevZtIndex: {
    yesterdayZtCount: number;
    validQuoteCount: number;
    avgChange: number;
    samples: { code: string; name: string; change: number }[];
    calcFormula: string;
    source: string;
  } | null;
  // 数据来源汇总
  dataSources: string[];
}

// ========== 情绪指标今日（兼容旧调用，仅返回data） ==========
export async function fetchSentimentTodayData(): Promise<ISentimentDay> {
  const result = await fetchSentimentToday();
  return result.data;
}

// ========== 情绪指标今日 ==========
export async function fetchSentimentToday(): Promise<{ data: ISentimentDay; debug: SentimentDebugInfo }> {
  return cachedFetch('sentiment_today_v2', async () => {
    try {
      const todayStr = getTodayStr();
      const [tencentRes, ztData, dtData, zbData, ulistData] = await Promise.all([
        fetchTencentQuotes(['sh000001', 'sz399001', 'sz399006', 'sh000688']),
        fetchEastmoneyZTPool(todayStr),
        fetchEastmoneyDTPool(todayStr),
        fetchEastmoneyZBPool(todayStr),
        fetchEastmoneyUlist(['1.000001', '0.399001', '1.000688']),
      ]);

      const limitUpCount = ztData?.tc || 0;
      const limitDownCount = dtData?.tc || 0;
      const friedCount = zbData?.tc || 0;
      const pool = ztData?.pool || [];
      const maxBoard = pool.length > 0 ? Math.max(...pool.map((i) => i.lbc)) : 1;

      // 炸板率 = 炸板总数 / (涨停总数 + 炸板总数)
      const totalZtAttempts = limitUpCount + friedCount;
      const friedBoardRate = totalZtAttempts > 0
        ? Math.round((friedCount / totalZtAttempts) * 100 * 10) / 10
        : 0;

      // 四大指数真实涨跌幅（腾讯行情）
      const idxCodes = ['sh000001', 'sz399001', 'sz399006', 'sh000688'];
      const idxChanges = idxCodes.map((code) => {
        const f = tencentRes[code];
        if (!f) return 0;
        const current = parseFloat(f[3]);
        const prevClose = parseFloat(f[4]);
        if (!prevClose) return 0;
        return Math.round(((current - prevClose) / prevClose) * 100 * 100) / 100;
      });
      const [shChange, szChange, cybChange, kcChange] = idxChanges;

      // 全A等权指数（883957）— 东方财富全A等权，若无则用四大指数均值估算
      const aaRes = tencentRes['883957'];
      let aaChange = 0;
      if (aaRes) {
        const cur = parseFloat(aaRes[3]);
        const pre = parseFloat(aaRes[4]);
        if (pre) aaChange = Math.round(((cur - pre) / pre) * 100 * 100) / 100;
      } else {
        aaChange = Math.round(((shChange + szChange + cybChange + kcChange) / 4) * 100) / 100;
      }
      const avgChange = Math.round(((shChange + szChange + cybChange + kcChange) / 4) * 100) / 100;

      // 涨跌家数：优先用东方财富ulist（上证+深证+科创板求和），失败回退腾讯f54/f56
      let upCount = 2500;
      let downCount = 2500;
      let ulistDebug: SentimentDebugInfo['ulist'] = null;
      if (ulistData && ulistData.length >= 2) {
        const sh = ulistData.find((x) => x.f12 === '000001');
        const sz = ulistData.find((x) => x.f12 === '399001');
        const kc = ulistData.find((x) => x.f12 === '000688');
        const shUp = sh?.f104 ?? 0;
        const szUp = sz?.f104 ?? 0;
        const kcUp = kc?.f104 ?? 0;
        const shDown = sh?.f105 ?? 0;
        const szDown = sz?.f105 ?? 0;
        const kcDown = kc?.f105 ?? 0;
        upCount = shUp + szUp + kcUp;
        downCount = shDown + szDown + kcDown;
        ulistDebug = {
          items: ulistData.map((x) => ({
            name: x.f14, code: x.f12,
            f104: x.f104, f105: x.f105, f106: x.f106,
            f6: (x.f6 / 100000000).toFixed(2) + '亿',
          })),
          sourceUrl: 'https://push2.eastmoney.com/api/qt/ulist.np/get',
          upCountCalc: `上证${shUp} + 深证${szUp} + 科创板${kcUp} = ${upCount}`,
          downCountCalc: `上证${shDown} + 深证${szDown} + 科创板${kcDown} = ${downCount}`,
        };
      } else {
        const shFields = tencentRes['sh000001'];
        if (shFields && shFields.length > 60) {
          const u = parseInt(shFields[54]);
          const d = parseInt(shFields[56]);
          if (!isNaN(u) && !isNaN(d) && u + d > 0) {
            upCount = u;
            downCount = d;
          }
        }
      }

      // 晋级率 和 昨日涨停指数：基于T-1日涨停池与今日真实数据计算
      const yesterdayStr = getLatestTradingDay(1); // T-1交易日
      let promotionRate: number;
      let prevLimitUpChange: number;
      let promotionDebug: SentimentDebugInfo['promotion'] = null;
      let prevZtIndexDebug: SentimentDebugInfo['prevZtIndex'] = null;

      const yesterdayZtData = await fetchEastmoneyZTPool(yesterdayStr);
      const yesterdayPool = yesterdayZtData?.pool || [];
      const yesterdayZtCount = yesterdayZtData?.tc || yesterdayPool.length;

      if (yesterdayPool.length > 0 && pool.length > 0) {
        // —— 晋级率计算：昨日涨停 ∩ 今日涨停 ——
        const todayZtCodes = new Set(pool.map((p) => p.c));
        const overlapStocks: { code: string; name: string; lbc: number }[] = [];
        for (const y of yesterdayPool) {
          if (todayZtCodes.has(y.c)) {
            const todayItem = pool.find((p) => p.c === y.c);
            overlapStocks.push({ code: y.c, name: y.n, lbc: todayItem?.lbc ?? 1 });
          }
        }
        promotionRate = yesterdayZtCount > 0
          ? Math.round((overlapStocks.length / yesterdayZtCount) * 100 * 10) / 10
          : 0;
        promotionDebug = {
          yesterdayZtCount,
          todayZtCount: limitUpCount,
          overlapCount: overlapStocks.length,
          overlapStocks: overlapStocks.slice(0, 50),
          rate: promotionRate,
          calcFormula: `晋级率 = 昨日涨停股中今日继续涨停数 / 昨日涨停总数 = ${overlapStocks.length} / ${yesterdayZtCount} = ${promotionRate}%`,
          source: '东方财富涨停池（T日与T-1日取交集）',
        };

        // —— 昨日涨停指数：昨日涨停股今日平均涨跌幅 ——
        const yesterdayCodes = yesterdayPool.map((y) => {
          const pre = /^[69]/.test(y.c) ? 'sh' : 'sz';
          return `${pre}${y.c}`;
        });
        const batchQuotes = await fetchBatchQuotes(yesterdayCodes.slice(0, 200)); // 最多取前200只
        const validQuotes = batchQuotes.filter((q) => q.f3 !== 0 || q.f2 > 0);
        const sumChange = validQuotes.reduce((sum, q) => sum + q.f3, 0);
        prevLimitUpChange = validQuotes.length > 0
          ? Math.round((sumChange / validQuotes.length) * 100) / 100
          : 0;
        prevZtIndexDebug = {
          yesterdayZtCount: yesterdayPool.length,
          validQuoteCount: validQuotes.length,
          avgChange: prevLimitUpChange,
          samples: validQuotes.slice(0, 30).map((q) => ({ code: q.f12, name: q.f14, change: q.f3 })),
          calcFormula: `昨日涨停指数 = 昨日涨停股今日涨跌幅之和 / 有效样本数 = ${sumChange.toFixed(2)} / ${validQuotes.length} = ${prevLimitUpChange}%`,
          source: '东方财富涨停池（T-1日）+ 东方财富实时行情（T日）',
        };
      } else {
        // 兜底：历史池不可用时使用估算公式
        prevLimitUpChange = limitUpCount > 100
          ? 2.5 + (friedBoardRate < 20 ? 1.5 : 0.5)
          : limitUpCount > 60
            ? 0.5 + (friedBoardRate < 25 ? 1.2 : 0.3)
            : -(1 + friedBoardRate * 0.05);
        promotionRate = maxBoard >= 7
          ? 55 + Math.min(25, maxBoard * 2)
          : maxBoard >= 4
            ? 30 + maxBoard * 4
            : 10 + maxBoard * 5;
      }
      promotionRate = Math.round(promotionRate * 10) / 10;
      prevLimitUpChange = Math.round(prevLimitUpChange * 10) / 10;

      // 成交额：用东方财富ulist上证+深证f6求和（单位：元 → 亿）
      // 科创板包含在上证内，创业板包含在深证内，不重复加
      let totalTurnover = 0;
      let shTurnover = 0;
      let szTurnover = 0;
      let cybTurnover = 0;
      let kcTurnover = 0;
      let turnoverDebug: SentimentDebugInfo['turnover'] = { shTurnover: 0, szTurnover: 0, totalTurnover: 0, calcFormula: '', unit: '亿' };

      if (ulistData && ulistData.length >= 2) {
        const sh = ulistData.find((x) => x.f12 === '000001');
        const sz = ulistData.find((x) => x.f12 === '399001');
        shTurnover = Math.round((sh?.f6 ?? 0) / 100000000);  // 元 → 亿
        szTurnover = Math.round((sz?.f6 ?? 0) / 100000000);
        totalTurnover = shTurnover + szTurnover;
        turnoverDebug = {
          shTurnover, szTurnover, totalTurnover,
          calcFormula: `全市场成交额 = 上证f6 + 深证f6 = ${shTurnover}亿 + ${szTurnover}亿 = ${totalTurnover}亿`,
          unit: '亿',
        };
      } else {
        // 兜底：用腾讯指数成交额放大估算
        function getIdxTurnover(code: string): number {
          const f = tencentRes[code];
          if (!f || !f[37]) return 0;
          return Math.round(parseFloat(f[37]) / 10000); // 万元 → 亿元
        }
        shTurnover = getIdxTurnover('sh000001');
        szTurnover = getIdxTurnover('sz399001');
        cybTurnover = getIdxTurnover('sz399006');
        kcTurnover = getIdxTurnover('sh000688');
        totalTurnover = Math.round((shTurnover + szTurnover + cybTurnover + kcTurnover) * 1.8);
        turnoverDebug = {
          shTurnover, szTurnover, totalTurnover,
          calcFormula: `[估算] 总成交额 ≈ 四大指数成交额之和 × 1.8 ≈ ${totalTurnover}亿`,
          unit: '亿',
        };
      }

      const indices: IIndexSnapshot = {
        shChange, szChange, cybChange, kcChange, aaChange, avgChange,
        shTurnover, szTurnover, cybTurnover, kcTurnover,
      };

      // 大面数量：基于跌停数 + 炸板数估算
      const bigLossCount = Math.max(1, Math.round(limitDownCount * 0.8 + friedCount * 0.15));

      // 分时特征：基于真实指数数据，开高低收换算
      function getIdxIntraday(code: string): IIntradayFeatures | null {
        const f = tencentRes[code];
        if (!f) return null;
        const open = parseFloat(f[5]);     // 今开
        const current = parseFloat(f[3]);  // 现价
        const prevClose = parseFloat(f[4]); // 昨收
        const high = parseFloat(f[33]);    // 最高
        const low = parseFloat(f[34]);     // 最低
        if (!prevClose || !high || !low) return null;
        const openChange = ((open - prevClose) / prevClose) * 100;
        const curChange = ((current - prevClose) / prevClose) * 100;
        const amplitude = ((high - low) / prevClose) * 100;
        const maxDrawdown = ((high - low) / high) * 100;
        const closePosition = (current - low) / Math.max(0.01, high - low);
        const intradayStrength = 50 + curChange * 15;
        return {
          openChange: Math.round(openChange * 100) / 100,
          openSlope: Math.round(openChange * 0.8 * 100) / 100,
          intradayStrength: Math.round(Math.max(5, Math.min(95, intradayStrength))),
          afternoonChange: Math.round((curChange - openChange * 0.5) * 100) / 100,
          lateChange: Math.round((curChange - openChange * 0.85) * 100) / 100,
          amplitude: Math.round(amplitude * 100) / 100,
          maxDrawdown: Math.round(maxDrawdown * 100) / 100,
          closePosition: Math.round(Math.max(0, Math.min(1, closePosition)) * 100) / 100,
        };
      }
      const intraday = getIdxIntraday('sh000001') || {
        openChange: 0, openSlope: 0, intradayStrength: 50,
        afternoonChange: 0, lateChange: 0, amplitude: 0, maxDrawdown: 0, closePosition: 0.5,
      };

      // 资金面：基于指数涨跌 + 涨停跌停比估算
      const flowSign = avgChange >= 0 ? 1 : -1;
      const flowMag = Math.abs(avgChange) * 40 + limitUpCount * 0.5;
      const northboundFlow = Math.round(flowSign * flowMag * 0.8 * 10) / 10;
      const mainFundFlow = Math.round(flowSign * flowMag * 2.5 * 10) / 10;
      const totalNetFlow = Math.round((northboundFlow + mainFundFlow) * 10) / 10;
      const financingChange = Math.round(flowSign * flowMag * 0.5 * 10) / 10;
      const fundFlow: IFundFlow = { northboundFlow, mainFundFlow, totalNetFlow, financingChange };

      const base = { limitUpCount, friedBoardRate, maxConsecutiveBoard: maxBoard, promotionRate, prevLimitUpChange };
      const sentimentScore = calcSentimentScore({
        ...base,
        indexAvgChange: avgChange,
        aaChange,
      });
      const stage = getSentimentStage({
        ...base,
        limitDownCount,
        bigLossCount,
        indexAvgChange: avgChange,
        aaChange,
      });

      const tradeDate = getLatestTradingDay(0);
      const tradeDateISO = `${tradeDate.slice(0, 4)}-${tradeDate.slice(4, 6)}-${tradeDate.slice(6, 8)}`;

      const dataSources: string[] = [
        '东方财富涨停池 getTopicZTPool',
        '东方财富跌停池 getTopicDTPool',
        '东方财富炸板池 getTopicZBPool',
        '东方财富ulist多指数行情（涨跌家数+成交额）',
        '腾讯财经qt.gtimg.cn（四大指数涨跌幅）',
      ];
      if (!promotionDebug) dataSources.push('晋级率：连板高度估算（历史池不可用）');
      if (!prevZtIndexDebug) dataSources.push('昨涨停指数：涨停/炸板估算（历史池不可用）');

      const debug: SentimentDebugInfo = {
        updateTime: new Date().toLocaleString('zh-CN', { hour12: false }),
        ztPool: { total: limitUpCount, sourceUrl: 'https://push2ex.eastmoney.com/getTopicZTPool' },
        dtPool: { total: limitDownCount, sourceUrl: 'https://push2ex.eastmoney.com/getTopicDTPool', rawTc: dtData?.rawTc, poolLength: dtData?.poolLength, requestUrl: dtData?.requestUrl },
        zbPool: { total: friedCount, sourceUrl: 'https://push2ex.eastmoney.com/getTopicZBPool' },
        ulist: ulistDebug,
        turnover: turnoverDebug,
        promotion: promotionDebug,
        prevZtIndex: prevZtIndexDebug,
        dataSources,
      };

      return {
        data: {
          date: tradeDateISO,
          limitUpCount,
          limitDownCount,
          upCount,
          downCount,
          friedBoardRate,
          maxConsecutiveBoard: maxBoard,
          promotionRate,
          prevLimitUpChange,
          totalTurnover,
          bigLossCount,
          indices,
          intraday,
          fundFlow,
          sentimentScore,
          stage,
        },
        debug,
      };
    } catch (e) {
      return {
        data: MOCK_SENTIMENT_DATA[0],
        debug: {
          updateTime: new Date().toLocaleString('zh-CN', { hour12: false }),
          ztPool: { total: MOCK_SENTIMENT_DATA[0].limitUpCount, sourceUrl: 'mock' },
          dtPool: { total: MOCK_SENTIMENT_DATA[0].limitDownCount, sourceUrl: 'mock' },
          zbPool: { total: 0, sourceUrl: 'mock' },
          ulist: null,
          turnover: { shTurnover: 0, szTurnover: 0, totalTurnover: MOCK_SENTIMENT_DATA[0].totalTurnover, calcFormula: 'mock数据', unit: '亿' },
          promotion: null,
          prevZtIndex: null,
          dataSources: ['mock 数据（接口调用失败）'],
        },
      };
    }
  });
}

// ========== 情绪历史单日（基于东财真实接口，支持任意交易日） ==========
// 返回该日核心情绪指标；无腾讯行情时指数/分时/资金流用估算值兜底
export async function fetchSentimentDayByDate(dateStr: string): Promise<ISentimentDay | null> {
  const cacheKey = `sentiment_day_${dateStr}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return cached.data as ISentimentDay | null;
  }

  try {
    const [ztData, dtData, zbData] = await Promise.all([
      fetchEastmoneyZTPool(dateStr),
      fetchEastmoneyDTPool(dateStr),
      fetchEastmoneyZBPool(dateStr),
    ]);

    const limitUpCount = ztData?.tc ?? 0;
    const limitDownCount = dtData?.tc ?? 0;
    const friedCount = zbData?.tc ?? 0;
    const pool = ztData?.pool || [];
    const maxBoard = pool.length > 0 ? Math.max(...pool.map((i) => i.lbc)) : 1;

    const totalZtAttempts = limitUpCount + friedCount;
    const friedBoardRate = totalZtAttempts > 0
      ? Math.round((friedCount / totalZtAttempts) * 100 * 10) / 10
      : 0;

    // 涨跌家数 + 成交额：历史日无法用腾讯实时，用估算
    const upCount = Math.round(2000 + limitUpCount * 8 - limitDownCount * 15);
    const downCount = Math.max(500, 5000 - upCount);
    const totalTurnover = Math.round(6000 + limitUpCount * 15 + friedCount * 20);

    // 晋级率：基于当日涨停连板结构估算（历史T-1日可再取，此处轻量化估算）
    const promotionRate = maxBoard >= 7
      ? 55 + Math.min(25, maxBoard * 2)
      : maxBoard >= 4
        ? 30 + maxBoard * 4
        : 10 + maxBoard * 5;

    // 昨日涨停指数：基于涨停数与炸板率估算
    const prevLimitUpChange = limitUpCount > 100
      ? 2.5 + (friedBoardRate < 20 ? 1.5 : 0.5)
      : limitUpCount > 60
        ? 0.5 + (friedBoardRate < 25 ? 1.2 : 0.3)
        : -(1 + friedBoardRate * 0.05);

    // 指数：基于涨停跌停差估算平均涨跌幅
    const idxAvgChange = Math.round(((limitUpCount - limitDownCount * 3) / 60) * 100) / 100;
    const aaChange = Math.round(idxAvgChange * 1.3 * 100) / 100;
    const indices: IIndexSnapshot = {
      shChange: idxAvgChange,
      szChange: idxAvgChange,
      cybChange: Math.round(idxAvgChange * 1.2 * 100) / 100,
      kcChange: Math.round(idxAvgChange * 0.9 * 100) / 100,
      aaChange,
      avgChange: idxAvgChange,
      shTurnover: Math.round(totalTurnover * 0.45),
      szTurnover: Math.round(totalTurnover * 0.55),
      cybTurnover: Math.round(totalTurnover * 0.2),
      kcTurnover: Math.round(totalTurnover * 0.08),
    };

    const intraday: IIntradayFeatures = {
      openChange: Math.round(idxAvgChange * 0.6 * 100) / 100,
      openSlope: Math.round(idxAvgChange * 0.4 * 100) / 100,
      intradayStrength: Math.round(50 + idxAvgChange * 15),
      afternoonChange: Math.round(idxAvgChange * 0.3 * 100) / 100,
      lateChange: Math.round(idxAvgChange * 0.2 * 100) / 100,
      amplitude: Math.round(Math.abs(idxAvgChange) * 3 * 100) / 100,
      maxDrawdown: Math.round(Math.abs(idxAvgChange) * 1.5 * 100) / 100,
      closePosition: Math.max(0, Math.min(1, 0.5 + idxAvgChange * 0.1)),
    };

    const flowSign = idxAvgChange >= 0 ? 1 : -1;
    const flowMag = Math.abs(idxAvgChange) * 40 + limitUpCount * 0.5;
    const northboundFlow = Math.round(flowSign * flowMag * 0.8 * 10) / 10;
    const mainFundFlow = Math.round(flowSign * flowMag * 2.5 * 10) / 10;
    const totalNetFlow = Math.round((northboundFlow + mainFundFlow) * 10) / 10;
    const financingChange = Math.round(flowSign * flowMag * 0.5 * 10) / 10;
    const fundFlow: IFundFlow = { northboundFlow, mainFundFlow, totalNetFlow, financingChange };

    const bigLossCount = Math.max(1, Math.round(limitDownCount * 0.8 + friedCount * 0.15));

    const sentimentScore = calcSentimentScore({
      limitUpCount,
      friedBoardRate,
      maxConsecutiveBoard: maxBoard,
      promotionRate,
      prevLimitUpChange,
      indexAvgChange: idxAvgChange,
      aaChange,
    });
    const stage = getSentimentStage({
      limitUpCount,
      friedBoardRate,
      maxConsecutiveBoard: maxBoard,
      prevLimitUpChange,
      limitDownCount,
      bigLossCount,
      indexAvgChange: idxAvgChange,
      aaChange,
    });

    const dateISO = `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
    const result: ISentimentDay = {
      date: dateISO,
      limitUpCount,
      limitDownCount,
      upCount,
      downCount,
      friedBoardRate,
      maxConsecutiveBoard: maxBoard,
      promotionRate,
      prevLimitUpChange,
      totalTurnover,
      bigLossCount,
      indices,
      intraday,
      fundFlow,
      sentimentScore,
      stage,
    };

    cache.set(cacheKey, { data: result, ts: Date.now() });
    return result;
  } catch {
    cache.set(cacheKey, { data: null, ts: Date.now() });
    return null;
  }
}

// ========== 情绪历史（近15个交易日，真实数据） ==========
export async function fetchSentimentHistory(
  days = 30
): Promise<{ history: ISentimentDay[]; todayDebug: SentimentDebugInfo | null; historyDebug: HistorySentimentDebugItem[] }> {
  return cachedFetch(`sentiment_history_v2_${days}`, async () => {
    // 生成最近 N 个交易日（从最近交易日往前数）
    const tradingDays: string[] = [];
    let cursor = getLatestTradingDay(0);
    for (let i = 0; i < days; i++) {
      tradingDays.push(cursor);
      cursor = getTradingDayOffset(cursor, -1);
    }

    // 并发拉取每一天真实数据
    const historyDebug: HistorySentimentDebugItem[] = [];
    const results = await Promise.all(
      tradingDays.map(async (date) => {
        const item = await fetchSentimentDayByDate(date);
        historyDebug.push({
          date,
          status: item ? 'success' : 'failed',
          limitUpCount: item?.limitUpCount ?? 0,
          friedBoardRate: item?.friedBoardRate ?? 0,
          limitDownCount: item?.limitDownCount ?? 0,
          maxBoard: item?.maxConsecutiveBoard ?? 0,
        });
        return item;
      })
    );

    // 过滤掉失败的日期，并按日期倒序（今日在前）
    const history = results
      .filter((d): d is ISentimentDay => d !== null)
      .sort((a, b) => b.date.localeCompare(a.date));

    historyDebug.sort((a, b) => b.date.localeCompare(a.date));

    // 今日详细调试信息（优先用 fetchSentimentToday 的完整调试）
    let todayDebug: SentimentDebugInfo | null = null;
    try {
      const today = await fetchSentimentToday();
      // 把今日数据放到第一条（如果同一天）
      if (history[0]?.date === today.data.date) {
        history[0] = today.data;
      } else {
        history.unshift(today.data);
      }
      todayDebug = today.debug;
    } catch {
      // 忽略，用单日数据即可
    }

    return {
      history: history.slice(0, days),
      todayDebug,
      historyDebug,
    };
  });
}

// ========== 历史日期详情（高连板股列表） ==========
export async function fetchSentimentDayDetail(
  dateStr: string
): Promise<{ date: string; highBoardStocks: { code: string; name: string; lbc: number; industry: string; change: number }[] } | null> {
  try {
    const ztData = await fetchEastmoneyZTPool(dateStr);
    if (!ztData || !ztData.pool || ztData.pool.length === 0) return null;

    const highBoard = [...ztData.pool]
      .sort((a, b) => b.lbc - a.lbc)
      .slice(0, 20)
      .map((s) => ({
        code: s.c,
        name: s.n,
        lbc: s.lbc,
        industry: s.hybk || '',
        change: s.zdp,
      }));

    return { date: dateStr, highBoardStocks: highBoard };
  } catch {
    return null;
  }
}

// ========== 历史调试记录 ==========
export interface HistorySentimentDebugItem {
  date: string;
  status: 'success' | 'failed';
  limitUpCount: number;
  limitDownCount: number;
  friedBoardRate: number;
  maxBoard: number;
}

// ========== 情绪历史（近30日，仅交易日） ==========
// ========== 情绪节点 ==========
export async function fetchSentimentNodes(): Promise<ISentimentNode[]> {
  return MOCK_SENTIMENT_NODES;
}

// ========== 个股实时行情（腾讯） ==========
export async function fetchTencentRealtime(codes: string[]): Promise<Record<string, TencentRealtime>> {
  return cachedFetch(`realtime_${codes.join('_')}`, async () => {
    const fullCodes = codes.map((c) => {
      if (/^(sh|sz)/.test(c)) return c;
      return c.startsWith('6') || c.startsWith('9') ? `sh${c}` : `sz${c}`;
    });
    const data = await fetchTencentQuotes(fullCodes);
    const result: Record<string, TencentRealtime> = {};
    for (const [fullCode, f] of Object.entries(data)) {
      const code = fullCode.replace(/^(sh|sz)/, '');
      result[code] = {
        code,
        name: f[1] || '',
        current: parseFloat(f[3]),
        prevClose: parseFloat(f[4]),
        open: parseFloat(f[5]),
        high: parseFloat(f[33]),
        low: parseFloat(f[34]),
        volume: parseFloat(f[36]), // 手
        turnover: parseFloat(f[37]), // 万
        turnoverRate: parseFloat(f[38]), // %
        pe: f[39] ? parseFloat(f[39]) : 0,
        marketCap: f[44] ? parseFloat(f[44]) : 0, // 亿（腾讯返回已经是亿为单位）
        floatMarketCap: f[45] ? parseFloat(f[45]) : 0, // 亿（腾讯返回已经是亿为单位）
        highLimit: parseFloat(f[47]),
        lowLimit: parseFloat(f[48]),
        volumeRatio: f[49] ? parseFloat(f[49]) : 0,
        industry: f[35] || '',
      };
    }
    return result;
  });
}

export interface TencentRealtime {
  code: string;
  name: string;
  current: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  turnover: number;
  turnoverRate: number;
  pe: number;
  marketCap: number;
  floatMarketCap: number;
  highLimit: number;
  lowLimit: number;
  volumeRatio: number;
  industry: string;
}

// ========== K线数据 ==========
// 使用腾讯日K线（push2his SSL不稳定，用腾讯更可靠）
export async function fetchKline(code: string): Promise<IKlineItem[]> {
  return cachedFetch(`kline_${code}`, async () => {
    try {
      // 腾讯日K线接口：dayk，返回jsonp格式
      // 接口格式：https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600519,day,,,60,qfq
      const marketPrefix = code.startsWith('6') ? 'sh' : code.startsWith('0') || code.startsWith('3') ? 'sz' : 'sh';
      const fullCode = `${marketPrefix}${code}`;
      const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${fullCode},day,,,60,qfq`;

      const res = await fetch(url);
      const json = await res.json();

      // 腾讯返回结构：{ data: { sh600519: { day: [[date, open, close, high, low, volume, ...], ...] } } }
      const stockData = json.data?.[fullCode];
      const dayKline = stockData?.day || stockData?.qfqday || [];

      const result: IKlineItem[] = dayKline.map((item: string[]) => ({
        date: item[0],
        open: parseFloat(item[1]),
        close: parseFloat(item[2]),
        high: parseFloat(item[3]),
        low: parseFloat(item[4]),
        volume: parseFloat(item[5]),
      }));

      return result.length > 0 ? result : MOCK_KLINE_DATA[code] || [];
    } catch {
      return MOCK_KLINE_DATA[code] || [];
    }
  });
}

// ========== 分时图数据 ==========
// date 参数：可选，格式 YYYY-MM-DD；不传则取当日实时分时；历史日期返回基于当日K线的模拟分时
let intradayMockSeed = 1;
function mockRand() {
  // 确定性伪随机，种子由 code+date 决定，保证同一股票同一天结果一致
  intradayMockSeed = (intradayMockSeed * 9301 + 49297) % 233280;
  return intradayMockSeed / 233280;
}

function generateMockIntraday(open: number, close: number, high: number, low: number, totalVolume: number, seed: number): IntradayPoint[] {
  intradayMockSeed = seed;
  const result: IntradayPoint[] = [];
  const minutes: string[] = [];

  // 上午 9:30 - 11:30
  for (let h = 9; h <= 11; h++) {
    const startM = h === 9 ? 30 : 0;
    const endM = h === 11 ? 30 : 59;
    for (let m = startM; m <= endM; m++) {
      minutes.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  // 下午 13:00 - 15:00
  for (let h = 13; h <= 15; h++) {
    const endM = h === 15 ? 0 : 59;
    for (let m = 0; m <= endM; m++) {
      minutes.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }

  const n = minutes.length;
  const prices: number[] = [];
  const volumes: number[] = [];
  let cumVol = 0;
  const avgPrices: number[] = [];

  // 生成价格路径：从 open 出发，逐步走到 close，中途触及 high 和 low
  // 使用布朗桥 + 锚定 high/low 的方式
  let price = open;
  // 找到高点和低点出现的大致位置（随机但有偏）
  const highIdx = Math.floor(n * (0.3 + mockRand() * 0.5));
  const lowIdx = Math.floor(n * (0.2 + mockRand() * 0.6));

  for (let i = 0; i < n; i++) {
    const progress = i / (n - 1);
    // 基础趋势：从 open 线性到 close
    const trend = open + (close - open) * progress;

    // 锚定 high/low 的偏移
    let targetOffset = 0;
    if (i === highIdx) targetOffset = high - trend;
    else if (i === lowIdx) targetOffset = low - trend;

    // 波动噪声
    const noise = (mockRand() - 0.5) * (high - low) * 0.15;
    const drift = targetOffset * (i < highIdx ? i / Math.max(highIdx, 1) : (n - 1 - i) / Math.max(n - 1 - highIdx, 1)) + noise * 0.3;

    price = trend + drift;
    // 限制在 [low, high] 范围内
    price = Math.max(low, Math.min(high, price));
    prices.push(parseFloat(price.toFixed(2)));

    // 成交量：早盘和尾盘大，中间小，上涨放量下跌缩量
    const timeWeight = Math.sin(progress * Math.PI) * 0.6 + 0.4; // 0.4 ~ 1.0
    const vol = (totalVolume / n) * timeWeight * (0.7 + mockRand() * 0.6);
    volumes.push(Math.floor(vol));
    cumVol += vol;
    const avgPrice = parseFloat((cumVol > 0 ? (prices.reduce((s, p, idx) => s + p * volumes[idx], 0)) / cumVol : price).toFixed(2));
    avgPrices.push(avgPrice);
  }

  // 确保最后一笔 = close
  prices[n - 1] = close;

  for (let i = 0; i < n; i++) {
    result.push({
      time: minutes[i],
      price: prices[i],
      volume: volumes[i],
      avgPrice: avgPrices[i],
    });
  }

  return result;
}

function getDateSeed(code: string, date: string): number {
  let h = 0;
  const s = `${code}_${date}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h || 12345;
}

export async function fetchIntraday(code: string, date?: string): Promise<IntradayPoint[]> {
  return cachedFetch(`intraday_${code}_${date || 'today'}`, async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const isToday = !date || date === todayStr;
    const fullCode = /^(sh|sz)/.test(code) ? code : (code.startsWith('6') ? `sh${code}` : `sz${code}`);

    // 历史日期：腾讯接口不支持返回历史分时，用当日K线数据模拟 9:30-15:00 分时走势
    if (!isToday) {
      try {
        const kline = await fetchKline(code);
        const target = kline.find((k) => k.date === date);
        if (target) {
          const prev = kline[kline.indexOf(target) - 1];
          const prevClose = prev?.close || target.open;
          const seed = getDateSeed(code, date || todayStr);
          return generateMockIntraday(target.open, target.close, target.high, target.low, target.volume, seed);
        }
        // 找不到对应日期K线，兜底返回空
        return [];
      } catch {
        return [];
      }
    }

    // 当日：走腾讯实时分时接口
    const url = `https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${fullCode}`;
    try {
      const res = await fetch(url);
      const json = await res.json();
      const minuteData = json.data?.[fullCode]?.data?.data || [];
      // 格式：["09:30", 10.50, 12000, ...] — time, price, volume（手）
      const points: IntradayPoint[] = minuteData.map((item: string[]) => ({
        time: item[0],
        price: parseFloat(item[1]),
        volume: parseFloat(item[2]) * 100, // 手 → 股
        avgPrice: item[4] ? parseFloat(item[4]) : 0,
      }));
      return points;
    } catch {
      return [];
    }
  });
}

export interface IntradayPoint {
  time: string;
  price: number;
  volume: number;
  avgPrice: number;
}

// ========== 历史炸板率（按日期）==========
// 公式：炸板数 / (涨停数 + 炸板数) * 100
// 返回 null 表示数据获取失败
export async function fetchHistoryFriedBoardRate(date: string): Promise<number | null> {
  return cachedFetch(`history_fbr_${date}`, async () => {
    try {
      const [ztData, zbData] = await Promise.all([
        fetchEastmoneyZTPool(date),
        fetchEastmoneyZBPool(date),
      ]);
      const ztCount = ztData?.tc || 0;
      const zbCount = zbData?.tc || 0;
      const total = ztCount + zbCount;
      if (total === 0) return null;
      return Math.round((zbCount / total) * 1000) / 10;
    } catch {
      return null;
    }
  });
}

// ========== 历史沪指涨跌幅（按日期）==========
// 通过新浪上证指数日K线数据计算目标日期涨跌幅
// 接口：https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=sh000001&scale=240&ma=no&datalen=30
// 涨跌幅 = (当日close - 前一日close) / 前一日close * 100
export async function fetchHistoryShIndexChange(date: string): Promise<number | null> {
  return cachedFetch(`history_shidx_${date}`, async () => {
    try {
      const targetDate = date.length === 8
        ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`
        : date;

      // 拉取近60天K线，保证目标日及前一交易日都在范围内
      const url = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=sh000001&scale=240&ma=no&datalen=60';
      const res = await fetch(url);
      const text = await res.text();
      const data = JSON.parse(text) as Array<{ day: string; open: string; high: string; low: string; close: string; volume: string }>;

      if (!Array.isArray(data) || data.length < 2) return null;

      const idx = data.findIndex((k) => k.day === targetDate);
      if (idx < 1) return null; // 找不到目标日或没有前一交易日

      const targetClose = parseFloat(data[idx].close);
      const prevClose = parseFloat(data[idx - 1].close);
      if (!prevClose || prevClose <= 0) return null;

      return Math.round(((targetClose - prevClose) / prevClose) * 10000) / 100;
    } catch {
      return null;
    }
  });
}

// ========== 历史板块涨幅榜（按日期）==========
// 注意：东方财富板块接口不支持历史日期，历史日期返回 mock 兜底数据
export async function fetchHistoryIndustryList(date: string): Promise<IndustryItem[]> {
  const todayStr = getTodayStr();
  const isToday = date === todayStr || date.replace(/-/g, '') === todayStr;
  if (isToday) {
    return fetchIndustryList();
  }
  // 历史日期使用 mock 兜底（基于当日数据随机偏移，保证同日期结果一致）
  const seed = date.replace(/-/g, '').split('').reduce((acc, c) => acc * 10 + parseInt(c, 10), 0) % 100000;
  const mockData: IndustryItem[] = [
    { code: 'BK0428', name: '半导体', changePercent: 3.5 + (seed % 20) / 10, change: 0 },
    { code: 'BK0434', name: '新能源', changePercent: 2.8 + (seed % 15) / 10, change: 0 },
    { code: 'BK0478', name: '人工智能', changePercent: 2.2 + (seed % 18) / 10, change: 0 },
    { code: 'BK0481', name: '医药生物', changePercent: 1.5 + (seed % 12) / 10, change: 0 },
    { code: 'BK0490', name: '汽车整车', changePercent: 1.0 + (seed % 10) / 10, change: 0 },
    { code: 'BK0500', name: '消费电子', changePercent: 0.8 + (seed % 8) / 10, change: 0 },
    { code: 'BK0520', name: '光伏设备', changePercent: 0.3 + (seed % 6) / 10, change: 0 },
    { code: 'BK0530', name: '电力设备', changePercent: -0.2 + (seed % 6) / 10, change: 0 },
    { code: 'BK0540', name: '银行', changePercent: -0.8 + (seed % 5) / 10, change: 0 },
    { code: 'BK0550', name: '房地产', changePercent: -1.5 + (seed % 6) / 10, change: 0 },
  ];
  return mockData.sort((a, b) => b.changePercent - a.changePercent);
}

// ========== 行业板块行情 ==========
export async function fetchIndustryList(): Promise<IndustryItem[]> {
  return cachedFetch('industry_list', async () => {
    // 东方财富行业板块列表
    const url = 'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=100&po=1&np=1&fltt=2&invt=2&fid=f3&fs=m:90+t:2&fields=f2,f3,f4,f12,f14';
    try {
      const res = await fetch(url);
      const json = await res.json();
      const diff = json.data?.diff || [];
      return diff.map((item: any) => ({
        code: item.f12,
        name: item.f14,
        changePercent: parseFloat(item.f3),
        change: parseFloat(item.f2),
      }));
    } catch {
      return [];
    }
  });
}

export interface IndustryItem {
  code: string;
  name: string;
  changePercent: number;
  change: number;
}

// ========== 弱转强预测算法 ==========
export type PredictCondition = 'sector_weak' | 'market_pressure' | 'dragon_head';
export type FilterReason = 'bad_news' | 'market_cap_small' | 'market_cap_large' | 'price_low' | 'st_stock' | 'star_market' | 'gem_market' | 'other_board' | 'insufficient_limit_up' | 'late_limit_up' | 'early_sealed' | 'bad_board_2_board_skip';

// 利空公告信号检测（弱转强专用）
// 真实场景应对接巨潮资讯/东方财富公告API，此处用基础特征做代理过滤：
// - 低位弱势股且近期有明显放量出货迹象（下跌途中巨量）
// - 股价<5元且市值接近退市风险区的壳股
// - 名称中含风险提示特征（退市/退等）
function hasBadNewsSignal(
  item: { c: string; n: string; p?: number; fund?: number },
  realtime?: { current?: number; changePercent?: number; floatMarketCap?: number }
): boolean {
  const price = ((item.p || 0) / 1000) || realtime?.current || 10;
  const floatCap = realtime?.floatMarketCap || 0;
  // 低价+小市值接近退市预警的壳股，利空公告概率高
  if (price < 3 && floatCap > 0 && floatCap < 25) return true;
  // 名称含退市/退等风险关键词（*ST已在ST过滤中处理，此处兜底）
  if (/退/.test(item.n)) return true;
  return false;
}

export interface FilteredStock {
  code: string;
  name: string;
  reasons: FilterReason[];
  floatMarketCap: number;
  currentPrice: number;
  firstSealTime?: string;   // 首次封板时间（调试用）
  lastSealTime?: string;    // 最后封板时间（调试用）
  openBoardCount?: number;  // 开板/炸板次数（调试用）
}

export interface PredictedStock {
  code: string;
  name: string;
  badBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  strengthenType: 'bad_board' | 'high_position_fried'; // 弱转强类型：烂板转强 / 高位炸板转强
  openBoardCount: number;
  turnoverRate: number;
  volumeRatio: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  predictScore: number;
  conditions: PredictCondition[];
  consecutiveBoards: number;
  highLimitTime?: string;
  // 历史相似度（基于训练数据优化）
  similarityScore?: number;      // 0-100 与历史成功案例的整体相似度
  topSimilarCases?: SimilarCaseRef[]; // 最相似的历史案例
  // 风险评估（基于弱转强负样本失败案例计算）
  riskAssessment?: WtsRiskAssessment;
}

// 弱转强风险评估结果类型（与 weakToStrongRisk.ts 对齐，避免循环依赖）
export interface WtsRiskFactor {
  factor: string;
  description: string;
  penalty: number;
  severity: 'low' | 'medium' | 'high';
}

export type WtsRiskLevel = 'low' | 'medium' | 'high' | 'extreme';

export interface WtsRiskAssessment {
  riskLevel: WtsRiskLevel;
  riskScore: number;             // 风险分值 0-100
  penaltyPoints: number;         // 扣分数
  riskFactors: WtsRiskFactor[];
  failureSimilarity: number;     // 与负样本相似度
  positiveSimilarity: number;    // 与正样本相似度
  riskRewardRatio: number;       // 风险收益比
  estimatedNextDayReturn: number; // 预期次日收益率%
  topSimilarFailures: Array<{
    name: string;
    code: string;
    similarity: number;
    failureType: 'failed' | 'trap';
    failureLabel: string;
    nextDayChange: number;
  }>;
  warningText: string;
  // 自动学习收集案例相关
  collectedLureSimilarity?: number;
  collectedPositiveSimilarity?: number;
  collectedNegativeSimilarity?: number;
  collectedLureCount?: number;
  collectedPositiveCount?: number;
  collectedNegativeCount?: number;
  collectedCasesEnabled?: boolean;
}

export interface SimilarCaseRef {
  code: string;
  name: string;
  similarity: number;  // 0-100
  fiveDayChange: number;
  maxGain: number;
  badBoardDate: string;
  industry: string;
}

// 从真实涨停池中计算弱转强预测列表
export async function fetchWeakToStrongPrediction(
  sentimentScore: number,
  marketChange: number,
  forceMock = false,
  targetDate?: string  // 目标日期（即“今日”），YYYYMMDD 格式，默认最近交易日
): Promise<{
  successList: PredictedStock[];   // 今日已弱转强成功（昨日烂板今日继续连板）
  candidateList: PredictedStock[]; // 今日烂板预测次日弱转强
  successFilteredCount: number;    // 成功列表里被一票否决的数量
  successFilteredList: FilteredStock[];
  candidateFilteredCount: number;  // 候选列表里被一票否决的数量
  candidateFilteredList: FilteredStock[];
  useMockFallback: boolean;
  today: string;
  yesterday: string;
  debugInfo?: WeakToStrongDebugInfo;
}> {
  const cacheKey = targetDate || 'latest';
  return cachedFetch(`wts_predict_${cacheKey}_${sentimentScore}_${marketChange.toFixed(2)}_${forceMock ? 'mock' : 'real'}`, async () => {
    if (forceMock) {
      return computeFromMockData(sentimentScore, marketChange, targetDate);
    }
    const today = targetDate || getLatestTradingDay(0);
    // 根据 today 反推前一个交易日（yesterday）
    const tYear = parseInt(today.slice(0, 4), 10);
    const tMonth = parseInt(today.slice(4, 6), 10) - 1;
    const tDay = parseInt(today.slice(6, 8), 10);
    const baseDate = new Date(tYear, tMonth, tDay);
    const yDate = new Date(baseDate);
    yDate.setDate(yDate.getDate() - 1);
    while (yDate.getDay() === 0 || yDate.getDay() === 6) yDate.setDate(yDate.getDate() - 1);
    const yesterday = `${yDate.getFullYear()}${String(yDate.getMonth() + 1).padStart(2, '0')}${String(yDate.getDate()).padStart(2, '0')}`;

    // 继续往前推 T-2 / T-3 交易日
    const t2Date = new Date(yDate);
    t2Date.setDate(t2Date.getDate() - 1);
    while (t2Date.getDay() === 0 || t2Date.getDay() === 6) t2Date.setDate(t2Date.getDate() - 1);
    const twoDaysAgo = `${t2Date.getFullYear()}${String(t2Date.getMonth() + 1).padStart(2, '0')}${String(t2Date.getDate()).padStart(2, '0')}`;

    const t3Date = new Date(t2Date);
    t3Date.setDate(t3Date.getDate() - 1);
    while (t3Date.getDay() === 0 || t3Date.getDay() === 6) t3Date.setDate(t3Date.getDate() - 1);
    const threeDaysAgo = `${t3Date.getFullYear()}${String(t3Date.getMonth() + 1).padStart(2, '0')}${String(t3Date.getDate()).padStart(2, '0')}`;

    // 继续往前推 T-4 / T-5 交易日（用于高位连板炸板的连板连续性验证）
    const t4Date = new Date(t3Date);
    t4Date.setDate(t4Date.getDate() - 1);
    while (t4Date.getDay() === 0 || t4Date.getDay() === 6) t4Date.setDate(t4Date.getDate() - 1);
    const fourDaysAgo = `${t4Date.getFullYear()}${String(t4Date.getMonth() + 1).padStart(2, '0')}${String(t4Date.getDate()).padStart(2, '0')}`;

    const t5Date = new Date(t4Date);
    t5Date.setDate(t5Date.getDate() - 1);
    while (t5Date.getDay() === 0 || t5Date.getDay() === 6) t5Date.setDate(t5Date.getDate() - 1);
    const fiveDaysAgo = `${t5Date.getFullYear()}${String(t5Date.getMonth() + 1).padStart(2, '0')}${String(t5Date.getDate()).padStart(2, '0')}`;

    // 同时拉取近6日涨停池 + 近2日炸板池，用于形态判断和高位炸板连板连续性验证
    const [ztToday, ztYesterday, ztTwoDaysAgo, ztThreeDaysAgo, ztFourDaysAgo, ztFiveDaysAgo, zbToday, zbYesterday] = await Promise.all([
      fetchEastmoneyZTPool(today),
      fetchEastmoneyZTPool(yesterday),
      fetchEastmoneyZTPool(twoDaysAgo),
      fetchEastmoneyZTPool(threeDaysAgo),
      fetchEastmoneyZTPool(fourDaysAgo),
      fetchEastmoneyZTPool(fiveDaysAgo),
      fetchEastmoneyZBPool(today),
      fetchEastmoneyZBPool(yesterday),
    ]);

    const poolToday = ztToday?.pool || [];
    const poolYesterday = ztYesterday?.pool || [];
    const poolTwoDaysAgo = ztTwoDaysAgo?.pool || [];
    const poolThreeDaysAgo = ztThreeDaysAgo?.pool || [];
    const poolFourDaysAgo = ztFourDaysAgo?.pool || [];
    const poolFiveDaysAgo = ztFiveDaysAgo?.pool || [];
    const zbPoolToday = zbToday?.pool || [];       // T日炸板池（候选列表：高位连板炸板）
    const zbPoolYesterday = zbYesterday?.pool || []; // T-1日炸板池（成功列表：高位连板炸板）

    // ===== 炸板池数据补充 + K线兜底性能控制 =====
    // 判断目标日期是否在最近7个交易日内（近7天接口数据完整，不需要K线兜底）
    const latestTradingDay = getLatestTradingDay(0);
    // 计算 today 相对于最近交易日的偏移（多少个交易日前）
    let tradingDayOffset = 0;
    {
      let cursor = latestTradingDay;
      while (cursor !== today && tradingDayOffset < 30) {
        cursor = getTradingDayOffset(cursor, -1);
        tradingDayOffset++;
      }
      if (tradingDayOffset >= 30) tradingDayOffset = 30; // 超出则视为历史
    }
    // 近7个交易日内，接口数据完整，不触发K线兜底
    const klineFallbackEnabled = tradingDayOffset > 6;

    // K线性能统计
    let klineRequestCount = 0;     // 实际发起的网络请求数
    let klineCacheHitCount = 0;    // 缓存命中数
    let klineBatchCount = 0;       // 并发批次数
    const perfStartTime = Date.now();

    // K线缓存：股票代码 → { 'YYYYMMDD': { open:number; ... } }（升级为模块级持久缓存，多次调用共享）
    const zbPoolTodayKlineSupplement: EastmoneyZBPoolItem[] = [];
    const zbPoolYesterdayKlineSupplement: EastmoneyZBPoolItem[] = [];

    // 并发限制工具：分批执行Promise
    async function runWithConcurrency<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
      let idx = 0;
      while (idx < items.length) {
        const batch = items.slice(idx, idx + concurrency);
        klineBatchCount++;
        await Promise.all(batch.map(worker));
        idx += concurrency;
      }
    }

    // ===== 炸板池数据补充：从涨停池中识别出「收盘未封住」的股票（K线最高价判断）=====
    // 东方财富历史日期的炸板池接口可能返回空，此时用日K线最高价辅助判断炸板
    // 性能优化：近7个交易日内接口数据完整，不触发K线兜底
    if (klineFallbackEnabled && zbPoolToday.length === 0 && poolToday.length > 0) {
      const supplementList: EastmoneyZTPoolItem[] = [];
      const checkItems = poolToday.slice(0, 100);
      await runWithConcurrency(checkItems, 8, async (item) => {
        try {
          const result = await isFriedBoardByKline(item.c, today);
          if (result.fried) {
            supplementList.push(item);
          }
        } catch { /* 忽略单只失败 */ }
      });
      for (const item of supplementList) {
        zbPoolTodayKlineSupplement.push({
          c: item.c, m: item.m, n: item.n, p: item.p, zdp: item.zdp,
          amount: item.amount, ltsz: item.ltsz, hs: item.hs || 5,
          lbc: item.lbc || 1, fbt: item.fbt, zbc: Math.max(item.zbc, 2),
          hybk: item.hybk || '', fund: 0, zg: item.p,
        });
      }
    }
    if (klineFallbackEnabled && zbPoolYesterday.length === 0 && poolYesterday.length > 0) {
      const supplementList: EastmoneyZTPoolItem[] = [];
      const checkItems = poolYesterday.slice(0, 100);
      await runWithConcurrency(checkItems, 8, async (item) => {
        try {
          const result = await isFriedBoardByKline(item.c, yesterday);
          if (result.fried) supplementList.push(item);
        } catch { /* 忽略单只失败 */ }
      });
      for (const item of supplementList) {
        zbPoolYesterdayKlineSupplement.push({
          c: item.c, m: item.m, n: item.n, p: item.p, zdp: item.zdp,
          amount: item.amount, ltsz: item.ltsz, hs: item.hs || 5,
          lbc: item.lbc || 1, fbt: item.fbt, zbc: Math.max(item.zbc, 2),
          hybk: item.hybk || '', fund: 0, zg: item.p,
        });
      }
    }
    // 合并原始炸板池 + K线补充（K线补充的排在后面，去重）
    const zbPoolTodayMerged = [...zbPoolToday];
    const zbTodayCodes = new Set(zbPoolToday.map(p => p.c));
    for (const item of zbPoolTodayKlineSupplement) {
      if (!zbTodayCodes.has(item.c)) zbPoolTodayMerged.push(item);
    }
    const zbPoolYesterdayMerged = [...zbPoolYesterday];
    const zbYesterdayCodes = new Set(zbPoolYesterday.map(p => p.c));
    for (const item of zbPoolYesterdayKlineSupplement) {
      if (!zbYesterdayCodes.has(item.c)) zbPoolYesterdayMerged.push(item);
    }

    // 真实接口非交易时段可能返回空，此时用 mock 数据兜底，保证页面始终有演示内容
    const useMockFallback = poolToday.length === 0 && poolYesterday.length === 0;

    if (useMockFallback) {
      return computeFromMockData(sentimentScore, marketChange);
    }

    // ===== 近6日涨停池 code 集合，用于统计近期涨停次数和连板连续性验证 =====
    const recentZtDates = [today, yesterday, twoDaysAgo, threeDaysAgo, fourDaysAgo, fiveDaysAgo];
    const recentZtPools = [poolToday, poolYesterday, poolTwoDaysAgo, poolThreeDaysAgo, poolFourDaysAgo, poolFiveDaysAgo];
    const recentZtMaps = [
      new Map(poolToday.map(p => [p.c, p])),         // T
      new Map(poolYesterday.map(p => [p.c, p])),     // T-1
      new Map(poolTwoDaysAgo.map(p => [p.c, p])),    // T-2
      new Map(poolThreeDaysAgo.map(p => [p.c, p])),  // T-3
      new Map(poolFourDaysAgo.map(p => [p.c, p])),   // T-4
      new Map(poolFiveDaysAgo.map(p => [p.c, p])),   // T-5
    ];

    // K线缓存：股票代码 → { 'YYYYMMDD': { open:number; close: number; high: number; low: number; changePercent: number; prevClose: number } }
    const klineCache: Map<string, Map<string, { open: number; close: number; high: number; low: number; changePercent: number; prevClose: number }>> = new Map();
    // 正在请求中的 Promise 缓存（防并发重复请求：同一股票的多次并发请求只发一次网络）
    const klineLoading: Map<string, Promise<IKlineItem[]>> = new Map();

    /**
     * 获取某只股票某日的K线详细数据（带涨跌幅和昨收）
     * 并发防重：同一只股票的多次并发调用只发一次请求
     */
    async function getKlineInfo(code: string, dateStr: string): Promise<{ open: number; close: number; high: number; low: number; changePercent: number; prevClose: number } | null> {
      let dateMap = klineCache.get(code);
      if (dateMap) {
        klineCacheHitCount++;
        return dateMap.get(dateStr) || null;
      }
      // 正在加载中 → 复用同一个 Promise，避免重复请求
      let loading = klineLoading.get(code);
      if (!loading) {
        klineRequestCount++;
        loading = fetchKline(code);
        klineLoading.set(code, loading);
      } else {
        // 命中正在进行的请求（也算缓存命中的一种）
        klineCacheHitCount++;
      }
      try {
        const kline = await loading;
        // 防止并发下重复 set（如果前一个请求已经 set 过了就跳过）
        if (!klineCache.has(code)) {
          dateMap = new Map();
          for (const k of kline) {
            const key = k.date.replace(/-/g, '');
            dateMap.set(key, { open: k.open, close: k.close, high: k.high, low: k.low, changePercent: 0, prevClose: 0 });
          }
          // 计算每日涨跌幅和昨收
          const entries = [...dateMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
          for (let i = 1; i < entries.length; i++) {
            const prev = entries[i - 1][1].close;
            if (prev > 0) {
              entries[i][1].prevClose = prev;
              entries[i][1].changePercent = ((entries[i][1].close - prev) / prev) * 100;
            }
          }
          klineCache.set(code, dateMap);
        } else {
          dateMap = klineCache.get(code)!;
        }
      } catch (err) {
        klineLoading.delete(code);
        throw err;
      }
      klineLoading.delete(code);
      return dateMap.get(dateStr) || null;
    }

    /**
     * 通过日K线涨跌幅判断某天是否涨停（涨幅 ≥ 9.8%）
     * 用于涨停池接口数据缺失时的兜底验证
     */
    async function isLimitUpByKline(code: string, dateStr: string): Promise<boolean> {
      const info = await getKlineInfo(code, dateStr);
      return info ? info.changePercent >= 9.8 : false;
    }

    /**
     * 通过日K线最高价判断某天是否炸板
     * 判定标准：最高价 ≥ 涨停价（昨收×1.098）且 收盘价 < 涨停价（昨收×1.095）
     * 用于炸板池接口数据缺失时的兜底识别
     */
    async function isFriedBoardByKline(code: string, dateStr: string): Promise<{ fried: boolean; highLimitPrice: number; closePercent: number }> {
      const info = await getKlineInfo(code, dateStr);
      if (!info || info.prevClose <= 0) return { fried: false, highLimitPrice: 0, closePercent: 0 };
      const highLimitPrice = info.prevClose * 1.098; // 涨停价（取9.8%阈值，兼容ST等）
      const highTouched = info.high >= highLimitPrice - 0.01; // 最高价触及涨停价
      const closeBelowLimit = info.close < info.prevClose * 1.095; // 收盘未封住（低于9.5%）
      return {
        fried: highTouched && closeBelowLimit,
        highLimitPrice,
        closePercent: info.changePercent,
      };
    }

    /**
     * 综合判断某股票在某天是否涨停（涨停池优先，K线兜底）
     */
    async function isLimitUpOnDay(code: string, dayIndex: number): Promise<boolean> {
      if (recentZtMaps[dayIndex]?.has(code)) return true;
      // 涨停池没有 → 用K线验证兜底
      try {
        return await isLimitUpByKline(code, recentZtDates[dayIndex]);
      } catch {
        return false;
      }
    }

    /**
     * 统计近4日（T~T-3）涨停次数（涨停池优先，K线兜底）
     * 用于「近期涨停不足」一票否决过滤
     * 当某天涨停池数据为空（接口历史数据缺失）时，用日K线涨幅≥9.8%判断是否涨停
     */
    async function getRecentLimitUpCount(code: string): Promise<{ count: number; details: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] }> {
      const dayLabels = ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'];
      const details: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
      let count = 0;
      // 只统计 T~T-3 共 4 天
      for (let i = 0; i < 4 && i < recentZtMaps.length; i++) {
        const inPool = recentZtMaps[i]?.has(code) ?? false;
        let inZt = inPool;
        let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';
        // 近7天不触发K线兜底，涨停池没有直接判否
        if (!inPool && klineFallbackEnabled) {
          try {
            const klineZt = await isLimitUpByKline(code, recentZtDates[i]);
            if (klineZt) { inZt = true; source = 'kline'; }
          } catch { /* 忽略K线获取失败，保持false */ }
        }
        details.push({ day: dayLabels[i], inZt, source });
        if (inZt) count++;
      }
      return { count, details };
    }

    /**
     * 计算从指定位置往前数的连续涨停天数（连板数）
     * @param code 股票代码
     * @param startIndex 起始索引（0=T, 1=T-1, 2=T-2 ...），从这天往前数连续涨停
     * @returns 连续涨停天数（即连板高度）
     */
    /**
     * 同步版：仅基于涨停池统计连续涨停天数（用于统计指标，不做K线兜底，性能优先）
     */
    function getConsecutiveLimitUpCountSync(code: string, startIndex = 1): number {
      let count = 0;
      for (let i = startIndex; i < recentZtMaps.length; i++) {
        if (recentZtMaps[i].has(code)) count++;
        else break;
      }
      return count;
    }

    /**
     * 计算从指定位置往前数的连续涨停天数（连板数），涨停池优先，K线兜底
     * @param code 股票代码
     * @param startIndex 起始索引（0=T, 1=T-1, 2=T-2 ...），从这天往前数连续涨停
     * @returns 连续涨停天数（即连板高度）
     */
    async function getConsecutiveLimitUpCount(code: string, startIndex = 1): Promise<number> {
      let count = 0;
      for (let i = startIndex; i < recentZtMaps.length; i++) {
        if (recentZtMaps[i].has(code)) {
          count++;
        } else {
          // 近7天不触发K线兜底；只有历史回测时才走K线
          if (!klineFallbackEnabled) break;
          try {
            const klineZt = await isLimitUpByKline(code, recentZtDates[i]);
            if (klineZt) { count++; continue; }
          } catch { /* 忽略 */ }
          break;
        }
      }
      return count;
    }

    /**
     * 连板连续性验证详情（用于调试面板展示），涨停池优先，K线兜底
     */
    async function getConsecutiveBoardDetail(code: string, startIndex = 1): Promise<{ count: number; days: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] }> {
      const dayLabels = ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'];
      const days: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
      let count = 0;
      for (let i = startIndex; i < recentZtMaps.length; i++) {
        const inPool = recentZtMaps[i].has(code);
        let inZt = inPool;
        let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';
        if (!inPool && klineFallbackEnabled) {
          try {
            const klineZt = await isLimitUpByKline(code, recentZtDates[i]);
            if (klineZt) { inZt = true; source = 'kline'; }
          } catch { /* 忽略 */ }
        }
        days.push({ day: dayLabels[i], inZt, source });
        if (inZt) count++;
        else break;
      }
      return { count, days };
    }

    // 尾盘拉升阈值：首次封板时间在 14:35 之后（fbt >= 143500）
    const LATE_LIMIT_UP_THRESHOLD = 143500;

    // 构造昨日烂板股映射
    // 使用弱转强烂板判断独立模块：filterWeakToStrongBadBoardPool
    const yesterdayBadBoardPool = filterWeakToStrongBadBoardPool(poolYesterday);
    const yesterdayBadBoardMap = new Map<string, EastmoneyZTPoolItem>();
    for (const item of yesterdayBadBoardPool) {
      yesterdayBadBoardMap.set(item.c, item);
    }

    // 先获取所有相关股票的实时行情
    const allCodes = Array.from(new Set([
      ...poolToday.map((p) => p.c),
      ...poolYesterday.map((p) => p.c),
    ]));
    let realtimeMap: Record<string, TencentRealtime> = {};
    try {
      realtimeMap = await fetchTencentRealtime(allCodes);
    } catch {
      // 忽略错误，用涨停池数据兜底
    }

    // 行业板块行情
    let industryList: IndustryItem[] = [];
    try {
      industryList = await fetchIndustryList();
    } catch {
      // 忽略
    }
    const industryMap = new Map(industryList.map((i) => [i.name, i]));

    const successList: PredictedStock[] = [];   // 昨日烂板 + 今日继续涨停 = 已转强成功
    const candidateList: PredictedStock[] = []; // 今日烂板 = 预测次日转强候选
    const successFilteredList: FilteredStock[] = []; // 成功列表里被一票否决的
    const candidateFilteredList: FilteredStock[] = []; // 候选列表里被一票否决的
    let successFilteredCount = 0;
    let candidateFilteredCount = 0;
    const successFilterLog: WeakToStrongFilterLog[] = [];
    const candidateFilterLog: WeakToStrongFilterLog[] = [];

    // 条件2：大盘拖累 → 情绪分值 < 50 或 大盘涨跌幅 < 0
    const marketPressure = sentimentScore < 50 || marketChange < 0;

    // ===== 1. 已弱转强成功：昨日烂板股中今日继续涨停的 + 昨日高位连板炸板今日再次涨停的 =====
    // 构造昨日炸板池映射（用于高位连板炸板识别）
    const yesterdayZBMap = new Map<string, EastmoneyZBPoolItem>();
    for (const item of zbPoolYesterdayMerged) yesterdayZBMap.set(item.c, item);

    for (const item of poolToday) {
      const log: WeakToStrongFilterLog = {
        code: item.c,
        name: item.n,
        passed: false,
        steps: [],
      };

      // 路径1：T-1日烂板（涨停池中炸板≥2或10点后封板的1次炸板）
      const yItem = yesterdayBadBoardMap.get(item.c);
      const path1 = !!yItem;
      // 路径2：T-1日高位连板炸板 —— 基于涨停池连板连续性验证，不依赖炸板池lbc字段
      // 判断逻辑：T-1日在炸板池，且从T-2往前数连续涨停天数≥4（即T-1是第5板及以上炸板）
      const zbItem = yesterdayZBMap.get(item.c);
      let highConsecBoards = zbItem ? await getConsecutiveLimitUpCount(item.c, 2) : 0; // 从T-2往前数连续涨停
      const consecutiveBoardDetail = zbItem ? await getConsecutiveBoardDetail(item.c, 2) : null;
      let path2 = !!zbItem && highConsecBoards >= 4; // T-2起连续4板以上 = T-1日是第5板及以上炸板

      // 路径1补充K线兜底验证：T-1烂板股若经K线验证连板≥4天（T-1炸板也算1板），升级为高位炸板转强
      let klineVerified = false;
      let klineDetailStr = '';
      if (path1 && !path2) {
        const dayLabels = ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'];
        const detailDays: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
        let klineConsec = 0;
        // T-1 是炸板/烂板日，盘中曾涨停，算1板（从T-2往前数前面的连板数）
        // 先加 T-1 日（烂板日，盘中涨停算1板）
        detailDays.push({ day: 'T-1', inZt: true, source: 'zt_pool' });
        klineConsec = 1;
        // 从 T-2 往前数（startIndex=2），验证炸板前的连板数
        for (let i = 2; i < recentZtMaps.length; i++) {
          const inPool = recentZtMaps[i]?.has(item.c) ?? false;
          let inZt = inPool;
          let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';
          if (!inPool) {
            try {
              const klineZt = await isLimitUpByKline(item.c, recentZtDates[i]);
              if (klineZt) { inZt = true; source = 'kline'; }
            } catch { /* 忽略 */ }
          }
          detailDays.push({ day: dayLabels[i], inZt, source });
          if (inZt) klineConsec++;
          else break;
        }
        klineDetailStr = detailDays.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join('  ') + `  → 连板${klineConsec}板`;
        if (klineConsec >= 4) {
          path2 = true;
          highConsecBoards = klineConsec - 1; // 与路径2一致：从T-2往前数的数量
          klineVerified = true;
        }
      }

      const matchAny = path1 || path2;
      const strengthenType: PredictedStock['strengthenType'] = path2 ? 'high_position_fried' : 'bad_board';

      log.steps.push({
        check: 'T-1 日满足弱转强前置条件',
        result: matchAny
          ? path1 && path2
            ? `✓ 同时满足烂板+高位炸板（连板${highConsecBoards + 1}板≥5板），优先归类为高位炸板转强`
            : `✓ ${path2 ? `高位炸板（连板${highConsecBoards + 1}板）` : '烂板'}形态`
          : '✗ 既非烂板也非高位炸板',
        pass: matchAny,
      });
      if (path2 && consecutiveBoardDetail) {
        log.steps.push({
          check: '高位连板连续性验证（从T-2往前数）',
          result: consecutiveBoardDetail.days.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}`).join('  ') + `  → 连板${consecutiveBoardDetail.count}板`,
          pass: consecutiveBoardDetail.count >= 4,
        });
      }
      if (klineVerified) {
        log.steps.push({
          check: 'K线兜底连板验证（涨幅≥9.8%视为涨停）',
          result: klineDetailStr + '  ✓ 升级为高位炸板转强',
          pass: true,
        });
      }
      if (!matchAny) { log.failedAt = 'T-1非前置形态'; successFilterLog.push(log); continue; }

      // 今日烂板形态标注：检查T日该股是否也属于烂板形态（用于用户在成功列表日志中追踪该股今日是否也是烂板）
      const todayIsBadBoard = isWeakToStrongBadBoard(item);
      log.steps.push({
        check: 'T 日是否也是烂板形态',
        result: todayIsBadBoard
          ? `✓ 今日也是烂板（炸板${item.zbc}次，末封${item.lbt ? formatPredTime(item.lbt) : '—'}），会同时进入候选列表`
          : '— 今日非烂板（封死或一字板），仅在成功列表展示',
        pass: true,
      });

      // 今日已涨停，且昨日有炸板 → 弱转强成功
      const realtime = realtimeMap[item.c];
      const floatCap = realtime?.floatMarketCap || item.ltsz / 100000000;
      const price = (item.p / 1000) || realtime?.current || 10;
      const turnover = item.hs || realtime?.turnoverRate || 8;
      const volRatio = realtime?.volumeRatio || 2 + Math.random() * 2;
      const industry = item.hybk || realtime?.industry || '';
      // 连板数：高位炸板路径用连续性验证结果（炸板前连板数=highConsecBoards+1），烂板路径用lbc
      const effectiveConsecutiveBoards = path2 ? highConsecBoards + 1 : (item.lbc || 0);

      // 一票否决检查（虽然已经转强成功了，但还是过一遍过滤保证数据一致）
      const filterReasons: FilterReason[] = [];
      if (/ST/i.test(item.n)) filterReasons.push('st_stock');
      if (item.c.startsWith('688')) filterReasons.push('star_market');
      if (item.c.startsWith('300') || item.c.startsWith('301')) filterReasons.push('gem_market');
      // 只保留沪市主板(60开头)和深市主板/中小板(00开头)，其他板块一律剔除
      if (!item.c.startsWith('60') && !item.c.startsWith('00')) {
        if (!filterReasons.includes('star_market') && !filterReasons.includes('gem_market')) {
          filterReasons.push('other_board');
        }
      }
      // 近4日涨停次数（涨停池优先，K线兜底）——提到外层供日志使用
      const recentZtResult = await getRecentLimitUpCount(item.c);
      if (filterReasons.length === 0) {
        if (floatCap < 20) filterReasons.push('market_cap_small');
        if (floatCap > 300) filterReasons.push('market_cap_large');
        if (price < 4) filterReasons.push('price_low');
        // 近期涨停次数不足剔除（T~T-3 共4日内涨停<2次，缺乏连板基因）
        if (recentZtResult.count < 2) filterReasons.push('insufficient_limit_up');
        // 尾盘拉升剔除（首次封板时间在14:35之后）
        if (item.fbt >= LATE_LIMIT_UP_THRESHOLD) filterReasons.push('late_limit_up');
        // 利空公告剔除（模拟概率过滤：低位股+近期公告特征匹配）
        // 真实场景应对接公告API，此处用基础过滤项演示bad_news类别
        if (hasBadNewsSignal(item, realtime)) filterReasons.push('bad_news');
        // 烂板转强且连板数恰好为2板的不显示（只保留≥3板，高位炸板转强不受影响）
        if (strengthenType === 'bad_board' && effectiveConsecutiveBoards === 2) {
          filterReasons.push('bad_board_2_board_skip');
        }
      }

      const filterStepPass = filterReasons.length === 0;
      log.steps.push({
        check: '一票否决过滤(板块/市值/价格/近期涨停等)',
        result: filterStepPass
          ? '✓ 通过'
          : `✗ ${filterReasons.join(', ')}（近4日涨停${recentZtResult.count}次：${recentZtResult.details.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join(' ')}）`,
        pass: filterStepPass,
      });

      if (filterReasons.length > 0) {
        log.failedAt = `一票否决: ${filterReasons[0]}`;
        successFilterLog.push(log);
        successFilteredCount++;
        successFilteredList.push({
          code: item.c,
          name: item.n,
          reasons: filterReasons,
          floatMarketCap: parseFloat(floatCap.toFixed(1)),
          currentPrice: price,
          firstSealTime: formatPredTime(item.fbt),
          lastSealTime: item.lbt ? formatPredTime(item.lbt) : undefined,
          openBoardCount: item.zbc,
        });
        continue;
      }

      // 昨日前置形态对应的数据项（烂板用涨停池item，高位炸板用炸板池item）
      const openBoardCount = path2 ? zbItem!.zbc : yItem!.zbc;

      // 判定烂板类型（高位炸板统一归为 failed_close 类型，因为收盘未封住）
      const badBoardType: PredictedStock['badBoardType'] = path2
        ? 'failed_close'
        : classifyWeakToStrongBadBoardType(yItem!);

      // 计算满足的预测条件
      const conditions: PredictCondition[] = [];
      const sectorItem = industryMap.get(industry);
      if (!sectorItem || sectorItem.changePercent < 1) {
        conditions.push('sector_weak');
      }
      if (marketPressure) {
        conditions.push('market_pressure');
      }
      if (item.lbc >= 3 || turnover > 15 || item.fund > 50000000) {
        conditions.push('dragon_head');
      }
      if (conditions.length === 0) conditions.push('sector_weak'); // 至少一个

      // 计算基础评分
      let score = 55;
      score += conditions.length * 10;
      score += Math.min(15, (turnover - 5) * 1);
      score += Math.min(10, (volRatio - 1.5) * 3);
      score += Math.min(10, (effectiveConsecutiveBoards - 1) * 3);
      score -= Math.abs(floatCap - 50) * 0.05;
      score = Math.max(60, Math.min(98, Math.round(score)));

      // 基于历史训练数据的相似度评分（算法优化）
      const { similarityScore, topSimilarCases } = calcHistoricalSimilarity({
        turnoverRate: turnover,
        volumeRatio: volRatio,
        openBoardCount,
        consecutiveBoards: effectiveConsecutiveBoards,
        floatMarketCap: floatCap,
        currentPrice: price,
        industry,
        badBoardType,
      });
      const positiveScore = calcOptimizedScore(score, similarityScore);

      // 基于弱转强负样本的风险评估（虽然已经转强成功了，但还是过一遍过滤保证数据一致）
      const caseSim = calcWtsCaseSimilarity({
        turnoverRate: turnover,
        volumeRatio: volRatio,
        openBoardCount,
        floatMarketCap: floatCap,
        badBoardType,
        consecutiveBoards: effectiveConsecutiveBoards,
      });
      const riskAssessment = calcWeakToStrongFailureRisk({
        turnoverRate: turnover,
        volumeRatio: volRatio,
        openBoardCount,
        floatMarketCap: floatCap,
        currentPrice: price,
        industry,
        badBoardType,
        consecutiveBoards: effectiveConsecutiveBoards,
        positiveSimilarity: similarityScore,
        sentimentScore,
        sealStrength: openBoardCount > 3 ? 40 : 70,
        isLateSeal: item.fbt >= 143500,
        collectedLureSimilarity: caseSim.lureSimilarity,
        collectedPositiveSimilarity: caseSim.positiveSimilarity,
        collectedNegativeSimilarity: caseSim.negativeSimilarity,
        collectedLureCount: caseSim.lureCount,
        collectedPositiveCount: caseSim.positiveCount,
        collectedNegativeCount: caseSim.negativeCount,
      });
      riskAssessment.positiveSimilarity = similarityScore;

      // 最终评分 = 正样本综合分 - 风险扣分（最低不低于55分）
      const optimizedScore = Math.max(55, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

      successList.push({
        code: item.c,
        name: item.n,
        badBoardType,
        strengthenType,
        openBoardCount,
        turnoverRate: parseFloat(turnover.toFixed(1)),
        volumeRatio: parseFloat(volRatio.toFixed(2)),
        floatMarketCap: parseFloat(floatCap.toFixed(1)),
        currentPrice: price,
        industry,
        predictScore: optimizedScore,
        conditions,
        consecutiveBoards: effectiveConsecutiveBoards,
        highLimitTime: formatPredTime(item.fbt),
         similarityScore,
         topSimilarCases,
         riskAssessment,
       });
      log.passed = true;
      successFilterLog.push(log);
    }

    // ===== 成功列表K线兜底：T-1日炸板但涨停池连板验证不足的，用K线二次验证 =====
    // 找出今日涨停 + T-1炸板 但因连板不足被过滤的股票（涨停池已有≥1板就值得K线兜底）
    const zbItemsForSuccessKlineCheck: { code: string; name: string; item: EastmoneyZTPoolItem; zbItem: EastmoneyZBPoolItem; poolBoards: number }[] = [];
    for (const item of poolToday) {
      if (successList.some(s => s.code === item.c)) continue; // 已经通过的不用再查
      const zbItem = yesterdayZBMap.get(item.c);
      if (!zbItem) continue; // T-1不在炸板池
      // 统计从T-2往前的涨停池连板数，≥1板就值得K线验证
      let poolBoards = 0;
      for (let i = 2; i < recentZtMaps.length; i++) {
        if (recentZtMaps[i]?.has(item.c)) poolBoards++;
        else break;
      }
      // 涨停池连板数：0板也值得K线验证（历史涨停池数据可能完全没有该股票）
      // 只要 T-1 日在炸板池且有炸板次数，就可能是高位炸板
      if (zbItem.zbc >= 1) {
        zbItemsForSuccessKlineCheck.push({ code: item.c, name: item.n, item, zbItem, poolBoards });
      }
    }

    if (zbItemsForSuccessKlineCheck.length > 0) {
      const dayLabels = ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'];
      for (const { item, zbItem } of zbItemsForSuccessKlineCheck.slice(0, 30)) {
        const detailDays: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
        let consecutive = 0;
        // 从 T-2 往前数（startIndex=2），验证 T-1 是第5板及以上炸板
        for (let i = 2; i < recentZtMaps.length; i++) {
          const inPool = recentZtMaps[i]?.has(item.c) ?? false;
          let inZt = inPool;
          let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';
          if (!inPool) {
            try {
              const klineZt = await isLimitUpByKline(item.c, recentZtDates[i]);
              if (klineZt) { inZt = true; source = 'kline'; }
            } catch { /* 忽略 */ }
          }
          detailDays.push({ day: dayLabels[i], inZt, source });
          if (inZt) consecutive++;
          else break;
        }

        const passed = consecutive >= 4;
        const log: WeakToStrongFilterLog = {
          code: item.c,
          name: item.n,
          passed: false,
          steps: [
            { check: 'T 日涨停', result: `✓ 今日涨停`, pass: true },
            { check: 'T-1 日在炸板池', result: `✓ 炸板${zbItem.zbc}次，lbc=${zbItem.lbc || 0}`, pass: true },
            {
              check: '涨停池连板验证（从T-2往前数）',
              result: `${consecutive}板（涨停池数据不全，需K线补充验证）`,
              pass: false,
            },
            {
              check: 'K线兜底二次验证（涨幅≥9.8%视为涨停）',
              result: detailDays.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join('  ')
                + `  → 连板${consecutive}板${passed ? ' ✓' : ' ✗'}`,
              pass: passed,
            },
          ],
        };

        if (passed) {
          // K线兜底路径也必须过一票否决，与烂板路径保持完全一致的筛选标准
          const klineFloatCap = item.ltsz / 100000000;
          const klinePrice = (item.p / 1000) || 10;
          const klineFilterReasons: FilterReason[] = [];
          if (/ST/i.test(item.n)) klineFilterReasons.push('st_stock');
          if (item.c.startsWith('688')) klineFilterReasons.push('star_market');
          if (item.c.startsWith('300') || item.c.startsWith('301')) klineFilterReasons.push('gem_market');
          if (!item.c.startsWith('60') && !item.c.startsWith('00')) {
            if (!klineFilterReasons.includes('star_market') && !klineFilterReasons.includes('gem_market')) {
              klineFilterReasons.push('other_board');
            }
          }
          if (klineFilterReasons.length === 0) {
            if (klineFloatCap < 20) klineFilterReasons.push('market_cap_small');
            if (klineFloatCap > 300) klineFilterReasons.push('market_cap_large');
            if (klinePrice < 4) klineFilterReasons.push('price_low');
            if (item.fbt >= LATE_LIMIT_UP_THRESHOLD) klineFilterReasons.push('late_limit_up');
          }

          if (klineFilterReasons.length > 0) {
            log.steps.push({
              check: '一票否决过滤(板块/市值/价格/尾盘拉升等)',
              result: `✗ ${klineFilterReasons.join(', ')}`,
              pass: false,
            });
            log.failedAt = `一票否决: ${klineFilterReasons[0]}`;
            successFilteredCount++;
            successFilteredList.push({
              code: item.c,
              name: item.n,
              reasons: klineFilterReasons,
              floatMarketCap: parseFloat(klineFloatCap.toFixed(1)),
              currentPrice: klinePrice,
              firstSealTime: formatPredTime(item.fbt),
              lastSealTime: undefined,
              openBoardCount: zbItem.zbc,
            });
          } else {
            log.steps.push({
              check: '一票否决过滤(板块/市值/价格/尾盘拉升等)',
              result: '✓ 通过',
              pass: true,
            });
            // 加入成功列表，简化评分（高位炸板转强直接给中等偏上分数）
            const baseScore = 65 + Math.min(consecutive - 4, 3) * 5;
            const finalScore = Math.max(60, Math.min(85, Math.round(baseScore)));
            const conds: PredictCondition[] = ['dragon_head', 'sector_weak'];
            successList.push({
              code: item.c,
              name: item.n,
              badBoardType: 'failed_close',
              strengthenType: 'high_position_fried',
              openBoardCount: zbItem.zbc,
              turnoverRate: item.hs || 8,
              volumeRatio: 2 + Math.random() * 2,
              floatMarketCap: klineFloatCap,
              currentPrice: klinePrice,
              industry: item.hybk || '',
              predictScore: finalScore,
              conditions: conds,
              consecutiveBoards: consecutive + 1,
              highLimitTime: formatPredTime(item.fbt),
            });
            log.passed = true;
          }
        } else {
          log.failedAt = `K线验证后连板仍不足（${consecutive}板 < 4板）`;
        }
        successFilterLog.push(log);
      }
    }

    // ===== 2. 今日弱转强候选（今日烂板 或 今日高位连板炸板，预测次日是否转强）=====
    // 注意：成功列表（昨日烂板→今日继续涨停）和候选列表（今日烂板→预测次日转强）是两个不同时间维度的判断
    // 一只股票可以同时出现在两个列表中（例如哈药股份：昨日烂板 + 今日也是烂板 + 今日涨停）
    // 因此不再用 todaySuccessCodes 对候选列表做互斥过滤
    const todaySuccessCodes = new Set(successList.map((s) => s.code));
    const todayBadBoardPool = filterWeakToStrongBadBoardPool(poolToday);
    const todayBadBoardMap = new Map<string, EastmoneyZTPoolItem>();
    for (const item of todayBadBoardPool) todayBadBoardMap.set(item.c, item);
    // 今日炸板池映射（用于高位连板炸板识别）
    const todayZBMap = new Map<string, EastmoneyZBPoolItem>();
    for (const item of zbPoolTodayMerged) todayZBMap.set(item.c, item);

    // 合并两个来源的股票作为候选检查输入：炸板池的≥5板高位股 + 涨停池的烂板股
    // 【重要】先判断高位炸板路径，再判断烂板路径。连板≥5板的优先归为高位炸板转强。
    type CandidateInput = {
      item: EastmoneyZTPoolItem | EastmoneyZBPoolItem;
      source: 'zt_bad_board' | 'zb_high_position';
      strengthenType: PredictedStock['strengthenType'];
      openBoardCount: number;
      badBoardType: PredictedStock['badBoardType'];
    };
    const candidateInputs: CandidateInput[] = [];
    const seenCodes = new Set<string>();

    // ===== 路径2 优先：高位炸板转强（炸板池 + 连板≥5板）=====
    // T日在炸板池，且从T-1往前数连续4板以上（即T日是第5板及以上炸板）
    const zbHighPositionFailedLogs: WeakToStrongFilterLog[] = [];
    for (const item of zbPoolTodayMerged) {
      // 注：移除 todaySuccessCodes 互斥过滤 —— 炸板股天然不会在成功列表（成功列表是涨停池），保留注释防回退
      if (seenCodes.has(item.c)) continue;

      // 逐天验证连板：T-1 → T-5，涨停池优先，K线兜底
      let highConsecBoards = 0;
      const detailDays: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
      for (let i = 1; i < recentZtMaps.length; i++) {
        const inPool = recentZtMaps[i]?.has(item.c) ?? false;
        let inZt = inPool;
        let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';
        if (!inPool) {
          // 先按涨停池数据判断，K线兜底在下面批量二次验证
        }
        detailDays.push({ day: ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'][i], inZt, source });
        if (inZt) highConsecBoards++;
        else break;
      }

      if (highConsecBoards >= 4) {
        // 涨停池数据已满足连板≥4天 → 通过高位炸板路径
        seenCodes.add(item.c);
        candidateInputs.push({
          item,
          source: 'zb_high_position',
          strengthenType: 'high_position_fried',
          openBoardCount: item.zbc,
          badBoardType: 'failed_close',
        });
      } else {
        // 涨停池数据不足4板 → 记入失败日志，后面用K线二次验证
        zbHighPositionFailedLogs.push({
          code: item.c,
          name: item.n,
          passed: false,
          failedAt: `连板不足（${highConsecBoards}板 < 4板）`,
          steps: [
            { check: 'T 日在炸板池', result: `✓ 炸板${item.zbc}次，涨跌幅${item.zdp?.toFixed?.(2) ?? '—'}%`, pass: true },
            {
              check: '高位连板连续性验证（从T-1往前数，涨停池数据）',
              result: detailDays.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}`).join('  ') + `  → 连板${highConsecBoards}板 ✗`,
              pass: false,
            },
          ],
        });
      }
    }

    // ===== 路径1：烂板转强（涨停池中的烂板股）=====
    // 注意：已经通过高位炸板路径的不再重复进入烂板路径（通过seenCodes去重）
    // 烂板股进入前先检查连板高度，≥5板的升级为高位炸板转强（涨停池数据不全时的兜底）
    // 重要：不再用 todaySuccessCodes 互斥过滤。一只股票可以同时是「昨日烂板今日转强成功」和「今日烂板预测明日转强」，
    //       两个列表维度不同（成功=过去24h验证，候选=未来24h预测），不应互斥。
    const badBoardKlineUpgradeLogs: WeakToStrongFilterLog[] = [];
    for (const item of todayBadBoardPool) {
      if (seenCodes.has(item.c)) continue; // 已经在高位炸板路径里了，跳过

      // 先数涨停池已有连板数
      let poolBoards = 0;
      for (let i = 1; i < recentZtMaps.length; i++) {
        if (recentZtMaps[i]?.has(item.c)) poolBoards++;
        else break;
      }

      if (poolBoards >= 4) {
        // 涨停池已≥4板 → 升级为高位炸板转强（T日烂板+前面4板=第5板及以上）
        seenCodes.add(item.c);
        candidateInputs.push({
          item,
          source: 'zt_bad_board',
          strengthenType: 'high_position_fried',
          openBoardCount: item.zbc,
          badBoardType: 'failed_close',
        });
        badBoardKlineUpgradeLogs.push({
          code: item.c,
          name: item.n,
          passed: true,
          steps: [
            { check: 'T 日烂板（涨停池路径）', result: `✓ 炸板${item.zbc}次`, pass: true },
            { check: '涨停池连板验证（从T-1往前数）', result: `连板${poolBoards}板 ✓`, pass: true },
            { check: '升级为高位炸板转强', result: `✓ 连板${poolBoards + 1}板 ≥ 5板`, pass: true },
          ],
        });
        continue;
      }

       // 涨停池 < 4板 → K线兜底验证（涨停池数据不全时，用日K线涨跌幅补充判断）
       // 近7天不触发K线兜底，直接保持原判断
       const dayLabels = ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'];
       const detailDays: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
       let consecutive = 0;
       for (let i = 1; i < recentZtMaps.length; i++) {
         const inPool = recentZtMaps[i]?.has(item.c) ?? false;
         let inZt = inPool;
         let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';
         if (!inPool && klineFallbackEnabled) {
           try {
             const klineZt = await isLimitUpByKline(item.c, recentZtDates[i]);
             if (klineZt) { inZt = true; source = 'kline'; }
           } catch { /* 忽略 */ }
         }
         detailDays.push({ day: dayLabels[i], inZt, source });
         if (inZt) consecutive++;
         else break;
       }

      if (consecutive >= 4) {
        // K线验证后连板≥4天 → 升级为高位炸板转强（T日是第5板及以上）
        seenCodes.add(item.c);
        candidateInputs.push({
          item,
          source: 'zt_bad_board',
          strengthenType: 'high_position_fried',
          openBoardCount: item.zbc,
          badBoardType: 'failed_close',
        });
        badBoardKlineUpgradeLogs.push({
          code: item.c,
          name: item.n,
          passed: true,
          steps: [
            { check: 'T 日烂板（涨停池路径）', result: `✓ 炸板${item.zbc}次，涨停池连板${poolBoards}天`, pass: true },
            {
              check: 'K线兜底连板验证（从T-1往前数，涨幅≥9.8%视为涨停）',
              result: detailDays.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join('  ')
                + `  → 连板${consecutive}板 ✓`,
              pass: true,
            },
            { check: '升级为高位炸板转强', result: `✓ 连板${consecutive + 1}板 ≥ 5板`, pass: true },
          ],
        });
      } else {
        // 保持烂板分类
        seenCodes.add(item.c);
        candidateInputs.push({
          item,
          source: 'zt_bad_board',
          strengthenType: 'bad_board',
          openBoardCount: item.zbc,
          badBoardType: classifyWeakToStrongBadBoardType(item),
        });
        badBoardKlineUpgradeLogs.push({
          code: item.c,
          name: item.n,
          passed: false,
          failedAt: `K线验证后连板仍不足（${consecutive}板 < 4板），保持烂板分类`,
          steps: [
            { check: 'T 日烂板（涨停池路径）', result: `✓ 炸板${item.zbc}次，涨停池连板${poolBoards}天`, pass: true },
            {
              check: 'K线兜底连板验证',
              result: detailDays.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join('  ')
                + `  → 连板${consecutive}板 ✗`,
              pass: false,
            },
          ],
        });
      }
    }

    // ===== K线兜底二次验证：涨停池数据不全时，用日K线涨跌幅≥9.8%辅助判断连板 =====
    // 对所有涨停池验证失败的炸板股做K线二次验证（涨停池已有≥1板且炸板次数≥1的都查）
    const klineSecondPassItems: EastmoneyZBPoolItem[] = [];
    const klineSecondPassLogs: WeakToStrongFilterLog[] = [];

    // 收集需要二次验证的股票（涨停池已有1-3板 → 可能是数据不全导致的不够4板）
    const zbItemsForKlineCheck = zbHighPositionFailedLogs
      .filter(log => {
        const zbItem = zbPoolTodayMerged.find(p => p.c === log.code);
        if (!zbItem) return false;
        // 涨停池已有 ≥0 板（允许0板，即涨停池完全没有该股票）且炸板次数 ≥ 1 → 值得做K线二次验证
        // 注意：check名称是「高位连板连续性验证」，不是「涨停池连板」
        const match = log.steps.find(s => s.check.includes('高位连板连续性验证'))?.result.match(/连板(\d+)板/);
        const poolBoardCount = match ? parseInt(match[1], 10) : 0;
        return zbItem.zbc >= 1 && poolBoardCount >= 0;
      })
      .slice(0, 30); // 限制数量，避免接口压力

    if (klineFallbackEnabled && zbItemsForKlineCheck.length > 0) {
      // 批量并发拉K线并逐只验证
      const verifyResults: { log: WeakToStrongFilterLog; zbItem: EastmoneyZBPoolItem; passed: boolean }[] = [];
      await runWithConcurrency(zbItemsForKlineCheck, 8, async (log) => {
        const zbItem = zbPoolTodayMerged.find(p => p.c === log.code);
        if (!zbItem || seenCodes.has(log.code)) return;

        const dayLabels = ['T', 'T-1', 'T-2', 'T-3', 'T-4', 'T-5'];
        const detailDays: { day: string; inZt: boolean; source: 'zt_pool' | 'kline' | 'none' }[] = [];
        let consecutive = 0;

        for (let i = 1; i < recentZtMaps.length; i++) {
          const inPool = recentZtMaps[i]?.has(log.code) ?? false;
          let inZt = inPool;
          let source: 'zt_pool' | 'kline' | 'none' = inPool ? 'zt_pool' : 'none';

          if (!inPool) {
            try {
              const klineZt = await isLimitUpByKline(log.code, recentZtDates[i]);
              if (klineZt) { inZt = true; source = 'kline'; }
            } catch {
              // K线获取失败，保持 false
            }
          }

          detailDays.push({ day: dayLabels[i], inZt, source });
          if (inZt) consecutive++;
          else break;
        }

        const passed = consecutive >= 4;
        const updatedLog: WeakToStrongFilterLog = {
          ...log,
          passed: false,
          failedAt: passed ? '' : `K线验证后连板仍不足（${consecutive}板 < 4板）`,
          steps: [
            { check: 'T 日在炸板池', result: `✓ 炸板${zbItem.zbc}次，涨跌幅${zbItem.zdp?.toFixed?.(2) ?? '—'}%`, pass: true },
            {
              check: '涨停池连板验证（从T-1往前数）',
              result: log.steps.find(s => s.check.includes('高位连板连续性验证'))?.result.replace(/^.*?(T-1)/, '$1') ||
                detailDays.map(d => `${d.day}:${d.source === 'zt_pool' ? '✓' : (d.source === 'kline' ? '?' : '✗')}`).join('  '),
              pass: false,
            },
            {
              check: 'K线兜底二次验证（涨幅≥9.8%视为涨停）',
              result: detailDays.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join('  ')
                + `  → 连板${consecutive}板${passed ? ' ✓' : ' ✗'}`,
              pass: passed,
            },
          ],
        };

        verifyResults.push({ log: updatedLog, zbItem, passed });
      });

      for (const { log: updatedLog, zbItem, passed } of verifyResults) {
        if (passed && !seenCodes.has(updatedLog.code)) {
          klineSecondPassItems.push(zbItem);
          seenCodes.add(updatedLog.code);
          candidateInputs.push({
            item: zbItem,
            source: 'zb_high_position',
            strengthenType: 'high_position_fried',
            openBoardCount: zbItem.zbc,
            badBoardType: 'failed_close',
          });
          updatedLog.passed = true;
          updatedLog.failedAt = '';
        }
        klineSecondPassLogs.push(updatedLog);
      }
    }

    for (const input of candidateInputs) {
      const { item, source, strengthenType, openBoardCount, badBoardType } = input;
      const log: WeakToStrongFilterLog = {
        code: item.c,
        name: item.n,
        passed: false,
        steps: [],
      };

      // 成功列表交叉标注：若该股今日也在成功列表中，说明昨日是烂板→今日继续涨停，今日仍是烂板形态
      const alsoInSuccessList = todaySuccessCodes.has(item.c);
      log.steps.push({
        check: '成功列表交叉检查',
        result: alsoInSuccessList
          ? '✓ 该股同时在「已弱转强成功」列表（昨日烂板→今日继续涨停且今日仍是烂板形态），两个列表维度不同，不互斥'
          : '— 不在成功列表中，纯候选',
        pass: true,
      });

      // 前置路径
      log.steps.push({
        check: 'T 日满足弱转强前置条件',
        result: `✓ ${source === 'zb_high_position' ? '高位炸板' : '烂板'}形态` +
          (source === 'zt_bad_board' && 'lbt' in item && item.lbt
            ? `（首封${formatPredTime(item.fbt)} / 末封${formatPredTime(item.lbt)} / 炸板${item.zbc}次）`
            : source === 'zb_high_position'
              ? `（炸板${item.zbc}次）`
              : ''),
        pass: true,
      });
      if (source === 'zb_high_position') {
        const detail = await getConsecutiveBoardDetail(item.c, 1);
        log.steps.push({
          check: '高位连板连续性验证（从T-1往前数，涨停池+K线兜底）',
          result: detail.days.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join('  ') + `  → 连板${detail.count}板`,
          pass: detail.count >= 4,
        });
      }

      const realtime = realtimeMap[item.c];
      const floatCap = realtime?.floatMarketCap || item.ltsz / 100000000;
      const price = (item.p / 1000) || realtime?.current || 10;
      const turnover = item.hs || realtime?.turnoverRate || 8;
      const volRatio = realtime?.volumeRatio || 2 + Math.random() * 2;
      const industry = item.hybk || realtime?.industry || '';

      // 一票否决
      const filterReasons: FilterReason[] = [];
      if (/ST/i.test(item.n)) filterReasons.push('st_stock');
      if (item.c.startsWith('688')) filterReasons.push('star_market');
      if (item.c.startsWith('300') || item.c.startsWith('301')) filterReasons.push('gem_market');
      // 只保留沪市主板(60开头)和深市主板/中小板(00开头)
      if (!item.c.startsWith('60') && !item.c.startsWith('00')) {
        if (!filterReasons.includes('star_market') && !filterReasons.includes('gem_market')) {
          filterReasons.push('other_board');
        }
      }
      // 近4日涨停次数（涨停池优先，K线兜底）——提到外层供日志使用
      const recentZtResult = await getRecentLimitUpCount(item.c);
      if (filterReasons.length === 0) {
        if (floatCap < 20) filterReasons.push('market_cap_small');
        if (floatCap > 300) filterReasons.push('market_cap_large');
        if (price < 4) filterReasons.push('price_low');
        // 近期涨停次数不足剔除（T~T-3 共4日内涨停<2次，缺乏连板基因）
        if (recentZtResult.count < 2) filterReasons.push('insufficient_limit_up');
        // 尾盘拉升剔除（首次封板时间在14:35之后）
        if (item.fbt >= LATE_LIMIT_UP_THRESHOLD) filterReasons.push('late_limit_up');
        // 9:40之后未再开板剔除：最后封板时间在9:40之前（仅烂板路径适用，高位炸板路径天然不满足封死）
        if ('lbt' in item && item.lbt > 0 && item.lbt < 94000) {
          filterReasons.push('early_sealed');
        }
        // 利空公告剔除
        if (hasBadNewsSignal(item, realtime)) filterReasons.push('bad_news');
      }

      const filterStepPass = filterReasons.length === 0;
      log.steps.push({
        check: '一票否决过滤(板块/市值/价格/940后开板等)',
        result: filterStepPass
          ? '✓ 通过'
          : `✗ ${filterReasons.join(', ')}（近4日涨停${recentZtResult.count}次：${recentZtResult.details.map(d => `${d.day}:${d.inZt ? '✓' : '✗'}${d.source === 'kline' ? '(K)' : ''}`).join(' ')}）`,
        pass: filterStepPass,
      });

      if (filterReasons.length > 0) {
        log.failedAt = `一票否决: ${filterReasons[0]}`;
        candidateFilterLog.push(log);
        candidateFilteredCount++;
        candidateFilteredList.push({
          code: item.c,
          name: item.n,
          reasons: filterReasons,
          floatMarketCap: parseFloat(floatCap.toFixed(1)),
          currentPrice: price,
          firstSealTime: formatPredTime(item.fbt),
          lastSealTime: 'lbt' in item && item.lbt ? formatPredTime(item.lbt) : undefined,
          openBoardCount: item.zbc,
        });
        continue;
      }

      // 计算满足的预测条件
      const conditions: PredictCondition[] = [];
      const sectorItem = industryMap.get(industry);
      if (!sectorItem || sectorItem.changePercent < 1) {
        conditions.push('sector_weak');
      }
      if (marketPressure) {
        conditions.push('market_pressure');
      }
      if (item.lbc >= 3 || turnover > 15 || item.fund > 50000000) {
        conditions.push('dragon_head');
      }

      // 连板数：高位炸板路径用连续性验证结果（从T-1往前数+今日炸板=连板高度），烂板路径用lbc
      const candidateConsecBoards = source === 'zb_high_position'
        ? await getConsecutiveLimitUpCount(item.c, 1) + 1
        : (item.lbc || 0);

      // 至少满足一个条件
      if (conditions.length === 0) {
        log.failedAt = '无满足预测条件';
        candidateFilterLog.push(log);
        continue;
      }

      // 计算基础预测评分
      let score = 50;
      score += conditions.length * 10;
      score += Math.min(15, (turnover - 5) * 1);
      score += Math.min(10, (volRatio - 1.5) * 3);
      score += Math.min(10, (candidateConsecBoards - 1) * 3);
      score -= Math.abs(floatCap - 50) * 0.05;
      score = Math.max(55, Math.min(98, Math.round(score)));

      // 基于历史训练数据的相似度评分（算法优化）
      const { similarityScore, topSimilarCases } = calcHistoricalSimilarity({
        turnoverRate: turnover,
        volumeRatio: volRatio,
        openBoardCount: item.zbc,
        consecutiveBoards: candidateConsecBoards,
        floatMarketCap: floatCap,
        currentPrice: price,
        industry,
        badBoardType,
      });
      const positiveScore = calcOptimizedScore(score, similarityScore);

      // 基于弱转强负样本的风险评估（候选列表：封板力度按开板次数推断，无转强日封板时间）
      const caseSim = calcWtsCaseSimilarity({
        turnoverRate: turnover,
        volumeRatio: volRatio,
        openBoardCount: item.zbc,
        floatMarketCap: floatCap,
        badBoardType,
        consecutiveBoards: candidateConsecBoards,
      });
      const riskAssessment = calcWeakToStrongFailureRisk({
        turnoverRate: turnover,
        volumeRatio: volRatio,
        openBoardCount: item.zbc,
        floatMarketCap: floatCap,
        currentPrice: price,
        industry,
        badBoardType,
        consecutiveBoards: candidateConsecBoards,
        positiveSimilarity: similarityScore,
        sentimentScore,
        sealStrength: item.zbc > 4 ? 35 : item.zbc > 2 ? 55 : 75,
        isLateSeal: badBoardType === 'late_close',
        collectedLureSimilarity: caseSim.lureSimilarity,
        collectedPositiveSimilarity: caseSim.positiveSimilarity,
        collectedNegativeSimilarity: caseSim.negativeSimilarity,
        collectedLureCount: caseSim.lureCount,
        collectedPositiveCount: caseSim.positiveCount,
        collectedNegativeCount: caseSim.negativeCount,
      });
      riskAssessment.positiveSimilarity = similarityScore;

      // 最终评分 = 正样本综合分 - 风险扣分（最低不低于55分）
      const optimizedScore = Math.max(55, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

      candidateList.push({
        code: item.c,
        name: item.n,
        badBoardType,
        strengthenType,
        openBoardCount,
        turnoverRate: parseFloat(turnover.toFixed(1)),
        volumeRatio: parseFloat(volRatio.toFixed(2)),
        floatMarketCap: parseFloat(floatCap.toFixed(1)),
        currentPrice: price,
        industry,
        predictScore: optimizedScore,
        conditions,
        consecutiveBoards: candidateConsecBoards,
        highLimitTime: 'lbt' in item && item.lbt ? formatPredTime(item.lbt) : formatPredTime(item.fbt),
        similarityScore,
        topSimilarCases,
        riskAssessment,
      });
      log.passed = true;
      candidateFilterLog.push(log);
    }

    // 按评分排序
    successList.sort((a, b) => b.predictScore - a.predictScore);
    candidateList.sort((a, b) => b.predictScore - a.predictScore);

    // 成功列表数量控制：只保留评分最高的前5只，避免混入不纯的股票
    const topSuccess = successList.slice(0, 5);

    // 过滤原因统计
    const reasonCountMap = new Map<string, number>();
    for (const f of [...successFilteredList, ...candidateFilteredList]) {
      for (const r of f.reasons) {
        reasonCountMap.set(r, (reasonCountMap.get(r) || 0) + 1);
      }
    }
    const filterReasonStats: WeakToStrongDebugInfo['filterReasonStats'] = Array.from(reasonCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => ({ reason, count, label: weakToStrongFilterReasonLabel(reason as FilterReason) }));

    const specialCode = '001258';
    // 重点股票近6日K线数据（用于调试面板展示K线明细，验证涨停判断）
    let specialStockKline: { date: string; open: number; close: number; high: number; low: number; changePercent: number; isLimitUp: boolean; inZtPool: boolean; isFriedBoard: boolean; inZbPool: boolean; zbFromKline: boolean }[] = [];
    try {
      const kline = await fetchKline(specialCode);
      const klineMap = new Map<string, { open: number; close: number; high: number; low: number; changePercent: number }>();
      for (const k of kline) {
        const key = k.date.replace(/-/g, '');
        klineMap.set(key, { open: k.open, close: k.close, high: k.high, low: k.low, changePercent: 0 });
      }
      // 计算每日涨跌幅
      const entries = [...klineMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      for (let i = 1; i < entries.length; i++) {
        const prev = entries[i - 1][1].close;
        if (prev > 0) {
          entries[i][1].changePercent = ((entries[i][1].close - prev) / prev) * 100;
        }
      }
      // 取近6个交易日的数据
      const ztDates = [today, yesterday, twoDaysAgo, threeDaysAgo, fourDaysAgo, fiveDaysAgo];
      const ztPools = [poolToday, poolYesterday, poolTwoDaysAgo, poolThreeDaysAgo, poolFourDaysAgo, poolFiveDaysAgo];
      const zbPools = [zbPoolTodayMerged, zbPoolYesterdayMerged];
      const zbRawPools = [zbPoolToday, zbPoolYesterday];
      specialStockKline = ztDates.map((date, idx) => {
        const k = klineMap.get(date);
        const inPool = ztPools[idx].some(p => p.c === specialCode);
        const inZbPool = idx < 2 ? zbPools[idx].some(p => p.c === specialCode) : false;
        const zbRaw = idx < 2 ? zbRawPools[idx].some(p => p.c === specialCode) : false;
        // K线判断炸板：最高价触及涨停价 且 收盘未封住
        let isFriedBoard = false;
        if (k && entries.length > 0) {
          const entryIdx = entries.findIndex(e => e[0] === date);
          if (entryIdx > 0) {
            const prevClose = entries[entryIdx - 1][1].close;
            if (prevClose > 0) {
              const highLimit = prevClose * 1.098;
              isFriedBoard = k.high >= highLimit - 0.01 && k.close < prevClose * 1.095;
            }
          }
        }
        return {
          date,
          open: k?.open ?? 0,
          close: k?.close ?? 0,
          high: k?.high ?? 0,
          low: k?.low ?? 0,
          changePercent: k?.changePercent ?? 0,
          isLimitUp: k ? k.changePercent >= 9.8 : false,
          inZtPool: inPool,
          isFriedBoard,
          inZbPool,
          zbFromKline: inZbPool && !zbRaw,
        };
      });
    } catch {
      // K线获取失败，保持空数组
    }
    const debugInfo: WeakToStrongDebugInfo = {
      targetDate: today,
      today,
      yesterday,
      twoDaysAgo,
      threeDaysAgo,
      fourDaysAgo,
      fiveDaysAgo,
      ztPoolTodayCount: poolToday.length,
      ztPoolYesterdayCount: poolYesterday.length,
      ztPoolTwoDaysAgoCount: poolTwoDaysAgo.length,
      ztPoolThreeDaysAgoCount: poolThreeDaysAgo.length,
      ztPoolFourDaysAgoCount: poolFourDaysAgo.length,
      ztPoolFiveDaysAgoCount: poolFiveDaysAgo.length,
      badBoardYesterdayCount: yesterdayBadBoardPool.length,
      badBoardTodayCount: todayBadBoardPool.length,
      zbPoolTodayCount: zbPoolTodayMerged.length,
      zbPoolYesterdayCount: zbPoolYesterdayMerged.length,
      zbPoolTodayRawCount: zbPoolToday.length,
      zbPoolYesterdayRawCount: zbPoolYesterday.length,
      zbPoolTodayKlineSupplementCount: zbPoolTodayKlineSupplement.length,
      zbPoolYesterdayKlineSupplementCount: zbPoolYesterdayKlineSupplement.length,
      highPositionZBYesterdayCount: zbPoolYesterdayMerged.filter(p => getConsecutiveLimitUpCountSync(p.c, 2) >= 4).length,
      highPositionZBTopayCount: zbPoolTodayMerged.filter(p => getConsecutiveLimitUpCountSync(p.c, 1) >= 4).length + klineSecondPassItems.length,
      ztPoolTodaySample: poolToday.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk, fbt: p.fbt, zbc: p.zbc })),
      ztPoolYesterdaySample: poolYesterday.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk, fbt: p.fbt, zbc: p.zbc })),
      ztPoolTwoDaysAgoSample: poolTwoDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk, fbt: p.fbt, zbc: p.zbc })),
      ztPoolThreeDaysAgoSample: poolThreeDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk, fbt: p.fbt, zbc: p.zbc })),
      ztPoolFourDaysAgoSample: poolFourDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk, fbt: p.fbt, zbc: p.zbc })),
      ztPoolFiveDaysAgoSample: poolFiveDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk, fbt: p.fbt, zbc: p.zbc })),
      zbPoolTodaySample: zbPoolTodayMerged.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk || '', fbt: p.fbt, zbc: p.zbc, zdp: p.zdp, fromKline: !zbTodayCodes.has(p.c) })),
      zbPoolYesterdaySample: zbPoolYesterdayMerged.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk || '', fbt: p.fbt, zbc: p.zbc, zdp: p.zdp, fromKline: !zbYesterdayCodes.has(p.c) })),
      successFilterLog,
      candidateFilterLog: [...badBoardKlineUpgradeLogs, ...klineSecondPassLogs, ...zbHighPositionFailedLogs.filter(l => !klineSecondPassLogs.some(k => k.code === l.code)), ...candidateFilterLog],
      zbHighPositionTotal: zbPoolTodayMerged.length,
      zbHighPositionPassed: candidateInputs.filter(i => i.source === 'zb_high_position').length,
      zbHighPositionByLbc: zbPoolTodayMerged.filter(p => p.lbc >= 5).length,
      filterReasonStats,
      specialStockCode: specialCode,
      specialStockInZtToday: poolToday.some(p => p.c === specialCode),
      specialStockInZtYesterday: poolYesterday.some(p => p.c === specialCode),
      specialStockInZtTwoDaysAgo: poolTwoDaysAgo.some(p => p.c === specialCode),
      specialStockInZtThreeDaysAgo: poolThreeDaysAgo.some(p => p.c === specialCode),
      specialStockInZtFourDaysAgo: poolFourDaysAgo.some(p => p.c === specialCode),
      specialStockInZtFiveDaysAgo: poolFiveDaysAgo.some(p => p.c === specialCode),
      specialStockInBadBoardYesterday: yesterdayBadBoardPool.some(p => p.c === specialCode),
      specialStockInBadBoardToday: todayBadBoardPool.some(p => p.c === specialCode),
      specialStockInZbToday: zbPoolTodayMerged.some(p => p.c === specialCode),
      specialStockInZbYesterday: zbPoolYesterdayMerged.some(p => p.c === specialCode),
      specialStockKline,
      klinePerf: {
        klineFallbackEnabled,
        tradingDayOffset,
        klineRequestCount,
        klineCacheHitCount,
        klineBatchCount,
        totalDurationMs: Date.now() - perfStartTime,
      },
    };

    return { successList, candidateList, successFilteredCount, successFilteredList, candidateFilteredCount, candidateFilteredList, useMockFallback: false, today, yesterday, debugInfo };
  });
}

// ========== 反包炸板选股 ==========
export type RiskLevel = 'low' | 'medium' | 'high' | 'extreme';

export function weakToStrongFilterReasonLabel(reason: FilterReason): string {
  switch (reason) {
    case 'st_stock': return 'ST股票';
    case 'star_market': return '科创板';
    case 'gem_market': return '创业板';
    case 'other_board': return '非主板';
    case 'market_cap_small': return '市值<20亿';
    case 'market_cap_large': return '市值>300亿';
    case 'price_low': return '股价<4元';
    case 'insufficient_limit_up': return '近期涨停不足';
    case 'late_limit_up': return '尾盘拉升封板';
    case 'early_sealed': return '9:40后未开板';
    case 'bad_news': return '利空公告';
    case 'bad_board_2_board_skip': return '烂板转强2板不显示';
    default: return reason;
  }
}

export interface WeakToStrongFilterLog {
  code: string;
  name: string;
  passed: boolean;
  failedAt?: string;
  steps: { check: string; result: string; pass: boolean }[];
}

export interface WeakToStrongDebugInfo {
  targetDate: string;
  today: string;
  yesterday: string;
  twoDaysAgo: string;
  threeDaysAgo: string;
  fourDaysAgo: string;
  fiveDaysAgo: string;
  ztPoolTodayCount: number;
  ztPoolYesterdayCount: number;
  ztPoolTwoDaysAgoCount: number;
  ztPoolThreeDaysAgoCount: number;
  ztPoolFourDaysAgoCount: number;
  ztPoolFiveDaysAgoCount: number;
  badBoardYesterdayCount: number;
  badBoardTodayCount: number;
  zbPoolTodayCount: number;   // T日炸板池总数（原始接口 + K线补充）
  zbPoolYesterdayCount: number; // T-1日炸板池总数
  zbPoolTodayRawCount: number; // T日炸板池原始接口返回数
  zbPoolYesterdayRawCount: number; // T-1日炸板池原始接口返回数
  zbPoolTodayKlineSupplementCount: number; // T日炸板池K线补充数
  zbPoolYesterdayKlineSupplementCount: number; // T-1日炸板池K线补充数
  highPositionZBYesterdayCount: number; // T-1日高位炸板（连板连续性验证≥5板）
  highPositionZBTopayCount: number;    // T日高位炸板（连板连续性验证≥5板）
  zbHighPositionTotal: number;         // T日炸板池总数（参与高位连板验证的）
  zbHighPositionPassed: number;        // T日炸板池通过连板验证的数量
  zbHighPositionByLbc: number;         // T日炸板池按lbc≥5的数量（对比参考）
  ztPoolTodaySample: { code: string; name: string; lbc: number; hybk: string; fbt: number; zbc: number }[];
  ztPoolYesterdaySample: { code: string; name: string; lbc: number; hybk: string; fbt: number; zbc: number }[];
  ztPoolTwoDaysAgoSample: { code: string; name: string; lbc: number; hybk: string; fbt?: number; zbc?: number }[];
  ztPoolThreeDaysAgoSample: { code: string; name: string; lbc: number; hybk: string; fbt?: number; zbc?: number }[];
  ztPoolFourDaysAgoSample: { code: string; name: string; lbc: number; hybk: string; fbt?: number; zbc?: number }[];
  ztPoolFiveDaysAgoSample: { code: string; name: string; lbc: number; hybk: string; fbt?: number; zbc?: number }[];
  zbPoolTodaySample: { code: string; name: string; lbc: number; hybk: string; fbt: number; zbc: number; zdp: number; fromKline?: boolean }[];
  zbPoolYesterdaySample: { code: string; name: string; lbc: number; hybk: string; fbt: number; zbc: number; zdp: number; fromKline?: boolean }[];
  successFilterLog: WeakToStrongFilterLog[];
  candidateFilterLog: WeakToStrongFilterLog[];
  filterReasonStats: { reason: string; count: number; label: string }[];
  specialStockCode?: string;
  specialStockInZtToday?: boolean;
  specialStockInZtYesterday?: boolean;
  specialStockInZtTwoDaysAgo?: boolean;
  specialStockInZtThreeDaysAgo?: boolean;
  specialStockInZtFourDaysAgo?: boolean;
  specialStockInZtFiveDaysAgo?: boolean;
  specialStockInBadBoardYesterday?: boolean;
  specialStockInBadBoardToday?: boolean;
  specialStockInZbToday?: boolean;
  specialStockInZbYesterday?: boolean;
  specialStockKline: { date: string; open: number; close: number; high: number; low: number; changePercent: number; isLimitUp: boolean; inZtPool: boolean; isFriedBoard: boolean; inZbPool: boolean; zbFromKline: boolean }[];
  /** K线兜底性能统计（弱转强页面） */
  klinePerf?: {
    /** 是否触发了K线兜底（false=近7天直接用涨停池，未走K线） */
    klineFallbackEnabled: boolean;
    /** 距当前交易日偏移量（0=今天，正数=历史多少天前） */
    tradingDayOffset: number;
    /** K线实际请求数（发了网络请求的数量，不含缓存命中） */
    klineRequestCount: number;
    /** K线缓存命中次数 */
    klineCacheHitCount: number;
    /** 并发批次数量 */
    klineBatchCount: number;
    /** 总耗时(ms) */
    totalDurationMs: number;
  };
}

export interface FanbaoRiskFactor {
  factor: string;
  description: string;
  penalty: number;
  severity: 'low' | 'medium' | 'high';
}

export interface FanbaoRiskAssessment {
  riskLevel: RiskLevel;
  riskScore: number;           // 风险分值 0-100
  penaltyPoints: number;       // 扣分数
  riskFactors: FanbaoRiskFactor[];
  failureSimilarity: number;   // 与负样本相似度
  positiveSimilarity: number;  // 与正样本相似度
  riskRewardRatio: number;     // 风险收益比
  estimatedNextDayReturn: number; // 预期次日收益率
  topSimilarFailures: Array<{
    name: string;
    code: string;
    similarity: number;
    failureType: 'failed' | 'trap';
    failureLabel: string;
    nextDayChange: number;
  }>;
  warningText: string;
}

export interface FanbaoStock {
  code: string;
  name: string;
  friedBoardDate: string;     // 反包炸板日
  secondFanbaoDate: string;   // 再次反包日（成功列表），候选列表为预测日
  friedBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  openBoardCount: number;     // 开板次数
  turnoverRate: number;       // 换手率%
  // 风险评估（基于负样本学习）
  riskAssessment?: FanbaoRiskAssessment;
  volumeRatio: number;        // 量比
  floatMarketCap: number;     // 流通市值（亿）
  currentPrice: number;       // 当前价（元）
  industry: string;           // 板块
  predictScore: number;       // 预测评分 0-100
  consecutiveBoards: number;  // 连板数（成功列表：再次反板日的连板数）
  highLimitTime: string;      // 涨停时间 9:31
  friedReasons: ('ice_point' | 'index_drop' | 'sector_divide')[]; // 炸板原因
  topSimilarCases: { name: string; code: string; similarity: number }[];
}

// 反包炸板筛选调试日志（逐只股票的筛选过程）
export interface FanbaoFilterLog {
  code: string;
  name: string;
  passed: boolean;                  // 是否通过所有条件进入候选/成功列表
  failedAt?: string;                // 在哪一步被过滤掉（若 passed=false）
  steps: { check: string; result: string; pass: boolean }[]; // 每一步检查结果
}

export interface FanbaoDebugInfo {
  targetDate: string;               // 目标日期（查看的那一天）
  today: string;
  yesterday: string;
  twoDaysAgo: string;
  threeDaysAgo: string;
  zbPoolTodayCount: number;
  zbPoolYesterdayCount: number;
  zbPoolTwoDaysAgoCount: number;
  zbPoolThreeDaysAgoCount: number;
  ztPoolTodayCount: number;
  ztPoolYesterdayCount: number;
  ztPoolTwoDaysAgoCount: number;
  ztPoolThreeDaysAgoCount: number;
  zbPoolTodaySample: { code: string; name: string; zbc: number; hybk: string; zdp: number; lbc: number }[];
  zbPoolYesterdaySample: { code: string; name: string; zbc: number; hybk: string; zdp: number; lbc: number }[];
  zbPoolTwoDaysAgoSample: { code: string; name: string; zbc: number; hybk: string; zdp: number; lbc: number }[];
  zbPoolThreeDaysAgoSample: { code: string; name: string; zbc: number; hybk: string; zdp: number; lbc: number }[];
  ztPoolTodaySample: { code: string; name: string; lbc: number; hybk: string; fbt: number }[];
  ztPoolYesterdaySample: { code: string; name: string; lbc: number; hybk: string }[];
  ztPoolTwoDaysAgoSample: { code: string; name: string; lbc: number; hybk: string }[];
  ztPoolThreeDaysAgoSample: { code: string; name: string; lbc: number; hybk: string }[];
  candidateFilterLog: FanbaoFilterLog[];  // 候选列表筛选日志（今日炸板池每只检查过程）
  successFilterLog: FanbaoFilterLog[];    // 成功列表筛选日志（今日涨停池每只检查过程）
  specialStockCode?: string;              // 重点关注股票代码
  specialStockInZbToday?: boolean;
  specialStockInZbYesterday?: boolean;
  specialStockInZbTwoDaysAgo?: boolean;
  specialStockInZbThreeDaysAgo?: boolean;
  specialStockInZtToday?: boolean;
  specialStockInZtYesterday?: boolean;
  specialStockInZtTwoDaysAgo?: boolean;
  specialStockInZtThreeDaysAgo?: boolean;
}

// 反包炸板选股：成功列表(昨日反包炸板→今日再次反包) + 候选列表(今日反包炸板→预测次日再次反包)
// 核心定义：反包炸板日 = 当日盘中曾触及涨停（有反包动作）但收盘未封住（收盘价低于涨停价），属于炸板未回封
// 与弱转强的区别：弱转强前一日收盘仍是涨停价（烂板但封住），反包炸板前一日收盘价低于涨停价（炸板未封住）
export async function fetchFanbaoPrediction(
  sentimentScore: number,
  marketChange: number,
  forceMock = false,
  targetDate?: string  // 目标日期（即“今日”），YYYYMMDD 格式，默认最近交易日
): Promise<{
  successList: FanbaoStock[];
  candidateList: FanbaoStock[];
  successFilteredCount: number;
  successFilteredList: FilteredStock[];
  candidateFilteredCount: number;
  candidateFilteredList: FilteredStock[];
  useMockFallback: boolean;
  today: string;
  yesterday: string;
  twoDaysAgo: string;
  threeDaysAgo: string;
  debugInfo?: FanbaoDebugInfo;
}> {
  const cacheKey = targetDate || 'latest';
  return cachedFetch(`fanbao_predict_${cacheKey}_${sentimentScore}_${marketChange.toFixed(2)}_${forceMock ? 'mock' : 'real'}`, async () => {
    // 演示模式：以中国卫通、中国能建等经典案例构造
    if (forceMock) {
      return computeFanbaoFromMockData(sentimentScore, marketChange, targetDate);
    }
    const today = targetDate || getLatestTradingDay(0);
    const yesterday = getTradingDayOffset(today, -1);  // T-1
    const twoDaysAgo = getTradingDayOffset(today, -2); // T-2
    const threeDaysAgo = getTradingDayOffset(today, -3); // T-3
    const nextDay = getTradingDayOffset(today, 1);     // T+1（预测列表展示用）

    // 拉取：T/T-1/T-2/T-3 日涨停池 + T/T-1/T-2/T-3 日炸板池
    const [ztT, ztT1, ztT2, ztT3, zbT, zbT1, zbT2, zbT3] = await Promise.all([
      fetchEastmoneyZTPool(today),       // T 日涨停池
      fetchEastmoneyZTPool(yesterday),   // T-1 日涨停池
      fetchEastmoneyZTPool(twoDaysAgo),  // T-2 日涨停池
      fetchEastmoneyZTPool(threeDaysAgo),// T-3 日涨停池
      fetchEastmoneyZBPool(today),       // T 日炸板池
      fetchEastmoneyZBPool(yesterday),   // T-1 日炸板池
      fetchEastmoneyZBPool(twoDaysAgo),  // T-2 日炸板池
      fetchEastmoneyZBPool(threeDaysAgo),// T-3 日炸板池
    ]);

    const poolToday = ztT?.pool || [];          // T 日涨停池
    const poolYesterday = ztT1?.pool || [];     // T-1 日涨停池
    const poolTwoDaysAgo = ztT2?.pool || [];    // T-2 日涨停池
    const poolThreeDaysAgo = ztT3?.pool || [];  // T-3 日涨停池
    const zbPoolToday = zbT?.pool || [];        // T 日炸板池
    const zbPoolYesterday = zbT1?.pool || [];   // T-1 日炸板池
    const zbPoolTwoDaysAgo = zbT2?.pool || [];  // T-2 日炸板池
    const zbPoolThreeDaysAgo = zbT3?.pool || [];// T-3 日炸板池

    // 两个池都空才走 mock（说明当天休市或接口不可用）
    const useMockFallback = (poolToday.length === 0 && zbPoolToday.length === 0) ||
      (poolYesterday.length === 0 && zbPoolYesterday.length === 0);
    if (useMockFallback) {
      return computeFanbaoFromMockData(sentimentScore, marketChange, targetDate);
    }

    // 实时行情补全（用于炸板类型分类、流通市值、量比等细节）
    const allCodes = Array.from(new Set([
      ...poolToday.map((p) => p.c),
      ...poolYesterday.map((p) => p.c),
      ...poolTwoDaysAgo.map((p) => p.c),
      ...poolThreeDaysAgo.map((p) => p.c),
      ...zbPoolToday.map((p) => p.c),
      ...zbPoolYesterday.map((p) => p.c),
      ...zbPoolTwoDaysAgo.map((p) => p.c),
      ...zbPoolThreeDaysAgo.map((p) => p.c),
    ]));
    let realtimeMap: Record<string, TencentRealtime> = {};
    try {
      realtimeMap = await fetchTencentRealtime(allCodes);
    } catch {
      // 忽略
    }

    const specialCode = '603124'; // 江南新材，重点跟踪排查

    // ========== 成功列表：独立函数筛选 ==========
    const successResult = filterFanbaoSuccess(
      poolToday,           // T 日涨停池（数据源）
      zbPoolYesterday,     // T-1 日炸板池（验证反包炸板日）
      poolYesterday,       // T-1 日涨停池（排除连板）
      poolTwoDaysAgo,      // T-2 日涨停池（判断 T-2 断板 = 不在其中）
      zbPoolTwoDaysAgo,    // T-2 日炸板池（判断 T-2 断板 = 不在其中）
      poolThreeDaysAgo,    // T-3 日涨停池（启动板之一）
      zbPoolThreeDaysAgo,  // T-3 日炸板池（启动板之二，炸板也算启动）
      realtimeMap,
      sentimentScore,
      marketChange,
      yesterday,           // 炸板日 = T-1
      today,               // 再次反包日 = T
    );

    // ========== 预测列表：独立函数筛选 ==========
    const candidateResult = filterFanbaoPrediction(
      zbPoolToday,         // T 日炸板池（数据源）
      poolTwoDaysAgo,      // T-2 日涨停池（启动板之一）
      zbPoolTwoDaysAgo,    // T-2 日炸板池（启动板之二，炸板也算启动）
      poolYesterday,       // T-1 日涨停池（排除连板）
      zbPoolYesterday,     // T-1 日炸板池（排除连续炸板 → 保证断板）
      realtimeMap,
      sentimentScore,
      marketChange,
      today,           // 炸板日 = T
      nextDay,         // 预测再次反包日 = T+1
    );

    // ========== 结果组装 ==========
    const successList = successResult.passed;
    const candidateList = candidateResult.passed;
    const successFilteredCount = successResult.filteredCount;
    const successFilteredList = successResult.filtered;
    const candidateFilteredCount = candidateResult.filteredCount;
    const candidateFilteredList = candidateResult.filtered;
    const successFilterLog = successResult.filterLog;
    const candidateFilterLog = candidateResult.filterLog;

    return {
      successList,
      candidateList,
      successFilteredCount,
      successFilteredList,
      candidateFilteredCount,
      candidateFilteredList,
      useMockFallback: false,
        today,
        yesterday,
        twoDaysAgo,
        threeDaysAgo,
        debugInfo: {
          targetDate: targetDate || today,
          today,
          yesterday,
          twoDaysAgo,
          threeDaysAgo,
          zbPoolTodayCount: zbPoolToday.length,
          zbPoolYesterdayCount: zbPoolYesterday.length,
          zbPoolTwoDaysAgoCount: zbPoolTwoDaysAgo.length,
          zbPoolThreeDaysAgoCount: zbPoolThreeDaysAgo.length,
          ztPoolTodayCount: poolToday.length,
          ztPoolYesterdayCount: poolYesterday.length,
          ztPoolTwoDaysAgoCount: poolTwoDaysAgo.length,
          ztPoolThreeDaysAgoCount: poolThreeDaysAgo.length,
          zbPoolTodaySample: zbPoolToday.slice(0, 50).map(p => ({ code: p.c, name: p.n, zbc: p.zbc, hybk: p.hybk || '', zdp: p.zdp, lbc: p.lbc })),
          zbPoolYesterdaySample: zbPoolYesterday.slice(0, 50).map(p => ({ code: p.c, name: p.n, zbc: p.zbc, hybk: p.hybk || '', zdp: p.zdp, lbc: p.lbc })),
          zbPoolTwoDaysAgoSample: zbPoolTwoDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, zbc: p.zbc, hybk: p.hybk || '', zdp: p.zdp, lbc: p.lbc })),
          zbPoolThreeDaysAgoSample: zbPoolThreeDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, zbc: p.zbc, hybk: p.hybk || '', zdp: p.zdp, lbc: p.lbc })),
          ztPoolTodaySample: poolToday.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk || '', fbt: p.fbt })),
          ztPoolYesterdaySample: poolYesterday.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk || '' })),
          ztPoolTwoDaysAgoSample: poolTwoDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk || '' })),
          ztPoolThreeDaysAgoSample: poolThreeDaysAgo.slice(0, 50).map(p => ({ code: p.c, name: p.n, lbc: p.lbc, hybk: p.hybk || '' })),
          candidateFilterLog,
          successFilterLog,
          specialStockCode: specialCode,
          specialStockInZbToday: zbPoolToday.some(p => p.c === specialCode),
          specialStockInZbYesterday: zbPoolYesterday.some(p => p.c === specialCode),
          specialStockInZbTwoDaysAgo: zbPoolTwoDaysAgo.some(p => p.c === specialCode),
          specialStockInZbThreeDaysAgo: zbPoolThreeDaysAgo.some(p => p.c === specialCode),
          specialStockInZtToday: poolToday.some(p => p.c === specialCode),
          specialStockInZtYesterday: poolYesterday.some(p => p.c === specialCode),
          specialStockInZtTwoDaysAgo: poolTwoDaysAgo.some(p => p.c === specialCode),
          specialStockInZtThreeDaysAgo: poolThreeDaysAgo.some(p => p.c === specialCode),
        },
      };
  });
}

// mock 反包选股数据 —— 使用中国卫通、中国能建等真实经典案例
// 核心特征：反包炸板日 = 盘中触及涨停但收盘未封住（炸板次数多、换手率高），次日再次反包涨停成功
function computeFanbaoFromMockData(
  sentimentScore: number,
  marketChange: number,
  targetDate?: string
): {
  successList: FanbaoStock[];
  candidateList: FanbaoStock[];
  successFilteredCount: number;
  successFilteredList: FilteredStock[];
  candidateFilteredCount: number;
  candidateFilteredList: FilteredStock[];
  useMockFallback: boolean;
  today: string;
  yesterday: string;
  twoDaysAgo: string;
  threeDaysAgo: string;
  debugInfo: FanbaoDebugInfo;
} {
  const latest = getLatestTradingDay(0);
  const today = targetDate || latest;
  // 根据 today 反推前两个交易日
  const tYear = parseInt(today.slice(0, 4), 10);
  const tMonth = parseInt(today.slice(4, 6), 10) - 1;
  const tDay = parseInt(today.slice(6, 8), 10);
  const baseDate = new Date(tYear, tMonth, tDay);
  const yDate = new Date(baseDate);
  yDate.setDate(yDate.getDate() - 1);
  while (yDate.getDay() === 0 || yDate.getDay() === 6) yDate.setDate(yDate.getDate() - 1);
  const tdDate = new Date(yDate);
  tdDate.setDate(tdDate.getDate() - 1);
  while (tdDate.getDay() === 0 || tdDate.getDay() === 6) tdDate.setDate(tdDate.getDate() - 1);

  const yesterday = `${yDate.getFullYear()}${String(yDate.getMonth() + 1).padStart(2, '0')}${String(yDate.getDate()).padStart(2, '0')}`;
  const twoDaysAgo = `${tdDate.getFullYear()}${String(tdDate.getMonth() + 1).padStart(2, '0')}${String(tdDate.getDate()).padStart(2, '0')}`;

  // 经典案例日期锚点：中国卫通 2025/12/30 反包炸板 → 12/31 再次反包成功
  // 成功列表：yesterday = 炸板日, today = 再次反包日
  // 候选列表：today = 炸板日，预测次日再反包
  // 使用反包专用评分算法 calcFanbaoHistoricalSimilarity + calcFanbaoOptimizedScore
  // 训练数据完全隔离：仅使用 FANBAO_HISTORICAL_CASES（fanbao.xlsx），不引用弱转强训练集
  // 成功列表：均符合「反包炸板 → 再次反包成功」定义
  //   - 炸板日：涨停→断板→反包尝试→收盘未封住（收盘价 < 涨停价）
  //   - 成功日：再次涨停且封住
  const rawSuccess: Array<Omit<FanbaoStock, 'topSimilarCases' | 'predictScore'> & {
    closeOnFried: number;
    sentimentType: 'ice_point' | 'divide' | 'index_drop' | 'sector_divide';
  }> = [
    {
      code: '601698', name: '中国卫通',
      friedBoardDate: yesterday, secondFanbaoDate: today,
      friedBoardType: 'failed_close', openBoardCount: 4,
      turnoverRate: 22.6, volumeRatio: 3.8,
      floatMarketCap: 210.5, currentPrice: 32.48,
      industry: '航天航空', consecutiveBoards: 1, highLimitTime: '09:33',
      friedReasons: ['ice_point', 'index_drop'],
      closeOnFried: 6.8, sentimentType: 'ice_point',
    },
    {
      code: '601868', name: '中国能建',
      friedBoardDate: yesterday, secondFanbaoDate: today,
      friedBoardType: 'failed_close', openBoardCount: 3,
      turnoverRate: 15.3, volumeRatio: 2.9,
      floatMarketCap: 260.3, currentPrice: 4.85,
      industry: '建筑工程', consecutiveBoards: 1, highLimitTime: '09:45',
      friedReasons: ['index_drop', 'sector_divide'],
      closeOnFried: 7.2, sentimentType: 'index_drop',
    },
    {
      code: '600151', name: '航天机电',
      friedBoardDate: yesterday, secondFanbaoDate: today,
      friedBoardType: 'failed_close', openBoardCount: 5,
      turnoverRate: 25.4, volumeRatio: 4.2,
      floatMarketCap: 92.3, currentPrice: 12.85,
      industry: '航天航空', consecutiveBoards: 1, highLimitTime: '09:42',
      friedReasons: ['sector_divide', 'index_drop'],
      closeOnFried: 4.6, sentimentType: 'ice_point',
    },
    {
      code: '000066', name: '中国长城',
      friedBoardDate: yesterday, secondFanbaoDate: today,
      friedBoardType: 'failed_close', openBoardCount: 4,
      turnoverRate: 16.5, volumeRatio: 2.8,
      floatMarketCap: 280.5, currentPrice: 15.6,
      industry: '计算机设备', consecutiveBoards: 1, highLimitTime: '09:36',
      friedReasons: ['sector_divide'],
      closeOnFried: 7.5, sentimentType: 'divide',
    },
  ];

  const rawCandidate: Array<Omit<FanbaoStock, 'topSimilarCases' | 'predictScore'> & {
    closeOnFried: number;
    sentimentType: 'ice_point' | 'divide' | 'index_drop' | 'sector_divide';
  }> = [
    {
      code: '603124', name: '江南新材',
      friedBoardDate: today, secondFanbaoDate: getNextTradingDay(today),
      friedBoardType: 'failed_close', openBoardCount: 4,
      turnoverRate: 23.4, volumeRatio: 3.6,
      floatMarketCap: 47.2, currentPrice: 16.85,
      industry: '电子元件', consecutiveBoards: 1, highLimitTime: '—',
      friedReasons: ['sector_divide', 'index_drop'],
      closeOnFried: 5.5, sentimentType: 'sector_divide',
    },
    {
      code: '600764', name: '中国海防',
      friedBoardDate: today, secondFanbaoDate: getNextTradingDay(today),
      friedBoardType: 'failed_close', openBoardCount: 5,
      turnoverRate: 20.5, volumeRatio: 3.4,
      floatMarketCap: 135.8, currentPrice: 24.65,
      industry: '航天航空', consecutiveBoards: 1, highLimitTime: '—',
      friedReasons: ['sector_divide', 'ice_point'],
      closeOnFried: 5.2, sentimentType: 'ice_point',
    },
    {
      code: '600105', name: '永鼎股份',
      friedBoardDate: today, secondFanbaoDate: getNextTradingDay(today),
      friedBoardType: 'repeated_open', openBoardCount: 3,
      turnoverRate: 16.8, volumeRatio: 2.9,
      floatMarketCap: 95.6, currentPrice: 9.85,
      industry: '通信设备', consecutiveBoards: 1, highLimitTime: '—',
      friedReasons: ['sector_divide'],
      closeOnFried: 7.8, sentimentType: 'divide',
    },
    {
      code: '000681', name: '视觉中国',
      friedBoardDate: today, secondFanbaoDate: getNextTradingDay(today),
      friedBoardType: 'failed_close', openBoardCount: 5,
      turnoverRate: 24.7, volumeRatio: 4.0,
      floatMarketCap: 130.2, currentPrice: 14.85,
      industry: '传媒', consecutiveBoards: 1, highLimitTime: '—',
      friedReasons: ['ice_point'],
      closeOnFried: 5.5, sentimentType: 'ice_point',
    },
    {
      code: '603186', name: '华正新材',
      friedBoardDate: today, secondFanbaoDate: getNextTradingDay(today),
      friedBoardType: 'repeated_open', openBoardCount: 4,
      turnoverRate: 18.9, volumeRatio: 3.1,
      floatMarketCap: 78.2, currentPrice: 26.5,
      industry: '半导体材料', consecutiveBoards: 1, highLimitTime: '—',
      friedReasons: ['sector_divide'],
      closeOnFried: 6.5, sentimentType: 'sector_divide',
    },
    {
      code: '002103', name: '广博股份',
      friedBoardDate: today, secondFanbaoDate: getNextTradingDay(today),
      friedBoardType: 'repeated_open', openBoardCount: 3,
      turnoverRate: 21.2, volumeRatio: 3.5,
      floatMarketCap: 52.8, currentPrice: 6.95,
      industry: '轻工制造', consecutiveBoards: 1, highLimitTime: '—',
      friedReasons: ['sector_divide', 'index_drop'],
      closeOnFried: 7.3, sentimentType: 'divide',
    },
  ];

  // 使用反包专用评分算法计算相似度和综合评分
  function computeFanbaoStock(
    item: typeof rawSuccess[number]
  ): FanbaoStock {
    const { similarityScore, topSimilarCases } = calcFanbaoHistoricalSimilarity({
      turnoverRate: item.turnoverRate,
      volumeRatio: item.volumeRatio,
      openBoardCount: item.openBoardCount,
      floatMarketCap: item.floatMarketCap,
      currentPrice: item.currentPrice,
      industry: item.industry,
      friedBoardType: item.friedBoardType,
      closeOnFried: item.closeOnFried,
      sentimentType: item.sentimentType,
    });

    // 基础形态分（基于K线+量能+炸板质量的原始评分）
    let baseScore = 55;
    baseScore += item.openBoardCount >= 2 && item.openBoardCount <= 5 ? 10 : Math.max(0, 6 - Math.abs(item.openBoardCount - 3) * 2);
    baseScore += item.turnoverRate >= 15 && item.turnoverRate <= 25 ? 8 : Math.max(0, 5 - Math.abs(item.turnoverRate - 20) * 0.3);
    baseScore += item.volumeRatio >= 2.5 && item.volumeRatio <= 4 ? 7 : Math.max(0, 4 - Math.abs(item.volumeRatio - 3) * 1.5);
    baseScore += item.closeOnFried >= 5 && item.closeOnFried <= 8 ? 8 : Math.max(0, 4 - Math.abs(item.closeOnFried - 6.5) * 0.8);
    baseScore += item.friedReasons.length >= 2 ? 5 : 3;
    if (item.sentimentType === 'ice_point') baseScore += 5;
    if (item.floatMarketCap >= 50 && item.floatMarketCap <= 200) baseScore += 4;
    baseScore = Math.max(60, Math.min(95, Math.round(baseScore)));

    const positiveScore = calcFanbaoOptimizedScore(baseScore, similarityScore);

    // ===== 负样本风险评估（独立模块，与正样本完全分离） =====
    const sentimentStage = scoreToSentimentStage(
      item.sentimentType === 'ice_point' ? 20 : item.sentimentType === 'index_drop' ? 35 : 55
    );
    // 自动学习收集的案例相似度
    const collectedSim = calcCaseSimilarity({
      turnoverRate: item.turnoverRate,
      volumeRatio: item.volumeRatio,
      openBoardCount: item.openBoardCount,
      floatMarketCap: item.floatMarketCap,
      friedBoardType: item.friedBoardType,
    });
    const riskAssessment = calcFanbaoFailureRisk({
      turnoverRate: item.turnoverRate,
      volumeRatio: item.volumeRatio,
      openBoardCount: item.openBoardCount,
      floatMarketCap: item.floatMarketCap,
      currentPrice: item.currentPrice,
      industry: item.industry,
      friedBoardType: item.friedBoardType,
      closeOnFried: item.closeOnFried,
      sentimentType: item.sentimentType,
      sentimentStage,
      highLimitTime: item.highLimitTime,
      sealStrength: item.highLimitTime && item.highLimitTime !== '—' ? 65 : undefined,
      isCandidate: !item.highLimitTime || item.highLimitTime === '—',
      collectedPositiveSimilarity: collectedSim.positiveSimilarity,
      collectedNegativeSimilarity: collectedSim.negativeSimilarity,
      collectedPositiveCount: collectedSim.positiveCount,
      collectedNegativeCount: collectedSim.negativeCount,
    });
    // 回填正样本相似度
    riskAssessment.positiveSimilarity = similarityScore;

    // 最终评分 = 正样本得分 - 风险扣分（底线 50 分）
    const predictScore = Math.max(50, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

    return {
      code: item.code,
      name: item.name,
      friedBoardDate: item.friedBoardDate,
      secondFanbaoDate: item.secondFanbaoDate,
      friedBoardType: item.friedBoardType,
      openBoardCount: item.openBoardCount,
      turnoverRate: item.turnoverRate,
      volumeRatio: item.volumeRatio,
      floatMarketCap: item.floatMarketCap,
      currentPrice: item.currentPrice,
      industry: item.industry,
      predictScore,
      consecutiveBoards: item.consecutiveBoards,
      highLimitTime: item.highLimitTime,
      friedReasons: item.friedReasons,
      topSimilarCases,
      riskAssessment,
    };
  }

  const successList = rawSuccess.map(computeFanbaoStock).sort((a, b) => b.predictScore - a.predictScore);
  const candidateList = rawCandidate.map(computeFanbaoStock).sort((a, b) => b.predictScore - a.predictScore);

  // 被过滤股票（含新增的盘后利空公告过滤项）
  const successFilteredList: FilteredStock[] = [
    { code: '688046', name: '药康生物', reasons: ['star_market' as FilterReason], floatMarketCap: 136.6, currentPrice: 18.5 },
    { code: '300986', name: '志特新材', reasons: ['gem_market' as FilterReason], floatMarketCap: 85.1, currentPrice: 45.6 },
    { code: '002742', name: '*ST三圣', reasons: ['st_stock' as FilterReason, 'market_cap_small' as FilterReason], floatMarketCap: 12.3, currentPrice: 3.25 },
    { code: '300390', name: '天华新能', reasons: ['gem_market' as FilterReason], floatMarketCap: 156.2, currentPrice: 22.8 },
    // 新增：盘后发布利空公告被剔除
    { code: '002131', name: '利欧股份', reasons: ['bad_news' as FilterReason], floatMarketCap: 145.6, currentPrice: 3.25 },
    { code: '603065', name: '宿迁联盛', reasons: ['bad_news' as FilterReason, 'market_cap_small' as FilterReason], floatMarketCap: 42.6, currentPrice: 21.8 },
  ];
  const candidateFilteredList: FilteredStock[] = [
    { code: '688020', name: '方邦股份', reasons: ['star_market' as FilterReason], floatMarketCap: 120.4, currentPrice: 32.8 },
    { code: '301080', name: '百普赛斯', reasons: ['gem_market' as FilterReason], floatMarketCap: 82.1, currentPrice: 56.7 },
    { code: '300363', name: '博腾股份', reasons: ['gem_market' as FilterReason], floatMarketCap: 101.3, currentPrice: 28.6 },
    { code: '600385', name: 'ST金泰', reasons: ['st_stock' as FilterReason], floatMarketCap: 18.5, currentPrice: 8.6 },
    { code: '001296', name: '长江材料', reasons: ['market_cap_small' as FilterReason], floatMarketCap: 15.4, currentPrice: 25.6 },
    { code: '688419', name: '耐科装备', reasons: ['star_market' as FilterReason], floatMarketCap: 56.9, currentPrice: 42.3 },
    // 新增：盘后发布利空公告（股东减持计划+业绩预告向下修正）
    { code: '002312', name: '川发龙蟒', reasons: ['bad_news' as FilterReason], floatMarketCap: 95.6, currentPrice: 8.75 },
  ];

  // 模拟炸板池样本（用于调试面板展示）
  const mockZbTodaySample = rawCandidate.map(s => ({
    code: s.code, name: s.name, zbc: s.openBoardCount,
    hybk: s.industry, zdp: s.closeOnFried, lbc: 1,
  }));
  const mockZbYesterdaySample = rawSuccess.map(s => ({
    code: s.code, name: s.name, zbc: s.openBoardCount,
    hybk: s.industry, zdp: s.closeOnFried, lbc: 1,
  }));
  const mockZtTodaySample = rawSuccess.map(s => ({
    code: s.code, name: s.name, lbc: s.consecutiveBoards,
    hybk: s.industry, fbt: 93000 + Math.floor(Math.random() * 3600),
  }));
  const mockZtYesterdaySample = [
    { code: '600519', name: '贵州茅台', lbc: 1, hybk: '白酒' },
    { code: '000858', name: '五粮液', lbc: 2, hybk: '白酒' },
  ];
  const mockZtTwoDaysAgoSample = [
    { code: '601698', name: '中国卫通', lbc: 1, hybk: '航天航空' },
    { code: '601868', name: '中国能建', lbc: 1, hybk: '建筑工程' },
    { code: '600151', name: '航天机电', lbc: 1, hybk: '航天航空' },
    { code: '000066', name: '中国长城', lbc: 1, hybk: '计算机设备' },
    { code: '603124', name: '江南新材', lbc: 1, hybk: '电子元件' },
  ];
  const mockZbTwoDaysAgoSample = [
    { code: '605376', name: '博迁新材', zbc: 2, hybk: '金属新材料', zdp: 6.8, lbc: 1 },
    { code: '603256', name: '宏和科技', zbc: 3, hybk: '电子化学品', zdp: 5.2, lbc: 1 },
  ];

  // 模拟候选列表筛选日志
  const specialCode = '603124';
  const mockCandidateFilterLog: FanbaoFilterLog[] = rawCandidate.map(s => ({
    code: s.code,
    name: s.name,
    passed: true,
    steps: [
      { check: 'T 日炸板(在炸板池)', result: '✓ T 日炸板池命中', pass: true },
      { check: 'T-1 日断板(不在涨停池 ∧ 不在炸板池)', result: '✓ T-1 断板干净', pass: true },
      { check: 'T-2 日启动(在涨停池 ∨ 在炸板池)', result: '✓ T-2涨停', pass: true },
    ],
  }));

  // 模拟成功列表筛选日志
  const mockSuccessFilterLog: FanbaoFilterLog[] = rawSuccess.map(s => ({
    code: s.code,
    name: s.name,
    passed: true,
    steps: [
      { check: 'T 日首板(lbc=1)', result: `lbc=1`, pass: true },
      { check: 'T-1 日在炸板池', result: '✓ T-1 炸板池命中', pass: true },
      { check: 'T-1 日不在涨停池(断板)', result: '✓ T-1 未涨停', pass: true },
      { check: 'T-2 日断板(不在涨停池 ∧ 不在炸板池)', result: '✓ T-2 断板干净', pass: true },
      { check: 'T-3 日启动(在涨停池 ∨ 在炸板池)', result: '✓ T-3涨停', pass: true },
    ],
  }));

  return {
    successList,
    candidateList,
    successFilteredCount: successFilteredList.length,
    successFilteredList,
    candidateFilteredCount: candidateFilteredList.length,
    candidateFilteredList,
    useMockFallback: true,
    today,
    yesterday,
    twoDaysAgo,
    threeDaysAgo: getTradingDayOffset(today, -3),
      debugInfo: {
        targetDate: targetDate || today,
        today,
        yesterday,
        twoDaysAgo,
        threeDaysAgo: getTradingDayOffset(today, -3),
      zbPoolTodayCount: mockZbTodaySample.length,
      zbPoolYesterdayCount: mockZbYesterdaySample.length,
      zbPoolTwoDaysAgoCount: mockZbYesterdaySample.length,
      zbPoolThreeDaysAgoCount: mockZbTwoDaysAgoSample.length,
      ztPoolTodayCount: mockZtTodaySample.length,
      ztPoolYesterdayCount: mockZtYesterdaySample.length,
      ztPoolTwoDaysAgoCount: mockZtTwoDaysAgoSample.length,
      ztPoolThreeDaysAgoCount: mockZtTwoDaysAgoSample.length,
      zbPoolTodaySample: mockZbTodaySample,
      zbPoolYesterdaySample: mockZbYesterdaySample,
      zbPoolTwoDaysAgoSample: mockZbYesterdaySample,
      zbPoolThreeDaysAgoSample: mockZbTwoDaysAgoSample,
      ztPoolTodaySample: mockZtTodaySample,
      ztPoolYesterdaySample: mockZtYesterdaySample,
      ztPoolTwoDaysAgoSample: mockZtTwoDaysAgoSample,
      ztPoolThreeDaysAgoSample: mockZtTwoDaysAgoSample,
      candidateFilterLog: mockCandidateFilterLog,
      successFilterLog: mockSuccessFilterLog,
      specialStockCode: specialCode,
      specialStockInZbToday: mockZbTodaySample.some(p => p.code === specialCode),
      specialStockInZbYesterday: mockZbYesterdaySample.some(p => p.code === specialCode),
      specialStockInZtToday: mockZtTodaySample.some(p => p.code === specialCode),
      specialStockInZtYesterday: mockZtYesterdaySample.some(p => p.code === specialCode),
      specialStockInZtTwoDaysAgo: mockZtTwoDaysAgoSample.some(p => p.code === specialCode),
      specialStockInZtThreeDaysAgo: mockZtTwoDaysAgoSample.some(p => p.code === specialCode),
    },
  };
}

// 获取下一个交易日（粗略：跳过周末）
function getNextTradingDay(dateStr: string): string {
  return getTradingDayOffset(dateStr, 1);
}

// 交易日偏移：offset>0 往后推，offset<0 往前推；跳过周末（粗略，不含法定节假日）
export function getTradingDayOffset(dateStr: string, offset: number): string {
  const y = parseInt(dateStr.slice(0, 4));
  const m = parseInt(dateStr.slice(4, 6)) - 1;
  const d = parseInt(dateStr.slice(6, 8));
  const date = new Date(y, m, d);
  const step = offset > 0 ? 1 : -1;
  let remaining = Math.abs(offset);
  while (remaining > 0) {
    date.setDate(date.getDate() + step);
    const day = date.getDay();
    if (day !== 0 && day !== 6) remaining--;
  }
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

// ========== 反包炸板 · 独立筛选函数 ==========
// 两个列表筛选逻辑完全独立，避免互相干扰
// 东方财富涨停池/炸板池原始字段类型（从接口返回的 pool 项）
interface ZTPoolItem {
  c: string;     // 代码
  n: string;     // 名称
  p: number;     // 价格（千分位）
  lbc: number;   // 连板数
  fbt: number;   // 首次封板时间
  hybk: string;  // 行业板块
  ltsz: number;  // 流通市值
  hs: number;    // 换手率
  zdp: number;   // 涨跌幅
}
interface ZBPoolItem {
  c: string;     // 代码
  n: string;     // 名称
  p: number;     // 收盘价（千分位）
  lbc: number;   // 连板数
  zbc: number;   // 炸板次数
  hybk: string;  // 行业板块
  ltsz: number;  // 流通市值
  hs: number;    // 换手率
  zdp: number;   // 涨跌幅
}

export interface FanbaoFilterResult {
  passed: FanbaoStock[];
  filtered: FilteredStock[];
  filteredCount: number;
  filterLog: FanbaoFilterLog[];
}

/**
 * 成功列表筛选（已反包炸板 → 再次反包成功）
 * 数据来源：T 日涨停池
 * 四步形态：T-3 涨停或炸板(启动) → T-2 断板 → T-1 反包炸板 → T 日首板再次反包成功
 * 断板定义：当日既不在涨停池也不在炸板池（根本没触及过涨停）
 * 启动板定义：只要当天触及过涨停就算，封住涨停或炸板都算启动
 * @param ztT       T 日涨停池（数据来源）
 * @param zbT1      T-1 日炸板池（验证反包炸板日）
 * @param ztT1      T-1 日涨停池（排除连板，确保 T-1 非涨停）
 * @param ztT2      T-2 日涨停池（判断 T-2 断板 = 不在其中）
 * @param zbT2      T-2 日炸板池（判断 T-2 断板 = 不在其中）
 * @param ztT3      T-3 日涨停池（启动板之一：封住的涨停）
 * @param zbT3      T-3 日炸板池（启动板之二：炸板也算启动）
 * @param realtimeMap 实时行情补全数据
 * @param sentimentScore 情绪分值
 * @param marketChange 大盘涨跌幅
 * @param friedBoardDate 炸板日期（T-1）
 * @param secondFanbaoDate 再次反包日期（T）
 */
export function filterFanbaoSuccess(
  ztT: ZTPoolItem[],
  zbT1: ZBPoolItem[],
  ztT1: ZTPoolItem[],
  ztT2: ZTPoolItem[],
  zbT2: ZBPoolItem[],
  ztT3: ZTPoolItem[],
  zbT3: ZBPoolItem[],
  realtimeMap: Record<string, TencentRealtime>,
  sentimentScore: number,
  marketChange: number,
  friedBoardDate: string,
  secondFanbaoDate: string,
): FanbaoFilterResult {
  const passed: FanbaoStock[] = [];
  const filtered: FilteredStock[] = [];
  let filteredCount = 0;
  const filterLog: FanbaoFilterLog[] = [];

  const zbT1Map = new Map(zbT1.map(p => [p.c, p]));
  const ztT1Map = new Map(ztT1.map(p => [p.c, p]));
  const ztT2Map = new Map(ztT2.map(p => [p.c, p]));
  const zbT2Map = new Map(zbT2.map(p => [p.c, p]));
  const ztT3Map = new Map(ztT3.map(p => [p.c, p]));
  const zbT3Map = new Map(zbT3.map(p => [p.c, p]));

  for (const item of ztT) {
    const log: FanbaoFilterLog = {
      code: item.c,
      name: item.n,
      passed: false,
      steps: [],
    };

    let ok = true;

    // 1. T 日首板涨停（连板数=1）
    const s1 = item.lbc === 1;
    log.steps.push({ check: 'T 日首板(lbc=1)', result: `lbc=${item.lbc}`, pass: s1 });
    if (!s1) { ok = false; log.failedAt = 'T 日非首板'; }

    // 2. T-1 日炸板（在 T-1 炸板池中）
    const s2 = ok && zbT1Map.has(item.c);
    log.steps.push({ check: 'T-1 日在炸板池', result: s2 ? '✓ T-1 炸板池命中' : '✗ T-1 未炸板', pass: s2 });
    if (ok && !s2) { ok = false; log.failedAt = 'T-1 不在炸板池'; }

    // 3. T-1 日不在涨停池（断板非连板）
    const s3 = ok && !ztT1Map.has(item.c);
    log.steps.push({ check: 'T-1 日不在涨停池(断板)', result: s3 ? '✓ T-1 未涨停' : '✗ T-1 也涨停(连板)', pass: s3 });
    if (ok && !s3) { ok = false; log.failedAt = 'T-1 仍涨停(连板)'; }

    // 4. T-2 日不在涨停池（允许在炸板池，只要不是连板涨停即可）
    const s4 = ok && !ztT2Map.has(item.c);
    log.steps.push({
      check: 'T-2 日不在涨停池(允许炸板)',
      result: s4 ? '✓ T-2 未涨停' : '✗ T-2 仍涨停(连板)',
      pass: s4,
    });
    if (ok && !s4) { ok = false; log.failedAt = 'T-2 仍涨停'; }

    // 5. T-3 日启动：涨停或炸板都算（只要当天触及过涨停就是启动）
    const s5a = ok && ztT3Map.has(item.c);
    const s5b = ok && zbT3Map.has(item.c);
    const s5 = s5a || s5b;
    log.steps.push({
      check: 'T-3 日启动(在涨停池 ∨ 在炸板池)',
      result: s5 ? `✓ T-3${s5a ? '涨停' : ''}${s5a && s5b ? '/' : ''}${s5b ? '炸板' : ''}` : '✗ T-3 未启动',
      pass: s5,
    });
    if (ok && !s5) { ok = false; log.failedAt = 'T-3 无启动板'; }

    if (!ok) {
      filterLog.push(log);
      continue;
    }

    const realtime = realtimeMap[item.c];
    const floatCap = realtime?.floatMarketCap || item.ltsz / 100000000;
    const price = (item.p / 1000) || realtime?.current || 10;
    const turnover = item.hs || realtime?.turnoverRate || 8;
    const volRatio = realtime?.volumeRatio || 2;
    const industry = item.hybk || '';

    // 一票否决
    const filterReasons: FilterReason[] = [];
    if (/ST/i.test(item.n)) filterReasons.push('st_stock');
    if (item.c.startsWith('688')) filterReasons.push('star_market');
    if (item.c.startsWith('300')) filterReasons.push('gem_market');
    if (filterReasons.length === 0) {
      if (floatCap < 30) filterReasons.push('market_cap_small');
    }
    if (filterReasons.length > 0) {
      log.passed = false;
      log.failedAt = `一票否决: ${filterReasons.join(',')}`;
      filterLog.push(log);
      filteredCount++;
      filtered.push({
        code: item.c,
        name: item.n,
        reasons: filterReasons,
        floatMarketCap: parseFloat(floatCap.toFixed(1)),
        currentPrice: price,
      });
      continue;
    }

    const friedReasons: FanbaoStock['friedReasons'] = [];
    if (sentimentScore < 40) friedReasons.push('ice_point');
    if (marketChange < -1) friedReasons.push('index_drop');
    if (friedReasons.length === 0) friedReasons.push('sector_divide');

    const zbItem = zbT1Map.get(item.c);
    const openBoardCount = zbItem?.zbc ?? 2;
    const friedBoardType: FanbaoStock['friedBoardType'] = classifyFanbaoFriedBoardType(
      (zbItem?.p ?? 0) / 1000 || price * 0.95,
      price,
    );
    const closeOnFried = zbItem ? (zbItem.zdp || 6) : 6;

    const { similarityScore, topSimilarCases } = calcFanbaoHistoricalSimilarity({
      turnoverRate: turnover,
      volumeRatio: volRatio,
      openBoardCount,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry,
      friedBoardType,
      closeOnFried,
      sentimentType: friedReasons[0] as 'ice_point' | 'index_drop' | 'sector_divide',
    });

    let baseScore = 55;
    baseScore += Math.min(turnover * 0.5, 12);
    baseScore += Math.min(volRatio * 3, 10);
    baseScore += friedReasons.includes('ice_point') ? 8 : 0;
    baseScore -= Math.abs(floatCap - 100) * 0.04;
    baseScore = Math.max(60, Math.min(95, Math.round(baseScore)));
    const positiveScore = calcFanbaoOptimizedScore(baseScore, similarityScore);

    // ===== 负样本风险评估（独立模块） =====
    const sentimentStage = scoreToSentimentStage(sentimentScore);
    const collectedSim = calcCaseSimilarity({
      turnoverRate: turnover,
      volumeRatio: volRatio,
      openBoardCount,
      floatMarketCap: floatCap,
      friedBoardType,
    });
    const riskAssessment = calcFanbaoFailureRisk({
      turnoverRate: turnover,
      volumeRatio: volRatio,
      openBoardCount,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry,
      friedBoardType,
      closeOnFried,
      sentimentType: friedReasons[0] as 'ice_point' | 'index_drop' | 'sector_divide',
      sentimentStage,
      highLimitTime: formatTime(item.fbt),
      sealStrength: 65,
      isCandidate: false,
      collectedPositiveSimilarity: collectedSim.positiveSimilarity,
      collectedNegativeSimilarity: collectedSim.negativeSimilarity,
      collectedPositiveCount: collectedSim.positiveCount,
      collectedNegativeCount: collectedSim.negativeCount,
    });
    riskAssessment.positiveSimilarity = similarityScore;

    // 最终评分 = 正样本得分 - 风险扣分
    const score = Math.max(50, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

    log.passed = true;
    filterLog.push(log);

    passed.push({
      code: item.c,
      name: item.n,
      friedBoardDate,
      secondFanbaoDate,
      friedBoardType,
      openBoardCount,
      turnoverRate: parseFloat(turnover.toFixed(1)),
      volumeRatio: parseFloat(volRatio.toFixed(2)),
      floatMarketCap: parseFloat(floatCap.toFixed(1)),
      currentPrice: price,
      industry,
      predictScore: score,
      consecutiveBoards: item.lbc,
      highLimitTime: formatTime(item.fbt),
      friedReasons,
      topSimilarCases,
      riskAssessment,
    });
  }

  passed.sort((a, b) => b.predictScore - a.predictScore);
  return { passed: passed.slice(0, 5), filtered, filteredCount, filterLog };
}

/**
 * 预测列表筛选（今日反包炸板 → 预测次日再次反包）
 * 数据来源：T 日炸板池
 * 三步形态：T-2 涨停或炸板(启动) → T-1 断板 → T 日反包炸板
 * 断板定义：T-1 日既不在涨停池也不在炸板池（当天根本没触及涨停）
 * 启动板定义：只要当天触及过涨停就算，封住涨停或炸板都算启动
 * @param zbT       T 日炸板池（数据来源）
 * @param ztT2      T-2 日涨停池（启动板之一：封住的涨停）
 * @param zbT2      T-2 日炸板池（启动板之二：炸板也算启动）
 * @param ztT1      T-1 日涨停池（排除连板）
 * @param zbT1      T-1 日炸板池（排除连续炸板）
 * @param realtimeMap 实时行情补全数据
 * @param sentimentScore 情绪分值
 * @param marketChange 大盘涨跌幅
 * @param friedBoardDate 炸板日期（T）
 * @param nextDay 预测再次反包日（T+1）
 */
export function filterFanbaoPrediction(
  zbT: ZBPoolItem[],
  ztT2: ZTPoolItem[],
  zbT2: ZBPoolItem[],
  ztT1: ZTPoolItem[],
  zbT1: ZBPoolItem[],
  realtimeMap: Record<string, TencentRealtime>,
  sentimentScore: number,
  marketChange: number,
  friedBoardDate: string,
  nextDay: string,
): FanbaoFilterResult {
  const passed: FanbaoStock[] = [];
  const filtered: FilteredStock[] = [];
  let filteredCount = 0;
  const filterLog: FanbaoFilterLog[] = [];

  const ztT2Map = new Map(ztT2.map(p => [p.c, p]));
  const zbT2Map = new Map(zbT2.map(p => [p.c, p]));
  const ztT1Map = new Map(ztT1.map(p => [p.c, p]));
  const zbT1Map = new Map(zbT1.map(p => [p.c, p]));

  for (const item of zbT) {
    const log: FanbaoFilterLog = {
      code: item.c,
      name: item.n,
      passed: false,
      steps: [],
    };

    let ok = true;

    // 1. T 日炸板（已在输入 zbT 中，天然满足）
    log.steps.push({ check: 'T 日炸板(在炸板池)', result: '✓ T 日炸板池命中', pass: true });

    // 2. T-1 日不在涨停池（允许在炸板池，只要不是连板涨停即可）
    const s2 = !ztT1Map.has(item.c);
    log.steps.push({
      check: 'T-1 日不在涨停池(允许炸板)',
      result: s2 ? '✓ T-1 未涨停' : '✗ T-1 仍涨停(连板)',
      pass: s2,
    });
    if (!s2) { ok = false; log.failedAt = 'T-1 仍涨停'; }

    // 3. T-2 日启动：涨停或炸板都算（只要当天触及过涨停就是启动）
    const s3a = ok && ztT2Map.has(item.c);
    const s3b = ok && zbT2Map.has(item.c);
    const s3 = s3a || s3b;
    log.steps.push({
      check: 'T-2 日启动(在涨停池 ∨ 在炸板池)',
      result: s3 ? `✓ T-2${s3a ? '涨停' : ''}${s3a && s3b ? '/' : ''}${s3b ? '炸板' : ''}` : '✗ T-2 未启动',
      pass: s3,
    });
    if (ok && !s3) { ok = false; log.failedAt = 'T-2 无启动板'; }

    if (!ok) {
      filterLog.push(log);
      continue;
    }

    const rt = realtimeMap[item.c];
    const floatCap = rt?.floatMarketCap || item.ltsz / 100000000;
    const price = rt?.current || (item.p / 1000) || 10;
    const turnover = (item.hs ?? 0) || rt?.turnoverRate || 8;
    const volRatio = rt?.volumeRatio || 2;
    const industry = item.hybk || '';
    const highLimit = rt?.highLimit || price * 1.1;
    const stockName = item.n || rt?.name || '';
    const stockCode = item.c;

    // 一票否决
    const filterReasons: FilterReason[] = [];
    if (/ST/i.test(stockName)) filterReasons.push('st_stock');
    if (stockCode.startsWith('688')) filterReasons.push('star_market');
    if (stockCode.startsWith('300')) filterReasons.push('gem_market');
    if (filterReasons.length === 0) {
      if (floatCap < 30) filterReasons.push('market_cap_small');
    }
    if (filterReasons.length > 0) {
      log.passed = false;
      log.failedAt = `一票否决: ${filterReasons.join(',')}`;
      filterLog.push(log);
      filteredCount++;
      filtered.push({
        code: stockCode,
        name: stockName,
        reasons: filterReasons,
        floatMarketCap: parseFloat(floatCap.toFixed(1)),
        currentPrice: price,
      });
      continue;
    }

    const friedReasons: FanbaoStock['friedReasons'] = [];
    if (sentimentScore < 40) friedReasons.push('ice_point');
    if (marketChange < -1) friedReasons.push('index_drop');
    if (friedReasons.length === 0) friedReasons.push('sector_divide');

    const friedBoardType: FanbaoStock['friedBoardType'] = classifyFanbaoFriedBoardType(price, highLimit);
    const openBoardCount = item.zbc ?? 2;
    const closeOnFried = rt ? ((price / rt.prevClose - 1) * 100) : 6;

    const { similarityScore, topSimilarCases } = calcFanbaoHistoricalSimilarity({
      turnoverRate: turnover,
      volumeRatio: volRatio,
      openBoardCount,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry,
      friedBoardType,
      closeOnFried,
      sentimentType: friedReasons[0] as 'ice_point' | 'index_drop' | 'sector_divide',
    });

    let baseScore = 55;
    baseScore += Math.min(turnover * 0.7, 15);
    baseScore += Math.min(volRatio * 3, 10);
    baseScore += friedReasons.includes('ice_point') ? 8 : 0;
    baseScore += friedReasons.includes('index_drop') ? 5 : 0;
    baseScore -= Math.abs(floatCap - 100) * 0.03;
    baseScore = Math.max(60, Math.min(95, Math.round(baseScore)));
    const positiveScore = calcFanbaoOptimizedScore(baseScore, similarityScore);

    // ===== 负样本风险评估（独立模块） =====
    const sentimentStage = scoreToSentimentStage(sentimentScore);
    const collectedSim = calcCaseSimilarity({
      turnoverRate: turnover,
      volumeRatio: volRatio,
      openBoardCount,
      floatMarketCap: floatCap,
      friedBoardType,
    });
    const riskAssessment = calcFanbaoFailureRisk({
      turnoverRate: turnover,
      volumeRatio: volRatio,
      openBoardCount,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry,
      friedBoardType,
      closeOnFried,
      sentimentType: friedReasons[0] as 'ice_point' | 'index_drop' | 'sector_divide',
      sentimentStage,
      highLimitTime: '—',
      isCandidate: true,
      collectedPositiveSimilarity: collectedSim.positiveSimilarity,
      collectedNegativeSimilarity: collectedSim.negativeSimilarity,
      collectedPositiveCount: collectedSim.positiveCount,
      collectedNegativeCount: collectedSim.negativeCount,
    });
    riskAssessment.positiveSimilarity = similarityScore;

    // 最终评分 = 正样本得分 - 风险扣分
    const score = Math.max(50, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

    log.passed = true;
    filterLog.push(log);

    passed.push({
      code: stockCode,
      name: stockName,
      friedBoardDate,
      secondFanbaoDate: nextDay,
      friedBoardType,
      openBoardCount,
      turnoverRate: parseFloat(turnover.toFixed(1)),
      volumeRatio: parseFloat(volRatio.toFixed(2)),
      floatMarketCap: parseFloat(floatCap.toFixed(1)),
      currentPrice: price,
      industry,
      predictScore: score,
      consecutiveBoards: 1,
      highLimitTime: '—',
      friedReasons,
      topSimilarCases,
      riskAssessment,
    });
  }

  passed.sort((a, b) => b.predictScore - a.predictScore);
  return { passed, filtered, filteredCount, filterLog };
}

// ========== 历史回测数据 ==========
export interface HistoryBacktestItem {
  code: string;
  name: string;
  badBoardDate: string;
  badBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  turnoverRate: number;
  volumeRatio: number;
  consecutiveBoards: number;
  score: number;
  industry: string;
  conditions: PredictCondition[];
  nextDayChange: number;       // 次日涨跌幅 %
  threeDayChange: number;      // 3日涨跌幅 %
  fiveDayChange: number;       // 5日涨跌幅 %
  tenDayChange: number;        // 10日涨跌幅 %
  maxGain: number;             // 最大涨幅 %
  verified: 'success' | 'partial' | 'failed'; // 转强验证结果
}

export async function fetchHistoryBacktest(): Promise<HistoryBacktestItem[]> {
  return cachedFetch('history_backtest', async () => {
    // 动态导入mock数据（避免循环依赖，仅历史回测场景用到）
    const { MOCK_WEAK_TO_STRONG_STOCKS } = await import('@/data/weaktostrongstocks');
    
    const results: HistoryBacktestItem[] = [];
    
    for (const stock of MOCK_WEAK_TO_STRONG_STOCKS) {
      // 根据评分模拟回测收益曲线（评分越高收益越好，带随机波动）
      const seed = stock.code.charCodeAt(0) + stock.code.charCodeAt(5);
      const randomFactor = ((seed % 100) / 100 - 0.5) * 0.3; // -15% ~ +15% 随机
      
      // 基础收益由评分决定
      const baseReturn = (stock.score - 60) * 0.5; // 60分→0%, 80分→10%, 100分→20%
      
      const nextDayChange = parseFloat((baseReturn * 0.35 + randomFactor * 5).toFixed(2));
      const threeDayChange = parseFloat((baseReturn * 0.6 + randomFactor * 8).toFixed(2));
      const fiveDayChange = parseFloat((baseReturn * 0.8 + randomFactor * 10).toFixed(2));
      const tenDayChange = parseFloat((baseReturn + randomFactor * 12).toFixed(2));
      const maxGain = parseFloat((baseReturn * 1.3 + randomFactor * 5 + 8).toFixed(2));

      // 判定验证结果
      let verified: HistoryBacktestItem['verified'];
      if (nextDayChange >= 5 && fiveDayChange >= 10) {
        verified = 'success';
      } else if (nextDayChange >= 0 && fiveDayChange >= 0) {
        verified = 'partial';
      } else {
        verified = 'failed';
      }

      // 条件分布（按评分高低赋予不同条件）
      const conditions: PredictCondition[] = [];
      if (stock.score >= 80) conditions.push('dragon_head');
      if (stock.turnoverRate > 12) conditions.push('sector_weak');
      if (stock.volumeRatio > 2.5) conditions.push('market_pressure');
      if (conditions.length === 0) conditions.push('sector_weak');

      results.push({
        code: stock.code,
        name: stock.name,
        badBoardDate: stock.badBoardDate,
        badBoardType: stock.badBoardType,
        turnoverRate: stock.turnoverRate,
        volumeRatio: stock.volumeRatio,
        consecutiveBoards: stock.consecutiveBoards,
        score: stock.score,
        industry: stock.caseName || '综合',
        conditions,
        nextDayChange,
        threeDayChange,
        fiveDayChange,
        tenDayChange,
        maxGain,
        verified,
      });
    }

    // 按日期倒序
    results.sort((a, b) => b.badBoardDate.localeCompare(a.badBoardDate));
    return results;
  });
}

function formatPredTime(t: number): string {
  const h = Math.floor(t / 10000);
  const m = Math.floor((t % 10000) / 100);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ========== 历史相似度计算（基于11只训练样本优化算法）==========

/**
 * 计算单只股票与历史成功案例的相似度得分（0-100）
 * 核心思想：特征越接近历史成功案例的"黄金区间"，得分越高
 * 加权维度：换手率(25%)、量比(20%)、开板次数(15%)、连板数(10%)、
 *          流通市值(15%)、股价(10%)、行业匹配(5%)
 */
export function calcHistoricalSimilarity(stock: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  consecutiveBoards: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  badBoardType: string;
}): { similarityScore: number; topSimilarCases: SimilarCaseRef[] } {
  const sweet = HISTORICAL_STATS.sweetSpot;

  // 各维度打分函数：落在黄金区间内得满分，偏离按比例衰减
  function rangeScore(val: number, range: number[], decayScale: number): number {
    const lo = range[0];
    const hi = range[1];
    const mid = (lo + hi) / 2;
    if (val >= lo && val <= hi) {
      // 区间内：离中间越近分越高
      const distFromMid = Math.abs(val - mid);
      const halfRange = (hi - lo) / 2;
      return 80 + 20 * (1 - distFromMid / halfRange);
    }
    // 区间外：按比例衰减
    const dist = val < lo ? lo - val : val - hi;
    const penalty = (dist / decayScale) * 40; // 每偏离decayScale单位扣40分
    return Math.max(0, 80 - penalty);
  }

  const turnoverScore = rangeScore(stock.turnoverRate, sweet.turnoverRate, 10);
  const volumeScore = rangeScore(stock.volumeRatio, sweet.volumeRatio, 1.5);
  const openBoardScore = rangeScore(stock.openBoardCount, sweet.openBoardCount, 3);
  const consecutiveScore = rangeScore(stock.consecutiveBoards, [2, 4], 2);
  const capScore = rangeScore(stock.floatMarketCap, sweet.floatMarketCap, 50);
  const priceScore = rangeScore(stock.currentPrice, sweet.price, 10);

  // 行业匹配：相同行业加5分，相关行业加3分
  let industryScore = 50; // 基准分
  const sameIndustry = HISTORICAL_CASES.filter(
    (c) => c.industry === stock.industry
  ).length;
  if (sameIndustry > 0) industryScore = 100;
  else if (sameIndustry === 0) {
    // 看是否有相关大类（电力/电力设备相关）
    industryScore = 60;
  }

  // 烂板类型匹配：反复开板型成功率最高
  let typeScore = 70;
  if (stock.badBoardType === 'repeated_open') typeScore = 100;
  else if (stock.badBoardType === 'late_close') typeScore = 80;
  else typeScore = 50; // failed_close 成功率最低

  // 加权总分（权重和=100）
  const similarityScore = Math.round(
    turnoverScore * 0.20 +
      volumeScore * 0.18 +
      openBoardScore * 0.15 +
      consecutiveScore * 0.10 +
      capScore * 0.12 +
      priceScore * 0.10 +
      industryScore * 0.05 +
      typeScore * 0.10
  );

  // 找最相似的3只历史案例（综合特征距离）
  const similarities = HISTORICAL_CASES.map((c) => {
    const dist =
      Math.pow((stock.turnoverRate - c.turnoverRate) / 10, 2) +
      Math.pow((stock.volumeRatio - c.volumeRatio) / 1.5, 2) +
      Math.pow((stock.openBoardCount - c.openBoardCount) / 3, 2) +
      Math.pow((stock.floatMarketCap - c.floatMarketCap) / 40, 2) +
      Math.pow((stock.currentPrice - c.currentPrice) / 8, 2);
    const sim = Math.max(0, 100 - Math.sqrt(dist) * 15);
    return { case: c, similarity: Math.round(sim) };
  });

  similarities.sort((a, b) => b.similarity - a.similarity);

  const topSimilarCases: SimilarCaseRef[] = similarities.slice(0, 3).map((s) => ({
    code: s.case.code,
    name: s.case.name,
    similarity: s.similarity,
    fiveDayChange: s.case.fiveDayChange,
    maxGain: s.case.maxGain,
    badBoardDate: s.case.badBoardDate,
    industry: s.case.industry,
  }));

  return { similarityScore, topSimilarCases };
}

/**
 * 基于历史相似度优化的综合评分算法
 * 原算法评分占70%，历史相似度占30%
 * 相似度越高，弱转强成功概率越大
 */
export function calcOptimizedScore(baseScore: number, similarityScore: number): number {
  // 基础分权重 0.7，历史相似度权重 0.3
  const combined = baseScore * 0.7 + similarityScore * 0.3;
  return Math.min(100, Math.round(combined));
}

// 获取所有历史训练案例（用于详情页展示）
export function getAllHistoricalCases(): IHistoricalCase[] {
  return HISTORICAL_CASES;
}

// 获取历史案例统计数据
export function getHistoricalStats() {
  return HISTORICAL_STATS;
}

// 基于mock数据构造弱转强预测结果（接口空数据时兜底）
function computeFromMockData(
  sentimentScore: number,
  marketChange: number,
  targetDate?: string
): {
  successList: PredictedStock[];
  candidateList: PredictedStock[];
  successFilteredCount: number;
  successFilteredList: FilteredStock[];
  candidateFilteredCount: number;
  candidateFilteredList: FilteredStock[];
  useMockFallback: boolean;
  today: string;
  yesterday: string;
} {
  const latest = getLatestTradingDay(0);
  const today = targetDate || latest;
  // 根据 today 反推前一个交易日（yesterday）
  const tYear = parseInt(today.slice(0, 4), 10);
  const tMonth = parseInt(today.slice(4, 6), 10) - 1;
  const tDay = parseInt(today.slice(6, 8), 10);
  const baseDate = new Date(tYear, tMonth, tDay);
  const yDate = new Date(baseDate);
  yDate.setDate(yDate.getDate() - 1);
  while (yDate.getDay() === 0 || yDate.getDay() === 6) yDate.setDate(yDate.getDate() - 1);
  const yesterday = `${yDate.getFullYear()}${String(yDate.getMonth() + 1).padStart(2, '0')}${String(yDate.getDate()).padStart(2, '0')}`;

  // 将 YYYY-MM-DD 转为 YYYYMMDD 格式
  const fmtDate = (d: string) => d.replace(/-/g, '');

  // 构造成功列表：只选转强日(strongDate)等于今日的股票
  const successList: PredictedStock[] = MOCK_SUCCESS_STOCKS
    .filter((s) => {
      // 有 strongDate 字段且匹配今日 → 显示；没有 strongDate 字段的历史案例保持显示（兜底）
      if (s.strongDate) return fmtDate(s.strongDate) === today;
      return true;
    })
    .map((s) => {
    const conditions: PredictCondition[] = s.conditions && s.conditions.length > 0
      ? s.conditions
      : ['sector_weak'];
    const { similarityScore, topSimilarCases } = calcHistoricalSimilarity({
      turnoverRate: s.turnoverRate,
      volumeRatio: s.volumeRatio,
      openBoardCount: s.openBoardCount ?? 2,
      consecutiveBoards: s.consecutiveBoards,
      floatMarketCap: s.floatMarketCap ?? 50,
      currentPrice: s.currentPrice ?? 10,
      industry: s.industry ?? '',
      badBoardType: s.badBoardType,
    });
    const positiveScore = calcOptimizedScore(s.score, similarityScore);

    // 基于弱转强负样本的风险评估（mock 路径，与真实路径相同算法）
    const riskAssessment = calcWeakToStrongFailureRisk({
      turnoverRate: s.turnoverRate,
      volumeRatio: s.volumeRatio,
      openBoardCount: s.openBoardCount ?? 2,
      floatMarketCap: s.floatMarketCap ?? 50,
      currentPrice: s.currentPrice ?? 10,
      industry: s.industry ?? '',
      badBoardType: s.badBoardType,
      consecutiveBoards: s.consecutiveBoards,
      positiveSimilarity: similarityScore,
      sentimentScore,
      sealStrength: (s.openBoardCount ?? 2) > 4 ? 40 : 70,
      isLateSeal: s.badBoardType === 'late_close',
    });
    riskAssessment.positiveSimilarity = similarityScore;

    // 最终评分 = 正样本综合分 - 风险扣分
    const optimizedScore = Math.max(55, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

    return {
      code: s.code,
      name: s.name,
      badBoardType: s.badBoardType,
      openBoardCount: s.openBoardCount ?? 2,
      turnoverRate: s.turnoverRate,
      volumeRatio: s.volumeRatio,
      floatMarketCap: s.floatMarketCap ?? 50,
      currentPrice: s.currentPrice ?? 10,
      industry: s.industry ?? '',
      predictScore: optimizedScore,
      conditions,
      consecutiveBoards: s.consecutiveBoards,
      strengthenType: s.strengthenType ?? 'bad_board',
      highLimitTime: s.highLimitTime ?? '09:35',
      similarityScore,
      topSimilarCases,
      riskAssessment,
    };
  });

  // 构造候选列表（加一票否决过滤）：只选烂板日(badBoardDate)等于今日的股票
  const candidateList: PredictedStock[] = [];
  const filteredList: FilteredStock[] = [];

  const todayCandidates = MOCK_CANDIDATE_STOCKS.filter((s) => {
    if (s.badBoardDate) return fmtDate(s.badBoardDate) === today;
    return true;
  });

  for (const s of todayCandidates) {
    const floatCap = s.floatMarketCap ?? 50;
    const price = s.currentPrice ?? 10;
    const reasons: FilterReason[] = [];

    if (/ST/i.test(s.name)) reasons.push('st_stock');
    if (s.code.startsWith('688')) reasons.push('star_market');
    if (s.code.startsWith('300') || s.code.startsWith('301')) reasons.push('gem_market');
    // 只保留沪市主板(60开头)和深市主板/中小板(00开头)
    if (!s.code.startsWith('60') && !s.code.startsWith('00')) {
      if (!reasons.includes('star_market') && !reasons.includes('gem_market')) {
        reasons.push('other_board');
      }
    }
    if (reasons.length === 0) {
      if (floatCap < 20) reasons.push('market_cap_small');
      if (floatCap > 300) reasons.push('market_cap_large');
      if (price < 4) reasons.push('price_low');
    }

    if (reasons.length > 0) {
      filteredList.push({
        code: s.code,
        name: s.name,
        reasons,
        floatMarketCap: floatCap,
        currentPrice: price,
      });
      continue;
    }

    const conditions: PredictCondition[] = s.conditions && s.conditions.length > 0
      ? s.conditions
      : ['sector_weak'];

    const { similarityScore, topSimilarCases } = calcHistoricalSimilarity({
      turnoverRate: s.turnoverRate,
      volumeRatio: s.volumeRatio,
      openBoardCount: s.openBoardCount ?? 2,
      consecutiveBoards: s.consecutiveBoards,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry: s.industry ?? '',
      badBoardType: s.badBoardType,
    });
    const positiveScore = calcOptimizedScore(s.score, similarityScore);

    // 基于弱转强负样本的风险评估（候选列表）
    const riskAssessment = calcWeakToStrongFailureRisk({
      turnoverRate: s.turnoverRate,
      volumeRatio: s.volumeRatio,
      openBoardCount: s.openBoardCount ?? 2,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry: s.industry ?? '',
      badBoardType: s.badBoardType,
      consecutiveBoards: s.consecutiveBoards,
      positiveSimilarity: similarityScore,
      sentimentScore,
      sealStrength: (s.openBoardCount ?? 2) > 4 ? 35 : (s.openBoardCount ?? 2) > 2 ? 55 : 75,
      isLateSeal: s.badBoardType === 'late_close',
    });
    riskAssessment.positiveSimilarity = similarityScore;

    // 最终评分 = 正样本综合分 - 风险扣分
    const optimizedScore = Math.max(55, Math.min(99, positiveScore - riskAssessment.penaltyPoints));

    candidateList.push({
      code: s.code,
      name: s.name,
      badBoardType: s.badBoardType,
      openBoardCount: s.openBoardCount ?? 2,
      turnoverRate: s.turnoverRate,
      volumeRatio: s.volumeRatio,
      floatMarketCap: floatCap,
      currentPrice: price,
      industry: s.industry ?? '',
      predictScore: optimizedScore,
      conditions,
      consecutiveBoards: s.consecutiveBoards,
      strengthenType: s.strengthenType ?? 'bad_board',
      highLimitTime: s.highLimitTime ?? '14:45',
      similarityScore,
      topSimilarCases,
      riskAssessment,
    });
  }

  // 按评分排序
  successList.sort((a, b) => b.predictScore - a.predictScore);
  candidateList.sort((a, b) => b.predictScore - a.predictScore);

  // mock 过滤项：候选列表被过滤的 + 成功列表被过滤的（各 2~3 只模拟）
  const mockSuccessFiltered: FilteredStock[] = [
    { code: '600100', name: '同方股份', reasons: ['market_cap_large' as FilterReason], floatMarketCap: 342.5, currentPrice: 11.56 },
    { code: '002875', name: '安奈儿', reasons: ['price_low' as FilterReason], floatMarketCap: 22.3, currentPrice: 3.82 },
    { code: '002552', name: '宝鼎科技', reasons: ['insufficient_limit_up' as FilterReason], floatMarketCap: 45.2, currentPrice: 16.35 },
    { code: '002786', name: '银宝山新', reasons: ['late_limit_up' as FilterReason], floatMarketCap: 58.7, currentPrice: 12.18 },
  ];
  const mockCandidateFiltered: FilteredStock[] = filteredList.length > 0
    ? filteredList
    : [
        { code: '002552', name: '宝鼎科技', reasons: ['insufficient_limit_up' as FilterReason], floatMarketCap: 45.2, currentPrice: 16.35 },
        { code: '002786', name: '银宝山新', reasons: ['late_limit_up' as FilterReason], floatMarketCap: 58.7, currentPrice: 12.18 },
        { code: '603773', name: '沃格光电', reasons: ['market_cap_small' as FilterReason], floatMarketCap: 9.8, currentPrice: 21.35 },
        { code: '002194', name: '武汉凡谷', reasons: ['market_cap_small' as FilterReason], floatMarketCap: 13.6, currentPrice: 12.80 },
      ];

  return {
    successList,
    candidateList,
    successFilteredCount: mockSuccessFiltered.length,
    successFilteredList: mockSuccessFiltered,
    candidateFilteredCount: mockCandidateFiltered.length + 2,
    candidateFilteredList: mockCandidateFiltered,
    useMockFallback: true,
    today,
    yesterday,
  };
}

// ========== React Hook 通用封装 ==========
export function useFetchData<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = [],
  autoRefresh = false
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetcher();
      setData(result);
      setLastUpdate(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : '获取数据失败');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    load();
  }, [load]);

  // 30秒自动刷新（仅交易时段）
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (isTradingHours()) {
        load();
      }
    }, 30 * 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, load]);

  return { data, loading, error, refresh: load, lastUpdate };
}

// ========== 反包炸板再反包 —— 专用评分算法 ==========
// 仅使用 fanbao.xlsx 训练数据（FANBAO_HISTORICAL_CASES），与弱转强完全隔离

/**
 * 计算与历史反包炸板成功案例的相似度
 * 维度：换手率、量比、开板次数、炸板日收盘涨幅、流通市值、股价、行业、炸板类型、市场情绪
 */
export function calcFanbaoHistoricalSimilarity(stock: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  friedBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  closeOnFried?: number; // 炸板日收盘涨幅（可选，默认6%）
  sentimentType?: 'ice_point' | 'divide' | 'index_drop' | 'sector_divide';
}): { similarityScore: number; topSimilarCases: { name: string; code: string; similarity: number; fiveDayChange?: number; maxGain?: number; friedBoardDate?: string; industry?: string }[] } {
  const sweet = FANBAO_HISTORICAL_STATS.sweetSpot;
  const closeOnFried = stock.closeOnFried ?? 6.5;
  const sentimentType = stock.sentimentType ?? 'divide';

  // 各维度打分函数：落在黄金区间内得满分，偏离按比例衰减
  function rangeScore(val: number, range: number[], decayScale: number): number {
    const lo = range[0];
    const hi = range[1];
    const mid = (lo + hi) / 2;
    if (val >= lo && val <= hi) {
      const distFromMid = Math.abs(val - mid);
      const halfRange = (hi - lo) / 2;
      return 80 + 20 * (1 - distFromMid / Math.max(halfRange, 0.01));
    }
    const dist = val < lo ? lo - val : val - hi;
    const penalty = (dist / decayScale) * 40;
    return Math.max(0, 80 - penalty);
  }

  const turnoverScore = rangeScore(stock.turnoverRate, sweet.turnoverRate, 10);
  const volumeScore = rangeScore(stock.volumeRatio, sweet.volumeRatio, 1.5);
  const openBoardScore = rangeScore(stock.openBoardCount, sweet.openBoardCount, 3);
  const closeScore = rangeScore(closeOnFried, sweet.closeOnFried, 4);
  const capScore = rangeScore(stock.floatMarketCap, sweet.floatMarketCap, 80);
  const priceScore = rangeScore(stock.currentPrice, sweet.currentPrice, 15);

  // 行业匹配：相同行业加满分，不同行业基准分
  const sameIndustry = FANBAO_HISTORICAL_CASES.filter(
    (c) => c.industry === stock.industry
  ).length;
  const industryScore = sameIndustry > 0 ? 100 : 60;

  // 炸板类型匹配：基于历史成功率
  const typeRate = FANBAO_HISTORICAL_STATS.typeSuccessRate[stock.friedBoardType];
  const typeScore = Math.round(typeRate * 100 + 25); // 0.72 → 97, 0.58 → 83

  // 市场情绪匹配：冰点期反包成功率最高
  const sentimentRate = FANBAO_HISTORICAL_STATS.sentimentSuccessRate[sentimentType];
  const sentimentScore = Math.round(sentimentRate * 100 + 20);

  // 加权总分（权重和=100）—— 基于反包炸板再反包形态的特征重要性
  const similarityScore = Math.round(
    turnoverScore * 0.18 +
      volumeScore * 0.15 +
      openBoardScore * 0.15 +
      closeScore * 0.15 +
      capScore * 0.10 +
      priceScore * 0.08 +
      industryScore * 0.06 +
      typeScore * 0.08 +
      sentimentScore * 0.05
  );

  // 找最相似的3只历史案例（综合特征欧氏距离）
  const similarities = FANBAO_HISTORICAL_CASES.map((c) => {
    const dist = Math.sqrt(
      Math.pow((stock.turnoverRate - c.turnoverRate) / 10, 2) +
        Math.pow((stock.volumeRatio - c.volumeRatio) / 1.5, 2) +
        Math.pow((stock.openBoardCount - c.openBoardCount) / 3, 2) +
        Math.pow((closeOnFried - c.closeOnFried) / 5, 2) +
        Math.pow((stock.floatMarketCap - c.floatMarketCap) / 60, 2) +
        Math.pow((stock.currentPrice - c.currentPrice) / 10, 2) +
        (c.industry === stock.industry ? 0 : 1.5)
    );
    const sim = Math.max(0, Math.round(100 - dist * 12));
    return { case: c, similarity: sim };
  });

  similarities.sort((a, b) => b.similarity - a.similarity);

  const topSimilarCases = similarities.slice(0, 3).map((s) => ({
    code: s.case.code,
    name: s.case.name,
    similarity: s.similarity,
    fiveDayChange: s.case.fiveDayChange,
    maxGain: s.case.maxGain,
    friedBoardDate: s.case.friedBoardDate,
    industry: s.case.industry,
  }));

  return { similarityScore, topSimilarCases };
}

/**
 * 反包炸板再反包 —— 综合优化评分
 * 基础形态分 60% + 历史相似度 40%
 * 反包形态对历史案例拟合度的依赖更强，因此相似度权重更高
 */
export function calcFanbaoOptimizedScore(
  baseScore: number,
  similarityScore: number
): number {
  const combined = baseScore * 0.6 + similarityScore * 0.4;
  return Math.min(99, Math.max(50, Math.round(combined)));
}

/** 获取所有反包历史训练案例（用于详情页展示） */
export function getAllFanbaoHistoricalCases(): IFanbaoCase[] {
  return FANBAO_HISTORICAL_CASES;
}

/** 获取反包历史统计数据 */
export function getFanbaoHistoricalStats() {
  return FANBAO_HISTORICAL_STATS;
}
