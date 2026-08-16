import { FANBAO_FAILURE_CASES, FANBAO_FAILURE_STATS, type IFanbaoFailureCase } from '@/data/fanbaofailurecases';

/**
 * 风险等级
 */
export type RiskLevel = 'low' | 'medium' | 'high' | 'extreme';

/**
 * 风险评估结果
 */
export interface FailureRiskResult {
  riskLevel: RiskLevel;
  riskScore: number;           // 风险分值 0-100（越高越危险）
  penaltyPoints: number;       // 总扣分数（从基础分中扣除）
  riskFactors: Array<{
    factor: string;
    description: string;
    penalty: number;
    severity: 'low' | 'medium' | 'high';
  }>;
  failureSimilarity: number;   // 与负样本的相似度 0-100
  positiveSimilarity: number;  // 与正样本的相似度 0-100（从外部传入）
  collectedPositiveSimilarity?: number; // 自动学习收集的正样本相似度 0-100
  collectedNegativeSimilarity?: number; // 自动学习收集的负样本相似度 0-100
  collectedPositiveCount?: number;      // 已收集正样本数量
  collectedNegativeCount?: number;      // 已收集负样本数量
  riskRewardRatio: number;     // 风险收益比（越高越值得参与）
  estimatedNextDayReturn: number; // 预期次日收益率 %
  topSimilarFailures: Array<{
    name: string;
    code: string;
    similarity: number;
    failureType: IFanbaoFailureCase['failureType'];
    failureLabel: string;
    nextDayChange: number;
  }>;
  warningText: string;         // 风险提示语
}

/**
 * 计算反包失败风险评分
 * 输入：股票的炸板日特征 + T日分时/封板特征 + 市场情绪
 * 输出：风险等级 + 扣分 + 风险因素列表
 *
 * 设计原则：
 *   - 风险分越高 = 失败概率越大，应该从预测评分中扣除
 *   - 风险等级：low（<25分）、medium（25-50）、high（50-75）、extreme（>75）
 *   - 扣分数 = riskScore * 0.3（最多扣30分，保留基础分底线）
 */
