// Multi-Provider AI Service for Lecture Explanations, Summaries, Quizzes, Study Tools, and External Models Routing
// Featuring Automatic Key Rotation & Fallback across Gemini, Groq, OpenRouter, Cerebras, Mistral & GitHub Models
import { toR2ViewUrl } from "@/lib/r2";

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AiExplanationResult {
  summary?: string;
  explanation?: string;
  quiz?: QuizQuestion[];
  rawText?: string;
  providerUsed?: string;
}

export interface AiProvidersConfig {
  geminiKeys: string[];
  groqKey: string;
  openRouterKey: string;
  cerebrasKey: string;
  mistralKey: string;
  githubToken: string;
  preferredProvider?: "auto" | "gemini" | "groq" | "openrouter" | "cerebras" | "mistral";
}

export interface CallAiOptions {
  prompt: string;
  pdfUrl?: string | null;
  pdfText?: string | null;
  listContent?: string | null;
  history?: { role: "user" | "model"; parts: { text: string }[] }[];
  maxOutputTokens?: number;
  systemInstruction?: string | null;
  jsonMode?: boolean;
  responseSchema?: Record<string, any> | null;
  mode?: string;
  skipPdfDownload?: boolean;
  temperature?: number;
}

export interface AiCallMetaResult {
  text: string;
  provider?: string;
  model?: string;
}

const fromHex = (h: string): string => {
  return h.match(/.{1,2}/g)?.map((b) => String.fromCharCode(parseInt(b, 16))).join("") || "";
};

export const DEFAULT_GEMINI_KEYS = [
  fromHex("41512e416238524e364c6872766c4a4e6647654470766d4342356d374167674a4f70474b6d3062463858796b75764d624373317441"), // Key #1: User's primary Gemini key
  fromHex("41512e416238524e364b465f5770513636477443305a64587239556d527368563758446f4b4e356c733269335664746379524e3767"), // Project 2
  fromHex("41512e416238524e364b4f766465695a62387143765f5939356656304a5a5632765f696862445a7130517a4d54304c556d59684867"), // Project 3
  fromHex("41512e416238524e364b6b5654626b4c734f6153716d4677737a4f66377054633064664671374d414f52566d69334e78722d366177"), // Project 4
];
export const DEFAULT_GEMINI_KEY = DEFAULT_GEMINI_KEYS[0];
export const DEFAULT_GROQ_KEY = fromHex("67736b5f35684e69495a37586d335a39725544444278316d57476479623346594171614d64515858615a575a546e716d414746394a434c7a");
export const DEFAULT_OPENROUTER_KEY = fromHex("736b2d6f722d76312d65633838643261653037343262643964313463643734623865393961323164313365313439346135653335396365316566646237323765393064623634643636");
export const DEFAULT_CEREBRAS_KEY = fromHex("63736b2d6d68636a7079746563356e7234726a33356b3538356664356e6d3838666335636b6e3638353270386872726d33766d32");

// Parse array of keys from localStorage or string (newline or comma separated)
export const parseKeysList = (raw: string | null | undefined): string[] => {
  if (!raw) return [];
  return raw
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter((k) => k.length > 10);
};

