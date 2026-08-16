import { Routes, Route } from "react-router-dom";
import { Layout } from "@/components/Layout";
import OverviewPage from "@/pages/OverviewPage/OverviewPage";
import WeakToStrongPage from "@/pages/WeakToStrongPage/WeakToStrongPage";
import FanbaoPage from "@/pages/FanbaoPage/FanbaoPage";
import SentimentPage from "@/pages/SentimentPage/SentimentPage";
import StockDetailPage from "@/pages/StockDetailPage/StockDetailPage";
import WeakToStrongCasePage from "@/pages/WeakToStrongCasePage/WeakToStrongCasePage";
import FanbaoCasePage from "@/pages/FanbaoCasePage/FanbaoCasePage";
import TestPage from "@/pages/TestPage/TestPage";
import TestEchartsPage from "@/pages/TestPage/TestEchartsPage";
import NotFoundPage from "@/pages/NotFoundPage/NotFoundPage";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<OverviewPage />} />
        <Route path="weak-to-strong" element={<WeakToStrongPage />} />
        <Route path="fanbao" element={<FanbaoPage />} />
        <Route path="sentiment" element={<SentimentPage />} />
        <Route path="stock/:code" element={<StockDetailPage />} />
        <Route path="weak-learn-case/:id" element={<WeakToStrongCasePage />} />
        <Route path="fanbao-case/:id" element={<FanbaoCasePage />} />
        <Route path="test" element={<TestPage />} />
        <Route path="test-echarts" element={<TestEchartsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
