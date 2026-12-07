import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sparkles,
  BookOpen,
  HelpCircle,
  MessageSquare,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Key,
  Download,
  CheckCircle2,
  XCircle,
  ChevronRight,
  ChevronLeft,
  Zap,
  Maximize2,
  Minimize2,
  Edit3,
  FileText,
  FileDown,
  Eye,
  EyeOff,
  Undo2,
  Trash2,
  Layers,
  Presentation,
  Search,
  RotateCcw,
  AlertTriangle,
  Pause,
  CreditCard,
  BookMarked,
  Sigma,
  CalendarDays,
  CalendarRange,
  Loader2,
} from "lucide-react";
import { FormattedAiText } from "@/components/FormattedAiText";
import { StudyFollowUpBar } from "@/components/ai/StudyFollowUpBar";
import {
  SummaryStructuredView,
  ExplainStructuredView,
  FlashcardsView,
  GlossaryView,
  FormulaSheetView,
  LecturePlanView,
} from "@/components/ai/StructuredResultViews";
import { MultiSubjectPlannerModal } from "@/components/ai/MultiSubjectPlannerModal";
import { exportToWordDocument, exportToPdfPrint } from "@/lib/export-doc";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import {
  callGeminiApiWithMeta,
  getCachedAiContent,
  setCachedAiContent,
  hasGeminiApiKey,
  setGeminiApiKey,
  getAiProvidersConfig,
  saveAiProvidersConfig,
  getExternalModelUrls,
  DEFAULT_GEMINI_KEY,
  DEFAULT_GEMINI_KEYS,
  DEFAULT_GROQ_KEY,
  DEFAULT_OPENROUTER_KEY,
  DEFAULT_CEREBRAS_KEY,
  type QuizQuestion,
} from "@/lib/gemini";
import {
  extractPdfFromUrl,
  formatPdfFullText,
  formatPdfPagesRange,
  type ExtractedPdfDocument,
} from "@/lib/pdf-extract";
import {
  type StudyLang,
  type SummaryResult,
  type ExplainResult,
  type FlashcardsResult,
  type GlossaryResult,
  type FormulaResult,
  type LecturePlanResult,
  type BlockExplainResult,
  getStoredStudyLang,
  saveStoredStudyLang,
  buildFullSlideBatchPrompt,
  buildFullLectureSinglePrompt,
  generateStructuredStudyMode,
  generateSessionBlockExplanation,
  sendFollowUpChat,
  parseSummaryResult,
  parseExplainResult,
  parseQuizResult,
  parseFlashcardsResult,
  parseGlossaryResult,
  parseFormulaResult,
  parseLecturePlanResult,
  parseAskResult,
  summaryToMarkdown,
  explainToMarkdown,
  flashcardsToMarkdown,
  glossaryToMarkdown,
  formulaToMarkdown,
  lecturePlanToMarkdown,
} from "@/lib/ai-study";
import type { Material, Course } from "@/lib/store";
import { playClickSfx } from "@/hooks/use-sfx";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  material: Material;
  course?: Course | null;
}

export type TabType =
  | "full_explain"
  | "summary"
  | "explain"
  | "quiz"
  | "flashcards"
  | "glossary"
  | "formula"
  | "plan"
  | "chat"
  | "external";

interface ChatMessageItem {
  role: "user" | "model";
  text: string;
  related?: string[];
}

