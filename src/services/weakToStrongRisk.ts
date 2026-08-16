import {
  WEAK_TO_STRONG_FAILURE_CASES,
  WEAK_TO_STRONG_FAILURE_STATS,
  type IWeakToStrongFailureCase,
  type WeakToStrongFailureType,
} from '@/data/weakToStrongFailureCases';

/**
 * 风险等级
 */
export type WtsRiskLevel = 'low' | 'medium' | 'high' | 'extreme';

/**
 * 风险评估结果
 *
 * 设计原则：
 *   - riskScore 越高 = 失败概率越大，应该从预测评分中扣除
 *   - 风险等级：low（<25）、medium（25-50）、high（50-75）、extreme（>75）
 *   - 扣分数 = riskScore * 0.35（最多扣 35 分，保留基础分底线 50）
 *   - 与反包风险模块（fanbaoRisk.ts）完全独立，互不引用
 */
export interface WtsFailureRiskResult {
  riskLevel: WtsRiskLevel;
  riskScore: number;               // 风险分值 0-100（越高越危险）
  penaltyPoints: number;           // 总扣分数（从预测评分中扣除）
  riskFactors: Array<{
    factor: string;
    description: string;
    penalty: number;
    severity: 'low' | 'medium' | 'high';
  }>;
  failureSimilarity: number;       // 与负样本的相似度 0-100
  positiveSimilarity: number;      // 与正样本的相似度 0-100（外部传入）
  riskRewardRatio: number;         // 风险收益比（正相似度 / 风险分，越高越值得参与）
  estimatedNextDayReturn: number;  // 预期次日收益率 %
  topSimilarFailures: Array<{
    name: string;
    code: string;
    similarity: number;
    failureType: WeakToStrongFailureType;
    failureLabel: string;
    nextDayChange: number;
  }>;
  warningText: string;             // 风险提示语
  // 自动学习收集案例相关
  collectedLureSimilarity?: number;     // 诱多案例相似度 0-100
  collectedPositiveSimilarity?: number; // 自动学习正样本相似度 0-100
  collectedNegativeSimilarity?: number; // 自动学习负样本相似度 0-100
  collectedLureCount?: number;          // 诱多案例数
  collectedPositiveCount?: number;      // 正样本数
  collectedNegativeCount?: number;      // 负样本数
  collectedCasesEnabled?: boolean;      // 案例匹配是否已启用（样本数≥3）
}

/**
 * 计算弱转强失败风险评分
 * 输入：股票烂板日特征 + 转强日封板特征 + 市场情绪阶段
 * 输出：风险等级 + 扣分 + 风险因素列表 + 最相似失败案例
 *
 * 本函数与反包选股风险函数（calcFanbaoFailureRisk）完全独立，
 * 数据来源不同（弱转强失败案例 vs 反包失败案例），算法参数独立调整。
 */
