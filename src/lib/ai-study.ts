// Structured AI Study Engine — Modes, Schemas, Adaptive Prompts, Robust JSON Parsers & Exporters
// Works seamlessly across ALL configured models (Gemini, Groq, Cerebras, OpenRouter, Mistral, GitHub)

import { callGeminiApiWithMeta, type QuizQuestion, type AiCallMetaResult } from "@/lib/gemini";

export type StudyLang = "ar" | "mix" | "en";

export type StudyMode =
  | "full_explain"
  | "summary"
  | "explain"
  | "quiz"
  | "flashcards"
  | "glossary"
  | "formula"
  | "plan"
  | "ask"
  | "chat"
  | "external";

// ==========================
// 1. Structured Result Types
// ==========================

export interface SummarySection {
  heading: string;
  points: string[];
}
export interface SummaryResult {
  title?: string;
  sections: SummarySection[];
}

export interface ExplainResult {
  explanation: string;
  examples?: string[];
  analogy?: string;
}

export interface StructuredQuizItem {
  q: string;
  options: string[];
  answer: number; // 0-based index
  explanation?: string;
}
export interface QuizResult {
  questions: StructuredQuizItem[];
}

export interface FlashcardItem {
  front: string;
  back: string;
}
export interface FlashcardsResult {
  cards: FlashcardItem[];
}

export interface GlossaryTerm {
  en: string;
  ar: string;
  note: string;
}
export interface GlossaryResult {
  terms: GlossaryTerm[];
}

export interface FormulaItem {
  name: string;
  expression: string;
  note: string;
}
export interface FormulaResult {
  items: FormulaItem[];
}

export interface LecturePlanDay {
  day: number | string;
  focus: string;
  tasks: string[];
}
export interface LecturePlanResult {
  days: LecturePlanDay[];
  tips?: string[];
}

export interface AskResult {
  answer: string;
  related?: string[];
}

export interface MultiPlanSession {
  subject: string;
  focus: string;
  minutes: number;
}
export interface MultiPlanDay {
  day: number | string;
  daily_goal?: string;
  sessions: MultiPlanSession[];
}
export interface MultiPlanResult {
  plan_title?: string;
  days: MultiPlanDay[];
  tips?: string[];
}

export interface BlockExplainResult {
  explanation: string;
  key_points?: string[];
  example?: string;
  check_questions?: string[];
}

// ==========================
// 2. Quick Follow-Up Actions
// ==========================

export interface QuickFollowUpAction {
  id: "deeper" | "simpler" | "example" | "quiz_me";
  labelAr: string;
  labelEn: string;
  prompt: string;
}

export function getQuickFollowUpActions(variant: "default" | "plan" = "default"): QuickFollowUpAction[] {
  return [
    {
      id: "deeper",
      labelAr: "اشرح أعمق",
      labelEn: "Explain Deeper",
      prompt: variant === "plan" ? "اشرح الجزء ده بتفصيل أعمق" : "اشرح النتيجة دي بتفصيل أعمق",
    },
    {
      id: "simpler",
      labelAr: "بسّط أكتر",
      labelEn: "Simplify More",
      prompt: "بسّط الشرح ده أكتر كأني لسه مبتدئ",
    },
    {
      id: "example",
      labelAr: "مثال",
      labelEn: "Practical Example",
      prompt: "اديني مثال عملي يوضح الفكرة",
    },
    {
      id: "quiz_me",
      labelAr: "اختبرني على الجزء ده",
      labelEn: "Quiz Me on This",
      prompt: "اختبرني على الكلام ده بسؤال واحد",
    },
  ];
}

// ==========================
// 3. Language Directives
// ==========================

export function getStudyLangInstruction(studyLang: StudyLang): string {
  if (studyLang === "en") {
    return "Language rule: Write ALL content in clear, student-friendly academic English. Keep explanations concise, accurate, and easy to review before exams.";
  }
  if (studyLang === "ar") {
    return "قاعدة اللغة: اكتب الشرح بالكامل بلغة عربية واضحة وسلسة وبسيطة (عربية مفهومة وقريبة للطالب بدون تقعير وبدون حشو)، مع توضيح المصطلحات التقنية بالعربية.";
  }
  // "mix" (default — best for Egyptian university CS/Engineering/Business students)
  return "قاعدة اللغة (Mix): اكتب الشرح بلغة عربية مصرية/بيضاء بسيطة وسلسة ومباشرة جداً، مع الحفاظ على المصطلحات العلمية والتقنية والبرمجية بالإنجليزية كما هي في المحاضرة (مثل: Recursion، Normalization، Thread، Complexity، Pointer). ابعد تماماً عن الترجمة الحرفية الجامدة أو الحشو الممل.";
}

export function getStoredStudyLang(): StudyLang {
  try {
    const saved = localStorage.getItem("cic_ai_study_lang");
    if (saved === "ar" || saved === "mix" || saved === "en") return saved;
  } catch {}
  return "mix";
}

