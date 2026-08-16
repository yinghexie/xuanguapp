import { NavLink } from 'react-router-dom';
import { LayoutDashboard, TrendingUp, Activity, Zap, RefreshCcw } from 'lucide-react';
import { isTradingHours } from '@/services/quoteApi';

const NAV_ITEMS = [
  { path: '/', label: '首页概览', icon: LayoutDashboard },
  { path: '/weak-to-strong', label: '弱转强选股', icon: TrendingUp },
  { path: '/fanbao', label: '反包选股', icon: RefreshCcw },
  { path: '/sentiment', label: '情绪分析', icon: Activity },
];

export default function Header() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-[hsl(222_47%_6%)]/85 backdrop-blur-lg">
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between px-4 md:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-md bg-[hsl(42_90%_58%)] text-[hsl(222_47%_8%)]">
            <Zap className="size-4" />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold text-[hsl(42_90%_58%)]">智选股</span>
            <span className="text-[10px] text-muted-foreground">WeakToStrong · 弱转强猎手</span>
          </div>
        </div>

        <nav className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-[hsl(42_90%_58%)]/10 text-[hsl(42_90%_58%)]'
                      : 'text-muted-foreground hover:bg-[hsl(222_35%_14%)] hover:text-foreground'
                  }`
                }
              >
                <Icon className="size-3.5" />
                <span className="hidden md:inline">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 text-[10px] text-muted-foreground sm:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${isTradingHours() ? 'animate-pulse bg-[#22c55e]' : 'bg-[#64748b]'}`}
          ></span>
          <span>{isTradingHours() ? '交易中 · 实时行情' : '已收盘'}</span>
        </div>
      </div>
    </header>
  );
}