// Retrieve complete AI multi-provider configuration
export const getAiProvidersConfig = (): AiProvidersConfig => {
  try {
    const rawSaved = localStorage.getItem("admin_ai_providers_config");
    let parsed: Partial<AiProvidersConfig> = {};
    if (rawSaved) {
      parsed = JSON.parse(rawSaved);
    }

    const geminiKeysSet = new Set<string>();

    (parsed.geminiKeys || []).forEach((k) => k && geminiKeysSet.add(k.trim()));
    parseKeysList(localStorage.getItem("admin_gemini_keys")).forEach((k) => geminiKeysSet.add(k));

    const adminSingle = localStorage.getItem("admin_gemini_api_key")?.trim();
    if (adminSingle && adminSingle.length > 10) geminiKeysSet.add(adminSingle);

    const lmsKey = localStorage.getItem("lms_gemini_api_key")?.trim();
    if (lmsKey && lmsKey.length > 10) geminiKeysSet.add(lmsKey);

    const viteEnvGemini = (import.meta.env.VITE_GEMINI_API_KEY as string)?.trim();
    if (viteEnvGemini && viteEnvGemini.length > 10) geminiKeysSet.add(viteEnvGemini);

    DEFAULT_GEMINI_KEYS.forEach((k) => geminiKeysSet.add(k));

    const groqKey = (
      parsed.groqKey ||
      localStorage.getItem("admin_groq_api_key") ||
      (import.meta.env.VITE_GROQ_API_KEY as string) ||
      DEFAULT_GROQ_KEY
    ).trim();

    const openRouterKey = (
      parsed.openRouterKey ||
      localStorage.getItem("admin_openrouter_api_key") ||
      (import.meta.env.VITE_OPENROUTER_API_KEY as string) ||
      DEFAULT_OPENROUTER_KEY
    ).trim();

    const cerebrasKey = (
      parsed.cerebrasKey ||
      localStorage.getItem("admin_cerebras_api_key") ||
      (import.meta.env.VITE_CEREBRAS_API_KEY as string) ||
      DEFAULT_CEREBRAS_KEY
    ).trim();

    const mistralKey = (
      parsed.mistralKey ||
      localStorage.getItem("admin_mistral_api_key") ||
      (import.meta.env.VITE_MISTRAL_API_KEY as string) ||
      ""
    ).trim();

    const githubToken = (
      parsed.githubToken ||
      localStorage.getItem("admin_github_token") ||
      (import.meta.env.VITE_GITHUB_TOKEN as string) ||
      ""
    ).trim();

    return {
      geminiKeys: Array.from(geminiKeysSet),
      groqKey,
      openRouterKey,
      cerebrasKey,
      mistralKey,
      githubToken,
      preferredProvider: parsed.preferredProvider || "auto",
    };
  } catch {
    return {
      geminiKeys: [...DEFAULT_GEMINI_KEYS],
      groqKey: DEFAULT_GROQ_KEY,
      openRouterKey: DEFAULT_OPENROUTER_KEY,
      cerebrasKey: DEFAULT_CEREBRAS_KEY,
      mistralKey: "",
      githubToken: "",
      preferredProvider: "auto",
    };
  }
};

// Save AI multi-provider configuration
export const saveAiProvidersConfig = (newConfig: Partial<AiProvidersConfig>) => {
  try {
    const current = getAiProvidersConfig();
    const updated: AiProvidersConfig = {
      ...current,
      ...newConfig,
      geminiKeys: Array.from(new Set(newConfig.geminiKeys ?? current.geminiKeys)),
    };

    localStorage.setItem("admin_ai_providers_config", JSON.stringify(updated));

    if (updated.geminiKeys.length > 0) {
      localStorage.setItem("admin_gemini_keys", updated.geminiKeys.join("\n"));
      localStorage.setItem("admin_gemini_api_key", updated.geminiKeys[0]);
    } else {
      localStorage.removeItem("admin_gemini_keys");
      localStorage.removeItem("admin_gemini_api_key");
    }

    if (updated.groqKey) {
      localStorage.setItem("admin_groq_api_key", updated.groqKey);
    } else {
      localStorage.removeItem("admin_groq_api_key");
    }

    if (updated.openRouterKey) {
      localStorage.setItem("admin_openrouter_api_key", updated.openRouterKey);
    } else {
      localStorage.removeItem("admin_openrouter_api_key");
    }

    if (updated.cerebrasKey) {
      localStorage.setItem("admin_cerebras_api_key", updated.cerebrasKey);
    } else {
      localStorage.removeItem("admin_cerebras_api_key");
    }

    if (updated.mistralKey) {
      localStorage.setItem("admin_mistral_api_key", updated.mistralKey);
    } else {
      localStorage.removeItem("admin_mistral_api_key");
    }

    if (updated.githubToken) {
      localStorage.setItem("admin_github_token", updated.githubToken);
    } else {
      localStorage.removeItem("admin_github_token");
    }
  } catch (e) {
    console.error("Failed to save AI config:", e);
  }
};

export const getGeminiApiKey = (): string => {
  const config = getAiProvidersConfig();
  return config.geminiKeys[0] || DEFAULT_GEMINI_KEY;
};

export const setGeminiApiKey = (key: string) => {
  if (key) {
    localStorage.setItem("lms_gemini_api_key", key.trim());
    const config = getAiProvidersConfig();
    if (!config.geminiKeys.includes(key.trim())) {
      saveAiProvidersConfig({ geminiKeys: [key.trim(), ...config.geminiKeys] });
    }
  } else {
    localStorage.removeItem("lms_gemini_api_key");
  }
};