export function calcFanbaoFailureRisk(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  friedBoardType: 'repeated_open' | 'late_close' | 'failed_close';
  closeOnFried?: number;
  sentimentType?: 'ice_point' | 'divide' | 'index_drop' | 'sector_divide';
  sentimentStage?: 'ice_point' | 'startup' | 'climax' | 'ebb';
  highLimitTime?: string;       // T日封板时间（成功列表），候选列表传'—'
  sealStrength?: number;        // T日封板力度 0-100（成功列表有值，候选估算）
  isCandidate?: boolean;        // 是否为候选（预测）模式
  collectedPositiveSimilarity?: number; // 自动学习收集的正样本相似度
  collectedNegativeSimilarity?: number; // 自动学习收集的负样本相似度
  collectedPositiveCount?: number;      // 已收集正样本数
  collectedNegativeCount?: number;      // 已收集负样本数
}): FailureRiskResult {
  const {
    turnoverRate,
    volumeRatio,
    openBoardCount,
    floatMarketCap,
    currentPrice,
    industry,
    friedBoardType,
    closeOnFried = 6.5,
    sentimentType = 'divide',
    sentimentStage = 'startup',
    highLimitTime = '—',
    sealStrength,
    isCandidate = true,
  } = params;

  const thresholds = FANBAO_FAILURE_STATS.highRiskThresholds;
  const penaltyMap = FANBAO_FAILURE_STATS.riskFactorPenalty;
  const riskFactors: FailureRiskResult['riskFactors'] = [];
  let totalRiskScore = 0;
  let totalPenalty = 0;

  // —— 1. 换手率风险 ——
  if (turnoverRate > thresholds.turnoverRateVeryHigh) {
    const penalty = penaltyMap.veryHighTurnover;
    totalRiskScore += 22;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '换手率过高',
      description: `换手率 ${turnoverRate.toFixed(1)}% 超过30%，筹码松动严重，反包后抛压巨大`,
      penalty,
      severity: 'high',
    });
  } else if (turnoverRate > thresholds.turnoverRateHigh) {
    const penalty = penaltyMap.highTurnover;
    totalRiskScore += 12;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '换手率偏高',
      description: `换手率 ${turnoverRate.toFixed(1)}% 超过25%，属于高换手区间，反包持续性存疑`,
      penalty,
      severity: 'medium',
    });
  }

  // —— 2. 量比风险 ——
  if (volumeRatio > thresholds.volumeRatioHigh) {
    const penalty = penaltyMap.highVolumeRatio;
    totalRiskScore += 10;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '量比过高',
      description: `量比 ${volumeRatio.toFixed(2)} 超过4倍，爆量可能透支后续动能`,
      penalty,
      severity: 'medium',
    });
  }

  // —— 3. 开板次数风险 ——
  if (openBoardCount > thresholds.openBoardCountHigh) {
    const penalty = penaltyMap.manyOpenBoards;
    totalRiskScore += 12;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '开板次数过多',
      description: `炸板日开板 ${openBoardCount} 次，多空分歧剧烈，空头力量强`,
      penalty,
      severity: 'high',
    });
  }

  // —— 4. 炸板日收盘涨幅（多头强度）——
  if (closeOnFried < thresholds.closeOnFriedLow) {
    const penalty = penaltyMap.weakCloseOnFried;
    totalRiskScore += 10;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '收盘涨幅过低',
      description: `炸板日收盘涨幅仅 ${closeOnFried.toFixed(1)}%，多头溃败，次日反包动力弱`,
      penalty,
      severity: 'high',
    });
  }

  // —— 5. 流通市值风险 ——
  if (floatMarketCap < thresholds.floatCapLow) {
    const penalty = penaltyMap.smallCap;
    totalRiskScore += 7;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '流通市值偏小',
      description: `流通市值 ${floatMarketCap.toFixed(1)}亿 < 60亿，小盘股容易被操控且流动性差`,
      penalty,
      severity: 'medium',
    });
  }

  // —— 6. 股价风险（高股价诱多陷阱概率高）——
  if (currentPrice > thresholds.highPrice) {
    const penalty = penaltyMap.highPrice;
    totalRiskScore += 5;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '股价偏高',
      description: `股价 ${currentPrice.toFixed(2)}元 > 40元，散户追涨意愿低，反包后接盘资金不足`,
      penalty,
      severity: 'low',
    });
  }

  // —— 7. 炸板类型风险 ——
  const typeFailRate = FANBAO_FAILURE_STATS.typeFailureRate[friedBoardType] ?? 0.5;
  if (typeFailRate > 0.55) {
    const penalty = Math.round((typeFailRate - 0.5) * 15);
    totalRiskScore += (typeFailRate - 0.5) * 18;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '炸板类型偏弱',
      description: `炸板类型为"${friedBoardTypeLabel(friedBoardType)}"，历史失败率 ${(typeFailRate * 100).toFixed(0)}%`,
      penalty,
      severity: 'medium',
    });
  }

  // —— 8. 行业风险 ——
  const industryFailRate = FANBAO_FAILURE_STATS.industryFailureRate[industry] ?? 0.5;
  if (industryFailRate > 0.52) {
    const penalty = Math.round((industryFailRate - 0.5) * 20);
    totalRiskScore += (industryFailRate - 0.5) * 20;
    totalPenalty += penalty;
    riskFactors.push({
      factor: '行业反包成功率低',
      description: `${industry} 板块反包历史失败率约 ${(industryFailRate * 100).toFixed(0)}%`,
      penalty,
      severity: 'medium',
    });
  }

  // —— 9. 市场情绪阶段风险 ——
  const stageFailRate = FANBAO_FAILURE_STATS.sentimentStageFailure[sentimentStage] ?? 0.4;
  if (sentimentStage === 'ebb') {
    totalRiskScore += 15;
    totalPenalty += penaltyMap.ebbSentiment;
    riskFactors.push({
      factor: '市场情绪退潮期',
      description: '当前处于情绪退潮期，反包绝大多数是诱多陷阱，失败率超过70%',
      penalty: penaltyMap.ebbSentiment,
      severity: 'high',
    });
  } else if (sentimentStage === 'climax') {
    totalRiskScore += 6;
    totalPenalty += penaltyMap.climaxSentiment;
    riskFactors.push({
      factor: '情绪高潮末期',
      description: '情绪处于高位，反包票容易成为资金兑现的出口',
      penalty: penaltyMap.climaxSentiment,
      severity: 'low',
    });
  }

  // —— 10. T日封板特征风险（仅成功列表/有封板时间时）——
  if (!isCandidate && highLimitTime && highLimitTime !== '—') {
    const sealHour = parseInt(highLimitTime.split(':')[0], 10);
    const sealMin = parseInt(highLimitTime.split(':')[1], 10);
    const sealTimeMin = sealHour * 60 + sealMin;
    // 尾盘封板（14:30以后）
    if (sealTimeMin >= 14 * 60 + 30) {
      totalRiskScore += 12;
      totalPenalty += penaltyMap.lateSeal;
      riskFactors.push({
        factor: '尾盘封板',
        description: `封板时间 ${highLimitTime} 属尾盘偷袭式拉板，封板不坚决，次日低开概率大`,
        penalty: penaltyMap.lateSeal,
        severity: 'high',
      });
    }
    // 封板力度弱
    if (sealStrength !== undefined && sealStrength < thresholds.sealStrengthLow) {
      totalRiskScore += 10;
      totalPenalty += penaltyMap.weakSealStrength;
      riskFactors.push({
        factor: '封板力度弱',
        description: `封板力度评分 ${sealStrength}，封单小且盘中有开板，反包质量不高`,
        penalty: penaltyMap.weakSealStrength,
        severity: 'medium',
      });
    }
  }

  // 候选模式：估算封板风险（基于炸板质量预测次日封板概率）
  if (isCandidate) {
    const estSealStrength = estimateSealStrength({ turnoverRate, volumeRatio, openBoardCount, closeOnFried, friedBoardType });
    if (estSealStrength < 40) {
      totalRiskScore += 6;
      totalPenalty += 3;
      riskFactors.push({
        factor: '预计封板难度大',
        description: `基于炸板质量估算次日封板力度仅 ${estSealStrength} 分，反包成功率偏低`,
        penalty: 3,
        severity: 'medium',
      });
    }
  }

  // 归一化风险分 0-100
  let riskScore = Math.min(100, Math.max(0, Math.round(totalRiskScore)));

  // 风险等级
  let riskLevel: RiskLevel;
  if (riskScore >= 75) riskLevel = 'extreme';
  else if (riskScore >= 50) riskLevel = 'high';
  else if (riskScore >= 25) riskLevel = 'medium';
  else riskLevel = 'low';

  // 扣分数 = riskScore × 0.35（风险越高扣分越多，但最多不超过35分）
  let penaltyPoints = Math.min(35, Math.round(totalPenalty));

  // 与负样本相似度（基于特征距离）
  const failureSimilarity = calcFailureSimilarity({
    turnoverRate,
    volumeRatio,
    openBoardCount,
    floatMarketCap,
    currentPrice,
    industry,
    friedBoardType,
    closeOnFried,
    sentimentStage,
  });

  // ========== 自动学习案例修正 ==========
  // 收集到足够案例后，根据相似度调整风险分：负样本相似度高 → 增加风险；正样本相似度高 → 降低风险
  let collectedPositiveSim = params.collectedPositiveSimilarity ?? 0;
  let collectedNegativeSim = params.collectedNegativeSimilarity ?? 0;
  const collectedPosCount = params.collectedPositiveCount ?? 0;
  const collectedNegCount = params.collectedNegativeCount ?? 0;
  // 只有当收集到至少 3 个样本时，才应用修正（避免样本过少产生干扰）
  const minSamples = 3;
  if (collectedPosCount + collectedNegCount >= minSamples) {
    const posWeight = Math.min(1, collectedPosCount / 10);
    const negWeight = Math.min(1, collectedNegCount / 10);
    // 正样本相似度高 → 降低风险（最多减 10 分）
    const posAdjustment = -(collectedPositiveSim / 100) * 10 * posWeight;
    // 负样本相似度高 → 增加风险（最多加 12 分）
    const negAdjustment = (collectedNegativeSim / 100) * 12 * negWeight;
    const totalAdjustment = posAdjustment + negAdjustment;
    
    riskScore = Math.max(0, Math.min(100, riskScore + totalAdjustment));
    penaltyPoints = Math.max(0, Math.round(penaltyPoints + totalAdjustment * 0.3));
    
    // 更新风险等级
    if (riskScore < 25) riskLevel = 'low';
    else if (riskScore < 50) riskLevel = 'medium';
    else if (riskScore < 75) riskLevel = 'high';
    else riskLevel = 'extreme';

    if (Math.abs(totalAdjustment) > 0.5) {
      riskFactors.push({
        factor: '自动学习修正',
        description: `基于 ${collectedPosCount} 个正样本、${collectedNegCount} 个负样本的特征相似度对比，风险分${totalAdjustment > 0 ? '增加' : '降低'} ${Math.abs(totalAdjustment).toFixed(1)} 分`,
        penalty: Math.round(totalAdjustment * 0.3 * 10) / 10,
        severity: totalAdjustment > 5 ? 'medium' : 'low',
      });
    }
  }

  // 风险收益比（简单估算：得分/风险）
  const riskRewardRatio = Math.round(((100 - riskScore) / Math.max(1, riskScore)) * 10) / 10;

  // 预期次日收益率（基于风险等级的粗略估算）
  const estimatedNextDayReturn = calcEstimatedReturn(riskLevel, isCandidate);

  // 找最相似的失败案例
  const topSimilarFailures = findTopSimilarFailures({
    turnoverRate,
    volumeRatio,
    openBoardCount,
    floatMarketCap,
    currentPrice,
    industry,
    friedBoardType,
  });

  // 风险提示语
  const warningText = generateWarningText(riskLevel, riskFactors.slice(0, 3), isCandidate);

  return {
    riskLevel,
    riskScore,
    penaltyPoints,
    riskFactors: riskFactors.sort((a, b) => b.penalty - a.penalty),
    failureSimilarity,
    positiveSimilarity: 0, // 由外部调用方传入
    collectedPositiveSimilarity: collectedPositiveSim,
    collectedNegativeSimilarity: collectedNegativeSim,
    collectedPositiveCount: collectedPosCount,
    collectedNegativeCount: collectedNegCount,
    riskRewardRatio,
    estimatedNextDayReturn,
    topSimilarFailures,
    warningText,
  };
}

