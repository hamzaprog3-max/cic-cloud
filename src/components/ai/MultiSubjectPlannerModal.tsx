import React, { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormattedAiText } from "@/components/FormattedAiText";
import { BlockResultCard } from "@/components/ai/StructuredResultViews";
import { playClickSfx } from "@/hooks/use-sfx";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { db, type Course, type Material } from "@/lib/store";
import { extractPdfFromUrl, extractTextFromFile, formatPdfFullText } from "@/lib/pdf-extract";
import {
  generateMultiSubjectPlan,
  generateSessionBlockExplanation,
  sendFollowUpChat,
  multiPlanToMarkdown,
  getStoredStudyLang,
  saveStoredStudyLang,
  type StudyLang,
  type MultiPlanResult,
  type BlockExplainResult,
} from "@/lib/ai-study";
import { exportToWordDocument, exportToPdfPrint } from "@/lib/export-doc";
import {
  CalendarDays,
  Sparkles,
  Plus,
  Trash2,
  Upload,
  BookOpen,
  Clock,
  CheckSquare,
  Square,
  Lightbulb,
  Loader2,
  FileText,
  FileDown,
  Copy,
  Check,
  MessageSquare,
  Send,
  RefreshCw,
} from "lucide-react";

interface SubjectDraft {
  id: string;
  subject: string;
  sourceLabel: string;
  contentText: string;
  pdfUrl?: string | null;
  extracting?: boolean;
}

interface MultiSubjectPlannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMaterial?: Material | null;
  initialCourse?: Course | null;
  initialPdfText?: string;
}

const SAVED_MULTIPLAN_KEY = "cic_ai_multiplan_v1";
const SAVED_MULTIPLAN_CHECKS_KEY = "cic_ai_multiplan_checks_v1";

