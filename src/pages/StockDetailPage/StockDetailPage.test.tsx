import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import {
  useFetchData,
  fetchKline,
  fetchTencentRealtime,
  fetchIntraday,
  calcHistoricalSimilarity,
  calcFanbaoHistoricalSimilarity,
} from '@/services/quoteApi';
import { CHART_COLORS } from '@/lib/chart-colors';
import ReactECharts from 'echarts-for-react';

// 最小化 StockDetail 测试
export default function StockDetailPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();

  const { data: klineData, loading: klineLoading } = useFetchData(
    () => fetchKline(code),
    [code],
    true
  );

  const option = useMemo(() => {
    if (!klineData?.length) return {};
    return {
      title: { text: `${code} K线测试`, left: 'center' },
      xAxis: { type: 'category', data: klineData.slice(-30).map((k: any) => k.date) },
      yAxis: { type: 'value' },
      series: [{
        type: 'candlestick',
        data: klineData.slice(-30).map((k: any) => [k.open, k.close, k.low, k.high]),
      }],
    };
  }, [klineData, code]);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <button
        onClick={() => navigate(-1)}
        className="mb-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        返回
      </button>
      <h1 className="text-xl font-bold mb-4">股票详情测试: {code}</h1>
      {klineLoading && <p>加载中...</p>}
      {klineData && klineData.length > 0 && (
        <div style={{ width: '100%', height: '400px' }}>
          <ReactECharts option={option} />
        </div>
      )}
    </div>
  );
}
