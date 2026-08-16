import { useState, useEffect } from 'react';
import ReactECharts from 'echarts-for-react';

export default function TestEchartsPage() {
  const [ready, setReady] = useState(false);
  
  useEffect(() => {
    setReady(true);
  }, []);

  if (!ready) return <div className="p-8 text-foreground">loading...</div>;

  const option = {
    title: { text: '测试图表' },
    xAxis: { type: 'category', data: ['A', 'B', 'C'] },
    yAxis: { type: 'value' },
    series: [{ type: 'bar', data: [1, 2, 3] }],
  };

  return (
    <div className="p-8 text-foreground">
      <h1 className="text-xl mb-4">ECharts 测试</h1>
      <div style={{ width: '600px', height: '300px' }}>
        <ReactECharts option={option} />
      </div>
    </div>
  );
}
