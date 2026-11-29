import { motion, type Variants } from "framer-motion";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { db, fallbackCourses, fallbackDepartments } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { BulkOfflineDownloadButton } from "@/components/BulkOfflineDownloadButton";
import { DhikrTopPill } from "@/components/DhikrBanner";
import { playBackSfx, playClickSfx } from "@/hooks/use-sfx";
import { useEffect } from "react";
import { setPushAudience, syncPushPreferences } from "@/lib/push-registration";
import { setStoredYear, setStoredClassRoute } from "@/lib/year-context";
import { coursePath } from "@/lib/utils";

const container: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.04 } }
};
const item: Variants = {
  hidden: { opacity: 0, y: 15 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: "easeOut" as const } }
};

const YearCoursesPage = () => {
  const { yearId } = useParams<{ yearId: string }>();
  const [searchParams] = useSearchParams();
  const deptId = searchParams.get("dept");
  const semesterId = searchParams.get("semester") || "2"; // Default to 2 for backward compatibility
  const { t, tCourse, lang } = useI18n();

  useEffect(() => {
    if (yearId === "2b") {
      setPushAudience("bachelor");
    }
    if (yearId) {
      setStoredYear(yearId);
      const current = deptId
        ? `/year/${yearId}/courses?dept=${deptId}&semester=${semesterId}`
        : `/year/${yearId}/courses?semester=${semesterId}`;
      setStoredClassRoute(current);
    }
  }, [yearId, deptId, semesterId]);

  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: db.getDepartments,
    initialData: fallbackDepartments,
    initialDataUpdatedAt: 0,
  });

  const targetDeptId = deptId === "cs-dept-id" ? "9eaab1c7-37e2-44a4-afbe-738586d50835" : (deptId === "ai-cyber-dept-id" ? "ca4069a4-fc50-4e96-8fb7-c1f4ea67da4f" : deptId);

  const { data: allCourses = [] } = useQuery({
    queryKey: ["courses", "all"],
    queryFn: db.getCourses,
    initialData: fallbackCourses,
    initialDataUpdatedAt: 0,
  });

  // Also include courses explicitly shared with this department via shared_department_courses!
  const { data: sharedCourseIds = [] } = useQuery({
    queryKey: ["shared-courses-dept", targetDeptId],
    queryFn: () => db.getSharedCoursesForDept(targetDeptId!),
    enabled: Boolean(targetDeptId),
  });

  const sharedSet = new Set(sharedCourseIds);
  const baseCourses = targetDeptId
    ? allCourses.filter(c => c.department_id === targetDeptId || sharedSet.has(c.id))
    : allCourses;

  const courses = baseCourses.filter(c =>
    (c.academic_year || "1") === yearId &&
    c.code !== "BACHELOR-PROG" &&
    (!semesterId || semesterId === "all" || (c.semester || "2") === semesterId)
  );

  const department = departments.find(d => d.id === deptId || d.id === targetDeptId);

  // Save department context for schedule page and notifications (proper useEffect, handles Bachelor too!)
  useEffect(() => {
    if (!department) return;
    const ctx =
      department.name_en === "CS"
        ? "cs"
        : department.name_en === "Bachelor"
          ? "bachelor"
          : "ai_cyber";
    localStorage.setItem("cic_dept_context", ctx);
    syncPushPreferences(ctx, yearId);
    window.dispatchEvent(new CustomEvent("cic-dept-change", { detail: ctx }));
  }, [department, yearId]);

  const { data: courseUrls = [] } = useQuery({
    queryKey: ["course-urls", courses.map(c => c.id)],
    queryFn: () => db.getMaterialUrlsForCourses(courses.map(c => c.id)),
    enabled: courses.length > 0
  });

  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  const BackArrow = lang === "ar" ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-screen pt-24 pb-12 px-4">
      <div className="container mx-auto max-w-5xl">
        <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center justify-between gap-3 mb-6">
          {deptId ? (
            <Link to={`/year/${yearId}/semesters?dept=${deptId}`} onClick={playBackSfx} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
              <BackArrow className="w-4 h-4" /> {lang === "ar" ? "العودة للفصول" : "Back to Semesters"}
            </Link>
          ) : (
            <Link to={`/year/${yearId}/semesters`} onClick={playBackSfx} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
              <BackArrow className="w-4 h-4" /> {lang === "ar" ? "العودة للفصول" : "Back to Semesters"}
            </Link>
          )}
          <div className="sm:hidden">
            <DhikrTopPill />
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-12">
          <h1 className="text-3xl md:text-4xl font-display font-bold mb-2">
            {department ? (lang === "ar" ? department.name_ar : department.name_en) : (lang === "ar" ? "المواد الدراسية" : "Courses")}
          </h1>
          <p className="text-muted-foreground mb-4">{t("dept.coursesIn")}</p>
          
          <div className="flex justify-center">
            <BulkOfflineDownloadButton 
              urls={courseUrls}
              label={{
                ar: `تحميل الفصل الدراسي ${semesterId === "1" ? "الأول" : "الثاني"} أوفلاين (${courses.length} مقرر)`,
                en: `Download Semester ${semesterId} Offline (${courses.length} courses)`,
              }}
            />
          </div>
        </motion.div>

        <motion.div variants={container} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {courses.length === 0 ? (
            <div className="col-span-full text-center py-16 text-muted-foreground">
              {t("index.noCourses")}
            </div>
          ) : (
            courses.map((course) =>
              <motion.div key={course.id} variants={item}>
                <Link to={coursePath(course, allCourses)} onClick={() => playClickSfx()}>
                  <motion.div
                    whileHover={{ y: -6, scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="glass-card rounded-2xl p-6 md:p-8 h-full group relative overflow-hidden flex flex-col">
                    <div
                      className="absolute inset-0 opacity-0 group-hover:opacity-5 transition-opacity duration-500"
                      style={{
                        background: `radial-gradient(circle at top right, hsl(${course.color}), transparent 70%)`,
                      }}
                    />
                    <div className="relative z-10 flex-1 flex flex-col h-full">
                      <div className="flex justify-end mb-6">
                        <div
                          className="px-4 py-1.5 rounded-full flex items-center justify-center text-xs font-bold shadow-sm"
                          style={{ background: `hsl(${course.color} / 0.15)`, color: `hsl(${course.color})` }}>
                          {course.code}
                        </div>
                      </div>
                      
                      <div className="text-start flex-1 mb-8">
                        <h3 className="font-display font-semibold text-xl mb-3 text-foreground leading-tight">
                          {course.name}
                        </h3>
                        {course.description && (
                          <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">
                            {course.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-1.5 text-sm font-medium transition-colors mt-auto opacity-80 group-hover:opacity-100" style={{ color: `hsl(${course.color})` }}>
                         <Arrow className="w-4 h-4" /> {t("index.openCourse")}
                      </div>
                    </div>
                  </motion.div>
                </Link>
              </motion.div>
            )
          )}
        </motion.div>
      </div>
    </div>
  );
};

export default YearCoursesPage;
