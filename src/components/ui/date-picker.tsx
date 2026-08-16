import { useMemo, useState, useRef, useEffect } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { getLatestTradingDay, isTradingDay } from '@/services/quoteApi';

interface DatePickerProps {
  value: string;           // YYYYMMDD
  onChange: (date: string) => void;
  maxDaysBack?: number;    // 最多往前选多少天，默认30
  alignRight?: boolean;
}

function formatCN(dateStr: string): string {
  return `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
}

export default function DatePicker({ value, onChange, maxDaysBack = 30, alignRight = true }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parseInt(value.slice(0, 4), 10));
  const [viewMonth, setViewMonth] = useState(parseInt(value.slice(4, 6), 10) - 1);
  const containerRef = useRef<HTMLDivElement>(null);

  const latestDate = useMemo(() => getLatestTradingDay(0), []);

  // 计算可选的最早日期（maxDaysBack 个交易日前）
  const minDate = useMemo(() => {
    return getLatestTradingDay(maxDaysBack - 1); // offset=maxDaysBack-1 对应往前第 maxDaysBack 个交易日
  }, [maxDaysBack, latestDate]);

  // 生成当月日历网格
  const daysGrid = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const lastDay = new Date(viewYear, viewMonth + 1, 0);
    const startOffset = firstDay.getDay(); // 0=周日
    const totalDays = lastDay.getDate();

    const cells: { day: number; dateStr: string; inMonth: boolean; isTrading: boolean; selectable: boolean; isToday: boolean; isSelected: boolean }[] = [];

    // 上月补齐
    const prevMonthLast = new Date(viewYear, viewMonth, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthLast - i;
      const dt = new Date(viewYear, viewMonth - 1, d);
      const ds = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
      cells.push({ day: d, dateStr: ds, inMonth: false, isTrading: false, selectable: false, isToday: false, isSelected: false });
    }

    // 当月
    for (let d = 1; d <= totalDays; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      const ds = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
      const trading = isTradingDay(ds);
      const tooEarly = ds < minDate;
      const tooLate = ds > latestDate;
      cells.push({
        day: d,
        dateStr: ds,
        inMonth: true,
        isTrading: trading,
        selectable: trading && !tooEarly && !tooLate,
        isToday: ds === latestDate,
        isSelected: ds === value,
      });
    }

    // 下月补齐到 42 格（6 行）
    while (cells.length < 42) {
      const idx = cells.length - (startOffset + totalDays) + 1;
      const dt = new Date(viewYear, viewMonth + 1, idx);
      const ds = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
      cells.push({ day: idx, dateStr: ds, inMonth: false, isTrading: false, selectable: false, isToday: false, isSelected: false });
    }

    return cells;
  }, [viewYear, viewMonth, value, minDate, latestDate]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const prevMonth = () => {
    const m = viewMonth - 1;
    if (m < 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(m);
    }
  };

  const nextMonth = () => {
    const m = viewMonth + 1;
    if (m > 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(m);
    }
  };

  const weekLabels = ['日', '一', '二', '三', '四', '五', '六'];

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          if (!open) {
            setViewYear(parseInt(value.slice(0, 4), 10));
            setViewMonth(parseInt(value.slice(4, 6), 10) - 1);
          }
        }}
        className="flex items-center gap-1.5 rounded-md border border-border/40 bg-card/40 px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Calendar className="size-3.5 text-[hsl(42_90%_58%)]" />
        <span>{formatCN(value)}</span>
        <ChevronRight className={`size-3 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>

      {open && (
        <div className={`absolute z-50 mt-1.5 w-64 rounded-lg border border-border/50 bg-card shadow-lg ${alignRight ? 'right-0' : 'left-0'}`}>
          {/* 年月切换 */}
          <div className="flex items-center justify-between border-b border-border/40 px-2 py-2">
            <button onClick={prevMonth} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-sm font-semibold text-foreground">{viewYear}年 {viewMonth + 1}月</span>
            <button onClick={nextMonth} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
              <ChevronRight className="size-4" />
            </button>
          </div>

          {/* 星期头 */}
          <div className="grid grid-cols-7 gap-0.5 px-1.5 py-1.5 text-[10px] text-muted-foreground">
            {weekLabels.map((w) => (
              <div key={w} className="text-center">{w}</div>
            ))}
          </div>

          {/* 日期网格 */}
          <div className="grid grid-cols-7 gap-0.5 px-1.5 pb-2">
            {daysGrid.map((cell, i) => {
              if (!cell.inMonth) {
                return <div key={i} className="h-7" />;
              }
              return (
                <button
                  key={i}
                  disabled={!cell.selectable}
                  onClick={() => {
                    onChange(cell.dateStr);
                    setOpen(false);
                  }}
                  className={`h-7 rounded text-[11px] transition-colors ${
                    cell.isSelected
                      ? 'bg-[hsl(42_90%_58%)] font-bold text-[hsl(222_47%_8%)]'
                      : cell.isToday
                        ? 'border border-[hsl(42_90%_58%)]/60 text-[hsl(42_90%_58%)] hover:bg-[hsl(42_90%_58%)]/10'
                        : cell.selectable
                          ? 'text-foreground hover:bg-accent'
                          : 'text-muted-foreground/40 cursor-not-allowed line-through'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* 底部说明 */}
          <div className="border-t border-border/40 px-2.5 py-1.5 text-[10px] text-muted-foreground">
            仅显示最近 {maxDaysBack} 个交易日，非交易日置灰
          </div>
        </div>
      )}
    </div>
  );
}