export function saveStoredStudyLang(studyLang: StudyLang) {
  try {
    localStorage.setItem("cic_ai_study_lang", studyLang);
  } catch {}
}

// ==========================
// 4. Gemini Structured Output Schemas
// ==========================

export const STUDY_RESPONSE_SCHEMAS = {
  summary: {
    type: "OBJECT",
    properties: {
      title: { type: "STRING" },
      sections: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            heading: { type: "STRING" },
            points: { type: "ARRAY", items: { type: "STRING" } },
          },
          required: ["heading", "points"],
        },
      },
    },
    required: ["sections"],
  },
  explain: {
    type: "OBJECT",
    properties: {
      explanation: { type: "STRING" },
      analogy: { type: "STRING" },
      examples: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["explanation"],
  },
  quiz: {
    type: "OBJECT",
    properties: {
      questions: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            q: { type: "STRING" },
            options: { type: "ARRAY", items: { type: "STRING" } },
            answer: { type: "INTEGER" },
            explanation: { type: "STRING" },
          },
          required: ["q", "options", "answer"],
        },
      },
    },
    required: ["questions"],
  },
  flashcards: {
    type: "OBJECT",
    properties: {
      cards: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            front: { type: "STRING" },
            back: { type: "STRING" },
          },
          required: ["front", "back"],
        },
      },
    },
    required: ["cards"],
  },
  glossary: {
    type: "OBJECT",
    properties: {
      terms: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            en: { type: "STRING" },
            ar: { type: "STRING" },
            note: { type: "STRING" },
          },
          required: ["en", "ar", "note"],
        },
      },
    },
    required: ["terms"],
  },
  formula: {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            expression: { type: "STRING" },
            note: { type: "STRING" },
          },
          required: ["name", "expression", "note"],
        },
      },
    },
    required: ["items"],
  },
  plan: {
    type: "OBJECT",
    properties: {
      days: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            day: { type: "STRING" },
            focus: { type: "STRING" },
            tasks: { type: "ARRAY", items: { type: "STRING" } },
          },
          required: ["day", "focus", "tasks"],
        },
      },
      tips: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["days"],
  },
  ask: {
    type: "OBJECT",
    properties: {
      answer: { type: "STRING" },
      related: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["answer"],
  },
  multiplan: {
    type: "OBJECT",
    properties: {
      plan_title: { type: "STRING" },
      days: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            day: { type: "STRING" },
            daily_goal: { type: "STRING" },
            sessions: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  subject: { type: "STRING" },
                  focus: { type: "STRING" },
                  minutes: { type: "INTEGER" },
                },
                required: ["subject", "focus", "minutes"],
              },
            },
          },
          required: ["day", "sessions"],
        },
      },
      tips: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["days"],
  },
  block: {
    type: "OBJECT",
    properties: {
      explanation: { type: "STRING" },
      key_points: { type: "ARRAY", items: { type: "STRING" } },
      example: { type: "STRING" },
      check_questions: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["explanation"],
  },
};

// ==========================
// 5. Robust JSON Parser
// ==========================

function repairJsonString(raw: string): string {
  // Remove BOM and zero-width chars
  let s = raw.replace(/^\uFEFF/, "").trim();
  // Remove trailing commas before } or ]
  s = s.replace(/,\s*([}\]])/g, "$1");
  // Fix invalid backslash escapes (common when models put LaTeX like \alpha or \sum inside JSON strings)
  s = s.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
  return s;
}

export function parseStructuredJson<T>(rawText: string): T | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();

  const candidates: string[] = [trimmed];

  // Extract ```json ... ``` fenced block if present
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch && fencedMatch[1]) {
    candidates.push(fencedMatch[1].trim());
  }

  // Extract outermost {...} or [...]
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  const firstBracket = trimmed.indexOf("[");
  const lastBracket = trimmed.lastIndexOf("]");
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    candidates.push(trimmed.slice(firstBracket, lastBracket + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      try {
        return JSON.parse(repairJsonString(candidate)) as T;
      } catch {
        continue;
      }
    }
  }
  return null;
}

// ==========================
// 6. Normalizers (Graceful Fallbacks)
// ==========================

export function parseSummaryResult(rawText: string): SummaryResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  if (parsed && Array.isArray(parsed.sections) && parsed.sections.length > 0) {
    const sections: SummarySection[] = parsed.sections
      .map((s: any) => ({
        heading: String(s?.heading || s?.title || "").trim(),
        points: Array.isArray(s?.points)
          ? s.points.map((p: any) => String(p).trim()).filter(Boolean)
          : typeof s?.content === "string"
          ? [s.content.trim()]
          : [],
      }))
      .filter((s: SummarySection) => s.heading || s.points.length > 0);
    if (sections.length > 0) {
      return {
        title: parsed.title ? String(parsed.title).trim() : undefined,
        sections,
      };
    }
  }
  return null;
}