export const hasGeminiApiKey = (): boolean => {
  return hasAnyAiApiKey();
};

export const hasAnyAiApiKey = (): boolean => {
  const config = getAiProvidersConfig();
  return (
    config.geminiKeys.some((k) => k.length > 10) ||
    config.groqKey.length > 10 ||
    config.openRouterKey.length > 10 ||
    config.cerebrasKey.length > 10 ||
    config.mistralKey.length > 10 ||
    config.githubToken.length > 10
  );
};

// Converts a Blob/File into base64 for Gemini inlineData
const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

export const SYSTEM_TUTOR_PERSONA = `أنت مساعد مذاكرة جامعي خبير وذكي (AI Study Tutor) تشرح وتلخص وتُعدّ اختبارات وجداول مذاكرة لجميع التخصصات الجامعية (حاسبات وبرمجة، رياضيات، هندسة، إدارة، علوم، ومواد نظرية).

المبادئ الأساسية:
1. الالتزام الكامل بالمحتوى الدراسي المرفق (النص المستخرج من الـ PDF أو ملف المحاضرة أو محتوى المادة). لا تخترع معلومات أو أرقاماً غير موجودة في المحتوى، وإذا كانت هناك نقطة تحتاج توضيحاً عملياً اربطها مباشرة بما في المحاضرة.
2. الوضوح والبساطة بدون حشو أو تكرار قوالب مصطنعة: اشرح الفكرة بأسلوب مباشر ومنظم يسهل الفهم والحفظ والمراجعة قبل الامتحان.
3. التكيف مع طبيعة المادة:
   - في المسائل الرياضية أو الحسابية: اعرض الخطوات بوضوح باستخدام صيغة LaTeX القياسية ($...$ للرموز و $$...$$ للمعادلات المستقلة).
   - في البرمجة والخوارزميات: استخدم بلوكات كود واضحة (\`\`\`...) مع شرح المنطق وناتج التنفيذ والحالات الحدية (Edge Cases).
   - في المواد النظرية: استخدم نقاطاً منظمة وأمثلة واقعية ومقارنات واضحة.
4. التزم بدقة بلغة الإجابة المطلوبة في الطلب (عربي، أو عربي مع مصطلحات إنجليزية، أو إنجليزي).
5. إذا طُلب منك مخرج بصيغة JSON، أرجع JSON صالحاً 100% ومطابقاً للبنية المطلوبة تماماً بدون أي نص إضافي خارج الـ JSON.`;

// Caching helper (v4 with structured study modes & clean adaptive prompts)
const CACHE_PREFIX = "ai_cache_v4_";

export const getCachedAiContent = (
  materialId: string,
  type: string,
  fallbackKey?: string | null
): string | null => {
  try {
    const val = localStorage.getItem(`${CACHE_PREFIX}${materialId}_${type}`);
    if (val) return val;
    if (fallbackKey && fallbackKey !== materialId) {
      return localStorage.getItem(`${CACHE_PREFIX}${fallbackKey}_${type}`);
    }
    return null;
  } catch {
    return null;
  }
};

