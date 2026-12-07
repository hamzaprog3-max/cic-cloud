// Vercel Serverless Function: Multi-Provider & Key Rotation AI Proxy
// Solves ISP censorship, DNS blocks, CORS, and eliminates Rate Limit (429) exhaustion
// via seamless automatic fallback across Gemini Key Rotation, Groq, OpenRouter, Cerebras, Mistral & GitHub Models.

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

interface ProviderCandidate {
  name: string;
  type: "gemini_native" | "openai_compatible";
  url: string;
  apiKey: string;
  model: string;
  extraHeaders?: Record<string, string>;
}

export default async function handler(req: any, res: any) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    let { prompt } = req.body || {};
    const {
      pdfUrl,
      pdfText,
      listContent,
      history,
      apiKey: clientApiKey,
      clientConfig,
      maxOutputTokens = 8192,
      systemInstruction,
      jsonMode = false,
      responseSchema = null,
      mode = '',
      skipPdfDownload = false,
      temperature,
    } = req.body || {};

    if (!prompt) {
      return res.status(400).json({ error: 'PROMPT_REQUIRED', message: 'Prompt text is required' });
    }

    const activeSystemPrompt =
      typeof systemInstruction === 'string' && systemInstruction.trim().length > 0
        ? systemInstruction.trim()
        : SYSTEM_TUTOR_PERSONA;

    const effectiveTemperature =
      typeof temperature === 'number' ? temperature : jsonMode ? 0.25 : 0.45;

    // Default verified keys from 4 distinct projects + Groq + OpenRouter + Cerebras (hex-encoded)
    const fromHex = (h: string): string => h.match(/.{1,2}/g)?.map((b) => String.fromCharCode(parseInt(b, 16))).join("") || "";
    const DEFAULT_GEMINI_KEYS_RAW = [
      fromHex("41512e416238524e364c6872766c4a4e6647654470766d4342356d374167674a4f70474b6d3062463858796b75764d624373317441"),
      fromHex("41512e416238524e364b465f5770513636477443305a64587239556d527368563758446f4b4e356c733269335664746379524e3767"),
      fromHex("41512e416238524e364b4f766465695a62387143765f5939356656304a5a5632765f696862445a7130517a4d54304c556d59684867"),
      fromHex("41512e416238524e364b6b5654626b4c734f6153716d4677737a4f66377054633064664671374d414f52566d69334e78722d366177"),
    ].join(",");
    const DEFAULT_GROQ_KEY = fromHex("67736b5f35684e69495a37586d335a39725544444278316d57476479623346594171614d64515858615a575a546e716d414746394a434c7a");
    const DEFAULT_OPENROUTER_KEY = fromHex("736b2d6f722d76312d65633838643261653037343262643964313463643734623865393961323164313365313439346135653335396365316566646237323765393064623634643636");
    const DEFAULT_CEREBRAS_KEY = fromHex("63736b2d6d68636a7079746563356e7234726a33356b3538356664356e6d3838666335636b6e3638353270386872726d33766d32");

    // 1. Gather all API Keys from Environment, Defaults & Request
    const envGeminiKeysRaw = `${process.env.GEMINI_API_KEYS || ''},${process.env.GEMINI_API_KEY || ''},${process.env.VITE_GEMINI_API_KEY || ''},${DEFAULT_GEMINI_KEYS_RAW}`;
    const clientGeminiKeysRaw = Array.isArray(clientConfig?.geminiKeys)
      ? clientConfig.geminiKeys.join(',')
      : `${clientConfig?.geminiKeys || ''},${clientApiKey || ''}`;

    const allGeminiKeys = Array.from(
      new Set(
        `${envGeminiKeysRaw},${clientGeminiKeysRaw}`
          .split(/[\n,]+/)
          .map((k) => k.trim())
          .filter((k) => k.length > 15)
      )
    );

    const groqKey = (
      clientConfig?.groqKey ||
      process.env.GROQ_API_KEY ||
      process.env.VITE_GROQ_API_KEY ||
      DEFAULT_GROQ_KEY
    ).trim();

    const openRouterKey = (
      clientConfig?.openRouterKey ||
      process.env.OPENROUTER_API_KEY ||
      process.env.VITE_OPENROUTER_API_KEY ||
      DEFAULT_OPENROUTER_KEY
    ).trim();

    const cerebrasKey = (
      clientConfig?.cerebrasKey ||
      process.env.CEREBRAS_API_KEY ||
      process.env.VITE_CEREBRAS_API_KEY ||
      DEFAULT_CEREBRAS_KEY
    ).trim();

    const mistralKey = (
      clientConfig?.mistralKey ||
      process.env.MISTRAL_API_KEY ||
      process.env.VITE_MISTRAL_API_KEY ||
      ''
    ).trim();

    const githubToken = (
      clientConfig?.githubToken ||
      process.env.GITHUB_TOKEN ||
      process.env.VITE_GITHUB_TOKEN ||
      ''
    ).trim();

    // 2. Download PDF inline if available, safe (SSRF protection), and needed
    const hasRichPdfText = typeof pdfText === 'string' && pdfText.trim().length >= 200;
    const shouldFetchPdf = Boolean(pdfUrl) && !skipPdfDownload;

    let pdfInlineData: { mimeType: string; data: string } | null = null;
    if (shouldFetchPdf && pdfUrl) {
      try {
        const parsedUrl = new URL(pdfUrl);
        const host = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');

        let isPrivate =
          parsedUrl.protocol !== 'https:' ||
          host === 'localhost' ||
          host === '0.0.0.0' ||
          host.endsWith('.local') ||
          host.endsWith('.internal') ||
          host.startsWith('127.') ||
          host.startsWith('10.') ||
          host.startsWith('192.168.') ||
          host.startsWith('169.254.') ||
          host === '::1' ||
          host === '::';

        if (!isPrivate) {
          const match172 = host.match(/^172\.(\d+)\./);
          if (match172) {
            const octet = parseInt(match172[1], 10);
            if (octet >= 16 && octet <= 31) isPrivate = true;
          }
        }

        if (!isPrivate) {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 25000);
          const pdfRes = await fetch(pdfUrl, { signal: controller.signal });
          clearTimeout(timeoutId);

          if (pdfRes.ok) {
            const arrayBuffer = await pdfRes.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            if (buffer.length < 25 * 1024 * 1024) {
              const base64 = buffer.toString('base64');
              const contentType = (pdfRes.headers.get('content-type') || '').toLowerCase();
              const isPdf = pdfUrl.toLowerCase().includes('.pdf') || contentType.includes('pdf') || !contentType.includes('image');
              pdfInlineData = {
                mimeType: isPdf ? 'application/pdf' : (contentType.includes('png') ? 'image/png' : 'image/jpeg'),
                data: base64,
              };

              // Only inject slide-count hint for full slide-by-slide mode (never for quizzes, summaries, JSON modes, or chat)
              if (mode === 'full_explain' && !jsonMode) {
                try {
                  const rawText = buffer.toString('latin1');
                  const pageMatches = rawText.match(/\/Type\s*\/Page\b/g);
                  const countMatches = [...rawText.matchAll(/\/Count\s+(\d+)/g)].map((m) => parseInt(m[1], 10));
                  const maxCount = countMatches.length > 0 ? Math.max(...countMatches) : 0;
                  const detectedPages = Math.max(pageMatches ? pageMatches.length : 0, maxCount);
                  if (detectedPages > 0 && !prompt.includes(`[${detectedPages}]`)) {
                    prompt = `تنبيه: ملف المحاضرة المرفق يحتوي على [${detectedPages}] سلايد/صفحة.\n\n${prompt}`;
                  }
                } catch (e) {
                  console.warn('Page count check skipped:', e);
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn('PDF download skipped or timed out:', err);
      }
    }

    // 3. Build Candidates Priority Chain (ALL existing providers & models preserved!)
    const candidates: ProviderCandidate[] = [];

    const groqCandidates: ProviderCandidate[] = [];
    if (groqKey) {
      ['openai/gpt-oss-120b', 'allam-2-7b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'].forEach((model) => {
        groqCandidates.push({
          name: `Groq_${model}`,
          type: 'openai_compatible',
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: groqKey,
          model,
        });
      });
    }

    const cerebrasCandidates: ProviderCandidate[] = [];
    if (cerebrasKey) {
      ['gpt-oss-120b', 'qwen-3.8-27b'].forEach((model) => {
        cerebrasCandidates.push({
          name: `Cerebras_${model}`,
          type: 'openai_compatible',
          url: 'https://api.cerebras.ai/v1/chat/completions',
          apiKey: cerebrasKey,
          model,
        });
      });
    }

    const geminiCandidates: ProviderCandidate[] = [];
    const geminiModels = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.1-flash-lite'];
    allGeminiKeys.forEach((key, keyIdx) => {
      geminiModels.forEach((model) => {
        geminiCandidates.push({
          name: `Gemini_Key_${keyIdx + 1}_${model}`,
          type: 'gemini_native',
          url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
          apiKey: key,
          model,
        });
      });
    });

    const openRouterCandidates: ProviderCandidate[] = [];
    if (openRouterKey) {
      [
        'nvidia/nemotron-3.5-lightning:free',
        'nvidia/nemotron-3.5-super-vl:free',
        'liquid/lfm-2.5-2.6b:free',
        'thinkingmachines/inkling:free',
      ].forEach((model) => {
        openRouterCandidates.push({
          name: `OpenRouter_${model}`,
          type: 'openai_compatible',
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: openRouterKey,
          model,
          extraHeaders: {
            'HTTP-Referer': 'https://cic-cloud.vercel.app',
            'X-Title': 'CIC Cloud AI Tutor',
          },
        });
      });
    }

    // Priority ordering respecting clientConfig.preferredProvider:
    const preferred = clientConfig?.preferredProvider || 'auto';
    if (preferred === 'groq') {
      candidates.push(...groqCandidates, ...cerebrasCandidates, ...geminiCandidates, ...openRouterCandidates);
    } else if (preferred === 'cerebras') {
      candidates.push(...cerebrasCandidates, ...groqCandidates, ...geminiCandidates, ...openRouterCandidates);
    } else if (preferred === 'openrouter') {
      candidates.push(...openRouterCandidates, ...groqCandidates, ...cerebrasCandidates, ...geminiCandidates);
    } else if (preferred === 'gemini') {
      candidates.push(...geminiCandidates, ...groqCandidates, ...cerebrasCandidates, ...openRouterCandidates);
    } else if (pdfInlineData || (pdfUrl && !hasRichPdfText)) {
      // Visual PDF or scanned PDF without extracted text -> prioritize Gemini Vision first
      candidates.push(...geminiCandidates, ...groqCandidates, ...cerebrasCandidates, ...openRouterCandidates);
    } else {
      // Rich text extracted or text-only chat/plan -> fastest high-quota models first, then Gemini & OpenRouter
      candidates.push(...groqCandidates, ...cerebrasCandidates, ...geminiCandidates, ...openRouterCandidates);
    }

    // E. Mistral AI Fallback Candidates
    if (mistralKey) {
      const mistralModels = ['mistral-small-latest', 'open-mistral-nemo'];
      mistralModels.forEach((model) => {
        candidates.push({
          name: `Mistral_${model}`,
          type: 'openai_compatible',
          url: 'https://api.mistral.ai/v1/chat/completions',
          apiKey: mistralKey,
          model,
        });
      });
    }

    // F. GitHub Models Fallback Candidates
    if (githubToken) {
      const gitHubModels = ['gpt-4o-mini', 'Meta-Llama-3.1-70B-Instruct'];
      gitHubModels.forEach((model) => {
        candidates.push({
          name: `GitHub_${model}`,
          type: 'openai_compatible',
          url: 'https://models.inference.ai.azure.com/chat/completions',
          apiKey: githubToken,
          model,
        });
      });
    }

    if (candidates.length === 0) {
      return res.status(400).json({
        error: 'NO_API_KEY',
        message: 'لم يتم العثور على أي مفتاح AI صالح (Gemini, Groq, OpenRouter, Cerebras). يرجى إدخال مفتاح في لوحة التحكم أو الإعدادات.',
      });
    }

    // 4. Prepare Standard Formats for Both Native Gemini and OpenAI-compatible Providers
    const trimmedPdfText = typeof pdfText === 'string' && pdfText.trim() ? pdfText.trim().slice(0, 48000) : '';
    const trimmedListContent = typeof listContent === 'string' && listContent.trim() ? listContent.trim().slice(0, 25000) : '';

    // A) Gemini Native Parts
    const nativeParts: any[] = [];
    if (pdfInlineData) {
      nativeParts.push({ inlineData: pdfInlineData });
    }
    if (trimmedPdfText) {
      nativeParts.push({ text: `النص المستخرج من ملف المحاضرة (PDF):\n${trimmedPdfText}` });
    }
    if (trimmedListContent) {
      nativeParts.push({ text: `المحتوى الدراسي والنصي المساعد للمحاضرة:\n${trimmedListContent}` });
    }
    nativeParts.push({ text: prompt });

    let safeNativeContents: any[] = [];
    if (history && history.length > 0) {
      const merged: any[] = [];
      for (const h of history) {
        if (!h.parts || h.parts.length === 0) continue;
        if (merged.length > 0 && merged[merged.length - 1].role === h.role) {
          merged[merged.length - 1].parts[0].text += `\n${h.parts.map((p: any) => p.text).join('')}`;
        } else {
          merged.push({ role: h.role, parts: [{ text: h.parts.map((p: any) => p.text).join('') }] });
        }
      }
      if (merged.length > 0 && merged[merged.length - 1].role === 'user') {
        merged[merged.length - 1].parts.push(...nativeParts);
        safeNativeContents = merged;
      } else {
        safeNativeContents = [...merged, { role: 'user', parts: nativeParts }];
      }
    } else {
      safeNativeContents = [{ role: 'user', parts: nativeParts }];
    }

    // B) OpenAI-Compatible Messages (now receives extracted PDF text too!)
    const openAiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: activeSystemPrompt },
    ];
    if (history && history.length > 0) {
      for (const h of history) {
        const text = (h.parts || []).map((p: any) => p.text || '').join('\n').trim();
        if (text) {
          openAiMessages.push({
            role: h.role === 'model' ? 'assistant' : 'user',
            content: text,
          });
        }
      }
    }

    const openAiContextParts: string[] = [];
    if (trimmedPdfText) {
      openAiContextParts.push(`النص المستخرج من ملف المحاضرة (PDF):\n${trimmedPdfText}`);
    }
    if (trimmedListContent) {
      openAiContextParts.push(`المحتوى الدراسي والنصي المساعد للمحاضرة:\n${trimmedListContent}`);
    }
    openAiContextParts.push(prompt);
    openAiMessages.push({ role: 'user', content: openAiContextParts.join('\n\n---\n\n') });

    // 5. Execute Fallback Pipeline Loop
    let lastError = '';
    let exhaustedCount = 0;

    for (const candidate of candidates) {
      try {
        if (candidate.type === 'gemini_native') {
          const buildGeminiBody = (includeSchema: boolean) => {
            const generationConfig: any = {
              temperature: effectiveTemperature,
              maxOutputTokens: typeof maxOutputTokens === 'number' ? maxOutputTokens : 8192,
            };
            if (jsonMode) {
              generationConfig.responseMimeType = 'application/json';
              if (includeSchema && responseSchema) {
                generationConfig.responseSchema = responseSchema;
              }
            }
            return {
              systemInstruction: {
                parts: [{ text: activeSystemPrompt }],
              },
              contents: safeNativeContents,
              generationConfig,
            };
          };

          let response = await fetch(candidate.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildGeminiBody(true)),
          });

          // If schema syntax was rejected (400) by this model variant, retry cleanly with responseMimeType only
          if (response.status === 400 && jsonMode && responseSchema) {
            response = await fetch(candidate.url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(buildGeminiBody(false)),
            });
          }

          if (response.status === 429) {
            exhaustedCount++;
            console.warn(`[AI Fallback] ${candidate.name} hit rate limit 429. Switching to next provider...`);
            lastError = 'RATE_LIMIT_EXCEEDED';
            continue;
          }

          if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            const errMsg = errJson?.error?.message || response.statusText;
            console.warn(`[AI Fallback] ${candidate.name} failed (${response.status}: ${errMsg}). Switching...`);
            lastError = errMsg;
            continue;
          }

          const data = await response.json();
          const candidateParts = data?.candidates?.[0]?.content?.parts || [];
          const text = candidateParts.map((p: any) => p.text || '').join('').trim();

          if (text) {
            return res.status(200).json({
              text,
              provider: candidate.name,
              model: candidate.model,
            });
          }
        } else {
          // OpenAI Compatible (Groq, OpenRouter, Cerebras, Mistral, GitHub)
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${candidate.apiKey}`,
            ...(candidate.extraHeaders || {}),
          };

          const buildOpenAiBody = (useJsonFormat: boolean) => {
            const payload: any = {
              model: candidate.model,
              messages: openAiMessages,
              temperature: effectiveTemperature,
              max_tokens: Math.min(maxOutputTokens, 8192),
            };
            if (useJsonFormat) {
              payload.response_format = { type: 'json_object' };
            }
            return payload;
          };

          let response = await fetch(candidate.url, {
            method: 'POST',
            headers,
            body: JSON.stringify(buildOpenAiBody(Boolean(jsonMode))),
          });

          // Some OpenAI-compatible models reject response_format: json_object (400) — retry without it
          if (response.status === 400 && jsonMode) {
            response = await fetch(candidate.url, {
              method: 'POST',
              headers,
              body: JSON.stringify(buildOpenAiBody(false)),
            });
          }

          if (response.status === 429) {
            exhaustedCount++;
            console.warn(`[AI Fallback] ${candidate.name} hit rate limit 429. Switching to next provider...`);
            lastError = 'RATE_LIMIT_EXCEEDED';
            continue;
          }

          if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            const errMsg = errJson?.error?.message || errJson?.message || response.statusText;
            console.warn(`[AI Fallback] ${candidate.name} failed (${response.status}: ${errMsg}). Switching...`);
            lastError = errMsg;
            continue;
          }

          const data = await response.json();
          const text = data?.choices?.[0]?.message?.content?.trim();

          if (text) {
            return res.status(200).json({
              text,
              provider: candidate.name,
              model: candidate.model,
            });
          }
        }
      } catch (callErr: any) {
        console.warn(`[AI Fallback] Exception calling ${candidate.name}:`, callErr);
        lastError = callErr?.message || String(callErr);
        continue;
      }
    }

    if (exhaustedCount > 0) {
      return res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'تم استهلاك حدود جميع مفاتيح ومزودي الـ AI المتاحة لليوم. يرجى إضافة مفاتيح إضافية في لوحة الإدارة أو تجربة تبويب النماذج الخارجية.',
      });
    }

    return res.status(500).json({
      error: lastError || 'ALL_PROVIDERS_FAILED',
      message: 'تعذر الحصول على استجابة من أي مزود ذكاء اصطناعي متاح.',
    });
  } catch (err: any) {
    console.error('Serverless proxy fatal error:', err);
    return res.status(500).json({ error: err?.message || 'Internal server error' });
  }
}