/**
 * 估算次日封板力度（候选模式用）
 */
function estimateSealStrength(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  closeOnFried: number;
  friedBoardType: string;
}): number {
  let score = 60;
  // 换手率太高 → 封不住
  if (params.turnoverRate > 30) score -= 20;
  else if (params.turnoverRate > 25) score -= 10;
  else if (params.turnoverRate < 12) score -= 5;

  // 量比太高 → 爆量难封
  if (params.volumeRatio > 4) score -= 12;
  else if (params.volumeRatio > 3.5) score -= 6;

  // 开板次数多 → 分歧大
  if (params.openBoardCount > 5) score -= 15;
  else if (params.openBoardCount > 3) score -= 8;

  // 收盘弱 → 多头弱
  if (params.closeOnFried < 5) score -= 10;
  else if (params.closeOnFried < 7) score -= 4;

  // 炸板类型
  if (params.friedBoardType === 'failed_close') score -= 5;
  if (params.friedBoardType === 'repeated_open') score += 2;

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * 计算与负样本的相似度
 */
function calcFailureSimilarity(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  friedBoardType: string;
  closeOnFried: number;
  sentimentStage: string;
}): number {
  const sims = FANBAO_FAILURE_CASES.map((c) => {
    const dist = Math.sqrt(
      Math.pow((params.turnoverRate - c.turnoverRate) / 10, 2) +
      Math.pow((params.volumeRatio - c.volumeRatio) / 1.5, 2) +
      Math.pow((params.openBoardCount - c.openBoardCount) / 3, 2) +
      Math.pow((params.closeOnFried - c.closeOnFried) / 5, 2) +
      Math.pow((params.floatMarketCap - c.floatMarketCap) / 60, 2) +
      Math.pow((params.currentPrice - c.currentPrice) / 15, 2) +
      (c.industry === params.industry ? 0 : 1.2) +
      (c.friedBoardType === params.friedBoardType ? 0 : 0.8)
    );
    return { similarity: Math.max(0, Math.round(100 - dist * 10)) };
  });
  sims.sort((a, b) => b.similarity - a.similarity);
  // 取Top3平均
  const top3 = sims.slice(0, 3);
  return Math.round(top3.reduce((s, x) => s + x.similarity, 0) / top3.length);
}

