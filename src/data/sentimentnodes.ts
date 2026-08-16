// EXPORTS: ISentimentNode, MOCK_SENTIMENT_NODES
export interface ISentimentNode {
  date: string
  type: 'ice_point' | 'climax'
  title: string
  features: string[]
}

export const MOCK_SENTIMENT_NODES: ISentimentNode[] = [
  {
    date: '2026-08-03',
    type: 'ice_point',
    title: '情绪冰点',
    features: [
      '指数大跌超1.8%',
      '炸板率高达48%',
      '涨停仅52只',
      '昨涨停指数下跌2.3%',
      '连板高度降至3板'
    ]
  },
  {
    date: '2026-06-12',
    type: 'ice_point',
    title: '情绪冰点',
    features: [
      '市场情绪低迷',
      '涨停数不足60只',
      '炸板率42%',
      '跌停数增至35只',
      '连板高度4板'
    ]
  },
  {
    date: '2026-07-15',
    type: 'climax',
    title: '情绪高潮',
    features: [
      '涨停数达186只',
      '连板高度攀升至9板',
      '炸板率仅12%',
      '昨涨停指数大涨3.5%',
      '市场情绪极度亢奋'
    ]
  }
]