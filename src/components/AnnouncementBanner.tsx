import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertCircle, Clock, Volume2, X, Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { db, type Course } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useYear } from "@/hooks/use-year";
import { useNavigate } from "react-router-dom";
import { openLink, extractFirstUrl, parseDeadlineDate } from "@/lib/utils";

const AUTO_DISMISS_MS = 10_000; // 10 seconds
const BANNER_STALE_MS = 5 * 60 * 1000; // 5 minutes
const BANNER_POLL_MS = 10 * 60 * 1000; // 10 minutes (was 60s full-table scan!)

const AnnouncementBanner = () => {
  const { lang } = useI18n();
  const navigate = useNavigate();
  const { year } = useYear();
  const [deptContext, setDeptContext] = useState<string | null>(() =>
    typeof localStorage !== "undefined" ? localStorage.getItem("cic_dept_context") : null
  );
  const [currentIndex, setCurrentIndex] = useState(0);

  // Track which banner sections have been dismissed (urgent / normal)
  const [urgentDismissed, setUrgentDismissed] = useState(false);
  const [normalDismissed, setNormalDismissed] = useState(false);

  // Auto-dismiss timers
  const urgentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const normalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onDeptChange = () => {
      setDeptContext(localStorage.getItem("cic_dept_context"));
    };
    window.addEventListener("cic-dept-change", onDeptChange);
    return () => window.removeEventListener("cic-dept-change", onDeptChange);
  }, []);

  // Share React Query cache keys across the app so we don't re-scan D1 every 60s
  const { data: rawAnnouncements = [] } = useQuery({
    queryKey: ["announcements"],
    queryFn: db.getAnnouncements,
    staleTime: BANNER_STALE_MS,
    refetchInterval: BANNER_POLL_MS,
    refetchIntervalInBackground: false,
  });
  const { data: materials = [] } = useQuery({
    queryKey: ["materials"],
    queryFn: () => db.getMaterials(),
    staleTime: BANNER_STALE_MS,
    refetchInterval: BANNER_POLL_MS,
    refetchIntervalInBackground: false,
  });
  const { data: courses = [] } = useQuery({
    queryKey: ["courses"],
    queryFn: db.getCourses,
    staleTime: BANNER_STALE_MS,
  });
  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: db.getDepartments,
    staleTime: 15 * 60 * 1000,
  });

  const { announcements, urgentAssignments, recentUpdates } = useMemo(() => {
    const courseMatchesUser = (course?: Course | null) => {
      if (!course) return false;
      if (course.code === "BACHELOR-PROG") return false;

      if (year && year !== "all" && (course.academic_year || "1") !== year) {
        return false;
      }

      if (deptContext && deptContext !== "all" && course.department_id) {
        const courseDept = departments.find(d => d.id === course.department_id);
        if (courseDept) {
          const isCs = courseDept.name_en === "CS";
          if (deptContext === "cs" && !isCs) return false;
          if (deptContext === "ai_cyber" && isCs) return false;
          if (deptContext === "bachelor" && courseDept.name_en !== "Bachelor") return false;
        }
      }
      return true;
    };

    const filteredAnns = rawAnnouncements.filter(a => {
      const yearMatch = !a.target_year || a.target_year === "all" || a.target_year === year;
      const deptMatch = !a.target_dept || a.target_dept === "all" || a.target_dept === deptContext;
      return yearMatch && deptMatch;
    });

    const now = new Date();
    const urgent = materials
      .filter(m => m.is_assignment && m.deadline && !m.archived && !m.deleted_at)
      .filter(m => {
        const course = courses.find(c => c.id === m.course_id);
        return courseMatchesUser(course);
      })
      .map(m => {
        const deadline = parseDeadlineDate(m.deadline);
        if (!deadline) return null;
        const hoursLeft = Math.floor((deadline.getTime() - now.getTime()) / (1000 * 60 * 60));
        const minutesLeft = Math.floor((deadline.getTime() - now.getTime()) / (1000 * 60));
        const course = courses.find(c => c.id === m.course_id);
        return {
          id: m.id,
          courseId: m.course_id,
          categoryId: m.category_id,
          title: m.title,
          course: course ? (lang === "ar" ? course.name : course.code) : "",
          hoursLeft,
          minutesLeft
        };
      })
      .filter((m): m is NonNullable<typeof m> => Boolean(m && m.minutesLeft > 0 && m.minutesLeft <= 24 * 60))
      .sort((a, b) => a.minutesLeft - b.minutesLeft);

    const threeDaysAgo = new Date(Date.now() - 72 * 60 * 60 * 1000);
    const recent = materials
      .filter(m => !m.archived && !m.deleted_at && m.created_at && new Date(m.created_at) > threeDaysAgo)
      .filter(m => {
        const course = courses.find(c => c.id === m.course_id);
        return courseMatchesUser(course);
      })
      .slice(0, 3)
      .map(m => {
        const course = courses.find(c => c.id === m.course_id);
        return {
          id: m.id,
          title: m.pdf_display_name || m.title,
          course: course ? (lang === "ar" ? course.name : course.code) : "",
          courseId: m.course_id
        };
      });

    return {
      announcements: filteredAnns,
      urgentAssignments: urgent,
      recentUpdates: recent,
    };
  }, [rawAnnouncements, materials, courses, departments, year, deptContext, lang]);

  const allItems = [
    ...urgentAssignments.map(a => ({
      type: 'assignment',
      id: `ass-${a.id}`,
      content: lang === "ar" 
        ? `عاجل: تكليف "${a.title}" في مادة ${a.course} ينتهي خلال ${a.hoursLeft > 0 ? a.hoursLeft + " ساعة" : a.minutesLeft + " دقيقة"}!`
        : `Urgent: Assignment "${a.title}" in ${a.course} is due in ${a.hoursLeft > 0 ? a.hoursLeft + " hours" : a.minutesLeft + " minutes"}!`,
      icon: Clock,
      color: "text-red-500",
      bg: "bg-red-500/20 border-red-500/40 text-red-600 dark:text-red-400 font-medium",
      pulse: true,
      link: `/course/${a.courseId}?material=${encodeURIComponent(a.id)}${a.categoryId ? `&category=${encodeURIComponent(a.categoryId)}` : ""}` as string | null | undefined,
      customColor: undefined as string | undefined
    })),
    ...recentUpdates.map(u => ({
      type: 'update',
      id: `upd-${u.id}`,
      content: lang === "ar"
        ? `🔥 ملفات ومحاضرات حديثة: تم إضافة "${u.title}" في مقرر ${u.course} — اضغط للاطلاع والتحميل!`
        : `🔥 Recent Files: New "${u.title}" in ${u.course} — Click to view & download!`,
      icon: Sparkles,
      color: "text-amber-500",
      bg: "bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300 font-semibold shadow-md",
      pulse: false,
      link: `/course/${u.courseId}`,
      customColor: undefined as string | undefined
    })),
    ...announcements.map(a => {
      const isUrgent = a.content.startsWith("[URGENT]");
      return {
        type: 'announcement',
        id: `ann-${a.id}`,
        content: isUrgent ? a.content.replace("[URGENT] ", "") : a.content,
        icon: isUrgent ? AlertCircle : Volume2,
        color: isUrgent ? "text-red-500" : "text-primary",
        bg: isUrgent ? "bg-red-500/20 border-red-500/40 text-red-600 dark:text-red-400 font-medium shadow-lg" : "bg-background/80 border-primary/20 shadow-lg text-foreground",
        pulse: isUrgent,
        link: a.link || extractFirstUrl(a.content),
        customColor: a.color
      };
    })
  ];

  const urgentBannerItems = allItems.filter(i => i.pulse);
  const normalBannerItems = allItems.filter(i => !i.pulse);

  useEffect(() => {
    if (urgentBannerItems.length <= 1 && normalBannerItems.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex(prev => prev + 1);
    }, 8500); // Increased reading time
    return () => clearInterval(timer);
  }, [urgentBannerItems.length, normalBannerItems.length]);

  // Reset dismissed state when new data arrives (new announcements / assignments)
  useEffect(() => {
    if (urgentBannerItems.length > 0) setUrgentDismissed(false);
    if (normalBannerItems.length > 0) setNormalDismissed(false);
  }, [
    // Only react to actual content changes, not re-renders
    urgentBannerItems.map(i => i.id).join(","),
    normalBannerItems.map(i => i.id).join(","),
  ]);

  // Auto-dismiss urgent banner after 10s
  useEffect(() => {
    if (urgentBannerItems.length === 0 || urgentDismissed) return;
    urgentTimerRef.current = setTimeout(() => setUrgentDismissed(true), AUTO_DISMISS_MS);
    return () => { if (urgentTimerRef.current) clearTimeout(urgentTimerRef.current); };
  }, [urgentBannerItems.length, urgentDismissed]);

  // Auto-dismiss normal banner after 10s
  useEffect(() => {
    if (normalBannerItems.length === 0 || normalDismissed) return;
    normalTimerRef.current = setTimeout(() => setNormalDismissed(true), AUTO_DISMISS_MS);
    return () => { if (normalTimerRef.current) clearTimeout(normalTimerRef.current); };
  }, [normalBannerItems.length, normalDismissed]);

  if (allItems.length === 0) return null;

  const urgentCurrent = (!urgentDismissed && urgentBannerItems.length > 0) ? urgentBannerItems[currentIndex % urgentBannerItems.length] : null;
  const normalCurrent = (!normalDismissed && normalBannerItems.length > 0) ? normalBannerItems[currentIndex % normalBannerItems.length] : null;

  // Uppercase refs required for JSX component rendering
  const UrgentIcon = urgentCurrent?.icon;
  const NormalIcon = normalCurrent?.icon;

  return (
    <div className="fixed top-[7.5rem] left-0 right-0 z-40 flex flex-col items-center gap-3 px-4 pointer-events-none">
      <AnimatePresence mode="wait">
        {urgentCurrent && (
          <motion.div
            key={urgentCurrent.id}
            initial={{ opacity: 0, y: -40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ type: "spring", stiffness: 200, damping: 20 }}
          >
            <motion.div
              animate={{ y: [0, -6, 0], scale: [1, 1.02, 1] }}
              transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
              className={`backdrop-blur-xl border-2 rounded-full px-6 py-2.5 flex items-center gap-3 pointer-events-auto max-w-xl shadow-[0_0_20px_rgba(239,68,68,0.3)] ${urgentCurrent.bg} ${urgentCurrent.link ? 'cursor-pointer' : ''}`}
              onClick={() => {
                if (urgentCurrent.link) openLink(urgentCurrent.link, navigate);
              }}
            >
              <div className={`p-1.5 rounded-full bg-background/80 ${urgentCurrent.color} shadow-sm`}>
                {UrgentIcon && <UrgentIcon className="w-4 h-4" />}
              </div>
            <p className="text-sm font-bold leading-tight">{urgentCurrent.content}</p>
            {urgentBannerItems.length > 1 && (
              <div className="flex gap-1 ml-4 rtl:mr-4 rtl:ml-0">
                {urgentBannerItems.map((_, i) => (
                  <div 
                    key={i} 
                    className={`w-1.5 h-1.5 rounded-full transition-all ${i === (currentIndex % urgentBannerItems.length) ? 'bg-red-500 scale-125' : 'bg-red-500/30'}`}
                  />
                ))}
              </div>
            )}
            {/* Close button */}
            <button
              onClick={(e) => { e.stopPropagation(); setUrgentDismissed(true); }}
              className="p-1 rounded-full hover:bg-red-500/20 transition-colors shrink-0"
              title={lang === "ar" ? "إغلاق" : "Close"}
            >
              <X className="w-3.5 h-3.5" />
            </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {normalCurrent && (
          <motion.div
            key={normalCurrent.id}
            initial={{ opacity: 0, y: -40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ type: "spring", stiffness: 200, damping: 20 }}
            className={`backdrop-blur-xl border rounded-full px-6 py-2.5 flex items-center gap-3 pointer-events-auto max-w-xl shadow-lg ${normalCurrent.bg} ${normalCurrent.link ? 'cursor-pointer hover:bg-secondary/20 transition-colors' : ''}`}
            style={normalCurrent.customColor ? {
              backgroundColor: `${normalCurrent.customColor}15`,
              borderColor: `${normalCurrent.customColor}40`,
              color: normalCurrent.customColor
            } : undefined}
            onClick={() => {
              if (normalCurrent.link) openLink(normalCurrent.link, navigate);
            }}
          >
            <div 
              className={`p-1.5 rounded-full bg-background/50 ${normalCurrent.color}`}
              style={normalCurrent.customColor ? { color: normalCurrent.customColor, backgroundColor: `${normalCurrent.customColor}33` } : undefined}
            >
              {NormalIcon && <NormalIcon className="w-4 h-4" />}
            </div>
            <p className="text-xs font-medium leading-tight">{normalCurrent.content}</p>
            {normalBannerItems.length > 1 && (
              <div className="flex gap-1 ml-4 rtl:mr-4 rtl:ml-0">
                {normalBannerItems.map((_, i) => (
                  <div 
                    key={i} 
                    className={`w-1.5 h-1.5 rounded-full transition-all ${i === (currentIndex % normalBannerItems.length) ? 'scale-125' : 'opacity-30'}`}
                    style={normalCurrent.customColor ? { backgroundColor: normalCurrent.customColor } : { backgroundColor: i === (currentIndex % normalBannerItems.length) ? 'hsl(var(--primary))' : 'hsla(var(--primary) / 0.3)' }}
                  />
                ))}
              </div>
            )}
            {/* Close button */}
            <button
              onClick={(e) => { e.stopPropagation(); setNormalDismissed(true); }}
              className="p-1 rounded-full hover:bg-secondary transition-colors shrink-0"
              title={lang === "ar" ? "إغلاق" : "Close"}
            >
              <X className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AnnouncementBanner;
