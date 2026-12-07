// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  getQuickFollowUpActions,
  parseSummaryResult,
  parseExplainResult,
  parseQuizResult,
  parseFlashcardsResult,
  parseGlossaryResult,
  parseFormulaResult,
  parseLecturePlanResult,
  parseAskResult,
  parseMultiPlanResult,
  parseBlockExplainResult,
  summaryToMarkdown,
  multiPlanToMarkdown,
} from "@/lib/ai-study";

describe("AI Study Structured Parsers & Prompts", () => {
  it("returns exact quick follow-up prompts for default and plan variants", () => {
    const def = getQuickFollowUpActions("default");
    expect(def.map((a) => a.prompt)).toEqual([
      "اشرح النتيجة دي بتفصيل أعمق",
      "بسّط الشرح ده أكتر كأني لسه مبتدئ",
      "اديني مثال عملي يوضح الفكرة",
      "اختبرني على الكلام ده بسؤال واحد",
    ]);

    const plan = getQuickFollowUpActions("plan");
    expect(plan[0].prompt).toBe("اشرح الجزء ده بتفصيل أعمق");
  });

  it("parses summary JSON including fenced blocks", () => {
    const raw = '```json\n{"title":"OS Processes","sections":[{"heading":"States","points":["Ready","Running"]}]}\n```';
    const parsed = parseSummaryResult(raw);
    expect(parsed).toEqual({
      title: "OS Processes",
      sections: [{ heading: "States", points: ["Ready", "Running"] }],
    });
    expect(summaryToMarkdown(parsed!)).toContain("## States");
  });

  it("parses explain JSON with analogy and examples", () => {
    const parsed = parseExplainResult(
      JSON.stringify({
        explanation: "Recursion means a function calls itself.",
        analogy: "Like Russian nesting dolls.",
        examples: ["Factorial", "Fibonacci"],
      })
    );
    expect(parsed?.analogy).toBe("Like Russian nesting dolls.");
    expect(parsed?.examples).toHaveLength(2);
  });

  it("parses both new { questions: [{ q, options, answer }] } and legacy quiz formats", () => {
    const modern = parseQuizResult(
      JSON.stringify({
        questions: [
          { q: "What is O(1)?", options: ["Constant", "Linear"], answer: 0, explanation: "Fixed steps" },
        ],
      })
    );
    expect(modern).toHaveLength(1);
    expect(modern[0].question).toBe("What is O(1)?");
    expect(modern[0].correctIndex).toBe(0);

    const legacy = parseQuizResult(
      JSON.stringify([
        { question: "Legacy Q", options: ["A", "B"], correctIndex: 1, explanation: "B is right" },
      ])
    );
    expect(legacy).toHaveLength(1);
    expect(legacy[0].correctIndex).toBe(1);
  });

  it("parses flashcards, glossary, and formulas (even with unescaped LaTeX backslashes)", () => {
    const fc = parseFlashcardsResult(JSON.stringify({ cards: [{ front: "SQL", back: "Structured Query Language" }] }));
    expect(fc?.cards).toHaveLength(1);

    const gl = parseGlossaryResult(JSON.stringify({ terms: [{ en: "Deadlock", ar: "الجمود", note: "Circular wait" }] }));
    expect(gl?.terms[0].en).toBe("Deadlock");

    // Simulate LLM forgetting to double-escape \sum and \alpha inside JSON
    const rawFormula = '{"items":[{"name":"Mean","expression":"$$\\mu = \\alpha + \\sum x_i$$","note":"Average"}]}';
    const fm = parseFormulaResult(rawFormula);
    expect(fm?.items).toHaveLength(1);
    expect(fm?.items[0].name).toBe("Mean");
  });

  it("parses lecture plan, multiplan, ask, and session block results", () => {
    const lp = parseLecturePlanResult(
      JSON.stringify({ days: [{ day: 1, focus: "Trees", tasks: ["Read slides", "Solve 3 problems"] }], tips: ["Practice"] })
    );
    expect(lp?.days[0].tasks).toHaveLength(2);

    const mp = parseMultiPlanResult(
      JSON.stringify({
        plan_title: "Finals Week",
        days: [{ day: 1, daily_goal: "Finish DB + OS", sessions: [{ subject: "DB", focus: "Normalization", minutes: 60 }] }],
        tips: ["Sleep well"],
      })
    );
    expect(mp?.plan_title).toBe("Finals Week");
    expect(multiPlanToMarkdown(mp!)).toContain("Normalization");

    const ask = parseAskResult(JSON.stringify({ answer: "3NF removes transitive dependencies.", related: ["What is BCNF?"] }));
    expect(ask.related).toEqual(["What is BCNF?"]);

    const block = parseBlockExplainResult(
      JSON.stringify({
        explanation: "Binary search halves the array each step.",
        key_points: ["Requires sorted array", "O(log n)"],
        example: "Searching 7 in [1,3,5,7,9]",
        check_questions: ["What if array is unsorted?"],
      })
    );
    expect(block.key_points).toHaveLength(2);
    expect(block.check_questions).toHaveLength(1);
  });
});
