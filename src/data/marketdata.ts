// EXPORTS: IMarketOverview, MOCK_MARKET_OVERVIEW
export interface IMarketIndex {
  name: string
  value: number
  change: number
  changePercent: number
}

export interface IMarketOverview {
  date: string
  indices: IMarketIndex[]
  upCount: number
  downCount: number
  limitUpCount: number
  limitDownCount: number
  friedBoardRate: number
}

export const MOCK_MARKET_OVERVIEW: IMarketOverview[] = [
  {
    date: '2026-08-15',
    indices: [
      { name: '上证指数', value: 3258.47, change: 23.56, changePercent: 0.73 },
      { name: '深证成指', value: 10876.32, change: 89.24, changePercent: 0.83 },
      { name: '创业板指', value: 2156.78, change: -12.34, changePercent: -0.57 },
    ],
    upCount: 2856,
    downCount: 2134,
    limitUpCount: 86,
    limitDownCount: 12,
    friedBoardRate: 28.5,
  },
  {
    date: '2026-08-14',
    indices: [
      { name: '上证指数', value: 3234.91, change: -45.23, changePercent: -1.38 },
      { name: '深证成指', value: 10787.08, change: -156.72, changePercent: -1.43 },
      { name: '创业板指', value: 2169.12, change: -38.45, changePercent: -1.74 },
    ],
    upCount: 1245,
    downCount: 3789,
    limitUpCount: 42,
    limitDownCount: 38,
    friedBoardRate: 45.2,
  },
  {
    date: '2026-08-13',
    indices: [
      { name: '上证指数', value: 3280.14, change: 56.78, changePercent: 1.76 },
      { name: '深证成指', value: 10943.80, change: 198.56, changePercent: 1.85 },
      { name: '创业板指', value: 2207.57, change: 42.31, changePercent: 1.95 },
    ],
    upCount: 4123,
    downCount: 876,
    limitUpCount: 168,
    limitDownCount: 5,
    friedBoardRate: 12.8,
  },
]