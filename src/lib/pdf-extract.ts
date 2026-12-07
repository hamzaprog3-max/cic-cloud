// Real client-side PDF & text extraction using pdfjs-dist (v3.11.174)
// Powers accurate slide counts AND enables ALL AI models (Groq, Cerebras, OpenRouter, Gemini, Mistral, GitHub)
// to read real lecture PDF content without hallucinating.

import { toR2ViewUrl } from "@/lib/r2";

export interface ExtractedPdfPage {
  pageNum: number;
  text: string;
}

export interface ExtractedPdfDocument {
  pageCount: number;
  pages: ExtractedPdfPage[];
  fullText: string;
  hasText: boolean;
  isScannedLikely: boolean;
}

const extractionCache = new Map<string, ExtractedPdfDocument>();
const inflightExtractions = new Map<string, Promise<ExtractedPdfDocument>>();

let pdfjsConfigured = false;

async function getPdfJs() {
  const pdfjsLib = await import("pdfjs-dist");
  if (!pdfjsConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdfjs-viewer/build/pdf.worker.js";
    pdfjsConfigured = true;
  }
  return pdfjsLib;
}

function fallbackRegexPageCount(arrayBuffer: ArrayBuffer): number {
  try {
    const rawText = new TextDecoder("latin1").decode(new Uint8Array(arrayBuffer));
    const pageMatches = rawText.match(/\/Type\s*\/Page\b/g);
    const countMatches = [...rawText.matchAll(/\/Count\s+(\d+)/g)].map((m) => parseInt(m[1], 10));
    const maxCount = countMatches.length > 0 ? Math.max(...countMatches) : 0;
    return Math.max(pageMatches ? pageMatches.length : 0, maxCount);
  } catch {
    return 0;
  }
}

async function extractFromArrayBuffer(arrayBuffer: ArrayBuffer): Promise<ExtractedPdfDocument> {
  try {
    const pdfjsLib = await getPdfJs();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer.slice(0)),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
    });
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages;
    const pages: ExtractedPdfPage[] = [];

    // Cap extraction at 150 pages to protect browser memory on giant textbooks
    const maxPagesToRead = Math.min(pageCount, 150);

    for (let pageNum = 1; pageNum <= maxPagesToRead; pageNum++) {
      try {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        let lastY: number | null = null;
        const chunks: string[] = [];

        for (const item of textContent.items as any[]) {
          const str = typeof item?.str === "string" ? item.str : "";
          if (!str) {
            if (item?.hasEOL) chunks.push("\n");
            continue;
          }
          const y = Array.isArray(item?.transform) ? item.transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
            chunks.push("\n");
          } else if (chunks.length > 0 && !chunks[chunks.length - 1].endsWith("\n") && !chunks[chunks.length - 1].endsWith(" ")) {
            chunks.push(" ");
          }
          chunks.push(str);
          if (item?.hasEOL) chunks.push("\n");
          lastY = y;
        }

        const pageText = chunks
          .join("")
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();

        pages.push({ pageNum, text: pageText });
      } catch (pageErr) {
        console.warn(`PDF page ${pageNum} extraction skipped:`, pageErr);
        pages.push({ pageNum, text: "" });
      }
    }

    try {
      await pdf.destroy();
    } catch {}

    const fullText = pages
      .filter((p) => p.text.length > 0)
      .map((p) => `--- Slide ${p.pageNum} ---\n${p.text}`)
      .join("\n\n");

    const avgCharsPerPage = pageCount > 0 ? fullText.length / pageCount : 0;
    const hasText = fullText.trim().length >= 80;
    const isScannedLikely = pageCount > 0 && avgCharsPerPage < 35;

    return {
      pageCount,
      pages,
      fullText,
      hasText,
      isScannedLikely,
    };
  } catch (err) {
    console.warn("pdfjs-dist extraction failed, falling back to regex page count:", err);
    const pageCount = fallbackRegexPageCount(arrayBuffer);
    return {
      pageCount,
      pages: [],
      fullText: "",
      hasText: false,
      isScannedLikely: true,
    };
  }
}

/**
 * Extract all page text & accurate page count from a remote PDF URL (cached in memory).
 */
export async function extractPdfFromUrl(pdfUrl?: string | null): Promise<ExtractedPdfDocument> {
  const empty: ExtractedPdfDocument = {
    pageCount: 0,
    pages: [],
    fullText: "",
    hasText: false,
    isScannedLikely: false,
  };

  if (!pdfUrl) return empty;
  if (extractionCache.has(pdfUrl)) {
    return extractionCache.get(pdfUrl)!;
  }
  if (inflightExtractions.has(pdfUrl)) {
    return inflightExtractions.get(pdfUrl)!;
  }

  const promise = (async () => {
    try {
      const lower = pdfUrl.toLowerCase();
      if (/\.(png|jpg|jpeg|webp|gif|mp4|webm|mp3|wav)$/i.test(lower)) {
        return empty;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(toR2ViewUrl(pdfUrl), { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) return empty;

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      if (contentType.startsWith("image/") || contentType.startsWith("video/") || contentType.startsWith("audio/")) {
        return empty;
      }

      const arrayBuffer = await res.arrayBuffer();
      if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 35 * 1024 * 1024) {
        return empty;
      }

      const extracted = await extractFromArrayBuffer(arrayBuffer);
      extractionCache.set(pdfUrl, extracted);
      return extracted;
    } catch (err) {
      console.warn("Could not extract PDF from URL:", err);
      return empty;
    } finally {
      inflightExtractions.delete(pdfUrl);
    }
  })();

  inflightExtractions.set(pdfUrl, promise);
  return promise;
}

/**
 * Extract text from a user-uploaded File (.pdf, .txt, .md).
 */
export async function extractTextFromFile(file: File): Promise<ExtractedPdfDocument> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".txt") || lower.endsWith(".md") || file.type.startsWith("text/")) {
    const text = (await file.text()).trim();
    return {
      pageCount: 1,
      pages: [{ pageNum: 1, text }],
      fullText: text,
      hasText: text.length > 0,
      isScannedLikely: false,
    };
  }
  const arrayBuffer = await file.arrayBuffer();
  return extractFromArrayBuffer(arrayBuffer);
}

/**
 * Format a specific slide range [startPage..endPage] for chunked slide-by-slide explanation.
 */
export function formatPdfPagesRange(
  doc: ExtractedPdfDocument | null | undefined,
  startPage: number,
  endPage: number,
  maxChars = 32000
): string {
  if (!doc || !doc.hasText || doc.pages.length === 0) return "";
  const sliced = doc.pages
    .filter((p) => p.pageNum >= startPage && p.pageNum <= endPage)
    .map((p) => `--- Slide ${p.pageNum} ---\n${p.text || "(شريحة بصرية / عنوان بدون نص)"}`)
    .join("\n\n");
  return sliced.slice(0, maxChars);
}

/**
 * Format whole document text safely capped for LLM context windows.
 */
export function formatPdfFullText(
  doc: ExtractedPdfDocument | null | undefined,
  maxChars = 42000
): string {
  if (!doc || !doc.hasText) return "";
  if (doc.fullText.length <= maxChars) return doc.fullText;
  return `${doc.fullText.slice(0, maxChars)}\n\n[... تم اختصار بقية النص لطول الملف ...]`;
}