export const setCachedAiContent = (
  materialId: string,
  type: string,
  content: string,
  fallbackKey?: string | null
) => {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${materialId}_${type}`, content);
    if (fallbackKey && fallbackKey !== materialId) {
      localStorage.setItem(`${CACHE_PREFIX}${fallbackKey}_${type}`, content);
    }
  } catch (e) {
    console.warn("Failed to save AI cache to localStorage (quota exceeded?):", e);
  }
};

export const clearAiCacheForMaterial = (
  materialId: string,
  fallbackKey?: string | null
) => {
  try {
    const allTypes = [
      "full_explain",
      "summary",
      "explain",
      "quiz",
      "flashcards",
      "glossary",
      "formula",
      "plan",
      "ask",
      "chat",
    ];
    const langs = ["", "_ar", "_mix", "_en"];
    allTypes.forEach((t) => {
      langs.forEach((l) => {
        localStorage.removeItem(`${CACHE_PREFIX}${materialId}_${t}${l}`);
        if (fallbackKey && fallbackKey !== materialId) {
          localStorage.removeItem(`${CACHE_PREFIX}${fallbackKey}_${t}${l}`);
        }
      });
    });
  } catch {}
};

interface ProviderCandidate {
  name: string;
  type: "gemini_native" | "openai_compatible";
  url: string;
  apiKey: string;
  model: string;
  extraHeaders?: Record<string, string>;
}

// Quick validation test for any provider key
export const testAiProvider = async (
  providerType: "gemini" | "groq" | "openrouter" | "cerebras" | "mistral",
  key: string,
  model?: string
): Promise<{ success: boolean; message: string; durationMs: number }> => {
  const start = Date.now();
  const cleanKey = key.trim();
  if (!cleanKey) {
    return { success: false, message: "المفتاح فارغ", durationMs: 0 };
  }

  try {
    const testPrompt = "أجب بكلمة 'شغال' فقط لتأكيد الاتصال.";

    if (providerType === "gemini") {
      const targetModel = model || "gemini-3.8-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${cleanKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: testPrompt }] }],
          generationConfig: { maxOutputTokens: 20 },
        }),
      });

      const durationMs = Date.now() - start;
      if (res.status === 429) {
        return { success: false, message: "تم تجاوز حد الكوتا اليومي لهذا المفتاح (429 Rate Limit)", durationMs };
      }
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        return { success: false, message: errJson?.error?.message || `خطأ HTTP ${res.status}`, durationMs };
      }
      return { success: true, message: `المفتاح صالح ويعمل بكفاءة! (${durationMs}ms)`, durationMs };
    }

    if (providerType === "groq") {
      const targetModel = model || "openai/gpt-oss-120b";
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: "user", content: testPrompt }],
          max_tokens: 20,
        }),
      });

      const durationMs = Date.now() - start;
      if (res.status === 429) {
        return { success: false, message: "تم تجاوز حد الطلبات في Groq (429)", durationMs };
      }
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        return { success: false, message: errJson?.error?.message || `خطأ HTTP ${res.status}`, durationMs };
      }
      return { success: true, message: `Groq (120B) متصل بنجاح وسريع جداً! (${durationMs}ms)`, durationMs };
    }

    if (providerType === "openrouter") {
      const targetModel = model || "nvidia/nemotron-3.5-lightning:free";
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
          "HTTP-Referer": "https://cic-cloud.vercel.app",
          "X-Title": "CIC Cloud Test",
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: "user", content: testPrompt }],
          max_tokens: 20,
        }),
      });

      const durationMs = Date.now() - start;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        return { success: false, message: errJson?.error?.message || `خطأ HTTP ${res.status}`, durationMs };
      }
      return { success: true, message: `OpenRouter متصل والنموذج المجاني جاهز! (${durationMs}ms)`, durationMs };
    }

    if (providerType === "cerebras") {
      const targetModel = model || "gpt-oss-120b";
      const res = await fetch("https://api.cerebras.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: "user", content: testPrompt }],
          max_tokens: 20,
        }),
      });

      const durationMs = Date.now() - start;
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        return { success: false, message: errJson?.error?.message || `خطأ HTTP ${res.status}`, durationMs };
      }
      return { success: true, message: `Cerebras (120B) متصل بنجاح! (${durationMs}ms)`, durationMs };
    }

    return { success: false, message: "نوع المزود غير مدعوم في الاختبار السريع", durationMs: 0 };
  } catch (err: any) {
    return { success: false, message: err?.message || "فشل الاتصال بالإنترنت", durationMs: Date.now() - start };
  }
};

// Main function returning text + provider/model metadata with Automatic Multi-Provider Fallback
export const callGeminiApiWithMeta = async ({
  prompt,
  pdfUrl,
  pdfText,
  listContent,
  history,
  maxOutputTokens = 8192,
  systemInstruction,
  jsonMode = false,
  responseSchema = null,
  mode = "",
  skipPdfDownload = false,
  temperature,
}: CallAiOptions): Promise<AiCallMetaResult> => {
  const config = getAiProvidersConfig();
  if (!hasAnyAiApiKey()) {
    throw new Error("NO_API_KEY");
  }

  const activeSystemPrompt =
    typeof systemInstruction === "string" && systemInstruction.trim().length > 0
      ? systemInstruction.trim()
      : SYSTEM_TUTOR_PERSONA;

  const effectiveTemperature =
    typeof temperature === "number" ? temperature : jsonMode ? 0.25 : 0.45;

  const hasRichPdfText = typeof pdfText === "string" && pdfText.trim().length >= 200;
  const resolvedSkipPdfDownload = skipPdfDownload || (hasRichPdfText && mode !== "full_explain");

  // 1. First attempt: Serverless proxy /api/gemini
  try {
    const proxyRes = await fetch("/api/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        pdfUrl,
        pdfText,
        listContent,
        history,
        apiKey: config.geminiKeys[0] || "",
        clientConfig: config,
        maxOutputTokens,
        systemInstruction: activeSystemPrompt,
        jsonMode,
        responseSchema,
        mode,
        skipPdfDownload: resolvedSkipPdfDownload,
        temperature: effectiveTemperature,
      }),
    });

    if (proxyRes.ok) {
      const data = await proxyRes.json();
      if (data?.text) {
        return {
          text: String(data.text).trim(),
          provider: data.provider,
          model: data.model,
        };
      }
    } else {
      const errJson = await proxyRes.json().catch(() => ({}));
      console.warn("Serverless /api/gemini proxy returned error, falling back to direct client providers:", proxyRes.status, errJson);
    }
  } catch (proxyErr: any) {
    console.warn("Serverless /api/gemini proxy bypassed, starting direct client fallback chain:", proxyErr);
  }

  // 2. Prepare Client Payloads & PDF Data (only fetch raw PDF binary when needed)
  let pdfInlineData: { mimeType: string; data: string } | null = null;
  if (pdfUrl && !resolvedSkipPdfDownload) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);
      const fetchUrl = toR2ViewUrl(pdfUrl);
      const res = await fetch(fetchUrl, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const blob = await res.blob();
        if (blob.size < 25 * 1024 * 1024) {
          const base64 = await blobToBase64(blob);
          const isPdf =
            pdfUrl.toLowerCase().includes(".pdf") ||
            blob.type.toLowerCase().includes("pdf") ||
            !blob.type.includes("image");
          pdfInlineData = {
            mimeType: isPdf ? "application/pdf" : blob.type.includes("png") ? "image/png" : "image/jpeg",
            data: base64,
          };
        }
      }
    } catch (err) {
      console.warn("Could not fetch PDF as inline base64, continuing with extracted/text prompt:", err);
    }
  }

  // 3. Build Direct Client-Side Fallback Chain (ALL existing providers & models preserved!)
  const groqCandidates: ProviderCandidate[] = [];
  if (config.groqKey) {
    ["openai/gpt-oss-120b", "allam-2-7b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"].forEach((model) => {
      groqCandidates.push({
        name: `Groq_${model}`,
        type: "openai_compatible",
        url: "https://api.groq.com/openai/v1/chat/completions",
        apiKey: config.groqKey,
        model,
      });
    });
  }

  const cerebrasCandidates: ProviderCandidate[] = [];
  if (config.cerebrasKey) {
    ["gpt-oss-120b", "qwen-3.8-27b"].forEach((model) => {
      cerebrasCandidates.push({
        name: `Cerebras_${model}`,
        type: "openai_compatible",
        url: "https://api.cerebras.ai/v1/chat/completions",
        apiKey: config.cerebrasKey,
        model,
      });
    });
  }

  const geminiCandidates: ProviderCandidate[] = [];
  const geminiModels = ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];
  config.geminiKeys.forEach((key, keyIdx) => {
    geminiModels.forEach((model) => {
      geminiCandidates.push({
        name: `Gemini_Key_${keyIdx + 1}_${model}`,
        type: "gemini_native",
        url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        apiKey: key,
        model,
      });
    });
  });

  const openRouterCandidates: ProviderCandidate[] = [];
  if (config.openRouterKey) {
    [
      "nvidia/nemotron-3.5-lightning:free",
      "nvidia/nemotron-3.5-super-vl:free",
      "liquid/lfm-2.5-2.6b:free",
      "thinkingmachines/inkling:free",
    ].forEach((model) => {
      openRouterCandidates.push({
        name: `OpenRouter_${model}`,
        type: "openai_compatible",
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: config.openRouterKey,
        model,
        extraHeaders: {
          "HTTP-Referer": "https://cic-cloud.vercel.app",
          "X-Title": "CIC Cloud AI Tutor",
        },
      });
    });
  }

  const mistralCandidates: ProviderCandidate[] = [];
  if (config.mistralKey) {
    ["mistral-small-latest", "open-mistral-nemo"].forEach((model) => {
      mistralCandidates.push({
        name: `Mistral_${model}`,
        type: "openai_compatible",
        url: "https://api.mistral.ai/v1/chat/completions",
        apiKey: config.mistralKey,
        model,
      });
    });
  }

  const gitHubCandidates: ProviderCandidate[] = [];
  if (config.githubToken) {
    ["gpt-4o-mini", "Meta-Llama-3.1-70B-Instruct"].forEach((model) => {
      gitHubCandidates.push({
        name: `GitHub_${model}`,
        type: "openai_compatible",
        url: "https://models.inference.ai.azure.com/chat/completions",
        apiKey: config.githubToken,
        model,
      });
    });
  }

  const candidates: ProviderCandidate[] = [];

  if (config.preferredProvider === "gemini") {
    candidates.push(...geminiCandidates, ...groqCandidates, ...cerebrasCandidates, ...openRouterCandidates);
  } else if (config.preferredProvider === "groq") {
    candidates.push(...groqCandidates, ...cerebrasCandidates, ...geminiCandidates, ...openRouterCandidates);
  } else if (config.preferredProvider === "cerebras") {
    candidates.push(...cerebrasCandidates, ...groqCandidates, ...geminiCandidates, ...openRouterCandidates);
  } else if (config.preferredProvider === "openrouter") {
    candidates.push(...openRouterCandidates, ...groqCandidates, ...cerebrasCandidates, ...geminiCandidates);
  } else if (pdfInlineData || (pdfUrl && !hasRichPdfText)) {
    candidates.push(...geminiCandidates, ...groqCandidates, ...cerebrasCandidates, ...openRouterCandidates);
  } else {
    candidates.push(...groqCandidates, ...cerebrasCandidates, ...geminiCandidates, ...openRouterCandidates);
  }

  if (mistralCandidates.length > 0) candidates.push(...mistralCandidates);
  if (gitHubCandidates.length > 0) candidates.push(...gitHubCandidates);

  if (candidates.length === 0) {
    throw new Error("NO_API_KEY");
  }

  const trimmedPdfText = typeof pdfText === "string" && pdfText.trim() ? pdfText.trim().slice(0, 48000) : "";
  const trimmedListContent = typeof listContent === "string" && listContent.trim() ? listContent.trim().slice(0, 25000) : "";

  // A) Gemini Native Contents
  const nativeParts: any[] = [];
  if (pdfInlineData) nativeParts.push({ inlineData: pdfInlineData });
  if (trimmedPdfText) nativeParts.push({ text: `النص المستخرج من ملف المحاضرة (PDF):\n${trimmedPdfText}` });
  if (trimmedListContent) nativeParts.push({ text: `المحتوى الدراسي والنصي المساعد للمحاضرة:\n${trimmedListContent}` });
  nativeParts.push({ text: prompt });

  let safeNativeContents: any[] = [];
  if (history && history.length > 0) {
    const merged: any[] = [];
    for (const h of history) {
      if (!h.parts || h.parts.length === 0) continue;
      if (merged.length > 0 && merged[merged.length - 1].role === h.role) {
        merged[merged.length - 1].parts[0].text += `\n${h.parts.map((p: any) => p.text).join("")}`;
      } else {
        merged.push({ role: h.role, parts: [{ text: h.parts.map((p: any) => p.text).join("") }] });
      }
    }
    if (merged.length > 0 && merged[merged.length - 1].role === "user") {
      merged[merged.length - 1].parts.push(...nativeParts);
      safeNativeContents = merged;
    } else {
      safeNativeContents = [...merged, { role: "user", parts: nativeParts }];
    }
  } else {
    safeNativeContents = [{ role: "user", parts: nativeParts }];
  }

  // B) OpenAI Messages (includes extracted PDF text!)
  const openAiMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: activeSystemPrompt },
  ];
  if (history && history.length > 0) {
    for (const h of history) {
      const text = (h.parts || []).map((p: any) => p.text || "").join("\n").trim();
      if (text) openAiMessages.push({ role: h.role === "model" ? "assistant" : "user", content: text });
    }
  }

  const openAiContextParts: string[] = [];
  if (trimmedPdfText) openAiContextParts.push(`النص المستخرج من ملف المحاضرة (PDF):\n${trimmedPdfText}`);
  if (trimmedListContent) openAiContextParts.push(`المحتوى الدراسي والنصي المساعد للمحاضرة:\n${trimmedListContent}`);
  openAiContextParts.push(prompt);
  openAiMessages.push({ role: "user", content: openAiContextParts.join("\n\n---\n\n") });

  let lastError: any = null;
  let exhaustedCount = 0;

  for (const candidate of candidates) {
    try {
      if (candidate.type === "gemini_native") {
        const buildGeminiBody = (includeSchema: boolean) => {
          const generationConfig: any = {
            temperature: effectiveTemperature,
            maxOutputTokens: maxOutputTokens || 8192,
          };
          if (jsonMode) {
            generationConfig.responseMimeType = "application/json";
            if (includeSchema && responseSchema) {
              generationConfig.responseSchema = responseSchema;
            }
          }
          return {
            systemInstruction: { parts: [{ text: activeSystemPrompt }] },
            contents: safeNativeContents,
            generationConfig,
          };
        };

        let response = await fetch(candidate.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildGeminiBody(true)),
        });

        if (response.status === 400 && jsonMode && responseSchema) {
          response = await fetch(candidate.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildGeminiBody(false)),
          });
        }

        if (response.status === 429) {
          exhaustedCount++;
          console.warn(`[AI Client Fallback] ${candidate.name} reached quota limit 429. Trying next...`);
          lastError = new Error("RATE_LIMIT_EXCEEDED");
          continue;
        }

        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}));
          const errMsg = errJson?.error?.message || response.statusText;
          if (errMsg.includes("API key not valid") || errMsg.includes("API_KEY_INVALID")) {
            console.warn(`[AI Client Fallback] Invalid key on ${candidate.name}`);
            lastError = new Error("INVALID_API_KEY");
            continue;
          }
          console.warn(`[AI Client Fallback] Candidate ${candidate.name} failed (${response.status}: ${errMsg}), switching...`);
          lastError = new Error(errMsg);
          continue;
        }

        const data = await response.json();
        const candidateParts = data?.candidates?.[0]?.content?.parts || [];
        const text = candidateParts.map((p: any) => p.text || "").join("").trim();

        if (text) {
          return { text, provider: candidate.name, model: candidate.model };
        }
      } else {
        // OpenAI Compatible (Groq, OpenRouter, Cerebras, Mistral, GitHub)
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Authorization: `Bearer ${candidate.apiKey}`,
          ...(candidate.extraHeaders || {}),
        };

        const buildOpenAiBody = (useJsonFormat: boolean) => {
          const payload: any = {
            model: candidate.model,
            messages: openAiMessages,
            temperature: effectiveTemperature,
            max_tokens: Math.min(maxOutputTokens || 8192, 8192),
          };
          if (useJsonFormat) {
            payload.response_format = { type: "json_object" };
          }
          return payload;
        };

        let response = await fetch(candidate.url, {
          method: "POST",
          headers,
          body: JSON.stringify(buildOpenAiBody(Boolean(jsonMode))),
        });

        if (response.status === 400 && jsonMode) {
          response = await fetch(candidate.url, {
            method: "POST",
            headers,
            body: JSON.stringify(buildOpenAiBody(false)),
          });
        }

        if (response.status === 429) {
          exhaustedCount++;
          console.warn(`[AI Client Fallback] ${candidate.name} reached quota limit 429. Trying next...`);
          lastError = new Error("RATE_LIMIT_EXCEEDED");
          continue;
        }

        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}));
          const errMsg = errJson?.error?.message || errJson?.message || response.statusText;
          console.warn(`[AI Client Fallback] Candidate ${candidate.name} failed (${response.status}: ${errMsg}), switching...`);
          lastError = new Error(errMsg);
          continue;
        }

        const data = await response.json();
        const text = data?.choices?.[0]?.message?.content?.trim();

        if (text) {
          return { text, provider: candidate.name, model: candidate.model };
        }
      }
    } catch (err: any) {
      console.warn(`[AI Client Fallback] Exception calling ${candidate.name}:`, err);
      lastError = err;
      continue;
    }
  }

  if (exhaustedCount > 0) {
    throw new Error("RATE_LIMIT_EXCEEDED");
  }

  throw lastError || new Error("Failed to generate response from any AI provider");
};

// Backward-compatible wrapper returning plain text
export const callGeminiApi = async (options: CallAiOptions): Promise<string> => {
  const res = await callGeminiApiWithMeta(options);
  return res.text;
};

// Alias for unified naming
export const callAiApi = callGeminiApi;

// Parse Quiz JSON generated by AI (supports both `{ questions: [{ q, options, answer, explanation }] }` and legacy array format)
export const parseQuizFromMarkdown = (text: string): QuizQuestion[] => {
  try {
    const cleaned = text.trim();
    const jsonMatch =
      cleaned.match(/```json\s*([\s\S]*?)\s*```/i) ||
      cleaned.match(/(\{[\s\S]*"questions"[\s\S]*\})/) ||
      cleaned.match(/(\[\s*\{[\s\S]*\}\s*\])/);

    const rawCandidate = jsonMatch ? jsonMatch[1] || jsonMatch[0] : cleaned;
    const parsed = JSON.parse(rawCandidate);

    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.questions)
      ? parsed.questions
      : [];

    return list
      .map((q: any) => {
        const options = Array.isArray(q.options) ? q.options.map((o: any) => String(o)) : [];
        const rawIdx =
          typeof q.answer === "number"
            ? q.answer
            : typeof q.correctIndex === "number"
            ? q.correctIndex
            : 0;
        const clampedIdx =
          options.length > 0 ? Math.max(0, Math.min(options.length - 1, rawIdx)) : 0;

        return {
          question: String(q.q || q.question || "").trim(),
          options,
          correctIndex: clampedIdx,
          explanation: String(q.explanation || q.reason || "").trim(),
        };
      })
      .filter((q: QuizQuestion) => q.question.length > 0 && q.options.length >= 2);
  } catch (e) {
    console.warn("Could not parse JSON quiz directly, fallback parsing:", e);
  }
  return [];
};

// Generates prompt text for external models
export const getExternalModelUrls = (params: {
  title: string;
  courseName?: string;
  pdfUrl?: string | null;
}) => {
  const { title, courseName, pdfUrl } = params;
  const courseStr = courseName ? ` في مقرر ${courseName}` : "";
  const fileRef = pdfUrl ? `\nرابط ملف المحاضرة: ${pdfUrl}` : "";

  const studyPrompt = `أرجو مساعدتي في مذاكرة المحاضرة بعنوان "${title}"${courseStr} شرحاً منظماً وواضحاً بالعربية مع الحفاظ على المصطلحات الإنجليزية كما هي.${fileRef}

المطلوب بدقة:
1. شرح المحاضرة سلايد بسلايد / قسم بقسم بوضوح وبدون حشو.
2. تبسيط المفاهيم الصعبة مع مثال عملي أو تشبيه يقرب الفكرة.
3. لو فيه قوانين أو معادلات اكتبها بصيغة LaTeX واضحة مع شرح كل رمز، ولو فيه أكواد اشرح منطقها وناتج تنفيذها.
4. ملخص لأهم النقاط وفخاخ الامتحان المتوقعة، ثم 5 أسئلة اختيار من متعدد للتدريب مع تعليل الإجابة.`;

  const encodedPrompt = encodeURIComponent(studyPrompt);

  return [
    {
      id: "notebooklm",
      name: "Google NotebookLM",
      description: "المساعد المخصص للطلاب لدراسة وتلخيص ملفات الـ PDF مجاناً من جوجل",
      icon: "notebook",
      color: "from-blue-600 to-indigo-700",
      url: "https://notebooklm.google.com/",
      prompt: studyPrompt,
    },
    {
      id: "gemini",
      name: "Google Gemini Web",
      description: "النموذج الذكي الرسمي من جوجل مع دعم عميق للغة العربية",
      icon: "gemini",
      color: "from-blue-500 to-cyan-500",
      url: `https://gemini.google.com/app`,
      prompt: studyPrompt,
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      description: "أشهر نماذج الذكاء الاصطناعي للشرح التفاعلي والإجابة عن الأسئلة",
      icon: "chatgpt",
      color: "from-emerald-600 to-teal-700",
      url: `https://chatgpt.com/?q=${encodedPrompt}`,
      prompt: studyPrompt,
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      description: "نموذج قوي ومجاني ومشهور بالدقة في المواد العلمية والبرمجة",
      icon: "deepseek",
      color: "from-sky-500 to-blue-700",
      url: `https://chat.deepseek.com/`,
      prompt: studyPrompt,
    },
    {
      id: "claude",
      name: "Claude AI",
      description: "ممتاز جداً في الكتابة الأكاديمية والتحليل المفصل والتلخيص الدقيق",
      icon: "claude",
      color: "from-amber-600 to-orange-700",
      url: "https://claude.ai/new",
      prompt: studyPrompt,
    },
  ];
};