export function parseExplainResult(rawText: string): ExplainResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  if (parsed && typeof parsed.explanation === "string" && parsed.explanation.trim()) {
    return {
      explanation: parsed.explanation.trim(),
      analogy: typeof parsed.analogy === "string" && parsed.analogy.trim() ? parsed.analogy.trim() : undefined,
      examples: Array.isArray(parsed.examples)
        ? parsed.examples.map((e: any) => String(e).trim()).filter(Boolean)
        : undefined,
    };
  }
  return null;
}

export function parseQuizResult(rawText: string): QuizQuestion[] {
  const parsed = parseStructuredJson<any>(rawText);
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
    ? parsed.questions
    : [];

  return list
    .map((item: any) => {
      const options = Array.isArray(item?.options) ? item.options.map((o: any) => String(o).trim()) : [];
      const rawAns =
        typeof item?.answer === "number"
          ? item.answer
          : typeof item?.correctIndex === "number"
          ? item.correctIndex
          : 0;
      const correctIndex = options.length > 0 ? Math.max(0, Math.min(options.length - 1, rawAns)) : 0;
      return {
        question: String(item?.q || item?.question || "").trim(),
        options,
        correctIndex,
        explanation: String(item?.explanation || item?.reason || "").trim(),
      };
    })
    .filter((q: QuizQuestion) => q.question.length > 0 && q.options.length >= 2);
}

export function parseFlashcardsResult(rawText: string): FlashcardsResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  const rawCards = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cards) ? parsed.cards : [];
  const cards: FlashcardItem[] = rawCards
    .map((c: any) => ({
      front: String(c?.front || c?.question || c?.term || "").trim(),
      back: String(c?.back || c?.answer || c?.definition || "").trim(),
    }))
    .filter((c: FlashcardItem) => c.front && c.back);
  return cards.length > 0 ? { cards } : null;
}

export function parseGlossaryResult(rawText: string): GlossaryResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  const rawTerms = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.terms) ? parsed.terms : [];
  const terms: GlossaryTerm[] = rawTerms
    .map((t: any) => ({
      en: String(t?.en || t?.term || "").trim(),
      ar: String(t?.ar || t?.arabic || "").trim(),
      note: String(t?.note || t?.definition || t?.meaning || "").trim(),
    }))
    .filter((t: GlossaryTerm) => t.en || t.ar);
  return terms.length > 0 ? { terms } : null;
}

export function parseFormulaResult(rawText: string): FormulaResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  const rawItems = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
  const items: FormulaItem[] = rawItems
    .map((f: any) => ({
      name: String(f?.name || f?.title || "").trim(),
      expression: String(f?.expression || f?.formula || f?.code || "").trim(),
      note: String(f?.note || f?.description || "").trim(),
    }))
    .filter((f: FormulaItem) => f.name || f.expression);
  return items.length > 0 ? { items } : null;
}

export function parseLecturePlanResult(rawText: string): LecturePlanResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  if (!parsed || !Array.isArray(parsed.days)) return null;
  const days: LecturePlanDay[] = parsed.days
    .map((d: any, idx: number) => ({
      day: d?.day !== undefined && d?.day !== null ? d.day : idx + 1,
      focus: String(d?.focus || d?.title || "").trim(),
      tasks: Array.isArray(d?.tasks) ? d.tasks.map((t: any) => String(t).trim()).filter(Boolean) : [],
    }))
    .filter((d: LecturePlanDay) => d.focus || d.tasks.length > 0);
  if (days.length === 0) return null;
  const tips = Array.isArray(parsed.tips) ? parsed.tips.map((t: any) => String(t).trim()).filter(Boolean) : undefined;
  return { days, tips };
}

export function parseAskResult(rawText: string): AskResult {
  const parsed = parseStructuredJson<any>(rawText);
  if (parsed && typeof parsed.answer === "string" && parsed.answer.trim()) {
    return {
      answer: parsed.answer.trim(),
      related: Array.isArray(parsed.related)
        ? parsed.related.map((r: any) => String(r).trim()).filter(Boolean)
        : undefined,
    };
  }
  return { answer: rawText.trim() };
}

export function parseMultiPlanResult(rawText: string): MultiPlanResult | null {
  const parsed = parseStructuredJson<any>(rawText);
  if (!parsed || !Array.isArray(parsed.days)) return null;
  const days: MultiPlanDay[] = parsed.days
    .map((d: any, idx: number) => ({
      day: d?.day !== undefined && d?.day !== null ? d.day : idx + 1,
      daily_goal: d?.daily_goal ? String(d.daily_goal).trim() : undefined,
      sessions: Array.isArray(d?.sessions)
        ? d.sessions
            .map((s: any) => ({
              subject: String(s?.subject || "").trim(),
              focus: String(s?.focus || "").trim(),
              minutes: Math.max(15, Number(s?.minutes) || 45),
            }))
            .filter((s: MultiPlanSession) => s.subject || s.focus)
        : [],
    }))
    .filter((d: MultiPlanDay) => d.sessions.length > 0);
  if (days.length === 0) return null;
  return {
    plan_title: parsed.plan_title ? String(parsed.plan_title).trim() : undefined,
    days,
    tips: Array.isArray(parsed.tips) ? parsed.tips.map((t: any) => String(t).trim()).filter(Boolean) : undefined,
  };
}