export function calcWeakToStrongFailureRisk(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  badBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  consecutiveBoards: number;
  positiveSimilarity?: number;      // 正样本相似度（外部算好后传入）
  sentimentScore?: number;          // 当前市场情绪分值 0-100
  sealStrength?: number;            // 转强日封板力度 0-100（候选列表无则不传）
  isLateSeal?: boolean;             // 是否尾盘封板
  // 自动学习收集的案例相似度（从 weakToStrongAutoLearn.calcCaseSimilarity 获取）
  collectedLureSimilarity?: number;     // 诱多案例相似度
  collectedPositiveSimilarity?: number; // 正样本相似度
  collectedNegativeSimilarity?: number; // 负样本相似度
  collectedLureCount?: number;
  collectedPositiveCount?: number;
  collectedNegativeCount?: number;
}): WtsFailureRiskResult {
  const {
    turnoverRate,
    volumeRatio,
    openBoardCount,
    floatMarketCap,
    currentPrice,
    industry,
    badBoardType,
    consecutiveBoards,
    positiveSimilarity = 60,
    sentimentScore = 60,
    sealStrength = 70,
    isLateSeal = false,
    collectedLureSimilarity = 0,
    collectedPositiveSimilarity = 0,
    collectedNegativeSimilarity = 0,
    collectedLureCount = 0,
    collectedPositiveCount = 0,
    collectedNegativeCount = 0,
  } = params;

  const riskFactors: WtsFailureRiskResult['riskFactors'] = [];
  let baseRisk = 20; // 基础风险分（任何股票都有风险）

  const threshold = WEAK_TO_STRONG_FAILURE_STATS.highRiskThreshold;

  // ========== 1. 换手率风险 ==========
  // 失败案例平均 25.28%，>22% 风险显著上升
  if (turnoverRate >= threshold.turnoverRate) {
    const excess = turnoverRate - threshold.turnoverRate;
    const penalty = Math.min(18, 8 + excess * 1.2);
    baseRisk += penalty;
    riskFactors.push({
      factor: '换手率异常',
      description: `换手率 ${turnoverRate.toFixed(1)}% 过高，筹码松动严重，接近失败案例均值（25.3%）`,
      penalty,
      severity: penalty >= 14 ? 'high' : penalty >= 10 ? 'medium' : 'low',
    });
  } else if (turnoverRate >= 15) {
    const penalty = 4 + (turnoverRate - 15) * 0.6;
    baseRisk += penalty;
    riskFactors.push({
      factor: '换手率偏高',
      description: `换手率 ${turnoverRate.toFixed(1)}% 处于较高区间`,
      penalty,
      severity: 'low',
    });
  }

  // ========== 2. 量比风险 ==========
  // 失败案例平均 3.8，>3.5 过度爆量
  if (volumeRatio >= threshold.volumeRatio) {
    const excess = volumeRatio - threshold.volumeRatio;
    const penalty = Math.min(15, 7 + excess * 5);
    baseRisk += penalty;
    riskFactors.push({
      factor: '量比过高',
      description: `量比 ${volumeRatio.toFixed(2)} 爆量过度，多头动能透支，次日接力资金不足`,
      penalty,
      severity: penalty >= 12 ? 'high' : 'medium',
    });
  } else if (volumeRatio >= 2.5) {
    const penalty = 3 + (volumeRatio - 2.5) * 3;
    baseRisk += penalty;
    riskFactors.push({
      factor: '量比偏热',
      description: `量比 ${volumeRatio.toFixed(2)} 放量明显，需观察封板质量`,
      penalty,
      severity: 'low',
    });
  }

  // ========== 3. 开板次数风险 ==========
  // 失败案例平均 5.4 次，>5 次分歧巨大
  if (openBoardCount >= threshold.openBoardCount) {
    const excess = openBoardCount - threshold.openBoardCount;
    const penalty = Math.min(18, 8 + excess * 3);
    baseRisk += penalty;
    riskFactors.push({
      factor: '烂板次数过多',
      description: `烂板日开板 ${openBoardCount} 次，多空分歧极其剧烈，筹码不稳定`,
      penalty,
      severity: penalty >= 14 ? 'high' : 'medium',
    });
  } else if (openBoardCount >= 3) {
    const penalty = 4 + (openBoardCount - 3) * 2;
    baseRisk += penalty;
    riskFactors.push({
      factor: '开板次数偏多',
      description: `烂板日开板 ${openBoardCount} 次，存在一定分歧`,
      penalty,
      severity: 'low',
    });
  }

  // ========== 4. 烂板类型风险 ==========
  const typeRate = WEAK_TO_STRONG_FAILURE_STATS.typeFailureRate[badBoardType];
  if (typeRate) {
    const typePenalty = typeRate * 20;
    baseRisk += typePenalty;
    const typeLabels: Record<string, string> = {
      repeated_open: '反复开板型',
      late_close: '尾盘回封型',
      failed_close: '未能回封型',
    };
    riskFactors.push({
      factor: `烂板类型：${typeLabels[badBoardType]}`,
      description: `历史统计该类型失败率约 ${(typeRate * 100).toFixed(0)}%，${
        badBoardType === 'failed_close' ? '多头力量最弱，次日转强成功率极低' :
        badBoardType === 'late_close' ? '尾盘才回封往往是偷袭，次日溢价有限' :
        '反复开板虽有分歧但换手充分，需结合其他因素判断'
      }`,
      penalty: typePenalty,
      severity: typeRate >= 0.6 ? 'high' : typeRate >= 0.4 ? 'medium' : 'low',
    });
  }

  // ========== 5. 连板高度风险 ==========
  // 连板数越高=位置越高，弱转强后越容易是最后一棒
  if (consecutiveBoards >= 4) {
    const penalty = Math.min(12, (consecutiveBoards - 3) * 4);
    baseRisk += penalty;
    riskFactors.push({
      factor: '高位烂板',
      description: `${consecutiveBoards} 连板后才出现烂板，属于高位分歧，可能是诱多陷阱`,
      penalty,
      severity: 'high',
    });
  } else if (consecutiveBoards <= 1) {
    const penalty = 8;
    baseRisk += penalty;
    riskFactors.push({
      factor: '首板烂板',
      description: '首板即烂板，股性尚未被激活，资金认可度低',
      penalty,
      severity: 'medium',
    });
  }

  // ========== 6. 流通市值风险 ==========
  // 过小（<30亿）易被控盘且换手高，过大（>100亿）弹性不足
  if (floatMarketCap < 30) {
    const penalty = Math.min(10, (30 - floatMarketCap) * 0.5);
    baseRisk += penalty;
    riskFactors.push({
      factor: '流通市值偏小',
      description: `流通市值仅 ${floatMarketCap.toFixed(1)} 亿，小盘股波动大，容易被操控`,
      penalty,
      severity: 'medium',
    });
  }

  // ========== 7. 股价风险 ==========
  // 低价股（<5元）筹码杂，高价股（>30元）弹性弱
  if (currentPrice < 5) {
    baseRisk += 4;
    riskFactors.push({
      factor: '低价股',
      description: `股价 ${currentPrice.toFixed(2)} 元偏低，散户参与度高，筹码不稳定`,
      penalty: 4,
      severity: 'low',
    });
  }

  // ========== 8. 封板力度风险（转强日） ==========
  if (sealStrength < threshold.sealStrengthLow) {
    const penalty = Math.min(15, (threshold.sealStrengthLow - sealStrength) * 0.5);
    baseRisk += penalty;
    riskFactors.push({
      factor: '封板力度弱',
      description: `转强日封板力度仅 ${sealStrength} 分，封单薄弱，开板风险大`,
      penalty,
      severity: sealStrength < 35 ? 'high' : 'medium',
    });
  }

  // ========== 9. 尾盘封板风险 ==========
  if (isLateSeal) {
    baseRisk += 8;
    riskFactors.push({
      factor: '尾盘才封板',
      description: '转强日尾盘才封住涨停，非主力主动做多，次日溢价有限甚至低开',
      penalty: 8,
      severity: 'medium',
    });
  }

  // ========== 10. 市场情绪阶段风险 ==========
  // 情绪分 < 50 = 退潮期 / 冰点，失败率最高
  let sentimentStage: keyof typeof WEAK_TO_STRONG_FAILURE_STATS.sentimentRiskMultiplier = 'startup';
  if (sentimentScore < 25) sentimentStage = 'ice_point';
  else if (sentimentScore < 50) sentimentStage = 'ebb';
  else if (sentimentScore < 75) sentimentStage = 'startup';
  else sentimentStage = 'climax';

  const sentimentMult = WEAK_TO_STRONG_FAILURE_STATS.sentimentRiskMultiplier[sentimentStage];

  if (sentimentStage === 'ebb') {
    const penalty = 12;
    riskFactors.push({
      factor: '情绪退潮期',
      description: '当前市场情绪处于退潮期，弱转强失败率是上升期的1.8倍',
      penalty,
      severity: 'high',
    });
    baseRisk += penalty;
  } else if (sentimentStage === 'ice_point') {
    const penalty = 8;
    riskFactors.push({
      factor: '情绪冰点期',
      description: '当前市场情绪处于冰点期，连板高度低，弱转强持续性差',
      penalty,
      severity: 'medium',
    });
    baseRisk += penalty;
  } else if (sentimentStage === 'climax') {
    const penalty = 6;
    riskFactors.push({
      factor: '情绪高潮期',
      description: '当前情绪处于高潮位置，弱转强可能是最后一棒，注意次日分歧',
      penalty,
      severity: 'low',
    });
    baseRisk += penalty;
  }

  // 情绪系数修正（整体放大/缩小风险）
  baseRisk = baseRisk * sentimentMult;

  // ========== 11. 与负样本相似度计算 ==========
  const similarities = WEAK_TO_STRONG_FAILURE_CASES.map((c) => {
    const dist =
      Math.pow((turnoverRate - c.turnoverRate) / 10, 2) +
      Math.pow((volumeRatio - c.volumeRatio) / 1.5, 2) +
      Math.pow((openBoardCount - c.openBoardCount) / 3, 2) +
      Math.pow((floatMarketCap - c.floatMarketCap) / 40, 2) +
      Math.pow((currentPrice - c.currentPrice) / 8, 2) +
      (badBoardType === c.badBoardType ? 0 : 1.5) +
      Math.pow((consecutiveBoards - c.consecutiveBoards) / 2, 2);
    const sim = Math.max(0, 100 - Math.sqrt(dist) * 14);
    return { case: c, similarity: Math.round(sim) };
  });

  similarities.sort((a, b) => b.similarity - a.similarity);
  const topSimilarFailures: WtsFailureRiskResult['topSimilarFailures'] = similarities
    .slice(0, 3)
    .map((s) => ({
      name: s.case.name,
      code: s.case.code,
      similarity: s.similarity,
      failureType: s.case.failureType,
      failureLabel: s.case.failureLabel,
      nextDayChange: s.case.nextDayChange,
    }));

  // 综合风险分 = 基础风险分（70%权重） + 最高负样本相似度（30%权重）
  const topSimilarity = similarities[0]?.similarity ?? 0;
  const avgTop3Similarity =
    similarities.slice(0, 3).reduce((sum, s) => sum + s.similarity, 0) /
    Math.min(3, similarities.length);
  const failureSimilarity = Math.round(baseRisk * 0.6 + avgTop3Similarity * 0.4);

  // 最终风险分
  const riskScore = Math.min(100, Math.round(baseRisk * 0.7 + topSimilarity * 0.3));

  // 扣分数 = 风险分 * 0.35（最多35分）
  const penaltyPoints = Math.min(35, Math.round(riskScore * 0.35));

  // 风险等级
  let riskLevel: WtsRiskLevel = 'low';
  if (riskScore >= 75) riskLevel = 'extreme';
  else if (riskScore >= 55) riskLevel = 'high';
  else if (riskScore >= 35) riskLevel = 'medium';

  // 风险收益比 = 正样本相似度 / (风险分 + 1)，越大越好
  const riskRewardRatio = Math.round((positiveSimilarity / (riskScore / 10 + 1)) * 10) / 10;

  // 预期次日收益率（基于失败案例平均 + 正样本修正）
  const avgFailReturn = WEAK_TO_STRONG_FAILURE_STATS.avgNextDayChange;
  const estimatedNextDayReturn = parseFloat(
    (avgFailReturn * (riskScore / 100) + 6 * (positiveSimilarity / 100) * (1 - riskScore / 100)).toFixed(2)
  );

  // 风险提示语
  let warningText = '';
  if (riskLevel === 'extreme') {
    warningText = '极高风险！该股票与历史失败案例高度相似，转强可能失败，或成功转强后次日收益低甚至跌停，建议回避。';
  } else if (riskLevel === 'high') {
    warningText = '高风险！该股多项特征匹配历史失败案例，转强失败概率较高，即使成功次日溢价也有限，谨慎参与。';
  } else if (riskLevel === 'medium') {
    warningText = '中等风险。存在部分风险因素，需关注封板质量和市场情绪变化，控制仓位。';
  } else {
    warningText = '风险较低。未发现明显风险信号，但仍需注意大盘情绪变化。';
  }

  // ========== 12. 自动学习收集案例匹配（样本数≥3启用） ==========
  const totalCollected = collectedLureCount + collectedPositiveCount + collectedNegativeCount;
  const collectedCasesEnabled = totalCollected >= 3;

  if (collectedCasesEnabled) {
    // 正样本相似度高 → 加分（降低风险）：最高减10分风险
    if (collectedPositiveCount >= 3 && collectedPositiveSimilarity > 0) {
      const bonus = Math.min(10, (collectedPositiveSimilarity / 100) * 10);
      baseRisk = Math.max(0, baseRisk - bonus);
      riskFactors.push({
        factor: '历史案例匹配 · 正样本',
        description: `与已收集正样本相似度 ${collectedPositiveSimilarity.toFixed(0)}%（共 ${collectedPositiveCount} 例），特征匹配成功概率高`,
        penalty: -Math.round(bonus),
        severity: 'low',
      });
    }

    // 负样本相似度高 → 减分（增加风险）：最高加12分风险
    if (collectedNegativeCount >= 3 && collectedNegativeSimilarity > 0) {
      const penalty = Math.min(12, (collectedNegativeSimilarity / 100) * 12);
      baseRisk += penalty;
      riskFactors.push({
        factor: '历史案例匹配 · 负样本',
        description: `与已收集负样本相似度 ${collectedNegativeSimilarity.toFixed(0)}%（共 ${collectedNegativeCount} 例），特征匹配失败概率高`,
        penalty: Math.round(penalty),
        severity: penalty >= 8 ? 'high' : 'medium',
      });
    }

    // 诱多案例相似度高 → 大幅减分（诱多风险）：最高加15分风险
    if (collectedLureCount >= 3 && collectedLureSimilarity > 0) {
      const penalty = Math.min(15, (collectedLureSimilarity / 100) * 15);
      baseRisk += penalty;
      riskFactors.push({
        factor: '历史案例匹配 · 诱多陷阱',
        description: `与已收集诱多案例相似度 ${collectedLureSimilarity.toFixed(0)}%（共 ${collectedLureCount} 例），T-1日烂板特征明显，警惕诱多陷阱`,
        penalty: Math.round(penalty),
        severity: penalty >= 10 ? 'high' : 'medium',
      });
    }
  }

  // 重新计算最终风险分（加入案例匹配后的 baseRisk）
  const finalRiskScore = Math.min(100, Math.round(baseRisk * 0.7 + topSimilarity * 0.3));
  const finalPenaltyPoints = Math.min(35, Math.round(finalRiskScore * 0.35));

  // 重新计算风险等级
  let finalRiskLevel: WtsRiskLevel = 'low';
  if (finalRiskScore >= 75) finalRiskLevel = 'extreme';
  else if (finalRiskScore >= 55) finalRiskLevel = 'high';
  else if (finalRiskScore >= 35) finalRiskLevel = 'medium';

  // 重新计算风险收益比和预期收益
  const finalRiskRewardRatio = Math.round((positiveSimilarity / (finalRiskScore / 10 + 1)) * 10) / 10;
  const finalEstimatedReturn = parseFloat(
    (avgFailReturn * (finalRiskScore / 100) + 6 * (positiveSimilarity / 100) * (1 - finalRiskScore / 100)).toFixed(2)
  );

  // 重新生成风险提示语（基于最终等级）
  let finalWarningText = '';
  if (finalRiskLevel === 'extreme') {
    finalWarningText = '极高风险！该股票与历史失败/诱多案例高度相似，转强可能失败，或成功转强后次日收益低甚至跌停，建议回避。';
  } else if (finalRiskLevel === 'high') {
    finalWarningText = '高风险！该股多项特征匹配历史失败/诱多案例，转强失败概率较高，即使成功次日溢价也有限，谨慎参与。';
  } else if (finalRiskLevel === 'medium') {
    finalWarningText = '中等风险。存在部分风险因素，需关注封板质量和市场情绪变化，控制仓位。';
  } else {
    finalWarningText = '风险较低。未发现明显风险信号，但仍需注意大盘情绪变化。';
  }

  // 按扣分排序风险因素（高到低）
  riskFactors.sort((a, b) => b.penalty - a.penalty);

  return {
    riskLevel: finalRiskLevel,
    riskScore: finalRiskScore,
    penaltyPoints: finalPenaltyPoints,
    riskFactors,
    failureSimilarity,
    positiveSimilarity,
    riskRewardRatio: finalRiskRewardRatio,
    estimatedNextDayReturn: finalEstimatedReturn,
    topSimilarFailures,
    warningText: finalWarningText,
    collectedLureSimilarity,
    collectedPositiveSimilarity,
    collectedNegativeSimilarity,
    collectedLureCount,
    collectedPositiveCount,
    collectedNegativeCount,
    collectedCasesEnabled,
  };
}

