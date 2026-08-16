// EXPORTS: IKlineItem, MOCK_KLINE_DATA
export interface IKlineItem {
  date: string
  open: number
  close: number
  high: number
  low: number
  volume: number
  isBadBoard?: boolean
  isTurnStrong?: boolean
}

const generateKline = (basePrice: number, days: number, badBoardIdx: number, strongIdx: number): IKlineItem[] => {
  const data: IKlineItem[] = []
  let price = basePrice
  const startDate = new Date('2026-03-01')
  for (let i = 0; i < days; i++) {
    const date = new Date(startDate)
    date.setDate(date.getDate() + i)
    const dateStr = date.toISOString().slice(0, 10)
    const change = (Math.random() - 0.48) * 0.06
    const open = +price.toFixed(2)
    const close = +(price * (1 + change)).toFixed(2)
    const high = +(Math.max(open, close) * (1 + Math.random() * 0.02)).toFixed(2)
    const low = +(Math.min(open, close) * (1 - Math.random() * 0.02)).toFixed(2)
    const volume = Math.floor(50000000 + Math.random() * 150000000)
    const isBadBoard = i === badBoardIdx
    const isTurnStrong = i === strongIdx
    data.push({ date: dateStr, open, close, high, low, volume, isBadBoard, isTurnStrong })
    price = close
  }
  return data
}

export const MOCK_KLINE_DATA: Record<string, IKlineItem[]> = {
  '002580': generateKline(8.5, 40, 28, 30),
  '600396': generateKline(6.2, 40, 20, 22),
  '000001': generateKline(12.0, 40, 35, 37),
}