/**
 * 找最相似的失败案例Top3
 */
function findTopSimilarFailures(params: {
  turnoverRate: number;
  volumeRatio: number;
  openBoardCount: number;
  floatMarketCap: number;
  currentPrice: number;
  industry: string;
  friedBoardType: string;
}): FailureRiskResult['topSimilarFailures'] {
  const sims = FANBAO_FAILURE_CASES.map((c) => {
    const dist = Math.sqrt(
      Math.pow((params.turnoverRate - c.turnoverRate) / 10, 2) +
      Math.pow((params.volumeRatio - c.volumeRatio) / 1.5, 2) +
      Math.pow((params.openBoardCount - c.openBoardCount) / 3, 2) +
      Math.pow((params.floatMarketCap - c.floatMarketCap) / 60, 2) +
      Math.pow((params.currentPrice - c.currentPrice) / 15, 2) +
      (c.industry === params.industry ? 0 : 1.5)
    );
    const similarity = Math.max(0, Math.round(100 - dist * 10));
    return {
      name: c.name,
      code: c.code,
      similarity,
      failureType: c.failureType,
      failureLabel: c.failureLabel,
      nextDayChange: c.nextDayChange,
    };
  });
  sims.sort((a, b) => b.similarity - a.similarity);
  return sims.slice(0, 3);
}

