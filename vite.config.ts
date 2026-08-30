import path from 'path'
import { defineConfig } from '@lark-apaas/coding-preset-vite-react'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    proxy: {
      // 东方财富涨停池/炸板池/跌停池（不支持CORS，需代理）
      '/api/eastmoney': {
        target: 'https://push2ex.eastmoney.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/eastmoney/, ''),
      },
      // 东方财富行情列表/板块（不支持CORS，需代理）
      '/api/em': {
        target: 'https://push2.eastmoney.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/em/, ''),
      },
      // 新浪财经大盘K线（不支持CORS，需代理）
      '/api/sina': {
        target: 'https://money.finance.sina.com.cn',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/sina/, ''),
      },
    },
  },
})