export const MultiSubjectPlannerModal: React.FC<MultiSubjectPlannerModalProps> = ({
  open,
  onOpenChange,
  initialMaterial,
  initialCourse,
  initialPdfText,
}) => {
  const { lang } = useI18n();
  const [studyLang, setStudyLang] = useState<StudyLang>(() => getStoredStudyLang());

  // Courses/materials catalog from CIC Cloud
  const [courses, setCourses] = useState<Course[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>("");

  // Manual entry
  const [manualSubject, setManualSubject] = useState("");
  const [manualNotes, setManualNotes] = useState("");

  // Added subjects list
  const [subjects, setSubjects] = useState<SubjectDraft[]>([]);

  // Schedule settings
  const [scheduleBy, setScheduleBy] = useState<"days" | "exam_date">("days");
  const [days, setDays] = useState<number>(5);
  const [examDate, setExamDate] = useState<string>("");
  const [hoursPerDay, setHoursPerDay] = useState<number>(3);

  // Plan & loading state
  const [generating, setGenerating] = useState(false);
  const [planResult, setPlanResult] = useState<MultiPlanResult | null>(() => {
    try {
      const saved = localStorage.getItem(SAVED_MULTIPLAN_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [checkedSessions, setCheckedSessions] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(SAVED_MULTIPLAN_CHECKS_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Active session block explanation + inline follow-up chat
  const [explainingSessionKey, setExplainingSessionKey] = useState<string | null>(null);
  const [activeBlockKey, setActiveBlockKey] = useState<string | null>(null);
  const [blockResults, setBlockResults] = useState<
    Record<string, { subject: string; focus: string; minutes: number; data: BlockExplainResult }>
  >({});

  // Inline follow-up chat for explained session
  const [followUpMessages, setFollowUpMessages] = useState<{ role: "user" | "model"; text: string }[]>([]);
  const [followUpInput, setFollowUpInput] = useState("");
  const [followUpContext, setFollowUpContext] = useState("");
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Load courses on open & prefill initial lecture
  useEffect(() => {
    if (!open) return;
    db.getCourses()
      .then((list) => setCourses(list || []))
      .catch(() => {});

    if (initialMaterial) {
      const subjName = initialCourse?.name
        ? `${initialCourse.name} — ${initialMaterial.title}`
        : initialMaterial.title;
      setSubjects((prev) => {
        if (prev.some((s) => s.id === `mat_${initialMaterial.id}`)) return prev;
        return [
          {
            id: `mat_${initialMaterial.id}`,
            subject: subjName,
            sourceLabel: initialMaterial.title,
            contentText: initialPdfText || initialMaterial.list_content || "",
            pdfUrl: initialMaterial.pdf_url,
          },
          ...prev,
        ];
      });
    }
  }, [open, initialMaterial, initialCourse, initialPdfText]);

  // Load materials when a course is picked
  useEffect(() => {
    if (!selectedCourseId) {
      setMaterials([]);
      setSelectedMaterialId("");
      return;
    }
    db.getMaterials(selectedCourseId)
      .then((list) => {
        setMaterials(list || []);
        setSelectedMaterialId("");
      })
      .catch(() => setMaterials([]));
  }, [selectedCourseId]);

  const handleStudyLangChange = (next: StudyLang) => {
    playClickSfx();
    setStudyLang(next);
    saveStoredStudyLang(next);
  };

  const handleAddFromCatalog = async () => {
    const courseObj = courses.find((c) => c.id === selectedCourseId);
    if (!courseObj) {
      toast.error(lang === "ar" ? "اختر مادة أولاً" : "Select a course first");
      return;
    }
    playClickSfx();

    const matObj = materials.find((m) => m.id === selectedMaterialId);
    const id = matObj ? `mat_${matObj.id}` : `course_${courseObj.id}_${Date.now()}`;
    const subjectLabel = matObj ? `${courseObj.name} — ${matObj.title}` : courseObj.name;

    if (subjects.some((s) => s.id === id)) {
      toast.info(lang === "ar" ? "هذه المحاضرة مضافة بالفعل في القائمة" : "Already added");
      return;
    }

    const draft: SubjectDraft = {
      id,
      subject: subjectLabel,
      sourceLabel: matObj ? matObj.title : `${materials.length} ${lang === "ar" ? "محاضرة" : "items"}`,
      contentText: matObj
        ? matObj.list_content || ""
        : materials.map((m) => `- ${m.title}`).join("\n"),
      pdfUrl: matObj?.pdf_url || null,
      extracting: Boolean(matObj?.pdf_url),
    };

    setSubjects((prev) => [...prev, draft]);

    if (matObj?.pdf_url) {
      const doc = await extractPdfFromUrl(matObj.pdf_url);
      const extracted = formatPdfFullText(doc, 18000);
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                contentText: extracted || s.contentText,
                extracting: false,
              }
            : s
        )
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    if (fileList.length === 0) return;
    e.target.value = "";

    for (const file of fileList) {
      const id = `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const cleanName = file.name.replace(/\.(pdf|txt|md)$/i, "");
      setSubjects((prev) => [
        ...prev,
        {
          id,
          subject: cleanName,
          sourceLabel: file.name,
          contentText: "",
          extracting: true,
        },
      ]);

      try {
        const doc = await extractTextFromFile(file);
        const extracted = formatPdfFullText(doc, 18000);
        setSubjects((prev) =>
          prev.map((s) =>
            s.id === id
              ? { ...s, contentText: extracted, extracting: false }
              : s
          )
        );
      } catch {
        setSubjects((prev) =>
          prev.map((s) => (s.id === id ? { ...s, extracting: false } : s))
        );
        toast.error(lang === "ar" ? `تعذر قراءة الملف ${file.name}` : `Could not read ${file.name}`);
      }
    }
  };

  const handleAddManualSubject = () => {
    const cleanSubject = manualSubject.trim();
    if (!cleanSubject) {
      toast.error(lang === "ar" ? "اكتب اسم المادة أولاً" : "Enter subject name");
      return;
    }
    playClickSfx();
    setSubjects((prev) => [
      ...prev,
      {
        id: `manual_${Date.now()}`,
        subject: cleanSubject,
        sourceLabel: lang === "ar" ? "موضوعات يدوية" : "Manual Topics",
        contentText: manualNotes.trim(),
      },
    ]);
    setManualSubject("");
    setManualNotes("");
  };

  const handleRemoveSubject = (id: string) => {
    playClickSfx();
    setSubjects((prev) => prev.filter((s) => s.id !== id));
  };

  const handleGeneratePlan = async () => {
    if (subjects.length === 0) {
      toast.error(lang === "ar" ? "أضف مادة واحدة على الأقل لبناء الجدول" : "Add at least one subject");
      return;
    }
    if (subjects.some((s) => s.extracting)) {
      toast.info(lang === "ar" ? "انتظر لحظة حتى ينتهي استخراج نص الملفات..." : "Wait for file extraction...");
      return;
    }

    playClickSfx();
    setGenerating(true);
    try {
      const { result } = await generateMultiSubjectPlan({
        subjects: subjects.map((s) => ({
          subject: s.subject,
          contentText: s.contentText,
          pdfUrl: s.pdfUrl,
        })),
        days: scheduleBy === "days" ? days : undefined,
        examDate: scheduleBy === "exam_date" && examDate ? examDate : undefined,
        hoursPerDay,
        studyLang,
      });

      setPlanResult(result);
      setBlockResults({});
      setActiveBlockKey(null);
      setFollowUpMessages([]);
      setCheckedSessions({});
      try {
        localStorage.setItem(SAVED_MULTIPLAN_KEY, JSON.stringify(result));
        localStorage.removeItem(SAVED_MULTIPLAN_CHECKS_KEY);
      } catch {}
      toast.success(lang === "ar" ? "تم بناء جدول المذاكرة الذكي بنجاح ✨" : "Multi-subject study plan ready ✨");
    } catch (err: any) {
      console.error("Multi-plan error:", err);
      toast.error(err?.message || (lang === "ar" ? "تعذر إنشاء الجدول، حاول مرة أخرى" : "Failed to generate plan"));
    } finally {
      setGenerating(false);
    }
  };

  const toggleSessionDone = (key: string) => {
    playClickSfx();
    setCheckedSessions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(SAVED_MULTIPLAN_CHECKS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const findSubjectContent = (subjectName: string) => {
    const lower = subjectName.toLowerCase();
    return (
      subjects.find((s) => s.subject.toLowerCase() === lower) ||
      subjects.find((s) => lower.includes(s.subject.toLowerCase()) || s.subject.toLowerCase().includes(lower))
    );
  };

  const handleExplainSession = async (
    sessionKey: string,
    session: { subject: string; focus: string; minutes: number }
  ) => {
    playClickSfx();
    setExplainingSessionKey(sessionKey);
    try {
      const matched = findSubjectContent(session.subject);
      const { result } = await generateSessionBlockExplanation({
        subject: session.subject,
        focus: session.focus,
        minutes: session.minutes,
        studyLang,
        pdfUrl: matched?.pdfUrl,
        pdfText: matched?.contentText,
      });
      setBlockResults((prev) => ({
        ...prev,
        [sessionKey]: {
          subject: session.subject,
          focus: session.focus,
          minutes: session.minutes,
          data: result,
        },
      }));
      setActiveBlockKey(sessionKey);
      setFollowUpContext(JSON.stringify({ ...session, ...result }));
      setFollowUpMessages([]);
      toast.success(lang === "ar" ? "تم تجهيز شرح الجلسة ✨" : "Session guide ready ✨");
    } catch (err: any) {
      toast.error(err?.message || (lang === "ar" ? "تعذر شرح الجلسة" : "Failed to explain session"));
    } finally {
      setExplainingSessionKey(null);
    }
  };

  const handleSendFollowUp = async (promptText: string, explicitContext?: string) => {
    const msg = promptText.trim();
    if (!msg || followUpLoading) return;
    const ctx = explicitContext || followUpContext || (planResult ? JSON.stringify(planResult) : "");
    setFollowUpContext(ctx);
    const currentHistory = followUpMessages;
    const nextHistory = [...currentHistory, { role: "user" as const, text: msg }];
    setFollowUpMessages(nextHistory);
    setFollowUpInput("");
    setFollowUpLoading(true);

    try {
      const activeBlock = activeBlockKey ? blockResults[activeBlockKey] : null;
      const matched = activeBlock ? findSubjectContent(activeBlock.subject) : null;
      const res = await sendFollowUpChat({
        contextJsonOrText: ctx,
        history: currentHistory,
        message: msg,
        studyLang,
        lectureTitle: activeBlock ? `${activeBlock.subject} — ${activeBlock.focus}` : planResult?.plan_title || "خطة المذاكرة",
        pdfText: matched?.contentText,
        pdfUrl: matched?.pdfUrl,
      });
      setFollowUpMessages([...nextHistory, { role: "model", text: res.text }]);
    } catch (err: any) {
      toast.error(err?.message || (lang === "ar" ? "تعذر الرد، حاول مرة أخرى" : "Failed to reply"));
    } finally {
      setFollowUpLoading(false);
    }
  };

  const totalSessions = useMemo(
    () => (planResult ? planResult.days.reduce((s, d) => s + d.sessions.length, 0) : 0),
    [planResult]
  );
  const doneSessions = useMemo(
    () => Object.values(checkedSessions).filter(Boolean).length,
    [checkedSessions]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background text-foreground border-border/60 shadow-2xl rounded-2xl z-[80]">
        <DialogHeader className="p-5 pb-3 border-b border-border/40 bg-secondary/30 ltr:pr-12 rtl:pl-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                <CalendarDays className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="font-display font-bold text-base sm:text-lg">
                  {lang === "ar" ? "مُخطّط المذاكرة الذكي لأكثر من مادة" : "Multi-Subject AI Study Planner"}
                </DialogTitle>
                <p className="text-[11px] text-muted-foreground">
                  {lang === "ar"
                    ? "اختر موادك من المنصة أو ارفع ملفات PDF، حدد الأيام وساعات المذاكرة، واشرح أي جلسة بنقرة واحدة"
                    : "Combine courses or upload PDFs, generate a balanced exam schedule, and explain any session block"}
                </p>
              </div>
            </div>

            {/* Study Language Selector */}
            <div className="flex items-center p-0.5 rounded-lg bg-background/80 border border-border/60 text-[11px]">
              {(
                [
                  { id: "mix", label: lang === "ar" ? "عربي + EN" : "Mix" },
                  { id: "ar", label: "عربي" },
                  { id: "en", label: "EN" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleStudyLangChange(item.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                    studyLang === item.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* SETUP SECTION */}
          <div className="grid lg:grid-cols-2 gap-4">
            {/* Left: Add Subjects */}
            <div className="p-4 rounded-2xl bg-secondary/25 border border-border/50 space-y-3.5">
              <h4 className="font-display font-bold text-xs sm:text-sm flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-primary" />
                <span>{lang === "ar" ? "1. أضف المواد والمحاضرات" : "1. Add Subjects & Files"}</span>
              </h4>

              {/* From CIC Cloud Courses */}
              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  {lang === "ar" ? "من مقررات المنصة:" : "From CIC Cloud Courses:"}
                </label>
                <div className="grid sm:grid-cols-2 gap-2">
                  <select
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="">{lang === "ar" ? "-- اختر المادة --" : "-- Select Course --"}</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.code ? `(${c.code})` : ""}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedMaterialId}
                    onChange={(e) => setSelectedMaterialId(e.target.value)}
                    disabled={!selectedCourseId}
                    className="h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs text-foreground disabled:opacity-50"
                  >
                    <option value="">
                      {lang === "ar" ? "كل موضوعات المادة (أو اختر محاضرة)" : "All Course Topics (or pick lecture)"}
                    </option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddFromCatalog}
                  disabled={!selectedCourseId}
                  className="h-8 text-xs gap-1.5 w-full"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "إضافة من المنصة" : "Add from Courses"}</span>
                </Button>
              </div>

              {/* Upload local PDF/TXT */}
              <div className="pt-2 border-t border-border/40 space-y-2">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  {lang === "ar" ? "أو ارفع ملفات PDF / TXT من جهازك:" : "Or upload PDF / TXT files:"}
                </label>
                <label className="flex items-center justify-center gap-2 p-2.5 rounded-xl border border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 cursor-pointer text-xs font-semibold text-primary transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>{lang === "ar" ? "اختيار ملفات PDF / TXT متعددة" : "Choose PDF / TXT Files"}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md"
                    multiple
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Manual subject + topics */}
              <div className="pt-2 border-t border-border/40 space-y-2">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  {lang === "ar" ? "أو أضف مادة وموضوعاتها يدوياً:" : "Or add manually:"}
                </label>
                <Input
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value)}
                  placeholder={lang === "ar" ? "اسم المادة (مثال: Algorithms)" : "Subject name"}
                  className="h-8 text-xs bg-background"
                />
                <Textarea
                  rows={2}
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder={lang === "ar" ? "الموضوعات أو الشباتر (اختياري)..." : "Topics / chapters (optional)..."}
                  className="text-xs bg-background resize-none"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddManualSubject}
                  className="h-8 text-xs gap-1 w-full"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "إضافة المادة" : "Add Subject"}</span>
                </Button>
              </div>
            </div>

            {/* Right: Selected Subjects & Schedule Params */}
            <div className="p-4 rounded-2xl bg-secondary/25 border border-border/50 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display font-bold text-xs sm:text-sm flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-primary" />
                    <span>{lang === "ar" ? "2. إعدادات الجدول والمواد المختارة" : "2. Schedule & Selected Subjects"}</span>
                  </h4>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
                    {subjects.length} {lang === "ar" ? "مادة/ملف" : "items"}
                  </span>
                </div>

                {/* Selected Subjects List */}
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
                  {subjects.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-border/60 text-center text-xs text-muted-foreground">
                      {lang === "ar"
                        ? "لم تتم إضافة مواد بعد — اختر من القائمة المجاورة أو ارفع PDF"
                        : "No subjects added yet"}
                    </div>
                  ) : (
                    subjects.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-xl bg-background/80 border border-border/50 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <Input
                            value={s.subject}
                            onChange={(e) =>
                              setSubjects((prev) =>
                                prev.map((item) => (item.id === s.id ? { ...item, subject: e.target.value } : item))
                              )
                            }
                            className="h-7 text-xs font-semibold border-transparent hover:border-border/60 focus:border-primary px-1.5 bg-transparent"
                          />
                          <p className="text-[10px] text-muted-foreground px-1.5 truncate">
                            {s.extracting
                              ? lang === "ar"
                                ? "جاري استخراج نص الـ PDF..."
                                : "Extracting PDF text..."
                              : `${s.sourceLabel} ${s.contentText ? `• ${s.contentText.length.toLocaleString()} حرف` : ""}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSubject(s.id)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* Schedule Mode: Days vs Exam Date */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setScheduleBy("days")}
                    className={`p-2 rounded-xl border text-xs font-semibold transition-all ${
                      scheduleBy === "days"
                        ? "bg-primary/10 border-primary text-primary"
                        : "bg-background/60 border-border/50 text-muted-foreground"
                    }`}
                  >
                    {lang === "ar" ? "تحديد عدد الأيام" : "By Number of Days"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleBy("exam_date")}
                    className={`p-2 rounded-xl border text-xs font-semibold transition-all ${
                      scheduleBy === "exam_date"
                        ? "bg-primary/10 border-primary text-primary"
                        : "bg-background/60 border-border/50 text-muted-foreground"
                    }`}
                  >
                    {lang === "ar" ? "تحديد تاريخ الامتحان" : "By Exam Date"}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {scheduleBy === "days" ? (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground">
                        {lang === "ar" ? "عدد الأيام (1 إلى 30):" : "Days (1-30):"}
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={days}
                        onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                        className="h-9 text-xs bg-background"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground">
                        {lang === "ar" ? "تاريخ الامتحان:" : "Exam Date:"}
                      </label>
                      <Input
                        type="date"
                        value={examDate}
                        onChange={(e) => setExamDate(e.target.value)}
                        className="h-9 text-xs bg-background"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      {lang === "ar" ? "ساعات المذاكرة يومياً:" : "Hours / Day:"}
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={14}
                      step={0.5}
                      value={hoursPerDay}
                      onChange={(e) => setHoursPerDay(Math.max(1, Math.min(14, Number(e.target.value) || 2)))}
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                </div>
              </div>

              <Button
                onClick={handleGeneratePlan}
                disabled={generating || subjects.length === 0}
                className="w-full gap-2 font-bold shadow-md"
              >
                {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {generating
                    ? lang === "ar"
                      ? "جاري تصميم جدول المذاكرة المتوازن..."
                      : "Building balanced study schedule..."
                    : lang === "ar"
                    ? "توليد جدول المذاكرة الآن ✨"
                    : "Generate Multi-Subject Plan ✨"}
                </span>
              </Button>
            </div>
          </div>

          {/* GENERATED PLAN DISPLAY */}
          {planResult && (
            <div className="space-y-4 pt-2 border-t border-border/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
                    <CalendarDays className="w-5 h-5 text-primary" />
                    <span>{planResult.plan_title || (lang === "ar" ? "جدول المذاكرة المقترح" : "Your Study Plan")}</span>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {lang === "ar"
                      ? `أنجزت ${doneSessions} من ${totalSessions} جلسة • اضغط "اشرح الجلسة" على أي جزء للحصول على شرح فوري وملخص وأسئلة`
                      : `Completed ${doneSessions}/${totalSessions} sessions • Click "Explain Session" on any block`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                    onClick={() => {
                      playClickSfx();
                      exportToWordDocument({
                        title: planResult.plan_title || "جدول المذاكرة",
                        content: multiPlanToMarkdown(planResult),
                        typeLabel: lang === "ar" ? "جدول مذاكرة متعدد المواد" : "Multi-Subject Study Plan",
                      });
                    }}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Word</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                    onClick={() => {
                      playClickSfx();
                      exportToPdfPrint({
                        title: planResult.plan_title || "جدول المذاكرة",
                        content: multiPlanToMarkdown(planResult),
                        typeLabel: lang === "ar" ? "جدول مذاكرة متعدد المواد" : "Multi-Subject Study Plan",
                      });
                    }}
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs gap-1"
                    onClick={() => {
                      playClickSfx();
                      navigator.clipboard.writeText(multiPlanToMarkdown(planResult));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1"
                    onClick={handleGeneratePlan}
                    disabled={generating}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generating ? "animate-spin" : ""}`} />
                    <span>{lang === "ar" ? "إعادة التوزيع" : "Regenerate"}</span>
                  </Button>
                </div>
              </div>

              {/* Days Grid */}
              <div className="space-y-3">
                {planResult.days.map((dayItem, dIdx) => {
                  const dayTotalMin = dayItem.sessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
                  return (
                    <div
                      key={dIdx}
                      className="p-4 sm:p-5 rounded-2xl bg-secondary/30 border border-border/50 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                        <div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                            {lang === "ar" ? `اليوم ${dayItem.day}` : `Day ${dayItem.day}`}
                          </span>
                          {dayItem.daily_goal && (
                            <h5 className="font-display font-bold text-sm text-foreground mt-1">
                              {dayItem.daily_goal}
                            </h5>
                          )}
                        </div>
                        <span className="text-[11px] text-muted-foreground font-mono flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-primary" />
                          <span>{dayTotalMin} {lang === "ar" ? "دقيقة" : "min"}</span>
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {dayItem.sessions.map((session, sIdx) => {
                          const sKey = `d${dIdx}_s${sIdx}`;
                          const isDone = Boolean(checkedSessions[sKey]);
                          const isExplaining = explainingSessionKey === sKey;
                          const blockInfo = blockResults[sKey];

                          return (
                            <div key={sKey} className="space-y-2">
                              <div
                                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                                  isDone
                                    ? "bg-emerald-500/10 border-emerald-500/30"
                                    : "bg-background/80 border-border/50 hover:border-primary/35"
                                }`}
                              >
                                <div className="flex items-start gap-2.5 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleSessionDone(sKey)}
                                    className="mt-0.5 shrink-0"
                                  >
                                    {isDone ? (
                                      <CheckSquare className="w-4 h-4 text-emerald-500" />
                                    ) : (
                                      <Square className="w-4 h-4 text-muted-foreground" />
                                    )}
                                  </button>
                                  <div className="space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-bold text-primary">{session.subject}</span>
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-mono">
                                        {session.minutes} {lang === "ar" ? "دقيقة" : "min"}
                                      </span>
                                    </div>
                                    <p className={`text-xs sm:text-sm ${isDone ? "line-through text-muted-foreground" : "text-foreground"}`}>
                                      {session.focus}
                                    </p>
                                  </div>
                                </div>

                                <Button
                                  size="sm"
                                  variant={blockInfo ? "secondary" : "default"}
                                  disabled={isExplaining}
                                  onClick={() => handleExplainSession(sKey, session)}
                                  className="h-7 text-xs gap-1.5 shrink-0 self-end sm:self-center"
                                >
                                  {isExplaining ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {isExplaining
                                      ? lang === "ar"
                                        ? "جاري الشرح..."
                                        : "Explaining..."
                                      : blockInfo
                                      ? lang === "ar"
                                        ? "عرض / تحديث الشرح"
                                        : "Refresh Guide"
                                      : lang === "ar"
                                      ? "اشرح الجلسة ✨"
                                      : "Explain Session ✨"}
                                  </span>
                                </Button>
                              </div>

                              {blockInfo && (
                                <BlockResultCard
                                  subject={blockInfo.subject}
                                  focus={blockInfo.focus}
                                  minutes={blockInfo.minutes}
                                  data={blockInfo.data}
                                  lang={lang}
                                  onFollowUp={(prompt, ctx) => {
                                    setActiveBlockKey(sKey);
                                    handleSendFollowUp(prompt, ctx);
                                  }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tips */}
              {planResult.tips && planResult.tips.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                  <h5 className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Lightbulb className="w-4 h-4" />
                    <span>{lang === "ar" ? "نصائح ذهبية لتنفيذ الجدول" : "Exam Schedule Tips"}</span>
                  </h5>
                  <ul className="space-y-1">
                    {planResult.tips.map((tip, i) => (
                      <li key={i} className="text-xs text-foreground/90 flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Inline Follow-Up Chat Thread */}
              {(followUpMessages.length > 0 || followUpLoading) && (
                <div className="p-4 rounded-2xl bg-secondary/30 border border-primary/25 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-primary" />
                      <span>{lang === "ar" ? "متابعة وشات على الجلسة / الجدول" : "Session Follow-Up Chat"}</span>
                    </h5>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-[11px]"
                      onClick={() => setFollowUpMessages([])}
                    >
                      {lang === "ar" ? "مسح" : "Clear"}
                    </Button>
                  </div>

                  <div className="max-h-64 overflow-y-auto space-y-2.5 p-2 rounded-xl bg-background/60 border border-border/40">
                    {followUpMessages.map((m, idx) => (
                      <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed ${
                            m.role === "user"
                              ? "bg-primary text-primary-foreground rounded-br-none"
                              : "bg-card border border-border/50 text-foreground rounded-bl-none"
                          }`}
                        >
                          <FormattedAiText
                            content={m.text}
                            className={m.role === "user" ? "!text-primary-foreground" : ""}
                          />
                        </div>
                      </div>
                    ))}
                    {followUpLoading && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground p-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                        <span>{lang === "ar" ? "جاري صياغة الإجابة..." : "Thinking..."}</span>
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendFollowUp(followUpInput);
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      value={followUpInput}
                      onChange={(e) => setFollowUpInput(e.target.value)}
                      placeholder={lang === "ar" ? "اسأل أي سؤال متابعة على الجلسة..." : "Ask a follow-up question..."}
                      className="h-9 text-xs bg-background"
                      disabled={followUpLoading}
                    />
                    <Button type="submit" size="sm" disabled={followUpLoading || !followUpInput.trim()} className="gap-1">
                      <Send className="w-3.5 h-3.5" />
                      <span>{lang === "ar" ? "إرسال" : "Send"}</span>
                    </Button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default MultiSubjectPlannerModal;