export const AiLectureExplainerModal: React.FC<Props> = ({
  open,
  onOpenChange,
  material,
  course,
}) => {
  const { lang } = useI18n();
  const [activeTab, setActiveTab] = useState<TabType>("full_explain");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [studyLang, setStudyLang] = useState<StudyLang>(() => getStoredStudyLang());

  // Extracted PDF state (shared across ALL tabs & providers!)
  const [pdfDoc, setPdfDoc] = useState<ExtractedPdfDocument | null>(null);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [totalPdfPages, setTotalPdfPages] = useState<number>(0);

  // Last model/provider badge
  const [lastModelUsed, setLastModelUsed] = useState<string>("");

  // AI Content States
  const [fullExplanation, setFullExplanation] = useState<string>("");

  const [summaryRaw, setSummaryRaw] = useState<string>("");
  const [summaryData, setSummaryData] = useState<SummaryResult | null>(null);

  const [explainRaw, setExplainRaw] = useState<string>("");
  const [explainData, setExplainData] = useState<ExplainResult | null>(null);

  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});
  const [showExplanations, setShowExplanations] = useState<Record<number, boolean>>({});
  const [quizOnlyWrong, setQuizOnlyWrong] = useState<boolean>(false);

  const [flashcardsData, setFlashcardsData] = useState<FlashcardsResult | null>(null);
  const [glossaryData, setGlossaryData] = useState<GlossaryResult | null>(null);
  const [formulaData, setFormulaData] = useState<FormulaResult | null>(null);

  const [planDays, setPlanDays] = useState<number>(3);
  const [planData, setPlanData] = useState<LecturePlanResult | null>(null);
  const [explainingDayIdx, setExplainingDayIdx] = useState<number | null>(null);
  const [dayBlockResults, setDayBlockResults] = useState<Record<number, BlockExplainResult>>({});
  const [showMultiPlanner, setShowMultiPlanner] = useState<boolean>(false);

  // Direct Editing states for Full Explanation, Summary & Concepts
  const [isEditingFullExplanation, setIsEditingFullExplanation] = useState<boolean>(false);
  const [editedFullExplanation, setEditedFullExplanation] = useState<string>("");
  const [isEditingSummary, setIsEditingSummary] = useState<boolean>(false);
  const [editedSummary, setEditedSummary] = useState<string>("");
  const [isEditingExplanation, setIsEditingExplanation] = useState<boolean>(false);
  const [editedExplanation, setEditedExplanation] = useState<string>("");

  // Slide navigation state for Full Explanation
  const [slideViewMode, setSlideViewMode] = useState<"slides" | "continuous">("slides");
  const [currentSlideIndex, setCurrentSlideIndex] = useState<number>(0);
  const [slideSearchQuery, setSlideSearchQuery] = useState<string>("");

  // Chat + Ask state
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [chatContextJson, setChatContextJson] = useState<string>("");
  const [chatContextLabel, setChatContextLabel] = useState<string>("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Loading & Cache States
  const [loading, setLoading] = useState<boolean>(false);
  const [isFromCache, setIsFromCache] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  // API Key Settings Modal
  const [showKeyDialog, setShowKeyDialog] = useState(false);
  const [showKeyPassword, setShowKeyPassword] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<"auto" | "groq" | "gemini" | "cerebras" | "openrouter">(() => {
    return (getAiProvidersConfig().preferredProvider as any) || "auto";
  });
  const [inputKey, setInputKey] = useState(() => {
    const config = getAiProvidersConfig();
    const pref = config.preferredProvider || "auto";
    if (pref === "groq") return config.groqKey || DEFAULT_GROQ_KEY;
    if (pref === "cerebras") return config.cerebrasKey || DEFAULT_CEREBRAS_KEY;
    if (pref === "openrouter") return config.openRouterKey || DEFAULT_OPENROUTER_KEY;
    return config.geminiKeys?.[0] || DEFAULT_GEMINI_KEY;
  });

  // Progressive batch generation state for large slide decks
  const [generationProgress, setGenerationProgress] = useState<{
    isActive: boolean;
    currentSlide: number;
    totalSlides: number;
    currentBatch: number;
    totalBatches: number;
  }>({
    isActive: false,
    currentSlide: 0,
    totalSlides: 0,
    currentBatch: 0,
    totalBatches: 0,
  });

  const abortGenerationRef = useRef<boolean>(false);

  const cacheKey = (type: string, targetLang: StudyLang = studyLang) => `${type}_${targetLang}`;

  const hydrateFromCache = (targetLang: StudyLang) => {
    const cachedFull = getCachedAiContent(material.id, cacheKey("full_explain", targetLang), material.pdf_url);
    const cachedSummary = getCachedAiContent(material.id, cacheKey("summary", targetLang), material.pdf_url);
    const cachedExplain = getCachedAiContent(material.id, cacheKey("explain", targetLang), material.pdf_url);
    const cachedQuiz = getCachedAiContent(material.id, cacheKey("quiz", targetLang), material.pdf_url);
    const cachedFlashcards = getCachedAiContent(material.id, cacheKey("flashcards", targetLang), material.pdf_url);
    const cachedGlossary = getCachedAiContent(material.id, cacheKey("glossary", targetLang), material.pdf_url);
    const cachedFormula = getCachedAiContent(material.id, cacheKey("formula", targetLang), material.pdf_url);
    const cachedPlan = getCachedAiContent(material.id, cacheKey("plan", targetLang), material.pdf_url);
    const cachedChat = getCachedAiContent(material.id, "chat", material.pdf_url);

    setFullExplanation(cachedFull || "");

    setSummaryRaw(cachedSummary || "");
    setSummaryData(cachedSummary ? parseSummaryResult(cachedSummary) : null);

    setExplainRaw(cachedExplain || "");
    setExplainData(cachedExplain ? parseExplainResult(cachedExplain) : null);

    if (cachedQuiz) {
      setQuizQuestions(parseQuizResult(cachedQuiz));
    } else {
      setQuizQuestions([]);
    }
    setUserAnswers({});
    setShowExplanations({});
    setQuizOnlyWrong(false);

    setFlashcardsData(cachedFlashcards ? parseFlashcardsResult(cachedFlashcards) : null);
    setGlossaryData(cachedGlossary ? parseGlossaryResult(cachedGlossary) : null);
    setFormulaData(cachedFormula ? parseFormulaResult(cachedFormula) : null);
    setPlanData(cachedPlan ? parseLecturePlanResult(cachedPlan) : null);
    setDayBlockResults({});

    if (cachedChat) {
      try {
        const parsed = JSON.parse(cachedChat);
        if (Array.isArray(parsed)) setChatMessages(parsed);
      } catch {}
    } else {
      setChatMessages([]);
    }

    return Boolean(cachedFull);
  };

  // Ensure PDF text is extracted once per open
  const ensurePdfExtracted = async (): Promise<ExtractedPdfDocument | null> => {
    if (!material.pdf_url) return null;
    if (pdfDoc && (pdfDoc.pageCount > 0 || pdfDoc.hasText)) return pdfDoc;
    setIsExtractingPdf(true);
    try {
      const extracted = await extractPdfFromUrl(material.pdf_url);
      setPdfDoc(extracted);
      if (extracted.pageCount > 0) setTotalPdfPages(extracted.pageCount);
      return extracted;
    } finally {
      setIsExtractingPdf(false);
    }
  };

  const handlePauseGeneration = () => {
    abortGenerationRef.current = true;
    setGenerationProgress((prev) => ({ ...prev, isActive: false }));
    setLoading(false);
    toast.info(
      lang === "ar"
        ? "تم إيقاف الشرح مؤقتاً والاحتفاظ بكافة السلايدات المشروحة حتى الآن ⏸️"
        : "Paused generation, all completed slides preserved ⏸️"
    );
  };

  // Load cached content & extract PDF text on open
  useEffect(() => {
    if (!open) {
      abortGenerationRef.current = true;
      setGenerationProgress((prev) => ({ ...prev, isActive: false }));
      return;
    }

    const currentConfig = getAiProvidersConfig();
    if (currentConfig.preferredProvider) {
      setSelectedProvider(currentConfig.preferredProvider as any);
    }

    const hasCachedFull = hydrateFromCache(studyLang);
    setIsFromCache(hasCachedFull);

    // Start real PDF.js extraction right away
    let cancelled = false;
    const init = async () => {
      let extracted: ExtractedPdfDocument | null = null;
      if (material.pdf_url) {
        setIsExtractingPdf(true);
        try {
          extracted = await extractPdfFromUrl(material.pdf_url);
          if (!cancelled) {
            setPdfDoc(extracted);
            if (extracted.pageCount > 0) setTotalPdfPages(extracted.pageCount);
          }
        } finally {
          if (!cancelled) setIsExtractingPdf(false);
        }
      }

      if (!cancelled && !hasCachedFull && hasGeminiApiKey() && activeTab === "full_explain") {
        handleGenerate("full_explain", false, undefined, extracted, studyLang);
      }
    };
    init();

    return () => {
      cancelled = true;
    };
  }, [open, material.id, material.pdf_url]);

  // Auto-scroll chat
  useEffect(() => {
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, isChatLoading, activeTab]);

  // Switch Study Language (ar | mix | en)
  const handleSwitchStudyLang = (nextLang: StudyLang) => {
    if (nextLang === studyLang) return;
    playClickSfx();
    setStudyLang(nextLang);
    saveStoredStudyLang(nextLang);
    setIsEditingFullExplanation(false);
    setIsEditingSummary(false);
    setIsEditingExplanation(false);
    const hasCached = hydrateFromCache(nextLang);
    setIsFromCache(hasCached);
    toast.info(
      lang === "ar"
        ? `تم تغيير لغة الشرح إلى: ${nextLang === "mix" ? "عربي + مصطلحات EN" : nextLang === "ar" ? "عربي بالكامل" : "English"}`
        : `Study language set to: ${nextLang.toUpperCase()}`
    );
  };

  // Slide Parsing from Full Explanation
  const parsedSlides = useMemo(() => {
    const text = isEditingFullExplanation ? editedFullExplanation : fullExplanation;
    if (!text) return [];

    const slideRegex = /(?=##\s+(?:📄\s*)?(?:السلايد|شريحة|صفحة|Slide)\s*\d+)/i;
    let chunks = text.split(slideRegex).filter((c) => c.trim().length > 0);

    if (chunks.length <= 1) {
      const genericRegex = /(?=##\s+)/;
      const genericChunks = text.split(genericRegex).filter((c) => c.trim().length > 0);
      if (genericChunks.length > 1) {
        chunks = genericChunks;
      }
    }

    const rawList = chunks.map((chunk, idx) => {
      const lines = chunk.trim().split("\n");
      const headerLine = lines[0].replace(/^##\s+/, "").trim();
      const numMatch = headerLine.match(/\d+/);
      const isExplicitSlide = /(?:السلايد|شريحة|صفحة|Slide)\s*\d+/i.test(headerLine);
      const isIntro = idx === 0 && !isExplicitSlide;
      const slideNum = isExplicitSlide && numMatch ? parseInt(numMatch[0], 10) : idx + 1;
      const displayLabel = isIntro ? (lang === "ar" ? "مقدمة" : "Intro") : `${slideNum}`;

      return {
        id: idx,
        slideNum,
        displayLabel,
        isIntro,
        title:
          headerLine ||
          (isIntro
            ? lang === "ar"
              ? "مقدمة المحاضرة"
              : "Lecture Intro"
            : lang === "ar"
            ? `السلايد ${slideNum}`
            : `Slide ${slideNum}`),
        content: chunk.trim(),
      };
    });

    const seen = new Set<string>();
    const deduplicated: typeof rawList = [];
    for (const item of rawList) {
      const key = item.isIntro ? "intro" : `slide_${item.slideNum}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduplicated.push(item);
      }
    }
    return deduplicated;
  }, [fullExplanation, editedFullExplanation, isEditingFullExplanation, lang]);

  const filteredSlides = useMemo(() => {
    if (!slideSearchQuery.trim()) return parsedSlides;
    const q = slideSearchQuery.toLowerCase();
    return parsedSlides.filter(
      (s) => s.title.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
    );
  }, [parsedSlides, slideSearchQuery]);

  const currentSlide = parsedSlides[currentSlideIndex] || parsedSlides[0];

  // Unified Follow-Up Handler: jumps to Chat with structured JSON context and sends the prompt immediately!
  const handleTriggerFollowUp = (promptText: string, contextJson: string, label?: string) => {
    setChatContextJson(contextJson);
    setChatContextLabel(label || (lang === "ar" ? "النتيجة الحالية" : "Current Result"));
    setActiveTab("chat");
    executeChatMessage(promptText, contextJson, false);
  };

  const handleAskAboutSlide = (slide: typeof currentSlide) => {
    if (!slide) return;
    playClickSfx();
    setChatContextJson(slide.content);
    setChatContextLabel(slide.title);
    setActiveTab("chat");
    setChatInput(
      lang === "ar"
        ? `اشرحلي السلايد رقم ${slide.slideNum} (${slide.title}) بتفصيل أكتر ومثال عملي`
        : `Explain Slide ${slide.slideNum} (${slide.title}) in more detail with a practical example`
    );
  };

  // Main Generation Handler across ALL Study Modes
  const handleGenerate = async (
    type: TabType,
    forceRefresh = false,
    startFromSlide?: number,
    preExtractedDoc?: ExtractedPdfDocument | null,
    overrideLang?: StudyLang,
    customPlanDays?: number
  ) => {
    if (type === "chat" || type === "external") return;
    const targetLang = overrideLang || studyLang;

    if (!hasGeminiApiKey()) {
      setShowKeyDialog(true);
      return;
    }

    const effectiveDays = customPlanDays ?? planDays;

    // Check cache first unless forced or resuming
    if (!forceRefresh && !startFromSlide) {
      const cached = getCachedAiContent(material.id, cacheKey(type, targetLang), material.pdf_url);
      if (cached) {
        if (type === "full_explain") setFullExplanation(cached);
        if (type === "summary") {
          setSummaryRaw(cached);
          setSummaryData(parseSummaryResult(cached));
        }
        if (type === "explain") {
          setExplainRaw(cached);
          setExplainData(parseExplainResult(cached));
        }
        if (type === "quiz") {
          setQuizQuestions(parseQuizResult(cached));
        }
        if (type === "flashcards") setFlashcardsData(parseFlashcardsResult(cached));
        if (type === "glossary") setGlossaryData(parseGlossaryResult(cached));
        if (type === "formula") setFormulaData(parseFormulaResult(cached));
        if (type === "plan") setPlanData(parseLecturePlanResult(cached));
        setIsFromCache(true);
        return;
      }
    }

    setLoading(true);
    setIsFromCache(false);

    try {
      const extracted = preExtractedDoc !== undefined ? preExtractedDoc : await ensurePdfExtracted();
      const fullPdfText = formatPdfFullText(extracted, 42000);
      const detectedSlides = extracted?.pageCount || totalPdfPages;
      if (detectedSlides > 0 && detectedSlides !== totalPdfPages) {
        setTotalPdfPages(detectedSlides);
      }

      // === MODE 0: FULL SLIDE-BY-SLIDE EXPLANATION ===
      if (type === "full_explain") {
        if (detectedSlides > 6) {
          const BATCH_SIZE = 5;
          const initialStart = startFromSlide && startFromSlide > 1 ? startFromSlide : 1;
          const batches: { start: number; end: number }[] = [];
          for (let s = initialStart; s <= detectedSlides; s += BATCH_SIZE) {
            batches.push({
              start: s,
              end: Math.min(s + BATCH_SIZE - 1, detectedSlides),
            });
          }

          abortGenerationRef.current = false;
          let accumulatedText = startFromSlide && startFromSlide > 1 ? fullExplanation : "";
          if (!startFromSlide || startFromSlide <= 1) {
            setFullExplanation("");
          }

          setGenerationProgress({
            isActive: true,
            currentSlide: initialStart - 1,
            totalSlides: detectedSlides,
            currentBatch: 0,
            totalBatches: batches.length,
          });

          for (let i = 0; i < batches.length; i++) {
            if (abortGenerationRef.current) break;

            const { start, end } = batches[i];
            setGenerationProgress({
              isActive: true,
              currentSlide: start - 1,
              totalSlides: detectedSlides,
              currentBatch: i + 1,
              totalBatches: batches.length,
            });

            const batchPdfText = formatPdfPagesRange(extracted, start, end, 32000);
            const batchPrompt = buildFullSlideBatchPrompt({
              title: material.title,
              courseName: course?.name,
              start,
              end,
              totalSlides: detectedSlides,
              studyLang: targetLang,
            });

            const batchRes = await callGeminiApiWithMeta({
              prompt: batchPrompt,
              pdfUrl: material.pdf_url,
              pdfText: batchPdfText || fullPdfText,
              listContent: material.list_content,
              mode: "full_explain",
              skipPdfDownload: Boolean(batchPdfText && !extracted?.isScannedLikely),
              maxOutputTokens: 8192,
            });

            if (abortGenerationRef.current) break;

            if (batchRes.model) setLastModelUsed(batchRes.model);
            accumulatedText = accumulatedText
              ? `${accumulatedText.trim()}\n\n${batchRes.text.trim()}`
              : batchRes.text.trim();

            setFullExplanation(accumulatedText);
            setCachedAiContent(material.id, cacheKey("full_explain", targetLang), accumulatedText, material.pdf_url);
            setLoading(false);

            setGenerationProgress((prev) => ({
              ...prev,
              currentSlide: end,
            }));
          }

          if (!abortGenerationRef.current) {
            setGenerationProgress({
              isActive: false,
              currentSlide: detectedSlides,
              totalSlides: detectedSlides,
              currentBatch: batches.length,
              totalBatches: batches.length,
            });
            toast.success(
              lang === "ar"
                ? `تم شرح كافة الـ (${detectedSlides}) سلايد بنجاح! 🚀`
                : `All (${detectedSlides}) slides explained successfully! 🚀`
            );
          }
          return;
        }

        // Single-shot full explanation (<= 6 slides or non-PDF text material)
        const prompt = buildFullLectureSinglePrompt({
          title: material.title,
          courseName: course?.name,
          detectedSlides,
          studyLang: targetLang,
        });

        const res = await callGeminiApiWithMeta({
          prompt,
          pdfUrl: material.pdf_url,
          pdfText: fullPdfText,
          listContent: material.list_content,
          mode: "full_explain",
          skipPdfDownload: Boolean(fullPdfText && !extracted?.isScannedLikely),
          maxOutputTokens: 8192,
        });

        if (res.model) setLastModelUsed(res.model);
        setFullExplanation(res.text);
        setCachedAiContent(material.id, cacheKey("full_explain", targetLang), res.text, material.pdf_url);
        toast.success(lang === "ar" ? "تم توليد الشرح بنجاح ✨" : "Generated successfully ✨");
        return;
      }

      // === STRUCTURED MODES: summary | explain | quiz | flashcards | glossary | formula | plan ===
      const { rawText, meta } = await generateStructuredStudyMode({
        mode: type,
        title: material.title,
        courseName: course?.name,
        studyLang: targetLang,
        pdfUrl: material.pdf_url,
        pdfText: fullPdfText,
        listContent: material.list_content,
        days: effectiveDays,
      });

      if (meta.model) setLastModelUsed(meta.model);

      if (type === "summary") {
        const parsed = parseSummaryResult(rawText);
        const toStore = parsed ? JSON.stringify(parsed) : rawText;
        setSummaryRaw(toStore);
        setSummaryData(parsed);
        setCachedAiContent(material.id, cacheKey("summary", targetLang), toStore, material.pdf_url);
      } else if (type === "explain") {
        const parsed = parseExplainResult(rawText);
        const toStore = parsed ? JSON.stringify(parsed) : rawText;
        setExplainRaw(toStore);
        setExplainData(parsed);
        setCachedAiContent(material.id, cacheKey("explain", targetLang), toStore, material.pdf_url);
      } else if (type === "quiz") {
        const parsed = parseQuizResult(rawText);
        if (parsed.length === 0) {
          throw new Error(lang === "ar" ? "تعذر تنسيق الأسئلة، اضغط إعادة المحاولة" : "Failed to parse quiz JSON");
        }
        setQuizQuestions(parsed);
        setUserAnswers({});
        setShowExplanations({});
        setQuizOnlyWrong(false);
        setCachedAiContent(material.id, cacheKey("quiz", targetLang), rawText, material.pdf_url);
      } else if (type === "flashcards") {
        const parsed = parseFlashcardsResult(rawText);
        if (!parsed) {
          throw new Error(lang === "ar" ? "تعذر تنسيق الفلاش كاردز، حاول مرة أخرى" : "Failed to parse flashcards");
        }
        setFlashcardsData(parsed);
        setCachedAiContent(material.id, cacheKey("flashcards", targetLang), JSON.stringify(parsed), material.pdf_url);
      } else if (type === "glossary") {
        const parsed = parseGlossaryResult(rawText);
        if (!parsed) {
          throw new Error(lang === "ar" ? "تعذر تنسيق القاموس، حاول مرة أخرى" : "Failed to parse glossary");
        }
        setGlossaryData(parsed);
        setCachedAiContent(material.id, cacheKey("glossary", targetLang), JSON.stringify(parsed), material.pdf_url);
      } else if (type === "formula") {
        const parsed = parseFormulaResult(rawText);
        if (!parsed) {
          throw new Error(lang === "ar" ? "تعذر تنسيق ورقة القوانين، حاول مرة أخرى" : "Failed to parse formulas");
        }
        setFormulaData(parsed);
        setCachedAiContent(material.id, cacheKey("formula", targetLang), JSON.stringify(parsed), material.pdf_url);
      } else if (type === "plan") {
        const parsed = parseLecturePlanResult(rawText);
        if (!parsed) {
          throw new Error(lang === "ar" ? "تعذر تنسيق خطة المذاكرة، حاول مرة أخرى" : "Failed to parse study plan");
        }
        setPlanData(parsed);
        setDayBlockResults({});
        setCachedAiContent(material.id, cacheKey("plan", targetLang), JSON.stringify(parsed), material.pdf_url);
      }

      toast.success(lang === "ar" ? "تم التوليد بنجاح ✨" : "Generated successfully ✨");
    } catch (err: any) {
      console.error("AI Generation error:", err);
      if (err.message === "RATE_LIMIT_EXCEEDED") {
        toast.error(
          lang === "ar"
            ? "تم الوصول للحد الأقصى لطلبات اليوم في الـ API. يمكنك استخدام تبويب 'النماذج الخارجية' مجاناً!"
            : "Rate limit reached. Try the External Models tab!"
        );
        setActiveTab("external");
      } else if (err.message === "INVALID_API_KEY" || err.message === "NO_API_KEY") {
        toast.error(lang === "ar" ? "مفتاح الـ API غير صالح، يرجى التحقق منه" : "Invalid API key");
        setShowKeyDialog(true);
      } else if (err?.message?.includes("fetch") || err?.message?.includes("NetworkError")) {
        toast.error(
          lang === "ar"
            ? "تعذر الاتصال بالذكاء الاصطناعي بسبب الشبكة. يمكنك استخدام تبويب 'النماذج الخارجية' مجاناً!"
            : "Network issue connecting to AI. Try External Models!"
        );
      } else {
        toast.error(err?.message || (lang === "ar" ? "حدث خطأ أثناء الاتصال بالذكاء الاصطناعي" : "AI generation failed"));
      }
    } finally {
      setLoading(false);
      setGenerationProgress((prev) => ({ ...prev, isActive: false }));
    }
  };

  // Explain a single day/session block inside Lecture Plan (/api/block equivalent)
  const handleExplainPlanDay = async (dayIdx: number, focus: string, tasks: string[]) => {
    if (!hasGeminiApiKey()) {
      setShowKeyDialog(true);
      return;
    }
    playClickSfx();
    setExplainingDayIdx(dayIdx);
    try {
      const extracted = await ensurePdfExtracted();
      const fullPdfText = formatPdfFullText(extracted, 38000);
      const { result, meta } = await generateSessionBlockExplanation({
        subject: material.title,
        focus: `${focus} (${tasks.join(" • ")})`,
        minutes: 45,
        studyLang,
        pdfUrl: material.pdf_url,
        pdfText: fullPdfText,
        listContent: material.list_content,
      });
      if (meta.model) setLastModelUsed(meta.model);
      setDayBlockResults((prev) => ({ ...prev, [dayIdx]: result }));
      toast.success(lang === "ar" ? "تم شرح جزء اليوم بنجاح ✨" : "Day focus explained ✨");
    } catch (err: any) {
      toast.error(err?.message || (lang === "ar" ? "تعذر شرح الجزء" : "Failed to explain block"));
    } finally {
      setExplainingDayIdx(null);
    }
  };

  // Execute Chat / Structured Ask message
  const executeChatMessage = async (
    questionText: string,
    explicitContext?: string,
    useStructuredAsk = false
  ) => {
    const cleanQ = questionText.trim();
    if (!cleanQ || isChatLoading) return;

    if (!hasGeminiApiKey()) {
      setShowKeyDialog(true);
      return;
    }

    setChatInput("");
    const prevHistory = chatMessages;
    const newHistory: ChatMessageItem[] = [...prevHistory, { role: "user", text: cleanQ }];
    setChatMessages(newHistory);
    setCachedAiContent(material.id, "chat", JSON.stringify(newHistory), material.pdf_url);
    setIsChatLoading(true);

    try {
      const extracted = await ensurePdfExtracted();
      const fullPdfText = formatPdfFullText(extracted, 35000);

      // Determine best context: explicit > active chatContext > latest generated summary/explanation
      const fallbackContext =
        explicitContext ||
        chatContextJson ||
        (summaryData ? JSON.stringify(summaryData) : "") ||
        (explainData ? JSON.stringify(explainData) : "") ||
        fullExplanation.slice(0, 5000);

      if (useStructuredAsk && prevHistory.length === 0) {
        // First standalone lecture question uses structured `ask` mode ({ answer, related })
        const { rawText, meta } = await generateStructuredStudyMode({
          mode: "ask",
          title: material.title,
          courseName: course?.name,
          studyLang,
          pdfUrl: material.pdf_url,
          pdfText: fullPdfText,
          listContent: material.list_content,
          question: cleanQ,
        });
        if (meta.model) setLastModelUsed(meta.model);
        const parsed = parseAskResult(rawText);
        const updatedHistory: ChatMessageItem[] = [
          ...newHistory,
          { role: "model", text: parsed.answer, related: parsed.related },
        ];
        setChatMessages(updatedHistory);
        setCachedAiContent(material.id, "chat", JSON.stringify(updatedHistory), material.pdf_url);
      } else {
        const res = await sendFollowUpChat({
          contextJsonOrText: fallbackContext,
          history: prevHistory.map((m) => ({ role: m.role, text: m.text })),
          message: cleanQ,
          studyLang,
          lectureTitle: material.title,
          courseName: course?.name,
          pdfUrl: material.pdf_url,
          pdfText: fullPdfText,
          listContent: material.list_content,
        });
        if (res.model) setLastModelUsed(res.model);
        const updatedHistory: ChatMessageItem[] = [...newHistory, { role: "model", text: res.text }];
        setChatMessages(updatedHistory);
        setCachedAiContent(material.id, "chat", JSON.stringify(updatedHistory), material.pdf_url);
      }
    } catch (err: any) {
      console.error("Chat error:", err);
      const errorHistory: ChatMessageItem[] = [
        ...newHistory,
        {
          role: "model",
          text:
            lang === "ar"
              ? "عذراً، حدث بطء في الاتصال أثناء الإجابة. يمكنك إعادة إرسال السؤال أو استخدام تبويب 'النماذج الخارجية' مجاناً."
              : "Could not get an answer due to network timeout. Please retry or try External Models.",
        },
      ];
      setChatMessages(errorHistory);
      setCachedAiContent(material.id, "chat", JSON.stringify(errorHistory), material.pdf_url);
      toast.error(lang === "ar" ? "تعذر الرد، يرجى إعادة المحاولة" : "Failed to get AI answer");
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeChatMessage(chatInput, undefined, chatMessages.length === 0 && !chatContextJson);
  };

  const handleClearChat = () => {
    playClickSfx();
    setChatMessages([]);
    setChatContextJson("");
    setChatContextLabel("");
    setCachedAiContent(material.id, "chat", "[]", material.pdf_url);
    toast.success(lang === "ar" ? "تم مسح المحادثة وبدء جلسة جديدة ✨" : "Chat cleared ✨");
  };

  const handleCopy = (text: string) => {
    playClickSfx();
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success(lang === "ar" ? "تم نسخ المحتوى بنجاح 📋" : "Content copied 📋");
    setTimeout(() => setCopied(false), 2000);
  };

  // Summary / Explain Markdown helpers for Edit & Export
  const summaryMarkdownText = useMemo(
    () => (summaryData ? summaryToMarkdown(summaryData) : summaryRaw),
    [summaryData, summaryRaw]
  );
  const explainMarkdownText = useMemo(
    () => (explainData ? explainToMarkdown(explainData) : explainRaw),
    [explainData, explainRaw]
  );

  // Edit Handlers
  const handleStartEditFullExplanation = () => {
    playClickSfx();
    setEditedFullExplanation(fullExplanation);
    setIsEditingFullExplanation(true);
  };
  const handleSaveFullExplanation = () => {
    playClickSfx();
    setFullExplanation(editedFullExplanation);
    setCachedAiContent(material.id, cacheKey("full_explain"), editedFullExplanation, material.pdf_url);
    setIsEditingFullExplanation(false);
    toast.success(lang === "ar" ? "تم حفظ التعديلات بنجاح ✨" : "Edits saved ✨");
  };

  const handleStartEditSummary = () => {
    playClickSfx();
    setEditedSummary(summaryMarkdownText);
    setIsEditingSummary(true);
  };
  const handleSaveSummary = () => {
    playClickSfx();
    setSummaryRaw(editedSummary);
    setSummaryData(null);
    setCachedAiContent(material.id, cacheKey("summary"), editedSummary, material.pdf_url);
    setIsEditingSummary(false);
    toast.success(lang === "ar" ? "تم حفظ التعديلات بنجاح ✨" : "Edits saved ✨");
  };

  const handleStartEditExplanation = () => {
    playClickSfx();
    setEditedExplanation(explainMarkdownText);
    setIsEditingExplanation(true);
  };
  const handleSaveExplanation = () => {
    playClickSfx();
    setExplainRaw(editedExplanation);
    setExplainData(null);
    setCachedAiContent(material.id, cacheKey("explain"), editedExplanation, material.pdf_url);
    setIsEditingExplanation(false);
    toast.success(lang === "ar" ? "تم حفظ التعديلات بنجاح ✨" : "Edits saved ✨");
  };

  // Provider Dialog Handlers (ALL existing providers preserved!)
  const handleSelectProvider = (prov: "auto" | "groq" | "gemini" | "cerebras" | "openrouter") => {
    playClickSfx();
    setSelectedProvider(prov);
    let keyToUse = "";
    if (prov === "groq") keyToUse = DEFAULT_GROQ_KEY;
    else if (prov === "gemini") keyToUse = DEFAULT_GEMINI_KEY;
    else if (prov === "cerebras") keyToUse = DEFAULT_CEREBRAS_KEY;
    else if (prov === "openrouter") keyToUse = DEFAULT_OPENROUTER_KEY;
    else keyToUse = DEFAULT_GEMINI_KEY || DEFAULT_GROQ_KEY;
    setInputKey(keyToUse);

    const providerNameMap: Record<string, string> = {
      auto: lang === "ar" ? "التبديل التلقائي الذكي" : "Smart Auto Rotation",
      groq: "Groq Cloud (120B)",
      gemini: "Google Gemini (Gemini 3.8 Flash)",
      cerebras: "Cerebras Cloud (120B)",
      openrouter: "OpenRouter (Nemotron)",
    };
    toast.success(
      lang === "ar"
        ? `تم تعليم نموذج [${providerNameMap[prov] || prov}] ووضع المفتاح الافتراضي الخاص بك تلقائياً! ✅`
        : `Selected [${providerNameMap[prov] || prov}] with default key applied! ✅`
    );
  };

  const handleResetToDefaultKey = () => {
    playClickSfx();
    if (selectedProvider === "groq") setInputKey(DEFAULT_GROQ_KEY);
    else if (selectedProvider === "cerebras") setInputKey(DEFAULT_CEREBRAS_KEY);
    else if (selectedProvider === "openrouter") setInputKey(DEFAULT_OPENROUTER_KEY);
    else setInputKey(DEFAULT_GEMINI_KEY);
    toast.success(lang === "ar" ? "تم وضع المفتاح الافتراضي الخاص بك لهذا النموذج بنجاح ✅" : "Default admin key applied ✅");
  };

  const handleSaveApiKey = () => {
    const cleanKey = inputKey.trim();
    saveAiProvidersConfig({
      preferredProvider: selectedProvider,
      ...(selectedProvider === "groq" || cleanKey.startsWith("gsk_") ? { groqKey: cleanKey || DEFAULT_GROQ_KEY } : {}),
      ...(selectedProvider === "cerebras" || cleanKey.startsWith("csk-") ? { cerebrasKey: cleanKey || DEFAULT_CEREBRAS_KEY } : {}),
      ...(selectedProvider === "openrouter" || cleanKey.startsWith("sk-or-") ? { openRouterKey: cleanKey || DEFAULT_OPENROUTER_KEY } : {}),
      ...(selectedProvider === "gemini" ||
      selectedProvider === "auto" ||
      (!cleanKey.startsWith("gsk_") && !cleanKey.startsWith("csk-") && !cleanKey.startsWith("sk-or-"))
        ? { geminiKeys: cleanKey ? [cleanKey, ...DEFAULT_GEMINI_KEYS] : DEFAULT_GEMINI_KEYS }
        : {}),
    });

    if (cleanKey && !cleanKey.startsWith("gsk_") && !cleanKey.startsWith("csk-") && !cleanKey.startsWith("sk-or-")) {
      setGeminiApiKey(cleanKey);
    }

    setShowKeyDialog(false);
    const providerNameMap: Record<string, string> = {
      auto: lang === "ar" ? "التبديل التلقائي الذكي بين الجميع" : "Smart Auto Rotation",
      groq: "Groq Cloud (120B)",
      gemini: "Google Gemini (Gemini 3.8 Flash)",
      cerebras: "Cerebras Cloud (120B)",
      openrouter: "OpenRouter (Nemotron)",
    };
    toast.success(
      lang === "ar"
        ? `تم حفظ وتفعيل نموذج [${providerNameMap[selectedProvider] || selectedProvider}] والمفتاح بنجاح! ✨`
        : `Provider [${selectedProvider}] activated! ✨`
    );
    if (activeTab !== "chat" && activeTab !== "external") {
      handleGenerate(activeTab, true);
    }
  };

  const externalModels = getExternalModelUrls({
    title: material.title,
    courseName: course?.name,
    pdfUrl: material.pdf_url,
  });

  const handleLaunchExternal = (model: (typeof externalModels)[0]) => {
    playClickSfx();
    navigator.clipboard.writeText(model.prompt);
    toast.success(
      lang === "ar"
        ? `تم نسخ البرومبت ورابط المحاضرة! جاري فتح ${model.name}...`
        : `Prompt copied! Opening ${model.name}...`
    );
    window.open(model.url, "_blank", "noopener,noreferrer");
  };

  // Quiz score stats
  const quizAnsweredCount = Object.keys(userAnswers).length;
  const quizCorrectCount = quizQuestions.reduce(
    (sum, q, idx) => sum + (userAnswers[idx] === q.correctIndex ? 1 : 0),
    0
  );
  const visibleQuizEntries = useMemo(() => {
    return quizQuestions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q, idx }) => {
        if (!quizOnlyWrong) return true;
        return typeof userAnswers[idx] === "number" && userAnswers[idx] !== q.correctIndex;
      });
  }, [quizQuestions, userAnswers, quizOnlyWrong]);

  const navTabs: { id: TabType; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }[] = [
    {
      id: "full_explain",
      label: lang === "ar" ? "سلايد بسلايد" : "Slide-by-Slide",
      icon: Layers,
      badge: lang === "ar" ? "شامل" : "Full",
    },
    { id: "summary", label: lang === "ar" ? "ملخص" : "Summary", icon: BookOpen },
    { id: "explain", label: lang === "ar" ? "اشرح ببساطة" : "Simple Explain", icon: Sparkles },
    { id: "quiz", label: lang === "ar" ? "اختبار" : "Quiz", icon: HelpCircle },
    { id: "flashcards", label: lang === "ar" ? "فلاش كاردز" : "Flashcards", icon: CreditCard },
    { id: "glossary", label: lang === "ar" ? "قاموس" : "Glossary", icon: BookMarked },
    { id: "formula", label: lang === "ar" ? "ورقة قوانين" : "Formulas", icon: Sigma },
    { id: "plan", label: lang === "ar" ? "جدول مذاكرة" : "Study Plan", icon: CalendarDays },
    { id: "chat", label: lang === "ar" ? "اسأل / شات" : "Ask / Chat", icon: MessageSquare },
    { id: "external", label: lang === "ar" ? "النماذج الخارجية" : "External AI", icon: ExternalLink },
  ];

  const handleTabClick = (tabId: TabType) => {
    playClickSfx();
    setActiveTab(tabId);
    const isEmpty =
      (tabId === "full_explain" && !fullExplanation) ||
      (tabId === "summary" && !summaryRaw) ||
      (tabId === "explain" && !explainRaw) ||
      (tabId === "quiz" && quizQuestions.length === 0) ||
      (tabId === "flashcards" && !flashcardsData) ||
      (tabId === "glossary" && !glossaryData) ||
      (tabId === "formula" && !formulaData) ||
      (tabId === "plan" && !planData);

    if (isEmpty) {
      handleGenerate(tabId);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={
            isFullscreen
              ? "!fixed !top-0 !left-0 !right-0 !bottom-0 !translate-x-0 !translate-y-0 !w-screen !h-[100dvh] !max-w-none !max-h-none !rounded-none flex flex-col p-0 overflow-hidden bg-background text-foreground border-none shadow-none z-[70] transition-all duration-200"
              : "max-w-5xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background text-foreground border-border/60 shadow-2xl rounded-2xl z-[70] transition-all duration-200"
          }
        >
          {/* Header */}
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border/40 bg-secondary/30 ltr:pr-12 rtl:pl-12">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-sm shrink-0">
                    <Sparkles className="w-4 h-4 text-primary animate-pulse" />
                  </div>
                  <DialogTitle className="font-display font-bold text-base sm:text-xl text-foreground truncate">
                    {lang === "ar" ? "مساعد المذاكرة الذكي (AI Study)" : "AI Lecture Study & Explainer"}
                  </DialogTitle>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="truncate max-w-md">
                    {course?.name ? `${course.name} — ` : ""}
                    <span className="font-medium text-foreground">{material.title}</span>
                  </span>
                  {isExtractingPdf && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      {lang === "ar" ? "جاري قراءة الـ PDF..." : "Reading PDF..."}
                    </span>
                  )}
                  {!isExtractingPdf && pdfDoc?.hasText && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      ✓ {lang === "ar" ? `تم استخراج ${pdfDoc.pageCount} صفحة لكل النماذج` : `${pdfDoc.pageCount} pages indexed`}
                    </span>
                  )}
                  {lastModelUsed && (
                    <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border/50">
                      {lastModelUsed}
                    </span>
                  )}
                </div>
              </div>

              {/* Right Controls: Study Lang, Cached, Multi-Plan, API Key, Fullscreen */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {/* Study Language Toggle: ar | mix | en */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-background/70 border border-border/60 text-[11px]"
                  title={lang === "ar" ? "لغة الشرح والملخصات" : "AI Output Language"}
                >
                  {(
                    [
                      { id: "mix", label: lang === "ar" ? "عربي+EN" : "Mix" },
                      { id: "ar", label: "عربي" },
                      { id: "en", label: "EN" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSwitchStudyLang(item.id)}
                      className={`px-2 py-1 rounded-md font-semibold transition-all ${
                        studyLang === item.id
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {isFromCache && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    <Zap className="w-3 h-3" />
                    {lang === "ar" ? "محفوظ (0ms)" : "Cached"}
                  </span>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    playClickSfx();
                    setShowMultiPlanner(true);
                  }}
                  className="h-8 text-xs gap-1.5 bg-background/50 border-border/50"
                  title={lang === "ar" ? "جدول مذاكرة لأكثر من مادة" : "Multi-Subject Study Planner"}
                >
                  <CalendarRange className="w-3.5 h-3.5 text-primary" />
                  <span className="hidden md:inline">{lang === "ar" ? "جدول عدة مواد" : "Multi-Plan"}</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowKeyDialog(true)}
                  className="h-8 text-xs gap-1.5 bg-background/50 border-border/50"
                  title={lang === "ar" ? "إعدادات النماذج ومفاتيح API" : "AI Provider & API Settings"}
                >
                  <Key className="w-3.5 h-3.5 text-primary" />
                  <span className="hidden sm:inline">
                    {hasGeminiApiKey() ? (lang === "ar" ? "النماذج / API" : "Models") : (lang === "ar" ? "إدخال API" : "Set Key")}
                  </span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    playClickSfx();
                    setIsFullscreen((prev) => !prev);
                  }}
                  className="h-8 text-xs gap-1.5 bg-background/50 border-border/50 hover:bg-secondary"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5 text-primary" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-primary" />
                  )}
                  <span className="hidden sm:inline">
                    {isFullscreen ? (lang === "ar" ? "تصغير" : "Exit") : (lang === "ar" ? "ملء الشاشة" : "Full")}
                  </span>
                </Button>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pt-3 scrollbar-hide">
              {navTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabClick(tab.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                      isActive
                        ? "bg-primary text-primary-foreground shadow-md scale-[1.02]"
                        : "bg-secondary/60 text-muted-foreground hover:text-foreground hover:bg-secondary"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    {tab.badge && (
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                          isActive ? "bg-white/20 text-white" : "bg-primary/15 text-primary"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </DialogHeader>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* Banner if no API key */}
            {!hasGeminiApiKey() && activeTab !== "external" && (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-500">
                    {lang === "ar"
                      ? "💡 يمكنك تفعيل الشرح الفوري الداخلي أو استخدام النماذج الخارجية مباشرة!"
                      : "💡 Enable in-app AI or use external models directly!"}
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {lang === "ar"
                      ? "أدخل مفتاح API أو اختر النموذج من الإعدادات، أو استخدم تبويب 'النماذج الخارجية' مجاناً."
                      : "Configure an API key in settings or switch to External Models."}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button size="sm" variant="default" onClick={() => setShowKeyDialog(true)} className="h-7 text-xs">
                    {lang === "ar" ? "إدخال المفتاح" : "Set Key"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab("external")} className="h-7 text-xs">
                    {lang === "ar" ? "النماذج الخارجية" : "External"}
                  </Button>
                </div>
              </div>
            )}

            {/* ====================================================================
                TAB 0: FULL SLIDE-BY-SLIDE EXPLANATION
            ==================================================================== */}
            {activeTab === "full_explain" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
                  <div className="space-y-0.5">
                    <h3 className="font-display font-bold text-sm sm:text-base flex items-center gap-2 text-foreground">
                      <Layers className="w-4 h-4 text-primary" />
                      <span>{lang === "ar" ? "شرح المحاضرة بالكامل (سلايد بسلايد)" : "Full Lecture (Slide-by-Slide)"}</span>
                      {totalPdfPages > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                          {lang === "ar" ? `${totalPdfPages} سلايد` : `${totalPdfPages} Slides`}
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar"
                        ? "شرح ذكي ومرن لكل سلايد بدون حشو متكرر — مع المعادلات والأكواد ونقاط الامتحان"
                        : "Clean, adaptive slide-by-slide breakdown with formulas, code, and exam points"}
                    </p>
                  </div>

                  {fullExplanation && !loading && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex items-center p-0.5 rounded-lg bg-secondary/80 border border-border/50 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSfx();
                            setSlideViewMode("slides");
                          }}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all font-medium ${
                            slideViewMode === "slides"
                              ? "bg-background text-foreground shadow-xs font-semibold"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Presentation className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? "سلايد بسلايد" : "Slides"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playClickSfx();
                            setSlideViewMode("continuous");
                          }}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all font-medium ${
                            slideViewMode === "continuous"
                              ? "bg-background text-foreground shadow-xs font-semibold"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? "عرض متتابع" : "Continuous"}</span>
                        </button>
                      </div>

                      {isEditingFullExplanation ? (
                        <>
                          <Button
                            size="sm"
                            variant="default"
                            onClick={handleSaveFullExplanation}
                            className="h-7 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "حفظ" : "Save"}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setIsEditingFullExplanation(false)}
                            className="h-7 text-xs gap-1"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "إلغاء" : "Cancel"}</span>
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleStartEditFullExplanation}
                          className="h-7 text-xs gap-1.5 bg-background border-border/60 hover:bg-secondary font-medium"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-primary" />
                          <span>{lang === "ar" ? "تعديل" : "Edit"}</span>
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          playClickSfx();
                          exportToWordDocument({
                            title: material.title,
                            courseName: course?.name,
                            content: isEditingFullExplanation ? editedFullExplanation : fullExplanation,
                            typeLabel: lang === "ar" ? "الشرح الكامل للمحاضرة" : "Full Lecture Explanation",
                          });
                          toast.success(lang === "ar" ? "جاري تنزيل ملف Word (.doc) 📄" : "Downloading Word 📄");
                        }}
                        className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 font-semibold"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Word</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          playClickSfx();
                          exportToPdfPrint({
                            title: material.title,
                            courseName: course?.name,
                            content: isEditingFullExplanation ? editedFullExplanation : fullExplanation,
                            typeLabel: lang === "ar" ? "الشرح الكامل للمحاضرة" : "Full Lecture Explanation",
                          });
                        }}
                        className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 font-semibold"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCopy(isEditingFullExplanation ? editedFullExplanation : fullExplanation)}
                        className="h-7 text-xs gap-1"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleGenerate("full_explain", true)}
                        disabled={loading}
                        className="h-7 text-xs gap-1"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                        <span>{lang === "ar" ? "إعادة الشرح" : "Regenerate"}</span>
                      </Button>
                    </div>
                  )}
                </div>

                {loading && parsedSlides.length === 0 ? (
                  <div className="py-20 text-center space-y-4">
                    <div className="relative w-16 h-16 mx-auto">
                      <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center animate-pulse">
                        <Layers className="w-8 h-8 text-primary" />
                      </div>
                      <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs animate-spin">
                        <Sparkles className="w-3 h-3" />
                      </div>
                    </div>
                    <div className="space-y-1.5 max-w-md mx-auto">
                      <p className="text-sm font-bold text-foreground">
                        {lang === "ar" ? "جاري قراءة وشرح المحاضرة سلايد بسلايد..." : "Analyzing lecture slide by slide..."}
                      </p>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {lang === "ar"
                          ? "يتم استخراج محتوى السلايدات بدقة وشرحها تدريجياً لتظهر لك فوراً ✨"
                          : "Extracting slides and generating clean explanations progressively..."}
                      </p>
                    </div>
                  </div>
                ) : fullExplanation ? (
                  isEditingFullExplanation ? (
                    <div className="space-y-3">
                      <Textarea
                        value={editedFullExplanation}
                        onChange={(e) => setEditedFullExplanation(e.target.value)}
                        className="w-full min-h-[380px] p-4 text-sm leading-relaxed font-sans bg-background border-border/80 focus:border-primary rounded-xl"
                        dir="rtl"
                      />
                      <div className="p-4 rounded-xl bg-secondary/20 border border-border/40 text-sm">
                        <FormattedAiText content={editedFullExplanation} />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {generationProgress.isActive && (
                        <motion.div
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-3 sm:p-4 rounded-xl bg-gradient-to-r from-primary/15 via-primary/10 to-transparent border border-primary/30 space-y-2.5 shadow-sm"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-primary/20 text-primary flex items-center justify-center shrink-0">
                                <Sparkles className="w-4 h-4 animate-spin text-primary" />
                              </div>
                              <div>
                                <p className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-2">
                                  <span>{lang === "ar" ? "جاري استكمال شرح باقي السلايدات..." : "Generating remaining slides..."}</span>
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/20 text-primary">
                                    {generationProgress.currentSlide} / {generationProgress.totalSlides}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={handlePauseGeneration}
                              className="h-7 text-xs gap-1.5 border-border/70 hover:bg-destructive/10 hover:text-destructive shrink-0"
                            >
                              <Pause className="w-3.5 h-3.5" />
                              <span>{lang === "ar" ? "إيقاف مؤقت" : "Pause"}</span>
                            </Button>
                          </div>
                          <div className="w-full bg-secondary/80 h-2 rounded-full overflow-hidden border border-border/40">
                            <div
                              className="bg-primary h-full rounded-full transition-all duration-500 ease-out"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((generationProgress.currentSlide / Math.max(1, generationProgress.totalSlides)) * 100)
                                )}%`,
                              }}
                            />
                          </div>
                        </motion.div>
                      )}

                      {!generationProgress.isActive &&
                        totalPdfPages > 4 &&
                        parsedSlides.filter((s) => !s.isIntro).length > 0 &&
                        parsedSlides.filter((s) => !s.isIntro).length < totalPdfPages && (
                          <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                            <div className="flex items-start sm:items-center gap-2.5">
                              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                              <p className="font-bold text-amber-600 dark:text-amber-400">
                                {lang === "ar"
                                  ? `تم شرح (${parsedSlides.filter((s) => !s.isIntro).length}) من أصل (${totalPdfPages}) سلايد`
                                  : `Explained ${parsedSlides.filter((s) => !s.isIntro).length} of ${totalPdfPages} slides`}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                size="sm"
                                onClick={() =>
                                  handleGenerate("full_explain", false, parsedSlides.filter((s) => !s.isIntro).length + 1)
                                }
                                disabled={loading}
                                className="h-8 text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>
                                  {lang === "ar"
                                    ? `استكمال (${parsedSlides.filter((s) => !s.isIntro).length + 1} إلى ${totalPdfPages})`
                                    : `Resume (${parsedSlides.filter((s) => !s.isIntro).length + 1}-${totalPdfPages})`}
                                </span>
                              </Button>
                            </div>
                          </div>
                        )}

                      {/* Search Bar & Quick Jump */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 p-2 rounded-xl bg-secondary/30 border border-border/40">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
                          <Input
                            placeholder={lang === "ar" ? "ابحث عن كلمة، مفهوم، قانون، أو رقم سلايد..." : "Search slides..."}
                            value={slideSearchQuery}
                            onChange={(e) => setSlideSearchQuery(e.target.value)}
                            className="h-8 text-xs pr-8 bg-background/70 border-border/50"
                          />
                        </div>

                        {parsedSlides.length > 0 && (
                          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide py-0.5 max-w-full sm:max-w-md">
                            <span className="text-[11px] text-muted-foreground shrink-0 font-medium px-1">
                              {lang === "ar" ? "انتقال:" : "Jump:"}
                            </span>
                            {parsedSlides.map((slide, idx) => {
                              const isSelected = slideViewMode === "slides" && currentSlideIndex === idx;
                              return (
                                <button
                                  key={slide.id}
                                  type="button"
                                  onClick={() => {
                                    playClickSfx();
                                    setCurrentSlideIndex(idx);
                                    if (slideViewMode !== "slides") setSlideViewMode("slides");
                                  }}
                                  className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 transition-all ${
                                    isSelected
                                      ? "bg-primary text-primary-foreground shadow-xs scale-105"
                                      : "bg-secondary text-muted-foreground hover:text-foreground border border-border/40"
                                  }`}
                                  title={slide.title}
                                >
                                  {slide.displayLabel}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {slideViewMode === "slides" && parsedSlides.length > 0 && currentSlide ? (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between p-3 rounded-xl bg-card border border-border/50 shadow-xs">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                playClickSfx();
                                setCurrentSlideIndex((prev) => Math.max(0, prev - 1));
                              }}
                              disabled={currentSlideIndex === 0}
                              className="h-8 text-xs gap-1"
                            >
                              <ChevronRight className="w-4 h-4" />
                              <span>{lang === "ar" ? "السابقة" : "Prev"}</span>
                            </Button>

                            <div className="flex items-center gap-2 text-center">
                              <span className="min-w-7 px-2 h-7 rounded-lg bg-primary/10 text-primary font-bold text-xs flex items-center justify-center border border-primary/20">
                                {currentSlide.displayLabel}
                              </span>
                              <p className="text-xs font-bold text-foreground truncate max-w-[160px] sm:max-w-md">
                                {currentSlide.title}
                              </p>
                            </div>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                playClickSfx();
                                setCurrentSlideIndex((prev) => Math.min(parsedSlides.length - 1, prev + 1));
                              }}
                              disabled={currentSlideIndex === parsedSlides.length - 1}
                              className="h-8 text-xs gap-1"
                            >
                              <span>{lang === "ar" ? "التالية" : "Next"}</span>
                              <ChevronLeft className="w-4 h-4" />
                            </Button>
                          </div>

                          <motion.div
                            key={currentSlide.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.15 }}
                            className="p-5 sm:p-6 rounded-2xl bg-secondary/25 border border-border/50 shadow-sm space-y-4"
                          >
                            <FormattedAiText content={currentSlide.content} />

                            <StudyFollowUpBar
                              lang={lang}
                              onSelectPrompt={(prompt) =>
                                handleTriggerFollowUp(prompt, currentSlide.content, currentSlide.title)
                              }
                            />

                            <div className="pt-3 border-t border-border/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleAskAboutSlide(currentSlide)}
                                  className="h-7 text-xs gap-1.5 bg-primary/10 text-primary border-primary/25 hover:bg-primary/20 font-semibold"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>{lang === "ar" ? "اسأل عن هذه السلايد" : "Ask About Slide"}</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleCopy(currentSlide.content)}
                                  className="h-7 text-xs gap-1 text-muted-foreground"
                                >
                                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                  <span>{lang === "ar" ? "نسخ السلايد" : "Copy Slide"}</span>
                                </Button>
                              </div>
                              <span className="text-[11px] font-mono text-muted-foreground">
                                {currentSlideIndex + 1} / {parsedSlides.length}
                              </span>
                            </div>
                          </motion.div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="p-5 sm:p-6 rounded-2xl bg-secondary/25 border border-border/50 shadow-sm leading-relaxed text-sm">
                            <FormattedAiText
                              content={
                                slideSearchQuery && filteredSlides.length > 0
                                  ? filteredSlides.map((s) => s.content).join("\n\n---\n\n")
                                  : fullExplanation
                              }
                            />
                          </div>
                          <StudyFollowUpBar
                            lang={lang}
                            onSelectPrompt={(prompt) =>
                              handleTriggerFollowUp(
                                prompt,
                                fullExplanation.slice(0, 10000),
                                lang === "ar" ? "شرح المحاضرة الكامل" : "Full Explanation"
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <div className="py-16 text-center text-muted-foreground space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto border border-primary/20">
                      <Layers className="w-8 h-8 text-primary" />
                    </div>
                    <p className="text-sm font-bold text-foreground">
                      {lang === "ar" ? "شرح المحاضرة بالكامل (سلايد بسلايد)" : "Full Lecture Explanation"}
                    </p>
                    <Button onClick={() => handleGenerate("full_explain")} className="gap-2 font-bold px-6">
                      <Sparkles className="w-4 h-4" />
                      <span>{lang === "ar" ? "توليد الشرح الشامل الآن ✨" : "Generate Full Explanation ✨"}</span>
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 1: STRUCTURED SUMMARY
            ==================================================================== */}
            {activeTab === "summary" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
                  <h3 className="font-display font-bold text-sm flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-primary" />
                    <span>{lang === "ar" ? "ملخص المحاضرة المنظم" : "Structured Lecture Summary"}</span>
                  </h3>

                  {summaryRaw && !loading && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isEditingSummary ? (
                        <>
                          <Button size="sm" onClick={handleSaveSummary} className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white">
                            <Check className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "حفظ" : "Save"}</span>
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setIsEditingSummary(false)} className="h-7 text-xs gap-1">
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "إلغاء" : "Cancel"}</span>
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="outline" onClick={handleStartEditSummary} className="h-7 text-xs gap-1">
                          <Edit3 className="w-3.5 h-3.5 text-primary" />
                          <span>{lang === "ar" ? "تعديل" : "Edit"}</span>
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          playClickSfx();
                          exportToWordDocument({
                            title: material.title,
                            courseName: course?.name,
                            content: isEditingSummary ? editedSummary : summaryMarkdownText,
                            typeLabel: lang === "ar" ? "ملخص المحاضرة" : "Lecture Summary",
                          });
                        }}
                        className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Word</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          playClickSfx();
                          exportToPdfPrint({
                            title: material.title,
                            courseName: course?.name,
                            content: isEditingSummary ? editedSummary : summaryMarkdownText,
                            typeLabel: lang === "ar" ? "ملخص المحاضرة" : "Lecture Summary",
                          });
                        }}
                        className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleCopy(summaryMarkdownText)} className="h-7 text-xs gap-1">
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleGenerate("summary", true)} disabled={loading} className="h-7 text-xs gap-1">
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                        <span>{lang === "ar" ? "إعادة التوليد" : "Regenerate"}</span>
                      </Button>
                    </div>
                  )}
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">
                      {lang === "ar" ? "جاري تنظيم وتلخيص المحاضرة في أقسام ونقاط واضحة..." : "Generating structured summary..."}
                    </p>
                  </div>
                ) : summaryRaw ? (
                  isEditingSummary ? (
                    <div className="space-y-3">
                      <Textarea
                        value={editedSummary}
                        onChange={(e) => setEditedSummary(e.target.value)}
                        className="w-full min-h-[340px] p-4 text-sm bg-background rounded-xl"
                        dir="rtl"
                      />
                      <div className="p-4 rounded-xl bg-secondary/20 border border-border/40 text-sm">
                        <FormattedAiText content={editedSummary} />
                      </div>
                    </div>
                  ) : summaryData ? (
                    <SummaryStructuredView
                      data={summaryData}
                      lang={lang}
                      onFollowUp={(prompt, ctx) =>
                        handleTriggerFollowUp(prompt, ctx, lang === "ar" ? "ملخص المحاضرة" : "Summary")
                      }
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="p-5 rounded-2xl bg-secondary/30 border border-border/40 text-sm">
                        <FormattedAiText content={summaryRaw} />
                      </div>
                      <StudyFollowUpBar
                        lang={lang}
                        onSelectPrompt={(prompt) =>
                          handleTriggerFollowUp(prompt, summaryRaw, lang === "ar" ? "ملخص المحاضرة" : "Summary")
                        }
                      />
                    </div>
                  )
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <p className="text-sm">{lang === "ar" ? "اضغط أدناه لتوليد ملخص منظم للمحاضرة" : "Generate structured summary"}</p>
                    <Button onClick={() => handleGenerate("summary")}>{lang === "ar" ? "توليد الملخص الآن ✨" : "Generate Summary ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 2: SIMPLE EXPLANATION + ANALOGY + EXAMPLES
            ==================================================================== */}
            {activeTab === "explain" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
                  <h3 className="font-display font-bold text-sm flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-primary" />
                    <span>{lang === "ar" ? "اشرح ببساطة + تشبيه وأمثلة عملية" : "Simple Explanation, Analogy & Examples"}</span>
                  </h3>

                  {explainRaw && !loading && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isEditingExplanation ? (
                        <>
                          <Button size="sm" onClick={handleSaveExplanation} className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white">
                            <Check className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "حفظ" : "Save"}</span>
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setIsEditingExplanation(false)} className="h-7 text-xs gap-1">
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "إلغاء" : "Cancel"}</span>
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="outline" onClick={handleStartEditExplanation} className="h-7 text-xs gap-1">
                          <Edit3 className="w-3.5 h-3.5 text-primary" />
                          <span>{lang === "ar" ? "تعديل" : "Edit"}</span>
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          playClickSfx();
                          exportToWordDocument({
                            title: material.title,
                            courseName: course?.name,
                            content: isEditingExplanation ? editedExplanation : explainMarkdownText,
                            typeLabel: lang === "ar" ? "الشرح المبسط" : "Simple Explanation",
                          });
                        }}
                        className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Word</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          playClickSfx();
                          exportToPdfPrint({
                            title: material.title,
                            courseName: course?.name,
                            content: isEditingExplanation ? editedExplanation : explainMarkdownText,
                            typeLabel: lang === "ar" ? "الشرح المبسط" : "Simple Explanation",
                          });
                        }}
                        className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleCopy(explainMarkdownText)} className="h-7 text-xs gap-1">
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleGenerate("explain", true)} disabled={loading} className="h-7 text-xs gap-1">
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                        <span>{lang === "ar" ? "إعادة الشرح" : "Regenerate"}</span>
                      </Button>
                    </div>
                  )}
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">
                      {lang === "ar" ? "جاري تبسيط المحاضرة مع تشبيه ذكي وأمثلة عملية..." : "Simplifying concepts with analogy & examples..."}
                    </p>
                  </div>
                ) : explainRaw ? (
                  isEditingExplanation ? (
                    <div className="space-y-3">
                      <Textarea
                        value={editedExplanation}
                        onChange={(e) => setEditedExplanation(e.target.value)}
                        className="w-full min-h-[340px] p-4 text-sm bg-background rounded-xl"
                        dir="rtl"
                      />
                      <div className="p-4 rounded-xl bg-secondary/20 border border-border/40 text-sm">
                        <FormattedAiText content={editedExplanation} />
                      </div>
                    </div>
                  ) : explainData ? (
                    <ExplainStructuredView
                      data={explainData}
                      lang={lang}
                      onFollowUp={(prompt, ctx) =>
                        handleTriggerFollowUp(prompt, ctx, lang === "ar" ? "الشرح المبسط" : "Simple Explanation")
                      }
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="p-5 rounded-2xl bg-secondary/30 border border-border/40 text-sm">
                        <FormattedAiText content={explainRaw} />
                      </div>
                      <StudyFollowUpBar
                        lang={lang}
                        onSelectPrompt={(prompt) =>
                          handleTriggerFollowUp(prompt, explainRaw, lang === "ar" ? "الشرح المبسط" : "Simple Explanation")
                        }
                      />
                    </div>
                  )
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <p className="text-sm">{lang === "ar" ? "اضغط لتبسيط المحاضرة مع أمثلة وتشبيه عملي" : "Simplify this lecture"}</p>
                    <Button onClick={() => handleGenerate("explain")}>{lang === "ar" ? "اشرح ببساطة الآن ✨" : "Explain Simply ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 3: INTERACTIVE QUIZ
            ==================================================================== */}
            {activeTab === "quiz" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-primary" />
                      {lang === "ar" ? "اختبار وتدريب تفاعلي (MCQ)" : "Interactive Practice Quiz"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar" ? "اختبر فهمك للمحاضرة مع التصحيح والتعليل الفوري" : "Test comprehension with instant feedback"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {quizQuestions.length > 0 && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            const quizFormatted = quizQuestions
                              .map(
                                (q, i) =>
                                  `### السؤال ${i + 1}: ${q.question}\n` +
                                  q.options.map((opt, oi) => `* ${oi === q.correctIndex ? `[✓] ` : ""}${opt}`).join("\n") +
                                  (q.explanation ? `\n💡 التعليل: ${q.explanation}` : "")
                              )
                              .join("\n\n---\n\n");
                            exportToWordDocument({
                              title: material.title,
                              courseName: course?.name,
                              content: quizFormatted,
                              typeLabel: lang === "ar" ? "بنك الأسئلة التدريبي" : "Practice Quiz",
                            });
                          }}
                          className="h-8 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Word</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            const quizFormatted = quizQuestions
                              .map(
                                (q, i) =>
                                  `### السؤال ${i + 1}: ${q.question}\n` +
                                  q.options.map((opt, oi) => `* ${oi === q.correctIndex ? `[✓] ` : ""}${opt}`).join("\n") +
                                  (q.explanation ? `\n💡 التعليل: ${q.explanation}` : "")
                              )
                              .join("\n\n---\n\n");
                            exportToPdfPrint({
                              title: material.title,
                              courseName: course?.name,
                              content: quizFormatted,
                              typeLabel: lang === "ar" ? "بنك الأسئلة التدريبي" : "Practice Quiz",
                            });
                          }}
                          className="h-8 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </Button>
                      </>
                    )}
                    <Button variant="outline" size="sm" onClick={() => handleGenerate("quiz", true)} disabled={loading} className="h-8 text-xs gap-1">
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                      <span>{lang === "ar" ? "أسئلة جديدة" : "New Quiz"}</span>
                    </Button>
                  </div>
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <HelpCircle className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">
                      {lang === "ar" ? "جاري إعداد أسئلة اختيار من متعدد من المحاضرة..." : "Generating quiz questions..."}
                    </p>
                  </div>
                ) : quizQuestions.length > 0 ? (
                  <div className="space-y-4">
                    {/* Live Score Bar */}
                    <div className="p-3.5 rounded-xl bg-secondary/40 border border-border/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-foreground">
                          {lang === "ar"
                            ? `النتيجة: ${quizCorrectCount} / ${quizQuestions.length}`
                            : `Score: ${quizCorrectCount} / ${quizQuestions.length}`}
                        </span>
                        <span className="text-muted-foreground">
                          ({lang === "ar" ? `أجبت ${quizAnsweredCount} سؤال` : `${quizAnsweredCount} answered`})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {quizAnsweredCount > quizCorrectCount && (
                          <Button
                            size="sm"
                            variant={quizOnlyWrong ? "default" : "outline"}
                            className="h-7 text-[11px]"
                            onClick={() => setQuizOnlyWrong((v) => !v)}
                          >
                            {lang === "ar" ? "عرض الأخطاء فقط" : "Wrong Only"}
                          </Button>
                        )}
                        {quizAnsweredCount > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] gap-1"
                            onClick={() => {
                              playClickSfx();
                              setUserAnswers({});
                              setShowExplanations({});
                              setQuizOnlyWrong(false);
                            }}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{lang === "ar" ? "إعادة المحاولة" : "Retry"}</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {visibleQuizEntries.map(({ q, idx: qIndex }) => {
                      const selectedAnswer = userAnswers[qIndex];
                      const isAnswered = typeof selectedAnswer === "number";
                      const isCorrect = selectedAnswer === q.correctIndex;
                      const showExp = showExplanations[qIndex];

                      return (
                        <div key={qIndex} className="p-5 rounded-2xl bg-secondary/30 border border-border/50 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <h4 className="font-semibold text-sm leading-relaxed text-foreground">
                              <span className="inline-block w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold text-center leading-6 ltr:mr-2 rtl:ml-2">
                                {qIndex + 1}
                              </span>
                              {q.question}
                            </h4>
                            {isAnswered && (
                              <span
                                className={`text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0 ${
                                  isCorrect
                                    ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
                                    : "bg-rose-500/10 text-rose-500 border border-rose-500/20"
                                }`}
                              >
                                {isCorrect ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                                <span>{isCorrect ? (lang === "ar" ? "صحيح!" : "Correct") : (lang === "ar" ? "خطأ" : "Wrong")}</span>
                              </span>
                            )}
                          </div>

                          <div className="space-y-2 pt-1">
                            {q.options.map((option, optIndex) => {
                              const isSelected = selectedAnswer === optIndex;
                              const isCorrectOption = optIndex === q.correctIndex;
                              let btnClasses =
                                "w-full text-right p-3 rounded-xl border text-xs sm:text-sm transition-all flex items-center justify-between ";

                              if (!isAnswered) {
                                btnClasses += "bg-background/80 hover:bg-secondary border-border/60 hover:border-primary/40 text-foreground";
                              } else if (isCorrectOption) {
                                btnClasses += "bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-400 font-semibold";
                              } else if (isSelected && !isCorrectOption) {
                                btnClasses += "bg-rose-500/15 border-rose-500/50 text-rose-600 dark:text-rose-400 font-semibold";
                              } else {
                                btnClasses += "bg-background/40 border-border/30 text-muted-foreground opacity-60";
                              }

                              return (
                                <button
                                  key={optIndex}
                                  type="button"
                                  onClick={() => {
                                    if (isAnswered) return;
                                    playClickSfx();
                                    setUserAnswers((prev) => ({ ...prev, [qIndex]: optIndex }));
                                    setShowExplanations((prev) => ({ ...prev, [qIndex]: true }));
                                  }}
                                  disabled={isAnswered}
                                  className={btnClasses}
                                >
                                  <span>{option}</span>
                                  {isAnswered && isCorrectOption && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                                  {isAnswered && isSelected && !isCorrectOption && <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>

                          {isAnswered && q.explanation && (
                            <div className="pt-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowExplanations((prev) => ({ ...prev, [qIndex]: !prev[qIndex] }))}
                                className="h-6 text-[11px] text-muted-foreground hover:text-foreground p-0 gap-1"
                              >
                                <span>{showExp ? (lang === "ar" ? "إخفاء التعليل" : "Hide") : (lang === "ar" ? "عرض التعليل" : "Explanation")}</span>
                              </Button>
                              {showExp && (
                                <div className="mt-2 p-3 rounded-xl bg-background/80 border border-border/40 text-xs leading-relaxed text-muted-foreground">
                                  <span className="font-semibold text-foreground ltr:mr-1 rtl:ml-1">💡 التعليل:</span>
                                  {q.explanation}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <StudyFollowUpBar
                      lang={lang}
                      onSelectPrompt={(prompt) =>
                        handleTriggerFollowUp(
                          prompt,
                          JSON.stringify({ questions: quizQuestions }),
                          lang === "ar" ? "الاختبار التدريبي" : "Quiz"
                        )
                      }
                    />
                  </div>
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <p className="text-sm">{lang === "ar" ? "لم يتم إنشاء اختبار بعد" : "No quiz generated yet"}</p>
                    <Button onClick={() => handleGenerate("quiz")}>{lang === "ar" ? "إنشاء اختبار الآن ✨" : "Generate Quiz ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 4: FLASHCARDS
            ==================================================================== */}
            {activeTab === "flashcards" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-primary" />
                      <span>{lang === "ar" ? "بطاقات المراجعة السريعة (Flashcards)" : "Interactive Flashcards"}</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar" ? "اقلب البطاقة وتابع حفظك للنقاط الأساسية قبل الامتحان" : "Active recall flip cards for rapid review"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {flashcardsData && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToWordDocument({
                              title: material.title,
                              courseName: course?.name,
                              content: flashcardsToMarkdown(flashcardsData),
                              typeLabel: lang === "ar" ? "بطاقات المراجعة (فلاش كاردز)" : "Flashcards",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Word</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToPdfPrint({
                              title: material.title,
                              courseName: course?.name,
                              content: flashcardsToMarkdown(flashcardsData),
                              typeLabel: lang === "ar" ? "بطاقات المراجعة (فلاش كاردز)" : "Flashcards",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => handleCopy(flashcardsToMarkdown(flashcardsData))} className="h-7 text-xs gap-1">
                          <Copy className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                        </Button>
                      </>
                    )}
                    <Button variant="outline" size="sm" onClick={() => handleGenerate("flashcards", true)} disabled={loading} className="h-7 text-xs gap-1">
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                      <span>{lang === "ar" ? "بطاقات جديدة" : "Regenerate"}</span>
                    </Button>
                  </div>
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <CreditCard className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">{lang === "ar" ? "جاري إعداد بطاقات الفلاش كاردز..." : "Creating flashcards..."}</p>
                  </div>
                ) : flashcardsData ? (
                  <FlashcardsView
                    data={flashcardsData}
                    lang={lang}
                    onFollowUp={(prompt, ctx) =>
                      handleTriggerFollowUp(prompt, ctx, lang === "ar" ? "فلاش كاردز" : "Flashcards")
                    }
                  />
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <p className="text-sm">{lang === "ar" ? "اضغط لتوليد بطاقات مراجعة سريعة للمحاضرة" : "Generate flashcards"}</p>
                    <Button onClick={() => handleGenerate("flashcards")}>{lang === "ar" ? "توليد الفلاش كاردز ✨" : "Generate Flashcards ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 5: GLOSSARY
            ==================================================================== */}
            {activeTab === "glossary" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <BookMarked className="w-4 h-4 text-primary" />
                      <span>{lang === "ar" ? "قاموس مصطلحات المحاضرة" : "Lecture Glossary"}</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar" ? "أهم المصطلحات الإنجليزية ومعناها وشرحها المختصر" : "Key bilingual terms with concise definitions"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {glossaryData && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToWordDocument({
                              title: material.title,
                              courseName: course?.name,
                              content: glossaryToMarkdown(glossaryData),
                              typeLabel: lang === "ar" ? "قاموس المصطلحات" : "Glossary",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Word</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToPdfPrint({
                              title: material.title,
                              courseName: course?.name,
                              content: glossaryToMarkdown(glossaryData),
                              typeLabel: lang === "ar" ? "قاموس المصطلحات" : "Glossary",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => handleCopy(glossaryToMarkdown(glossaryData))} className="h-7 text-xs gap-1">
                          <Copy className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                        </Button>
                      </>
                    )}
                    <Button variant="outline" size="sm" onClick={() => handleGenerate("glossary", true)} disabled={loading} className="h-7 text-xs gap-1">
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                      <span>{lang === "ar" ? "إعادة التوليد" : "Regenerate"}</span>
                    </Button>
                  </div>
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <BookMarked className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">{lang === "ar" ? "جاري استخراج مصطلحات المحاضرة..." : "Extracting glossary..."}</p>
                  </div>
                ) : glossaryData ? (
                  <GlossaryView
                    data={glossaryData}
                    lang={lang}
                    onFollowUp={(prompt, ctx) =>
                      handleTriggerFollowUp(prompt, ctx, lang === "ar" ? "قاموس المصطلحات" : "Glossary")
                    }
                  />
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <Button onClick={() => handleGenerate("glossary")}>{lang === "ar" ? "توليد القاموس الآن ✨" : "Generate Glossary ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 6: FORMULA / CHEAT SHEET
            ==================================================================== */}
            {activeTab === "formula" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <Sigma className="w-4 h-4 text-primary" />
                      <span>{lang === "ar" ? "ورقة القوانين والقواعد المرجعية" : "Formula & Rules Sheet"}</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar" ? "كل القوانين، المعادلات، الأوامر، والقواعد المهمة في مكان واحد" : "All key formulas, syntax, and rules in one sheet"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {formulaData && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToWordDocument({
                              title: material.title,
                              courseName: course?.name,
                              content: formulaToMarkdown(formulaData),
                              typeLabel: lang === "ar" ? "ورقة القوانين" : "Formula Sheet",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Word</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToPdfPrint({
                              title: material.title,
                              courseName: course?.name,
                              content: formulaToMarkdown(formulaData),
                              typeLabel: lang === "ar" ? "ورقة القوانين" : "Formula Sheet",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => handleCopy(formulaToMarkdown(formulaData))} className="h-7 text-xs gap-1">
                          <Copy className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                        </Button>
                      </>
                    )}
                    <Button variant="outline" size="sm" onClick={() => handleGenerate("formula", true)} disabled={loading} className="h-7 text-xs gap-1">
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                      <span>{lang === "ar" ? "إعادة التوليد" : "Regenerate"}</span>
                    </Button>
                  </div>
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <Sigma className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">{lang === "ar" ? "جاري تجميع القوانين والقواعد المرجعية..." : "Compiling formula sheet..."}</p>
                  </div>
                ) : formulaData ? (
                  <FormulaSheetView
                    data={formulaData}
                    lang={lang}
                    onFollowUp={(prompt, ctx) =>
                      handleTriggerFollowUp(prompt, ctx, lang === "ar" ? "ورقة القوانين" : "Formulas")
                    }
                  />
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <Button onClick={() => handleGenerate("formula")}>{lang === "ar" ? "توليد ورقة القوانين ✨" : "Generate Formulas ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 7: STUDY PLAN (SINGLE LECTURE + MULTI-SUBJECT LAUNCHER)
            ==================================================================== */}
            {activeTab === "plan" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-primary" />
                      <span>{lang === "ar" ? "جدول مذاكرة المحاضرة" : "Lecture Study Plan"}</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar"
                        ? "قسّم المحاضرة على أيام بمهام عملية، واشرح أي يوم بضغطة زر"
                        : "Split this lecture into daily actionable tasks and explain any session block"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Days quick selector */}
                    <div className="flex items-center gap-1 bg-secondary/60 px-2 py-1 rounded-lg border border-border/50 text-xs">
                      <span className="text-[11px] text-muted-foreground">{lang === "ar" ? "الأيام:" : "Days:"}</span>
                      {[1, 2, 3, 5, 7].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            playClickSfx();
                            setPlanDays(d);
                            handleGenerate("plan", true, undefined, undefined, undefined, d);
                          }}
                          className={`w-6 h-6 rounded text-[11px] font-bold transition-all ${
                            planDays === d
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-background text-muted-foreground"
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>

                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => {
                        playClickSfx();
                        setShowMultiPlanner(true);
                      }}
                      className="h-7 text-xs gap-1.5"
                    >
                      <CalendarRange className="w-3.5 h-3.5" />
                      <span>{lang === "ar" ? "جدول أكتر من مادة 🗓️" : "Multi-Subject Plan 🗓️"}</span>
                    </Button>

                    {planData && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToWordDocument({
                              title: material.title,
                              courseName: course?.name,
                              content: lecturePlanToMarkdown(planData),
                              typeLabel: lang === "ar" ? "جدول مذاكرة المحاضرة" : "Study Plan",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Word</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            exportToPdfPrint({
                              title: material.title,
                              courseName: course?.name,
                              content: lecturePlanToMarkdown(planData),
                              typeLabel: lang === "ar" ? "جدول مذاكرة المحاضرة" : "Study Plan",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto animate-spin">
                      <CalendarDays className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium">{lang === "ar" ? "جاري إعداد جدول المذاكرة..." : "Building study plan..."}</p>
                  </div>
                ) : planData ? (
                  <LecturePlanView
                    materialId={material.id}
                    lectureTitle={material.title}
                    data={planData}
                    lang={lang}
                    explainingDayIdx={explainingDayIdx}
                    dayBlockResults={dayBlockResults}
                    onExplainDay={handleExplainPlanDay}
                    onFollowUp={(prompt, ctx) =>
                      handleTriggerFollowUp(prompt, ctx, lang === "ar" ? "جدول المذاكرة" : "Study Plan")
                    }
                  />
                ) : (
                  <div className="py-12 text-center text-muted-foreground space-y-3">
                    <Button onClick={() => handleGenerate("plan")}>{lang === "ar" ? "إنشاء خطة المذاكرة ✨" : "Generate Plan ✨"}</Button>
                  </div>
                )}
              </div>
            )}

            {/* ====================================================================
                TAB 8: ASK & CONTEXT-AWARE FOLLOW-UP CHAT
            ==================================================================== */}
            {activeTab === "chat" && (
              <div className="space-y-3 h-[540px] flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                  <div>
                    <h3 className="font-display font-bold text-sm flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-primary" />
                      {lang === "ar" ? "اسأل المحاضرة وشات المتابعة" : "Ask Lecture & Follow-Up Chat"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar"
                        ? "اسأل أي سؤال أو استخدم أزرار المتابعة السريعة للتعمق والتبسيط والأمثلة والاختبار"
                        : "Ask anything or use quick follow-up buttons"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {chatContextLabel && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/25">
                        <span className="truncate max-w-[140px]">{chatContextLabel}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setChatContextJson("");
                            setChatContextLabel("");
                          }}
                          className="hover:text-destructive font-bold"
                          title={lang === "ar" ? "إزالة سياق النتيجة" : "Clear context"}
                        >
                          ✕
                        </button>
                      </span>
                    )}

                    {chatMessages.length > 0 && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            const formattedChat = chatMessages
                              .map((m) => `### ${m.role === "user" ? "سؤال الطالب" : "إجابة المساعد"}:\n\n${m.text}`)
                              .join("\n\n---\n\n");
                            exportToWordDocument({
                              title: material.title,
                              courseName: course?.name,
                              content: formattedChat,
                              typeLabel: lang === "ar" ? "سجل المحادثة" : "Chat Discussion",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Word</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            playClickSfx();
                            const formattedChat = chatMessages
                              .map((m) => `### ${m.role === "user" ? "سؤال الطالب" : "إجابة المساعد"}:\n\n${m.text}`)
                              .join("\n\n---\n\n");
                            exportToPdfPrint({
                              title: material.title,
                              courseName: course?.name,
                              content: formattedChat,
                              typeLabel: lang === "ar" ? "سجل المحادثة" : "Chat Discussion",
                            });
                          }}
                          className="h-7 text-xs gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleClearChat}
                          className="h-7 text-xs gap-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? "مسح" : "Clear"}</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 p-3 rounded-xl bg-secondary/20 border border-border/40">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground p-6 space-y-2.5">
                      <Sparkles className="w-8 h-8 text-primary/60 animate-pulse" />
                      <p className="text-sm font-medium text-foreground">
                        {lang === "ar" ? "المساعد جاهز للإجابة عن أسئلتك!" : "AI Tutor ready for your questions!"}
                      </p>
                      <p className="text-xs max-w-sm">
                        {lang === "ar"
                          ? "اكتب سؤالك بالأسفل أو اضغط على أي زر سريع للمتابعة والتعمق والأمثلة والاختبار."
                          : "Type your question below or pick a quick follow-up action."}
                      </p>
                    </div>
                  ) : (
                    chatMessages.map((msg, i) => (
                      <div key={i} className="space-y-2">
                        <div className={`flex gap-2.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed ${
                              msg.role === "user"
                                ? "bg-primary text-primary-foreground rounded-br-none"
                                : "bg-card border border-border/50 text-foreground rounded-bl-none shadow-sm"
                            }`}
                          >
                            <FormattedAiText
                              content={msg.text}
                              className={msg.role === "user" ? "!text-primary-foreground" : ""}
                            />
                          </div>
                        </div>

                        {/* Clickable related follow-up questions returned by structured `ask` mode */}
                        {msg.role === "model" && msg.related && msg.related.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 px-1">
                            {msg.related.map((relQ, rIdx) => (
                              <button
                                key={rIdx}
                                type="button"
                                disabled={isChatLoading}
                                onClick={() => executeChatMessage(relQ)}
                                className="text-[11px] px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 transition-all"
                              >
                                ↳ {relQ}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                  {isChatLoading && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground p-2">
                      <Sparkles className="w-3.5 h-3.5 text-primary animate-spin" />
                      <span>{lang === "ar" ? "جاري التفكير وصياغة الإجابة..." : "Thinking..."}</span>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Quick Follow-Up Buttons Bar (exact prompts!) */}
                <StudyFollowUpBar
                  lang={lang}
                  compact
                  disabled={isChatLoading}
                  onSelectPrompt={(prompt) => executeChatMessage(prompt)}
                />

                <form onSubmit={handleSendChat} className="flex gap-2">
                  <Input
                    placeholder={lang === "ar" ? "اكتب سؤالك عن المحاضرة هنا..." : "Type your question..."}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="bg-secondary/50 text-sm"
                    disabled={isChatLoading}
                  />
                  <Button type="submit" disabled={isChatLoading || !chatInput.trim()} className="gap-1.5 shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{lang === "ar" ? "إرسال" : "Send"}</span>
                  </Button>
                </form>
              </div>
            )}

            {/* ====================================================================
                TAB 9: EXTERNAL MODELS LAUNCHER (100% preserved!)
            ==================================================================== */}
            {activeTab === "external" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-sm flex items-center gap-2">
                    <ExternalLink className="w-4 h-4 text-primary" />
                    {lang === "ar" ? "فتح المحاضرة في نماذج الذكاء الاصطناعي المفضلة" : "Open in External AI Models"}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {lang === "ar"
                      ? "اختر النموذج الذي ترتاح له! سيقوم الموقع بنسخ رابط المحاضرة مع برومبت دراسي ذكي ومفصل لتقوم بلصقه وتلقي الشرح فوراً مجاناً."
                      : "Choose your favorite model. The system copies the lecture link and study prompt for instant pasting."}
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 pt-2">
                  {externalModels.map((model) => (
                    <motion.div
                      key={model.id}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="p-4 rounded-xl border border-border/50 bg-secondary/30 hover:border-primary/40 hover:bg-secondary/60 transition-all flex flex-col justify-between group"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h4 className="font-display font-bold text-sm text-foreground">{model.name}</h4>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                            {lang === "ar" ? "مجاني 100%" : "Free"}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">{model.description}</p>
                      </div>

                      <div className="pt-4">
                        <Button size="sm" onClick={() => handleLaunchExternal(model)} className="w-full text-xs font-semibold gap-1.5 shadow-sm">
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{lang === "ar" ? `نسخ وفتح ${model.name}` : `Copy & Open`}</span>
                        </Button>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {material.pdf_url && (
                  <div className="p-3.5 rounded-xl bg-secondary/40 border border-border/40 flex items-center justify-between text-xs gap-3">
                    <span className="text-muted-foreground truncate">
                      {lang === "ar" ? "رابط ملف المحاضرة المباشر جاهز للمشاركة والنسخ" : "Direct lecture URL ready"}
                    </span>
                    <a
                      href={material.pdf_url}
                      download
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background text-foreground border border-border/60 hover:bg-secondary transition-colors shrink-0 font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{lang === "ar" ? "تنزيل المحاضرة" : "Download PDF"}</span>
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Multi-Subject Study Planner Modal */}
      <MultiSubjectPlannerModal
        open={showMultiPlanner}
        onOpenChange={setShowMultiPlanner}
        initialMaterial={material}
        initialCourse={course}
        initialPdfText={formatPdfFullText(pdfDoc, 18000)}
      />

      {/* Multi-Provider AI Key & Model Dialog (ALL existing models preserved!) */}
      <Dialog open={showKeyDialog} onOpenChange={setShowKeyDialog}>
        <DialogContent className="max-w-md bg-background text-foreground border-border/60 z-[85] rounded-2xl shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-base">
              <Key className="w-4 h-4 text-primary" />
              {lang === "ar" ? "ضبط النماذج ومفتاح الذكاء الاصطناعي" : "AI Provider & Fallback Settings"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <p className="text-xs text-muted-foreground leading-relaxed">
              {lang === "ar"
                ? "اختر النموذج الذي تريده وسيقوم الموقع تلقائياً بوضع المفتاح الافتراضي الخاص به، أو ضع مفتاحك الشخصي."
                : "Select your preferred provider to automatically use its default key or paste your custom key."}
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold flex items-center justify-between">
                <span>{lang === "ar" ? "1. اختر النموذج أو المزود المفضل:" : "1. Select Preferred Provider:"}</span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    id: "auto",
                    name: lang === "ar" ? "التبديل التلقائي الذكي (Auto)" : "Smart Auto Rotation",
                    desc: lang === "ar" ? "تبديل تلقائي ذكي بين جميع النماذج" : "Smart fallback across all providers",
                    badge: lang === "ar" ? "موصى به 🔥" : "Recommended",
                    borderActive: "border-primary bg-primary/10 text-primary ring-2 ring-primary/40",
                  },
                  {
                    id: "groq",
                    name: "Groq Cloud (120B)",
                    desc: lang === "ar" ? "14,400 طلب/يوم - سريع جداً" : "14.4k req/day - Ultra Fast 120B",
                    badge: lang === "ar" ? "120B ⚡" : "Fastest 120B",
                    borderActive: "border-amber-500 bg-amber-500/10 text-amber-500 ring-2 ring-amber-500/40",
                  },
                  {
                    id: "gemini",
                    name: "Google Gemini (3.8 Flash)",
                    desc: lang === "ar" ? "قراءة بصرية للـ PDF + Structured Output" : "Vision PDF + Structured Output",
                    badge: lang === "ar" ? "بصري 📄" : "Vision",
                    borderActive: "border-blue-500 bg-blue-500/10 text-blue-500 ring-2 ring-blue-500/40",
                  },
                  {
                    id: "cerebras",
                    name: "Cerebras Cloud (120B)",
                    desc: lang === "ar" ? "مليون توكن/يوم بسرعة فائقة" : "Fast Inference (1M Tokens)",
                    badge: lang === "ar" ? "مليون توكن 🚀" : "1M Tokens",
                    borderActive: "border-purple-500 bg-purple-500/10 text-purple-500 ring-2 ring-purple-500/40",
                  },
                  {
                    id: "openrouter",
                    name: "OpenRouter (Nemotron)",
                    desc: lang === "ar" ? "بوابة النماذج المفتوحة المجانية" : "Free Open Models Gateway",
                    badge: lang === "ar" ? "متعدد 🌐" : "Multiple",
                    borderActive: "border-emerald-500 bg-emerald-500/10 text-emerald-500 ring-2 ring-emerald-500/40",
                  },
                ].map((prov) => {
                  const isSelected = selectedProvider === prov.id;
                  return (
                    <button
                      key={prov.id}
                      type="button"
                      onClick={() => handleSelectProvider(prov.id as any)}
                      className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between gap-1.5 cursor-pointer ${
                        isSelected
                          ? `${prov.borderActive} shadow-xs font-semibold`
                          : "border-border/50 bg-secondary/30 hover:border-border hover:bg-secondary/60 text-foreground"
                      } ${prov.id === "auto" ? "col-span-2" : ""}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-bold flex items-center gap-2">
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                              isSelected
                                ? "bg-primary border-primary text-primary-foreground"
                                : "border-muted-foreground/60 bg-background/50"
                            }`}
                          >
                            {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                          <span>{prov.name}</span>
                        </span>
                        <span className="text-[9px] px-1.5 py-0.2 rounded-full font-bold bg-background/60 border border-border/40">
                          {prov.badge}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground leading-tight">{prov.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">
                  {lang === "ar" ? "2. المفتاح المستخدم لهذا النموذج:" : "2. Active Key:"}
                </label>
                <button
                  type="button"
                  onClick={handleResetToDefaultKey}
                  className="text-[10px] text-primary hover:underline font-semibold flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{lang === "ar" ? "استعادة المفتاح الافتراضي" : "Reset Default"}</span>
                </button>
              </div>
              <div className="relative">
                <Input
                  type={showKeyPassword ? "text" : "password"}
                  placeholder="AIzaSy... / gsk_... / csk-... / sk-or-..."
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value)}
                  className="bg-secondary/50 font-mono text-xs pr-9 ltr:pr-9 rtl:pl-9"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyPassword(!showKeyPassword)}
                  className="absolute top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground ltr:right-2.5 rtl:left-2.5 p-1"
                >
                  {showKeyPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button onClick={handleSaveApiKey} className="flex-1 text-xs">
                {lang === "ar" ? "حفظ وتفعيل" : "Save & Activate"}
              </Button>
              <Button variant="outline" onClick={() => setShowKeyDialog(false)} className="text-xs">
                {lang === "ar" ? "إلغاء" : "Cancel"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AiLectureExplainerModal;
