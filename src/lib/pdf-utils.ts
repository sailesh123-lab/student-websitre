import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfPageText = {
  pageNumber: number;
  text: string;
};

export type DocumentTextChunk = {
  content: string;
  chunkIndex: number;
  pageNumber: number;
};

export async function extractPdfText(file: File): Promise<{ text: string; pages: PdfPageText[] }> {
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    const pages: PdfPageText[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const text = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      pages.push({ pageNumber, text });
    }
    return { text: pages.map((page) => page.text).filter(Boolean).join('\n\n'), pages };
  } finally {
    await pdf.destroy();
  }
}

export function chunkText(text: string, pages: PdfPageText[]): DocumentTextChunk[] {
  const sourcePages = pages.length > 0 ? pages : [{ pageNumber: 1, text }];
  const chunks: DocumentTextChunk[] = [];
  const maxChunkLength = 1400;
  const overlap = 160;

  for (const page of sourcePages) {
    const pageText = page.text.replace(/\s+/g, ' ').trim();
    for (let start = 0; start < pageText.length; start += maxChunkLength - overlap) {
      const content = pageText.slice(start, start + maxChunkLength).trim();
      if (content) {
        chunks.push({
          content,
          chunkIndex: chunks.length,
          pageNumber: page.pageNumber,
        });
      }
    }
  }
  return chunks;
}
