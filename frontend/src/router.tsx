import { lazy, Suspense } from "react";
import { createBrowserRouter } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { Skeleton } from "./components/ui/Skeleton";

const Landing = lazy(() => import("./pages/LandingPage"));
const Markets = lazy(() => import("./pages/MarketsPage"));
const Stock = lazy(() => import("./pages/StockPage"));
const Prediction = lazy(() => import("./pages/PredictionPage"));
const Screener = lazy(() => import("./pages/ScreenerPage"));
const Workspace = lazy(() => import("./pages/WorkspacePage"));
const Journal = lazy(() => import("./pages/JournalPage"));
const Daily = lazy(() => import("./pages/DailyPage"));
const Learn = lazy(() => import("./pages/LearnPage"));
const News = lazy(() => import("./pages/NewsPage"));
const Auth = lazy(() => import("./pages/AuthPage"));
const Info = lazy(() => import("./pages/InformationPage"));
const Notifications = lazy(() => import("./pages/NotificationsPage"));
const Compare = lazy(() => import("./pages/ResearchToolsPage").then((m) => ({ default: m.ComparePage })));
const Options = lazy(() => import("./pages/ResearchToolsPage").then((m) => ({ default: m.OptionsPage })));
const Tools = lazy(() => import("./pages/ResearchToolsPage").then((m) => ({ default: m.ToolsPage })));
const NotFound = lazy(() => import("./pages/NotFoundPage"));
const loading = <div className="page-loading" role="status"><Skeleton /></div>;
const wrap = (element: React.ReactNode) => <Suspense fallback={loading}>{element}</Suspense>;
export const router = createBrowserRouter([{
  path: "/", element: <AppLayout />, children: [
    { index: true, element: wrap(<Landing />) },
    { path: "markets", element: wrap(<Markets />) }, { path: "stock/:symbol", element: wrap(<Stock />) },
    { path: "predict", element: wrap(<Prediction />) }, { path: "screener", element: wrap(<Screener />) },
    { path: "workspace", element: wrap(<Workspace />) }, { path: "journal", element: wrap(<Journal />) },
    { path: "daily", element: wrap(<Daily />) },
    { path: "learn", element: wrap(<Learn />) }, { path: "news", element: wrap(<News />) },
    { path: "compare", element: wrap(<Compare />) }, { path: "options", element: wrap(<Options />) },
    { path: "tools", element: wrap(<Tools />) }, { path: "notifications", element: wrap(<Notifications />) },
    ...(["login", "signup", "forgot", "reset"] as const).map((mode) => ({ path: mode, element: wrap(<Auth key={mode} mode={mode} />) })),
    ...(["about", "pricing", "privacy", "terms", "disclaimer", "contact"] as const).map((page) => ({ path: page, element: wrap(<Info key={page} page={page} />) })),
    { path: "*", element: wrap(<NotFound />) },
  ],
}]);

