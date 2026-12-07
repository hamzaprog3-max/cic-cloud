import React, { useState, useMemo, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormattedAiText } from "@/components/FormattedAiText";
import { StudyFollowUpBar } from "@/components/ai/StudyFollowUpBar";
import { playClickSfx } from "@/hooks/use-sfx";
import { toast } from "sonner";
import {
  Sparkles,
  BookOpen,
  Lightbulb,
  CheckCircle2,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  Shuffle,
  Search,
  Copy,
  Check,
  MessageSquare,
  CalendarDays,
  CheckSquare,
  Square,
  List,
  LayoutGrid,
  HelpCircle,
  Loader2,
  FileText,
  FileDown,
} from "lucide-react";
import {
  type SummaryResult,
  type ExplainResult,
  type FlashcardsResult,
  type GlossaryResult,
  type FormulaResult,
  type LecturePlanResult,
  type BlockExplainResult,
  blockToMarkdown,
} from "@/lib/ai-study";
import { exportToWordDocument, exportToPdfPrint } from "@/lib/export-doc";

/* ============================================================================
   1. STRUCTURED SUMMARY VIEW
============================================================================ */
export const SummaryStructuredView: React.FC<{
  data: SummaryResult;
  lang: "ar" | "en";
  onFollowUp: (prompt: string, contextJson: string) => void;
}> = ({ data, lang, onFollowUp }) => {
  const contextJson = useMemo(() => JSON.stringify(data), [data]);

  return (
    <div className="space-y-4">
      {data.title && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-primary/15 via-primary/5 to-transparent border border-primary/25">
          <h4 className="font-display font-bold text-base text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary shrink-0" />
            <span>{data.title}</span>
          </h4>
        </div>
      )}

      <div className="grid gap-3">
        {data.sections.map((section, idx) => (
          <div
            key={idx}
            className="p-4 sm:p-5 rounded-2xl bg-secondary/30 border border-border/50 space-y-2.5 shadow-xs"
          >
            <h5 className="font-display font-bold text-sm sm:text-base text-foreground flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0 border border-primary/25">
                {idx + 1}
              </span>
              <span>{section.heading}</span>
            </h5>
            <ul className="space-y-2 pr-1">
              {section.points.map((pt, pIdx) => (
                <li key={pIdx} className="flex items-start gap-2 text-xs sm:text-sm leading-relaxed text-foreground/90">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                  <div className="flex-1">
                    <FormattedAiText content={pt} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <StudyFollowUpBar
        lang={lang}
        onSelectPrompt={(prompt) => onFollowUp(prompt, contextJson)}
      />
    </div>
  );
};

/* ============================================================================
   2. STRUCTURED SIMPLE EXPLANATION VIEW
============================================================================ */
export const ExplainStructuredView: React.FC<{
  data: ExplainResult;
  lang: "ar" | "en";
  onFollowUp: (prompt: string, contextJson: string) => void;
}> = ({ data, lang, onFollowUp }) => {
  const contextJson = useMemo(() => JSON.stringify(data), [data]);

  return (
    <div className="space-y-4">
      <div className="p-5 rounded-2xl bg-secondary/30 border border-border/50 leading-relaxed text-sm shadow-xs">
        <FormattedAiText content={data.explanation} />
      </div>

      {data.analogy && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span>{lang === "ar" ? "تشبيه يقرّب الفكرة" : "Real-World Analogy"}</span>
          </div>
          <div className="text-xs sm:text-sm leading-relaxed text-foreground/95">
            <FormattedAiText content={data.analogy} />
          </div>
        </div>
      )}

      {data.examples && data.examples.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-secondary/25 border border-border/50 space-y-3">
          <h4 className="font-display font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            <span>{lang === "ar" ? "أمثلة عملية توضح الفكرة" : "Practical Examples"}</span>
          </h4>
          <div className="space-y-2.5">
            {data.examples.map((ex, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-background/70 border border-border/40 text-xs sm:text-sm flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-full bg-primary/15 text-primary text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <div className="flex-1">
                  <FormattedAiText content={ex} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <StudyFollowUpBar
        lang={lang}
        onSelectPrompt={(prompt) => onFollowUp(prompt, contextJson)}
      />
    </div>
  );
};

/* ============================================================================
   3. INTERACTIVE FLASHCARDS VIEW
============================================================================ */
export const FlashcardsView: React.FC<{
  data: FlashcardsResult;
  lang: "ar" | "en";
  onFollowUp: (prompt: string, contextJson: string) => void;
}> = ({ data, lang, onFollowUp }) => {
  const [order, setOrder] = useState<number[]>(() => data.cards.map((_, i) => i));
  const [currentIdx, setCurrentIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mastered, setMastered] = useState<Record<number, boolean>>({});
  const [reviewOnlyUnmastered, setReviewOnlyUnmastered] = useState(false);
  const [viewMode, setViewMode] = useState<"deck" | "list">("deck");

  useEffect(() => {
    setOrder(data.cards.map((_, i) => i));
    setCurrentIdx(0);
    setFlipped(false);
    setMastered({});
    setReviewOnlyUnmastered(false);
  }, [data]);

  const activeIndices = useMemo(() => {
    if (!reviewOnlyUnmastered) return order;
    const filtered = order.filter((idx) => !mastered[idx]);
    return filtered.length > 0 ? filtered : order;
  }, [order, mastered, reviewOnlyUnmastered]);

  const safePos = Math.min(currentIdx, Math.max(0, activeIndices.length - 1));
  const actualCardIndex = activeIndices[safePos] ?? 0;
  const activeCard = data.cards[actualCardIndex];
  const masteredCount = Object.values(mastered).filter(Boolean).length;

  const handleShuffle = () => {
    playClickSfx();
    const copy = [...order];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setOrder(copy);
    setCurrentIdx(0);
    setFlipped(false);
  };

  const handleNext = () => {
    playClickSfx();
    setFlipped(false);
    setCurrentIdx((prev) => (prev + 1 < activeIndices.length ? prev + 1 : 0));
  };

  const handlePrev = () => {
    playClickSfx();
    setFlipped(false);
    setCurrentIdx((prev) => (prev - 1 >= 0 ? prev - 1 : activeIndices.length - 1));
  };

  const toggleMastered = (cardIdx: number, val: boolean) => {
    playClickSfx();
    setMastered((prev) => ({ ...prev, [cardIdx]: val }));
    if (safePos + 1 < activeIndices.length) {
      setFlipped(false);
      setCurrentIdx((prev) => prev + 1);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Progress & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-secondary/35 border border-border/50 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-primary">
            {lang === "ar"
              ? `أتقنت ${masteredCount} من ${data.cards.length}`
              : `Mastered ${masteredCount} / ${data.cards.length}`}
          </span>
          <div className="w-24 sm:w-32 h-2 rounded-full bg-background/80 overflow-hidden border border-border/40">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.round((masteredCount / Math.max(1, data.cards.length)) * 100)}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant={reviewOnlyUnmastered ? "default" : "outline"}
            onClick={() => {
              playClickSfx();
              setReviewOnlyUnmastered((v) => !v);
              setCurrentIdx(0);
              setFlipped(false);
            }}
            className="h-7 text-[11px] gap-1"
            disabled={masteredCount === 0 || masteredCount === data.cards.length}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{lang === "ar" ? "اللي محتاجة مراجعة فقط" : "Review Remaining"}</span>
          </Button>
          <Button size="sm" variant="outline" onClick={handleShuffle} className="h-7 text-[11px] gap-1">
            <Shuffle className="w-3 h-3" />
            <span>{lang === "ar" ? "عشوائي" : "Shuffle"}</span>
          </Button>
          <div className="flex items-center p-0.5 rounded-lg bg-background/70 border border-border/50">
            <button
              type="button"
              onClick={() => {
                playClickSfx();
                setViewMode("deck");
              }}
              className={`p-1 rounded-md transition-all ${viewMode === "deck" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              title={lang === "ar" ? "عرض بطاقة ببطاقة" : "Card Deck"}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                playClickSfx();
                setViewMode("list");
              }}
              className={`p-1 rounded-md transition-all ${viewMode === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              title={lang === "ar" ? "عرض كل البطاقات" : "List All"}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {viewMode === "deck" && activeCard ? (
        <div className="space-y-3">
          {/* Interactive Flip Card */}
          <div
            onClick={() => {
              playClickSfx();
              setFlipped((f) => !f);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                setFlipped((f) => !f);
              } else if (e.key === "ArrowLeft") {
                handleNext();
              } else if (e.key === "ArrowRight") {
                handlePrev();
              }
            }}
            className="cursor-pointer select-none min-h-[230px] p-6 sm:p-8 rounded-2xl border-2 transition-all flex flex-col justify-between bg-gradient-to-br from-secondary/45 via-background to-secondary/20 border-border/60 hover:border-primary/50 shadow-sm"
          >
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span
                className={`px-2.5 py-0.5 rounded-full font-bold border ${
                  flipped
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    : "bg-primary/10 text-primary border-primary/25"
                }`}
              >
                {flipped
                  ? lang === "ar"
                    ? "الإجابة / الشرح"
                    : "Answer"
                  : lang === "ar"
                  ? "السؤال / المفهوم"
                  : "Question / Term"}
              </span>
              <span className="font-mono font-semibold">
                {safePos + 1} / {activeIndices.length}
              </span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={`${actualCardIndex}-${flipped ? "back" : "front"}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.14 }}
                className="py-6 text-center"
              >
                <div
                  className={
                    flipped
                      ? "text-sm sm:text-base text-foreground leading-relaxed"
                      : "text-base sm:text-lg font-display font-bold text-foreground leading-relaxed"
                  }
                >
                  <FormattedAiText content={flipped ? activeCard.back : activeCard.front} />
                </div>
              </motion.div>
            </AnimatePresence>

            <p className="text-center text-[11px] text-muted-foreground">
              {flipped
                ? lang === "ar"
                  ? "اضغط للرجوع لوجه البطاقة"
                  : "Click to flip back"
                : lang === "ar"
                ? "اضغط على البطاقة لإظهار الإجابة 👆"
                : "Click card to reveal answer 👆"}
            </p>
          </div>

          {/* Deck Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" size="sm" onClick={handlePrev} className="h-8 text-xs gap-1">
              <ChevronRight className="w-4 h-4" />
              <span>{lang === "ar" ? "السابقة" : "Prev"}</span>
            </Button>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => toggleMastered(actualCardIndex, false)}
                className="h-8 text-xs gap-1.5 border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === "ar" ? "راجعها تاني" : "Review Again"}</span>
              </Button>
              <Button
                size="sm"
                onClick={() => toggleMastered(actualCardIndex, true)}
                className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{lang === "ar" ? "فهمتها ✓" : "Got It ✓"}</span>
              </Button>
            </div>

            <Button variant="outline" size="sm" onClick={handleNext} className="h-8 text-xs gap-1">
              <span>{lang === "ar" ? "التالية" : "Next"}</span>
              <ChevronLeft className="w-4 h-4" />
            </Button>
          </div>
        </div>
      ) : (
        /* Grid/List View of All Cards */
        <div className="grid sm:grid-cols-2 gap-3">
          {data.cards.map((card, i) => (
            <div
              key={i}
              className={`p-4 rounded-2xl border space-y-2 transition-all ${
                mastered[i]
                  ? "bg-emerald-500/5 border-emerald-500/30"
                  : "bg-secondary/30 border-border/50"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                  #{i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => setMastered((prev) => ({ ...prev, [i]: !prev[i] }))}
                  className="text-[11px] text-muted-foreground hover:text-emerald-500 flex items-center gap-1"
                >
                  <CheckCircle2 className={`w-3.5 h-3.5 ${mastered[i] ? "text-emerald-500" : ""}`} />
                  <span>{mastered[i] ? (lang === "ar" ? "تمت" : "Done") : (lang === "ar" ? "تحديد كمتقنة" : "Mark")}</span>
                </button>
              </div>
              <div className="font-bold text-xs sm:text-sm text-foreground">
                <FormattedAiText content={card.front} />
              </div>
              <div className="pt-2 border-t border-border/40 text-xs text-muted-foreground">
                <FormattedAiText content={card.back} />
              </div>
            </div>
          ))}
        </div>
      )}

      <StudyFollowUpBar
        lang={lang}
        onSelectPrompt={(prompt) =>
          onFollowUp(
            prompt,
            JSON.stringify(activeCard ? { current_card: activeCard, all_cards: data.cards } : data)
          )
        }
      />
    </div>
  );
};

/* ============================================================================
   4. GLOSSARY VIEW
============================================================================ */
export const GlossaryView: React.FC<{
  data: GlossaryResult;
  lang: "ar" | "en";
  onFollowUp: (prompt: string, contextJson: string) => void;
}> = ({ data, lang, onFollowUp }) => {
  const [query, setQuery] = useState("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const contextJson = useMemo(() => JSON.stringify(data), [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.terms;
    return data.terms.filter(
      (t) =>
        t.en.toLowerCase().includes(q) ||
        t.ar.toLowerCase().includes(q) ||
        t.note.toLowerCase().includes(q)
    );
  }, [data.terms, query]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={lang === "ar" ? "ابحث عن مصطلح بالإنجليزية أو العربية..." : "Search glossary terms..."}
          className="h-9 text-xs pr-8 bg-secondary/40 border-border/50"
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {filtered.map((term, idx) => (
          <div
            key={idx}
            className="p-4 rounded-2xl bg-secondary/30 border border-border/50 hover:border-primary/35 transition-all flex flex-col justify-between gap-2.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <span
                  dir="ltr"
                  className="font-mono font-bold text-xs sm:text-sm px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/20"
                >
                  {term.en || term.ar}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      playClickSfx();
                      navigator.clipboard.writeText(`${term.en} — ${term.ar}: ${term.note}`);
                      setCopiedIdx(idx);
                      setTimeout(() => setCopiedIdx(null), 1500);
                    }}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background/70"
                    title={lang === "ar" ? "نسخ المصطلح" : "Copy term"}
                  >
                    {copiedIdx === idx ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onFollowUp(
                        lang === "ar" ? `اشرح لي مصطلح "${term.en || term.ar}" بمثال عملي` : `Explain "${term.en || term.ar}" with a practical example`,
                        JSON.stringify(term)
                      )
                    }
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10"
                    title={lang === "ar" ? "اسأل عن هذا المصطلح" : "Ask about term"}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {term.ar && term.ar !== term.en && (
                <p className="text-xs sm:text-sm font-bold text-foreground">{term.ar}</p>
              )}
              {term.note && (
                <div className="text-xs text-muted-foreground leading-relaxed">
                  <FormattedAiText content={term.note} />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-center text-xs text-muted-foreground py-8">
          {lang === "ar" ? "لا توجد مصطلحات مطابقة للبحث" : "No matching terms found"}
        </p>
      )}

      <StudyFollowUpBar
        lang={lang}
        onSelectPrompt={(prompt) => onFollowUp(prompt, contextJson)}
      />
    </div>
  );
};

/* ============================================================================
   5. FORMULA / CHEAT SHEET VIEW
============================================================================ */
export const FormulaSheetView: React.FC<{
  data: FormulaResult;
  lang: "ar" | "en";
  onFollowUp: (prompt: string, contextJson: string) => void;
}> = ({ data, lang, onFollowUp }) => {
  const [query, setQuery] = useState("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const contextJson = useMemo(() => JSON.stringify(data), [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.items;
    return data.items.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.expression.toLowerCase().includes(q) ||
        f.note.toLowerCase().includes(q)
    );
  }, [data.items, query]);

  const formatExpression = (expr: string) => {
    const trimmed = expr.trim();
    if (
      trimmed.includes("$$") ||
      trimmed.includes("$") ||
      trimmed.includes("```") ||
      trimmed.includes("\\[") ||
      trimmed.includes("\\(")
    ) {
      return trimmed;
    }
    // Heuristic: if expression contains LaTeX commands like \frac, \sum, ^, _ wrap in $$...$$
    if (/\\[a-zA-Z]+|[_^]\{/.test(trimmed)) {
      return `$$${trimmed}$$`;
    }
    return `\`${trimmed}\``;
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={lang === "ar" ? "ابحث عن قانون، معادلة، أو قاعدة..." : "Search formulas or rules..."}
          className="h-9 text-xs pr-8 bg-secondary/40 border-border/50"
        />
      </div>

      <div className="grid gap-3">
        {filtered.map((item, idx) => (
          <div
            key={idx}
            className="p-4 sm:p-5 rounded-2xl bg-secondary/30 border border-border/50 space-y-2.5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-display font-bold text-sm text-foreground flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <span>{item.name}</span>
              </h5>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[11px] gap-1"
                  onClick={() => {
                    playClickSfx();
                    navigator.clipboard.writeText(`${item.name}\n${item.expression}\n${item.note}`);
                    setCopiedIdx(idx);
                    setTimeout(() => setCopiedIdx(null), 1500);
                  }}
                >
                  {copiedIdx === idx ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{lang === "ar" ? "نسخ" : "Copy"}</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[11px] gap-1 text-primary hover:bg-primary/10"
                  onClick={() =>
                    onFollowUp(
                      lang === "ar" ? `اديني مثال محلول خطوة بخطوة باستخدام "${item.name}"` : `Give me a solved example using "${item.name}"`,
                      JSON.stringify(item)
                    )
                  }
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>{lang === "ar" ? "مثال محلول" : "Example"}</span>
                </Button>
              </div>
            </div>

            {item.expression && (
              <div className="p-3 rounded-xl bg-background/80 border border-border/40 overflow-x-auto">
                <FormattedAiText content={formatExpression(item.expression)} />
              </div>
            )}

            {item.note && (
              <div className="text-xs text-muted-foreground leading-relaxed">
                <FormattedAiText content={item.note} />
              </div>
            )}
          </div>
        ))}
      </div>

      <StudyFollowUpBar
        lang={lang}
        onSelectPrompt={(prompt) => onFollowUp(prompt, contextJson)}
      />
    </div>
  );
};

/* ============================================================================
   6. SESSION BLOCK EXPLANATION CARD (/api/block equivalent)
============================================================================ */
export const BlockResultCard: React.FC<{
  subject: string;
  focus: string;
  minutes?: number;
  data: BlockExplainResult;
  lang: "ar" | "en";
  onFollowUp: (prompt: string, contextJson: string) => void;
  onClose?: () => void;
}> = ({ subject, focus, minutes, data, lang, onFollowUp, onClose }) => {
  const contextJson = useMemo(() => JSON.stringify({ subject, focus, ...data }), [subject, focus, data]);

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-card border border-primary/30 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-border/40">
        <div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
            {subject}
            {minutes ? ` • ${minutes} ${lang === "ar" ? "دقيقة" : "min"}` : ""}
          </span>
          <h4 className="font-display font-bold text-sm sm:text-base text-foreground mt-1">
            {focus}
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px] gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
            onClick={() => {
              playClickSfx();
              exportToWordDocument({
                title: focus,
                courseName: subject,
                content: blockToMarkdown(subject, focus, data),
                typeLabel: lang === "ar" ? "شرح جلسة مذاكرة" : "Study Session Guide",
              });
              toast.success(lang === "ar" ? "جاري تنزيل شرح الجلسة Word 📄" : "Downloading Word 📄");
            }}
          >
            <FileText className="w-3 h-3" />
            <span>Word</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px] gap-1 bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
            onClick={() => {
              playClickSfx();
              exportToPdfPrint({
                title: focus,
                courseName: subject,
                content: blockToMarkdown(subject, focus, data),
                typeLabel: lang === "ar" ? "شرح جلسة مذاكرة" : "Study Session Guide",
              });
            }}
          >
            <FileDown className="w-3 h-3" />
            <span>PDF</span>
          </Button>
          {onClose && (
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onClose}>
              ✕
            </Button>
          )}
        </div>
      </div>

      <div className="text-xs sm:text-sm leading-relaxed text-foreground">
        <FormattedAiText content={data.explanation} />
      </div>

      {data.key_points && data.key_points.length > 0 && (
        <div className="p-3.5 rounded-xl bg-secondary/40 border border-border/40 space-y-2">
          <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>{lang === "ar" ? "أهم النقاط في الجلسة" : "Key Points"}</span>
          </p>
          <ul className="space-y-1.5">
            {data.key_points.map((pt, i) => (
              <li key={i} className="flex items-start gap-2 text-xs leading-relaxed">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                <div className="flex-1">
                  <FormattedAiText content={pt} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.example && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-1.5">
          <p className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "مثال تطبيقي" : "Worked Example"}</span>
          </p>
          <div className="text-xs leading-relaxed">
            <FormattedAiText content={data.example} />
          </div>
        </div>
      )}

      {data.check_questions && data.check_questions.length > 0 && (
        <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-2">
          <p className="text-xs font-bold text-primary flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "اختبر فهمك بعد الجلسة (اضغط على السؤال للمناقشة):" : "Self-Check Questions:"}</span>
          </p>
          <div className="space-y-1.5">
            {data.check_questions.map((q, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onFollowUp(q, contextJson)}
                className="w-full text-right p-2.5 rounded-lg bg-background/80 hover:bg-primary/10 border border-border/50 hover:border-primary/40 text-xs transition-all flex items-center justify-between gap-2"
              >
                <span>{i + 1}. {q}</span>
                <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      <StudyFollowUpBar
        lang={lang}
        variant="plan"
        onSelectPrompt={(prompt) => onFollowUp(prompt, contextJson)}
      />
    </div>
  );
};

/* ============================================================================
   7. SINGLE LECTURE STUDY PLAN VIEW (with interactive Block Session Explainer)
============================================================================ */
export const LecturePlanView: React.FC<{
  materialId: string;
  lectureTitle: string;
  data: LecturePlanResult;
  lang: "ar" | "en";
  explainingDayIdx: number | null;
  dayBlockResults: Record<number, BlockExplainResult>;
  onExplainDay: (dayIdx: number, focus: string, tasks: string[]) => void;
  onFollowUp: (prompt: string, contextJson: string) => void;
}> = ({
  materialId,
  lectureTitle,
  data,
  lang,
  explainingDayIdx,
  dayBlockResults,
  onExplainDay,
  onFollowUp,
}) => {
  const storageKey = `cic_plan_checks_${materialId}`;
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const toggleTask = (key: string) => {
    playClickSfx();
    setCheckedTasks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const totalTasks = data.days.reduce((sum, d) => sum + d.tasks.length, 0);
  const completedTasks = Object.values(checkedTasks).filter(Boolean).length;
  const contextJson = useMemo(() => JSON.stringify(data), [data]);

  return (
    <div className="space-y-4">
      {/* Progress */}
      <div className="p-3.5 rounded-xl bg-secondary/35 border border-border/50 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-foreground flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 text-primary" />
          <span>
            {lang === "ar"
              ? `خطة مذاكرة على ${data.days.length} ${data.days.length === 1 ? "يوم" : "أيام"}`
              : `${data.days.length}-Day Study Plan`}
          </span>
        </span>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">
            {completedTasks} / {totalTasks} {lang === "ar" ? "مهمة مكتملة" : "tasks done"}
          </span>
          <div className="w-24 h-2 rounded-full bg-background/80 overflow-hidden border border-border/40">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${Math.round((completedTasks / Math.max(1, totalTasks)) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Days */}
      <div className="space-y-3">
        {data.days.map((dayItem, dIdx) => {
          const isExplaining = explainingDayIdx === dIdx;
          const blockResult = dayBlockResults[dIdx];
          return (
            <div key={dIdx} className="space-y-2.5">
              <div className="p-4 sm:p-5 rounded-2xl bg-secondary/30 border border-border/50 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
                      {lang === "ar" ? `اليوم ${dayItem.day}` : `Day ${dayItem.day}`}
                    </span>
                    <h5 className="font-display font-bold text-sm sm:text-base text-foreground">
                      {dayItem.focus}
                    </h5>
                  </div>
                  <Button
                    size="sm"
                    variant={blockResult ? "secondary" : "default"}
                    disabled={isExplaining}
                    onClick={() => onExplainDay(dIdx, dayItem.focus, dayItem.tasks)}
                    className="h-7 text-xs gap-1.5 shrink-0"
                  >
                    {isExplaining ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isExplaining
                        ? lang === "ar"
                          ? "جاري شرح الجزء..."
                          : "Explaining..."
                        : blockResult
                        ? lang === "ar"
                          ? "إعادة شرح اليوم"
                          : "Re-explain Day"
                        : lang === "ar"
                        ? "اشرحلي جزء اليوم ده ✨"
                        : "Explain Today's Focus ✨"}
                    </span>
                  </Button>
                </div>

                <div className="space-y-1.5">
                  {dayItem.tasks.map((task, tIdx) => {
                    const taskKey = `d${dIdx}_t${tIdx}`;
                    const isChecked = Boolean(checkedTasks[taskKey]);
                    return (
                      <button
                        key={taskKey}
                        type="button"
                        onClick={() => toggleTask(taskKey)}
                        className={`w-full text-right p-2.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 transition-all ${
                          isChecked
                            ? "bg-emerald-500/10 border-emerald-500/30 text-muted-foreground line-through"
                            : "bg-background/70 border-border/40 hover:border-primary/35 text-foreground"
                        }`}
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                        )}
                        <span className="flex-1">{task}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {blockResult && (
                <BlockResultCard
                  subject={lectureTitle}
                  focus={`${lang === "ar" ? `اليوم ${dayItem.day}` : `Day ${dayItem.day}`}: ${dayItem.focus}`}
                  data={blockResult}
                  lang={lang}
                  onFollowUp={onFollowUp}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Tips */}
      {data.tips && data.tips.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2">
          <h5 className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4" />
            <span>{lang === "ar" ? "نصائح ذكية للمذاكرة" : "Study Tips"}</span>
          </h5>
          <ul className="space-y-1.5">
            {data.tips.map((tip, i) => (
              <li key={i} className="text-xs text-foreground/90 flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <StudyFollowUpBar
        lang={lang}
        variant="plan"
        onSelectPrompt={(prompt) => onFollowUp(prompt, contextJson)}
      />
    </div>
  );
};