/**
 * 估算预期次日收益率
 */
function calcEstimatedReturn(riskLevel: RiskLevel, isCandidate: boolean): number {
  // 候选模式（预测次日反包后收益）
  const base = isCandidate ? 3.5 : 2.0;
  const factor = {
    low: 1.5,
    medium: 1.0,
    high: 0.3,
    extreme: -1.5,
  }[riskLevel];
  return Math.round(base * factor * 100) / 100;
}

/**
 * 生成风险提示语
 */
function generateWarningText(
  riskLevel: RiskLevel,
  topFactors: FailureRiskResult['riskFactors'],
  isCandidate: boolean
): string {
  const mainReasons = topFactors.map((f) => f.factor).join('、');
  if (riskLevel === 'extreme') {
    return isCandidate
      ? `该股票反包失败风险极高（${mainReasons}），预测次日反包成功率极低，建议放弃参与。`
      : `该股票虽已反包成功，但风险极高（${mainReasons}），次日大跌甚至跌停概率大，切勿追高。`;
  }
  if (riskLevel === 'high') {
    return isCandidate
      ? `该股票反包失败风险较高（${mainReasons}），即使反包成功次日收益也可能有限，谨慎参与。`
      : `该股票反包质量一般（${mainReasons}），次日反包可能失败，或成功后次日收益低甚至大跌。`;
  }
  if (riskLevel === 'medium') {
    return isCandidate
      ? `该股票存在一定反包失败风险（${mainReasons}），建议控制仓位，设置止损。`
      : `该股票反包后存在一定回调风险（${mainReasons}），不宜追高，可等分歧低吸。`;
  }
  return '该股票反包风险较低，形态较健康，可考虑参与。';
}

/**
 * 炸板类型中文标签
 */
function friedBoardTypeLabel(type: string): string {
  const map: Record<string, string> = {
    repeated_open: '反复开板',
    late_close: '尾盘回封',
    failed_close: '未能回封',
  };
  return map[type] || type;
}

/**
 * 将情绪类型/分值映射为情绪阶段
 * 用于在没有 sentimentStage 的时候，从已有的 sentimentScore 推导
 */
export function scoreToSentimentStage(score: number): 'ice_point' | 'startup' | 'climax' | 'ebb' {
  if (score < 25) return 'ice_point';
  if (score < 45) return 'startup';
  if (score < 75) return 'climax';
  return 'ebb';
}
