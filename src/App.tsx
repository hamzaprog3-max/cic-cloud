import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { I18nProvider } from "@/lib/i18n";
import { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Navbar from "./components/Navbar";
import NotificationPrompt from "./components/NotificationPrompt";
import InstallPrompt from "./components/InstallPrompt";
import AnnouncementBanner from "./components/AnnouncementBanner";
import DhikrBanner from "./components/DhikrBanner";
import YearPickerModal from "./components/YearPickerModal";
import OfflineBanner from "./components/OfflineBanner";
import OfflineIntroPrompt from "./components/OfflineIntroPrompt";
import { DesignProvider } from "./hooks/use-design";
import { DesignMagicOverlay } from "./components/DesignMagicOverlay";

import Index from "./pages/Index";
import YearDepartmentsPage from "./pages/YearDepartmentsPage";
import YearSemestersPage from "./pages/YearSemestersPage";
import YearCoursesPage from "./pages/YearCoursesPage";
import CoursePage from "./pages/CoursePage";
import CalendarPage from "./pages/CalendarPage";
import LinksPage from "./pages/LinksPage";
import LoginPage from "./pages/LoginPage";
import NotFound from "./pages/NotFound";
import BachelorTechPage from "./pages/BachelorTechPage";

// Lazy load heavy pages for faster initial load
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const SchedulePage = lazy(() => import("./pages/SchedulePage"));

// Lazy load heavy visual components
const ParticleBackground = lazy(() => import("./components/ParticleBackground"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst',
      staleTime: 2 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
    },
    mutations: {
      networkMode: 'offlineFirst',
    }
  }
});

const AnimatedRoutes = () => {
  const location = useLocation();
  
  // Create a stable key for page transitions to avoid full-page reloads on tab changes
  let animationKey = location.pathname;
  const parts = location.pathname.split('/').filter(Boolean);
  
  // Handle /:yearId/:semesterId/:courseSlug/:categorySlug
  if (parts.length >= 3 && parts[0] !== 'year' && parts[0] !== 'course') {
    animationKey = `/${parts[0]}/${parts[1]}/${parts[2]}`;
  } 
  // Handle /course/:id/:categorySlug (just in case)
  else if (parts.length >= 2 && parts[0] === 'course') {
    animationKey = `/${parts[0]}/${parts[1]}`;
  }

  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        key={animationKey}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
      >
        <Routes location={location}>
          <Route path="/" element={<Index />} />
          <Route path="/year/:yearId/departments" element={<YearDepartmentsPage />} />
          <Route path="/year/:yearId/semesters" element={<YearSemestersPage />} />
          <Route path="/year/:yearId/courses" element={<YearCoursesPage />} />
          <Route path="/course/:id" element={<CoursePage />} />
          <Route path="/:yearId/:semesterId/:courseSlug" element={<CoursePage />} />
          <Route path="/:yearId/:semesterId/:courseSlug/:categorySlug" element={<CoursePage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/links" element={<LinksPage />} />
          <Route path="/schedule" element={<Suspense fallback={<div className="min-h-screen" />}><SchedulePage /></Suspense>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<Suspense fallback={<div className="min-h-screen" />}><AdminDashboard /></Suspense>} />
          <Route path="/bachelor-tech" element={<BachelorTechPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
};

const AppContent = () => {
  const location = useLocation();
  const isAdminOrLogin = location.pathname.startsWith("/admin") || location.pathname === "/login";

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      const handler = (event: MessageEvent) => {
        if (event.data?.type === "FORCE_CACHE_CLEAR") {
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener("message", handler);
      return () => navigator.serviceWorker.removeEventListener("message", handler);
    }
  }, []);

  return (
    <>
      <Suspense fallback={null}><ParticleBackground /></Suspense>
      <Navbar />
      <OfflineBanner />
      {!isAdminOrLogin && (
        <>
          <OfflineIntroPrompt />
          <AnnouncementBanner />
          <DhikrBanner />
          <NotificationPrompt />
          <InstallPrompt />
          <YearPickerModal />
        </>
      )}
      <div className="relative z-10 min-h-screen">
        <AnimatedRoutes />
        {!isAdminOrLogin && <DesignMagicOverlay />}
      </div>
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <I18nProvider>
      <DesignProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </TooltipProvider>
      </DesignProvider>
    </I18nProvider>
  </QueryClientProvider>
);

export default App;