/**
 * 将情绪分值映射到情绪阶段（供调用方使用，避免重复计算）
 */
export function mapSentimentScoreToStage(sentimentScore: number): keyof typeof WEAK_TO_STRONG_FAILURE_STATS.sentimentRiskMultiplier {
  if (sentimentScore < 25) return 'ice_point';
  if (sentimentScore < 50) return 'ebb';
  if (sentimentScore < 75) return 'startup';
  return 'climax';
}

/**
 * 风险等级对应的中文标签和颜色（用于UI展示）
 */
export const WTS_RISK_LEVEL_META: Record<
  WtsRiskLevel,
  { label: string; shortLabel: string; color: string; bgColor: string; borderColor: string }
> = {
  low: {
    label: '低风险',
    shortLabel: '低风险',
    color: 'text-[hsl(145_65%_48%)]',
    bgColor: 'bg-[hsl(145_65%_10%)]',
    borderColor: 'border-[hsl(145_65%_28%)]',
  },
  medium: {
    label: '中等风险',
    shortLabel: '中风险',
    color: 'text-[hsl(42_90%_58%)]',
    bgColor: 'bg-[hsl(42_90%_15%)]',
    borderColor: 'border-[hsl(42_70%_35%)]',
  },
  high: {
    label: '高风险',
    shortLabel: '高风险',
    color: 'text-[hsl(30_90%_55%)]',
    bgColor: 'bg-[hsl(30_90%_12%)]',
    borderColor: 'border-[hsl(30_90%_35%)]',
  },
  extreme: {
    label: '极高风险',
    shortLabel: '极高',
    color: 'text-[hsl(0_75%_55%)]',
    bgColor: 'bg-[hsl(0_75%_12%)]',
    borderColor: 'border-[hsl(0_75%_35%)]',
  },
};