export function parseBlockExplainResult(rawText: string): BlockExplainResult {
  const parsed = parseStructuredJson<any>(rawText);
  if (parsed && typeof parsed.explanation === "string" && parsed.explanation.trim()) {
    return {
      explanation: parsed.explanation.trim(),
      key_points: Array.isArray(parsed.key_points)
        ? parsed.key_points.map((p: any) => String(p).trim()).filter(Boolean)
        : undefined,
      example: typeof parsed.example === "string" && parsed.example.trim() ? parsed.example.trim() : undefined,
      check_questions: Array.isArray(parsed.check_questions)
        ? parsed.check_questions.map((q: any) => String(q).trim()).filter(Boolean)
        : undefined,
    };
  }
  return { explanation: rawText.trim() };
}

// ==========================
// 7. Markdown Converters (for Copy / Word / PDF Export)
// ==========================

export function summaryToMarkdown(data: SummaryResult): string {
  const parts: string[] = [];
  if (data.title) parts.push(`# ${data.title}`);
  for (const sec of data.sections) {
    parts.push(`## ${sec.heading}`);
    for (const pt of sec.points) {
      parts.push(`- ${pt}`);
    }
  }
  return parts.join("\n\n");
}

export function explainToMarkdown(data: ExplainResult): string {
  const parts: string[] = [data.explanation];
  if (data.analogy) {
    parts.push(`### تشبيه يقرّب الفكرة\n> ${data.analogy}`);
  }
  if (data.examples && data.examples.length > 0) {
    parts.push(`### أمثلة عملية\n${data.examples.map((ex, i) => `${i + 1}. ${ex}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

export function flashcardsToMarkdown(data: FlashcardsResult): string {
  return data.cards
    .map((c, i) => `### بطاقة ${i + 1}\n- **السؤال / المفهوم:** ${c.front}\n- **الإجابة:** ${c.back}`)
    .join("\n\n---\n\n");
}

export function glossaryToMarkdown(data: GlossaryResult): string {
  const rows = [
    "| المصطلح (English) | المعنى بالعربي | الشرح والملاحظة |",
    "|---|---|---|",
    ...data.terms.map((t) => `| ${t.en} | ${t.ar} | ${t.note} |`),
  ];
  return rows.join("\n");
}

export function formulaToMarkdown(data: FormulaResult): string {
  return data.items
    .map((f, i) => `### ${i + 1}. ${f.name}\n\n${f.expression}\n\n> ${f.note}`)
    .join("\n\n---\n\n");
}

export function lecturePlanToMarkdown(data: LecturePlanResult): string {
  const parts = data.days.map(
    (d) =>
      `## اليوم ${d.day}: ${d.focus}\n${d.tasks.map((t) => `- ${t}`).join("\n")}`
  );
  if (data.tips && data.tips.length > 0) {
    parts.push(`## نصائح للمذاكرة\n${data.tips.map((t) => `- ${t}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

export function multiPlanToMarkdown(data: MultiPlanResult): string {
  const parts: string[] = [];
  if (data.plan_title) parts.push(`# ${data.plan_title}`);
  for (const d of data.days) {
    parts.push(`## اليوم ${d.day}${d.daily_goal ? ` — ${d.daily_goal}` : ""}`);
    for (const s of d.sessions) {
      parts.push(`- **${s.subject}** (${s.minutes} دقيقة): ${s.focus}`);
    }
  }
  if (data.tips && data.tips.length > 0) {
    parts.push(`## نصائح خطة الامتحان\n${data.tips.map((t) => `- ${t}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

export function blockToMarkdown(subject: string, focus: string, data: BlockExplainResult): string {
  const parts: string[] = [`# ${subject} — ${focus}`, data.explanation];
  if (data.key_points && data.key_points.length > 0) {
    parts.push(`## أهم النقاط\n${data.key_points.map((p) => `- ${p}`).join("\n")}`);
  }
  if (data.example) {
    parts.push(`## مثال تطبيقي\n${data.example}`);
  }
  if (data.check_questions && data.check_questions.length > 0) {
    parts.push(`## أسئلة مراجعة سريعة\n${data.check_questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

// ==========================
// 8. Prompt Builders & Executors
// ==========================

export function buildFullSlideBatchPrompt(params: {
  title: string;
  courseName?: string;
  start: number;
  end: number;
  totalSlides: number;
  studyLang: StudyLang;
}): string {
  const { title, courseName, start, end, totalSlides, studyLang } = params;
  const courseStr = courseName ? ` في مقرر ${courseName}` : "";

  return `أنت مساعد مذاكرة جامعي ممتاز. مهمتك شرح السلايدات من رقم [${start}] إلى رقم [${end}] فقط (من إجمالي ${totalSlides} سلايد) في محاضرة "${title}"${courseStr}.

${getStudyLangInstruction(studyLang)}

قواعد مهمة جداً لجودة الشرح:
1. التزم فقط بنطاق السلايدات من [${start}] إلى [${end}] بالترتيب وابدأ كل سلايد بهذا العنوان الدقيق:
## 📄 السلايد ${start}: [عنوان واضح للسلايد]
...
## 📄 السلايد ${end}: [عنوان واضح للسلايد]
2. التزم بمحتوى المحاضرة المرفق ولا تخترع معلومات من خارجها.
3. كن ذكياً ومرناً في الشرح حسب محتوى كل سلايد (ممنوع الحشو أو القوالب المكررة على الفاضي):
   - لو سلايد غلاف/عنوان/فهرس: لخصه في سطرين فقط (ماذا سنتعلم).
   - لو سلايد مفهوم أو نظرية: اشرح الفكرة ببساطة + مثال واقعي أو مقارنة قصيرة.
   - لو سلايد فيها معادلة أو مسألة حسابية: اشرح خطوات الحل بوضوح بصيغة LaTeX ($...$ و $$...$$) ثم اكتب الناتج النهائي.
   - لو سلايد فيها كود أو خوارزمية: اشرح فكرة الكود، خطوات تنفيذه، الناتج (Output)، وأي Edge Cases مهمة.
4. أضف ملاحظة امتحان قصيرة (⚠️ **نقطة امتحان**) فقط في السلايدات التي فيها فعلاً فكرة مهمة أو فخ شائع.

ابدأ فوراً بشرح السلايدات من ${start} إلى ${end}:`;
}

export function buildFullLectureSinglePrompt(params: {
  title: string;
  courseName?: string;
  detectedSlides: number;
  studyLang: StudyLang;
}): string {
  const { title, courseName, detectedSlides, studyLang } = params;
  const courseStr = courseName ? ` في مقرر ${courseName}` : "";
  const slideRule =
    detectedSlides > 0
      ? `ملف المحاضرة يحتوي على [${detectedSlides}] سلايد. اشرح السلايدات من 1 إلى ${detectedSlides} بالترتيب، وابدأ كل سلايد بعنوان:\n## 📄 السلايد [الرقم]: [عنوان السلايد]`
      : `اشرح أقسام وشرائح المحاضرة بالترتيب وابدأ كل سلايد/قسم بعنوان:\n## 📄 السلايد [الرقم]: [العنوان]`;

  return `أنت مساعد مذاكرة جامعي ممتاز. اشرح محاضرة "${title}"${courseStr} شرحاً واضحاً ومنظماً سلايد بسلايد بدون حشو وبدون اختصار مخل.

${getStudyLangInstruction(studyLang)}

${slideRule}

قواعد الشرح الذكي (تكيّف مع محتوى كل سلايد):
- لا تكرر قوالب جامدة على السلايدات البسيطة (سلايد العنوان أو الأجندة يُشرح في سطرين فقط).
- في المفاهيم النظرية: اشرح الفكرة ببساطة واربطها بمثال عملي أو مقارنة واضحة.
- في القوانين والمسائل: وضّح المعادلات بصيغة LaTeX ($...$ و $$...$$) واشرح الخطوات بالترتيب.
- في البرمجة: اعرض الكود داخل بلوك كود (\`\`\`...) مع شرح المنطق وناتج التنفيذ.
- أضف (⚠️ **نقطة امتحان**) في السلايدات المهمة التي يركز عليها الدكاترة.`;
}

export interface GenerateStudyModeParams {
  mode: Exclude<StudyMode, "full_explain" | "chat" | "external">;
  title: string;
  courseName?: string;
  studyLang: StudyLang;
  pdfUrl?: string | null;
  pdfText?: string | null;
  listContent?: string | null;
  days?: number;
  question?: string;
}

export async function generateStructuredStudyMode(
  params: GenerateStudyModeParams
): Promise<{ rawText: string; meta: AiCallMetaResult }> {
  const { mode, title, courseName, studyLang, pdfUrl, pdfText, listContent, days = 3, question = "" } = params;
  const courseStr = courseName ? ` في مقرر ${courseName}` : "";
  const langRule = getStudyLangInstruction(studyLang);
  const jsonRule = `أرجع النتيجة بصيغة JSON صالحة 100% فقط (بدون markdown fences وبدون أي كلام قبل أو بعد الـ JSON). إذا استخدمت رموز LaTeX داخل نصوص الـ JSON ضاعف الشرطة المائلة (مثلاً \\\\frac بدلاً من \\frac).`;

  let prompt = "";
  let responseSchema: Record<string, any> | null = null;

  if (mode === "summary") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.summary;
    prompt = `لخّص المحاضرة بعنوان "${title}"${courseStr} في ملخص منظم ومركز يغطي كل الأفكار الجوهرية في المحاضرة بدقة ووضوح.
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "title": "عنوان مختصر ومعبّر للملخص",
  "sections": [
    {
      "heading": "عنوان القسم أو الموضوع الرئيسي",
      "points": ["نقطة واضحة ومركزة 1", "نقطة واضحة ومركزة 2"]
    }
  ]
}
اجعل الأقسام مرتبة منطقياً حسب تسلسل المحاضرة (4 إلى 8 أقسام، وفي كل قسم 3 إلى 6 نقاط غنية ومفيدة للمراجعة قبل الامتحان).`;
  } else if (mode === "explain") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.explain;
    prompt = `اشرح المحاضرة بعنوان "${title}"${courseStr} ببساطة ووضوح كأنك بتشرحها لطالب عاوز يفهم الفكرة من جذورها بسرعة وبثقة.
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "explanation": "شرح واضح ومنظم ومبسط للأفكار الأساسية في المحاضرة (يمكن استخدام **bold** وعناوين فرعية وفقرات قصيرة)",
  "analogy": "تشبيه ذكي من الحياة اليومية يقرّب الفكرة الأساسية للمحاضرة",
  "examples": [
    "مثال عملي أو تطبيقي 1 من واقع المادة",
    "مثال عملي أو تطبيقي 2 يثبت الفهم"
  ]
}`;
  } else if (mode === "quiz") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.quiz;
    prompt = `أنشئ اختباراً تدريبياً من 6 إلى 8 أسئلة اختيار من متعدد (MCQ) عالية الجودة تقيس الفهم الحقيقي وتريكات الامتحانات للمحاضرة "${title}"${courseStr}.
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "questions": [
    {
      "q": "نص السؤال بوضوح؟",
      "options": ["الخيار الأول", "الخيار الثاني", "الخيار الثالث", "الخيار الرابع"],
      "answer": 0,
      "explanation": "توضيح مختصر ومقنع لسبب صحة الإجابة"
    }
  ]
}
مهم جداً: الحقل "answer" هو رقم index الإجابة الصحيحة بدءاً من 0 (من 0 إلى 3)، ونوّع موضع الإجابة الصحيحة بين الأسئلة.`;
  } else if (mode === "flashcards") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.flashcards;
    prompt = `أنشئ من 10 إلى 14 بطاقة مراجعة (Flashcards) ذكية للمذاكرة السريعة والاسترجاع النشط (Active Recall) لمحاضرة "${title}"${courseStr}.
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "cards": [
    {
      "front": "سؤال مختصر أو مصطلح أو فكرة رئيسية",
      "back": "إجابة واضحة ومباشرة ومختصرة سهلة التذكر"
    }
  ]
}
غطّي أهم التعريفات، الفروقات، القواعد، وأسئلة الامتحانات المتكررة في المحاضرة.`;
  } else if (mode === "glossary") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.glossary;
    prompt = `استخرج قاموساً بأهم المصطلحات والمفاهيم الأساسية في محاضرة "${title}"${courseStr} (من 8 إلى 16 مصطلحاً).
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "terms": [
    {
      "en": "English Term",
      "ar": "المعنى المقابل بالعربي",
      "note": "شرح مبسط للمصطلح ودوره في المحاضرة في جملة أو جملتين"
    }
  ]
}`;
  } else if (mode === "formula") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.formula;
    prompt = `استخرج "ورقة القوانين والقواعد / الأكواد المرجعية" (Cheat Sheet) لمحاضرة "${title}"${courseStr}.
إذا كانت المحاضرة رياضية/علمية استخرج القوانين والمعادلات (بصيغة LaTeX داخل $$...$$ أو $...$).
إذا كانت برمجية استخرج أهم الأوامر/الـ Syntax/الـ Complexity/الخوارزميات.
إذا كانت نظرية استخرج أهم القواعد والأطر والخطوات المنهجية التي يجب حفظها.
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "items": [
    {
      "name": "اسم القانون أو القاعدة أو الأمر",
      "expression": "المعادلة بصيغة LaTeX (مثل $$E = mc^2$$) أو صيغة الكود/القاعدة",
      "note": "متى نستخدمه + شرح سريع للمتغيرات أو ملحوظة امتحان مهمة"
    }
  ]
}`;
  } else if (mode === "plan") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.plan;
    const clampedDays = Math.max(1, Math.min(14, Number(days) || 3));
    prompt = `أنشئ جدول مذاكرة عملي وواقعي لمحاضرة "${title}"${courseStr} موزّعاً على [${clampedDays}] ${clampedDays === 1 ? "يوم واحد" : "أيام"} بناءً على أقسام وموضوعات المحاضرة الفعلية.
${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "days": [
    {
      "day": "1",
      "focus": "التركيز الرئيسي لهذا اليوم من موضوعات المحاضرة",
      "tasks": [
        "مهمة مذاكرة محددة وواضحة 1",
        "مهمة مذاكرة أو تطبيق عملي 2",
        "مراجعة أو حل تمارين 3"
      ]
    }
  ],
  "tips": [
    "نصيحة عملية لإتقان هذه المحاضرة قبل الامتحان 1",
    "نصيحة عملية 2"
  ]
}`;
  } else if (mode === "ask") {
    responseSchema = STUDY_RESPONSE_SCHEMAS.ask;
    prompt = `أجب بدقة ووضوح عن سؤال الطالب التالي حول محاضرة "${title}"${courseStr} اعتماداً على محتوى المحاضرة:

سؤال الطالب:
"${question}"

${langRule}
${jsonRule}

الهيكل المطلوب بالضبط:
{
  "answer": "إجابة دقيقة ومباشرة ومنظمة (يمكن استخدام **bold** ومعادلات LaTeX وأكواد إذا لزم)",
  "related": [
    "سؤال متابعة مقترح 1 يعمّق فهم الطالب",
    "سؤال متابعة مقترح 2",
    "سؤال متابعة مقترح 3"
  ]
}`;
  }

  const meta = await callGeminiApiWithMeta({
    prompt,
    pdfUrl,
    pdfText,
    listContent,
    jsonMode: true,
    responseSchema,
    mode,
    maxOutputTokens: 8192,
  });

  return { rawText: meta.text, meta };
}

// ==========================
// 9. Multi-Subject Study Plan (/api/multiplan equivalent)
// ==========================

export interface MultiPlanSubjectInput {
  subject: string;
  contentText: string;
  pdfUrl?: string | null;
}

export async function generateMultiSubjectPlan(params: {
  subjects: MultiPlanSubjectInput[];
  days?: number;
  examDate?: string;
  hoursPerDay: number;
  studyLang: StudyLang;
}): Promise<{ result: MultiPlanResult; rawText: string; meta: AiCallMetaResult }> {
  const { subjects, days, examDate, hoursPerDay, studyLang } = params;

  let targetDays = Number(days) || 5;
  if (examDate) {
    const now = new Date();
    const exam = new Date(examDate);
    const diffDays = Math.ceil((exam.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays >= 1) {
      targetDays = Math.min(30, diffDays);
    }
  }
  targetDays = Math.max(1, Math.min(30, targetDays));
  const safeHours = Math.max(1, Math.min(16, Number(hoursPerDay) || 3));
  const minutesPerDay = Math.round(safeHours * 60);

  const perSubjectBudget = Math.max(2500, Math.floor(38000 / Math.max(1, subjects.length)));
  const subjectsBlock = subjects
    .map((s, idx) => {
      const snippet = s.contentText.trim()
        ? s.contentText.trim().slice(0, perSubjectBudget)
        : "(لم يتم استخراج نص — اعتمد على اسم المادة والموضوعات الأساسية المرتبطة بها)";
      return `=== المادة ${idx + 1}: ${s.subject} ===\n${snippet}`;
    })
    .join("\n\n");

  const prompt = `أنشئ جدول مذاكرة متكامل لأكثر من مادة جامعية يوزّع المواد التالية بذكاء وتوازن على [${targetDays}] يوم بمعدل تقريبي [${safeHours}] ساعات يومياً (${minutesPerDay} دقيقة يومياً)${examDate ? ` حتى تاريخ الامتحان (${examDate})` : ""}.

${getStudyLangInstruction(studyLang)}
أرجع النتيجة بصيغة JSON صالحة 100% فقط (بدون markdown fences وبدون أي نص خارج الـ JSON).

المواد ومحتواها:
${subjectsBlock}

الهيكل المطلوب بالضبط:
{
  "plan_title": "عنوان مميز لخطة المذاكرة",
  "days": [
    {
      "day": "1",
      "daily_goal": "الهدف الأساسي لليوم الأول",
      "sessions": [
        {
          "subject": "اسم المادة بالضبط كما ورد أعلاه",
          "focus": "الموضوع أو الجزء المحدد المطلوب مذاكرته في هذه الجلسة",
          "minutes": 60
        }
      ]
    }
  ],
  "tips": [
    "نصيحة عملية لإدارة الوقت والمراجعة",
    "نصيحة لتثبيت المعلومات قبل الامتحان"
  ]
}

قواعد مهمة:
- احرص أن يكون مجموع الدقائق (minutes) لكل يوم قريباً من ${minutesPerDay} دقيقة ومقسماً لجلسات مركزة (30 إلى 90 دقيقة للجلسة).
- خصص وقتاً للمراجعة وحل الأسئلة خاصة في الأيام الأخيرة.
- التزم بأسماء المواد كما وردت بالضبط في حقل "subject".`;

  const meta = await callGeminiApiWithMeta({
    prompt,
    jsonMode: true,
    responseSchema: STUDY_RESPONSE_SCHEMAS.multiplan,
    mode: "multiplan",
    skipPdfDownload: true,
    maxOutputTokens: 8192,
  });

  const parsed = parseMultiPlanResult(meta.text);
  if (!parsed) {
    throw new Error("تعذر قراءة جدول المذاكرة من استجابة الذكاء الاصطناعي، يرجى المحاولة مرة أخرى.");
  }

  return { result: parsed, rawText: meta.text, meta };
}

// ==========================
// 10. Session Block Explainer (/api/block equivalent)
// ==========================

export async function generateSessionBlockExplanation(params: {
  subject: string;
  focus: string;
  minutes: number;
  studyLang: StudyLang;
  pdfUrl?: string | null;
  pdfText?: string | null;
  listContent?: string | null;
}): Promise<{ result: BlockExplainResult; rawText: string; meta: AiCallMetaResult }> {
  const { subject, focus, minutes, studyLang, pdfUrl, pdfText, listContent } = params;

  const prompt = `اشرح جلسة المذاكرة المحددة التالية بشكل مركز وعملي يناسب جلسة مدتها ${minutes} دقيقة:
- المادة / المحاضرة: ${subject}
- موضوع الجلسة المطلوب التركيز عليه (Focus): ${focus}

${getStudyLangInstruction(studyLang)}
أرجع النتيجة بصيغة JSON صالحة 100% فقط (بدون markdown fences وبدون أي نص خارج الـ JSON). إذا استخدمت رموز LaTeX ضاعف الشرطة المائلة (\\\\).

الهيكل المطلوب بالضبط:
{
  "explanation": "شرح واضح ومباشر ومركز للجزء المحدد في هذه الجلسة فقط اعتماداً على المحتوى المرفق",
  "key_points": [
    "نقطة أساسية يجب تذكرها 1",
    "نقطة أساسية 2",
    "نقطة أساسية 3"
  ],
  "example": "مثال عملي أو مسألة قصيرة محلولة توضح الفكرة",
  "check_questions": [
    "سؤال مراجعة ذاتية سريع 1 يختبر فهم الطالب للجلسة",
    "سؤال مراجعة ذاتية سريع 2"
  ]
}`;

  const meta = await callGeminiApiWithMeta({
    prompt,
    pdfUrl,
    pdfText,
    listContent,
    jsonMode: true,
    responseSchema: STUDY_RESPONSE_SCHEMAS.block,
    mode: "block",
    maxOutputTokens: 4096,
  });

  const result = parseBlockExplainResult(meta.text);
  return { result, rawText: meta.text, meta };
}

// ==========================
// 11. Context-Aware Follow-Up Chat (/api/chat equivalent)
// ==========================

export async function sendFollowUpChat(params: {
  contextJsonOrText: string;
  history: { role: "user" | "model"; text: string }[];
  message: string;
  studyLang: StudyLang;
  lectureTitle: string;
  courseName?: string;
  pdfUrl?: string | null;
  pdfText?: string | null;
  listContent?: string | null;
}): Promise<AiCallMetaResult> {
  const {
    contextJsonOrText,
    history,
    message,
    studyLang,
    lectureTitle,
    courseName,
    pdfUrl,
    pdfText,
    listContent,
  } = params;

  const courseStr = courseName ? ` في مقرر ${courseName}` : "";
  const trimmedContext = contextJsonOrText ? contextJsonOrText.trim().slice(0, 12000) : "";

  const prompt = `أنت مساعد مذاكرة جامعي ذكي ترد على متابعة الطالب حول "${lectureTitle}"${courseStr}.
${getStudyLangInstruction(studyLang)}

${trimmedContext ? `السياق / النتيجة التي يناقشها الطالب الآن:\n${trimmedContext}\n\n` : ""}رسالة الطالب الحالية:
"${message}"

قواعد الرد:
- أجب مباشرة بوضوح واختصار ذكي بدون مقدمات طويلة.
- استخدم **bold** لإبراز المصطلحات والأفكار المهمة، و LaTeX ($...$ / $$...$$) للمعادلات، وبلوكات كود للبرمجة.
- لو الطالب طلب "اختبرني بسؤال واحد"، اسأله سؤالاً واحداً واضحاً وانتظر إجابته (بدون كشف الإجابة مباشرة إلا لو طلبها أو بعد ما يجاوب).`;

  const historyFormatted = history.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));

  return callGeminiApiWithMeta({
    prompt,
    pdfUrl,
    pdfText,
    listContent,
    history: historyFormatted,
    mode: "chat",
    skipPdfDownload: Boolean(pdfText && pdfText.trim().length > 150) || Boolean(trimmedContext.length > 500),
    maxOutputTokens: 4096,
  });
}
