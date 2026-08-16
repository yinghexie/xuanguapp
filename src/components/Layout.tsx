import { Outlet } from 'react-router-dom';
import Header from '@/components/Header';

export const Layout = () => {
  return (
    <div className="flex min-h-screen flex-col bg-[hsl(222_47%_6%)] text-foreground">
      <Header />
      <main className="flex-1 w-full">
        <Outlet />
      </main>
      <footer className="border-t border-border/40 py-3 text-center text-[10px] text-muted-foreground/80">
        数据来源：腾讯财经、东方财富公开行情接口 · 仅供参考，不构成任何投资建议
      </footer>
    </div>
  );
};
