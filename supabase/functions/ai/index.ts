// AI backend for StudyMind AI. Single edge function handling all Gemini calls:
// tutor chat, RAG document chat, document analysis, notes, quizzes, flashcards,
// and embedding generation. The GEMINI_API_KEY secret never leaves the server.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(message: string, status: number) {
  return json({ error: message }, status);
}

const GEMINI_TEXT_MODEL = "gemini-2.0-flash";
const GEMINI_EMBED_MODEL = "text-embedding-004"; // 768 dimensions

function geminiKey(): string {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new ApiKeyError();
  return key;
}

class ApiKeyError extends Error {
  constructor() {
    super("GEMINI_API_KEY_NOT_CONFIGURED");
  }
}

async function geminiGenerate(
  contents: { role: "user" | "model"; parts: { text: string }[] }[],
  systemInstruction: string,
  generationConfig?: Record<string, unknown>,
): Promise<string> {
  const key = geminiKey();
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TEXT_MODEL}:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents,
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: generationConfig ?? {},
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text();
    console.error("Gemini API error:", res.status, detail);
    throw new Error(`AI request failed (${res.status})`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? "")
    .join("");
  if (!text) throw new Error("AI returned an empty response");
  return text;
}

async function geminiEmbed(texts: string[]): Promise<number[][]> {
  const key = geminiKey();
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBED_MODEL}:batchEmbedContents?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((t) => ({
          model: `models/${GEMINI_EMBED_MODEL}`,
          content: { parts: [{ text: t.slice(0, 8000) }] },
          taskType: "RETRIEVAL_DOCUMENT",
          outputDimensionality: 768,
        })),
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text();
    console.error("Gemini embed error:", res.status, detail);
    throw new Error(`Embedding request failed (${res.status})`);
  }
  const data = await res.json();
  const embeddings = data?.embeddings?.map((e: { values: number[] }) => e.values);
  if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
    throw new Error("Unexpected embedding response shape");
  }
  return embeddings;
}

// ---------- System prompts ----------

const MODE_PROMPTS: Record<string, string> = {
  beginner:
    "The student is a BEGINNER. Use plain, everyday language. Avoid jargon; when a technical term is needed, define it immediately. Use simple analogies and short sentences. Keep a warm, encouraging tone.",
  intermediate:
    "The student is at an INTERMEDIATE level. Balance clarity with depth: use standard subject terminology, show the reasoning behind each idea, and include one worked example where relevant.",
  advanced:
    "The student is ADVANCED. Be precise and technical. Discuss nuances, edge cases, and how the concept connects to related topics. Skip basic definitions unless asked.",
  exam_prep:
    "The student is preparing for an EXAM. Structure answers for revision: give the direct answer first, then a concise step-by-step explanation, then common exam pitfalls or a likely exam question about this topic.",
};

const TUTOR_SYSTEM = (mode: string, docContext: string | null) => {
  const base = `You are StudyMind AI, a patient and skilled student tutor. Format answers in clear markdown: use headings, short paragraphs, bullet lists, and fenced code blocks where helpful. Provide step-by-step explanations and concrete examples. ${MODE_PROMPTS[mode] ?? MODE_PROMPTS.intermediate}`;
  if (docContext) {
    return `${base}

The student is also chatting with one of their uploaded documents. Below are the most relevant excerpts retrieved from that document. When answering, PRIORITIZE this document content. Cite it as (Document, page N) only when the cited excerpt genuinely supports the statement. If the answer is not contained in the excerpts or the conversation, say clearly that the document does not cover it and offer to answer from general knowledge instead. NEVER invent quotes, page numbers, or document content.

--- DOCUMENT EXCERPTS ---
${docContext}
--- END EXCERPTS ---`;
  }
  return base;
};

// ---------- Request handlers ----------

interface ChatBody {
  mode: string;
  documentId?: string | null;
  messages: { role: "user" | "assistant"; content: string }[];
}

async function handleChat(body: ChatBody, userSupabase: SupabaseClient) {
  const { mode, documentId, messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return errorResponse("messages is required", 400);
  }

  let docContext: string | null = null;
  if (documentId) {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) {
      const embedding = (await geminiEmbed([lastUser.content]))[0];
      const { data: matches, error } = await userSupabase.rpc(
        "match_document_chunks",
        { p_document_id: documentId, p_query_embedding: embedding, p_match_count: 6 },
      );
      if (error) throw new Error(`Document search failed: ${error.message}`);
      if (matches && matches.length > 0) {
        docContext = matches
          .map(
            (m: { content: string; page_number: number | null }) =>
              `(page ${m.page_number ?? "?"}) ${m.content}`,
          )
          .join("\n\n");
      }
    }
  }

  const contents = messages.slice(-16).map((m) => ({
    role: m.role,
    parts: [{ text: m.content }],
  }));

  const answer = await geminiGenerate(
    contents,
    TUTOR_SYSTEM(mode ?? "beginner", docContext),
  );
  return json({ answer });
}

interface DocProcessBody {
  action: "analyze" | "summarize";
  text: string;
  title: string;
}

async function handleDocument(body: DocProcessBody) {
  if (!body.text || body.text.trim().length < 20) {
    return errorResponse("Document text is too short to analyze", 400);
  }
  const clipped = body.text.slice(0, 90000);

  if (body.action === "analyze") {
    const result = await geminiGenerate(
      [
        {
          role: "user",
          parts: [
            {
              text: `Analyze this document and return ONLY valid JSON (no markdown fences) shaped exactly:
{"summary": "2-4 sentence overview", "topics": [{"title": "...", "description": "...", "page_hint": null}], "definitions": [{"term": "...", "definition": "..."}]}
Include 4-8 important topics and up to 10 key definitions. Use null for page_hint when unknown.

DOCUMENT:
${clipped}`,
            },
          ],
        },
      ],
      "You are a precise study-document analyst. Output only the requested JSON.",
      { temperature: 0.2, responseMimeType: "application/json" },
    );
    let parsed: unknown;
    try {
      parsed = JSON.parse(result);
    } catch {
      return errorResponse("AI returned invalid analysis, please retry", 502);
    }
    return json({ analysis: parsed });
  }

  const summary = await geminiGenerate(
    [
      {
        role: "user",
        parts: [{ text: `Write a clear study summary of this document:\n\n${clipped}` }],
      },
    ],
    "You are a study summarizer. Produce a well-structured markdown summary.",
  );
  return json({ summary });
}

interface NotesBody {
  topic: string;
  format: "short" | "detailed" | "exam" | "revision";
  documentText?: string | null;
}

async function handleNotes(body: NotesBody) {
  if (!body.topic && !body.documentText) {
    return errorResponse("Provide a topic or document text", 400);
  }
  const formatSpec: Record<string, string> = {
    short: "Concise notes: key points only, tight bullets, under 400 words.",
    detailed:
      "Comprehensive study notes: full explanations, examples, definitions, and connections between ideas. Use headings and nested bullets.",
    exam: "Exam-focused notes: the facts, formulas, definitions and likely exam questions, with a 'common mistakes' section.",
    revision:
      "Quick revision sheet: ultra-condensed, high-density bullets grouped by theme, bold key terms, end with 5 rapid-fire recall prompts.",
  };
  const source = body.documentText
    ? `Source document (prioritize this content; do not invent content not present):\n\n${body.documentText.slice(0, 90000)}`
    : `Topic: ${body.topic}`;
  const content = await geminiGenerate(
    [
      {
        role: "user",
        parts: [{ text: `${source}\n\nGenerate study notes about "${body.topic || "the whole document"}".` }],
      },
    ],
    `You are an expert study-notes writer. ${formatSpec[body.format] ?? formatSpec.detailed} Format in clean markdown with headings.`,
  );
  return json({ content });
}

interface QuizBody {
  topic: string;
  questionTypes: ("mcq" | "true_false" | "short_answer")[];
  difficulty: "easy" | "medium" | "hard";
  count: number;
  documentText?: string | null;
}

async function handleQuiz(body: QuizBody) {
  const count = Math.min(Math.max(Number(body.count) || 5, 3), 20);
  const types = body.questionTypes?.length ? body.questionTypes : ["mcq"];
  const source = body.documentText
    ? `Source document (base questions ONLY on this content):\n\n${body.documentText.slice(0, 90000)}`
    : `Topic: ${body.topic}`;
  const result = await geminiGenerate(
    [
      {
        role: "user",
        parts: [
          {
            text: `${source}

Generate exactly ${count} quiz questions of types: ${types.join(", ")}. Difficulty: ${body.difficulty}.
Return ONLY valid JSON (no markdown fences) shaped exactly:
{"questions": [{"id": 1, "type": "mcq", "question": "...", "options": ["A","B","C","D"], "correctIndex": 0, "explanation": "..."}, {"id": 2, "type": "true_false", "question": "...", "correctIndex": 0, "explanation": "...", "options": ["True","False"]}, {"id": 3, "type": "short_answer", "question": "...", "modelAnswer": "...", "explanation": "..."}]}
For mcq include exactly 4 options and correctIndex 0-3. For true_false options are ["True","False"] and correctIndex 0 or 1. For short_answer include modelAnswer. Explanation must teach why the answer is right.`,
          },
        ],
      },
    ],
    "You are an exam-question writer. Output only the requested JSON.",
    { temperature: 0.4, responseMimeType: "application/json" },
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(result);
  } catch {
    return errorResponse("AI returned invalid quiz format, please retry", 502);
  }
  return json(parsed);
}

interface FlashcardsBody {
  topic: string;
  count: number;
  documentText?: string | null;
}

async function handleFlashcards(body: FlashcardsBody) {
  const count = Math.min(Math.max(Number(body.count) || 10, 3), 30);
  const source = body.documentText
    ? `Source document (base cards ONLY on this content):\n\n${body.documentText.slice(0, 90000)}`
    : `Topic: ${body.topic}`;
  const result = await geminiGenerate(
    [
      {
        role: "user",
        parts: [
          {
            text: `${source}

Generate ${count} study flashcards. Front: a short question or prompt. Back: a precise answer (1-3 sentences).
Return ONLY valid JSON (no markdown fences): {"cards": [{"front": "...", "back": "..."}]}`,
          },
        ],
      },
    ],
    "You are a flashcard designer following active-recall best practice. Output only the requested JSON.",
    { temperature: 0.4, responseMimeType: "application/json" },
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(result);
  } catch {
    return errorResponse("AI returned invalid flashcard format, please retry", 502);
  }
  return json(parsed);
}

interface EmbedBody {
  texts: string[];
}

async function handleEmbed(body: EmbedBody) {
  if (!Array.isArray(body.texts) || body.texts.length === 0 || body.texts.length > 96) {
    return errorResponse("texts must be an array of 1-96 strings", 400);
  }
  const embeddings = await geminiEmbed(body.texts.map((t) => String(t).slice(0, 8000)));
  return json({ embeddings });
}

// ---------- Minimal service-role client (used for authenticated user lookup) ----------

type SupabaseClient = {
  rpc: (fn: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

function createUserClient(authHeader: string | null): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) throw new Error("Supabase configuration missing");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AuthError();
  }
  // We need fetch-based rpc: use supabase-js pinned import.
  return createSupabaseRpcClient(url, anonKey, authHeader.slice(7));
}

class AuthError extends Error {
  constructor() {
    super("UNAUTHORIZED");
  }
}

function createSupabaseRpcClient(url: string, anonKey: string, jwt: string): SupabaseClient {
  const headers: Record<string, string> = {
    apikey: anonKey,
    Authorization: `Bearer ${jwt}`,
    "Content-Type": "application/json",
  };
  return {
    async rpc(fn, params) {
      const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers,
        body: JSON.stringify(params),
      });
      if (!res.ok) {
        const detail = await res.text();
        return { data: null, error: { message: detail || `RPC failed (${res.status})` } };
      }
      return { data: await res.json(), error: null };
    },
  };
}

async function verifyUser(jwt: string): Promise<{ id: string } | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) return null;
  const res = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data?.id ? { id: data.id } : null;
}

// ---------- Entry point ----------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const jwt = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    if (!jwt) return errorResponse("Sign in to use AI features", 401);
    const user = await verifyUser(jwt);
    if (!user) return errorResponse("Invalid or expired session", 401);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return errorResponse("Invalid JSON body", 400);
    }

    const userSupabase = createUserClient(authHeader);
    const action = body.action;

    switch (action) {
      case "chat":
        return await handleChat(body as unknown as ChatBody, userSupabase);
      case "document":
        return await handleDocument(body as unknown as DocProcessBody);
      case "notes":
        return await handleNotes(body as unknown as NotesBody);
      case "quiz":
        return await handleQuiz(body as unknown as QuizBody);
      case "flashcards":
        return await handleFlashcards(body as unknown as FlashcardsBody);
      case "embed":
        return await handleEmbed(body as unknown as EmbedBody);
      default:
        return errorResponse(`Unknown action: ${action}`, 400);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message === "GEMINI_API_KEY_NOT_CONFIGURED") {
      return errorResponse(
        "AI features are not configured yet: add the GEMINI_API_KEY secret in the database Secrets settings.",
        503,
      );
    }
    if (message === "UNAUTHORIZED") {
      return errorResponse("Sign in to use AI features", 401);
    }
    console.error("AI function error:", err);
    return errorResponse(message || "Unexpected server error", 500);
  }
});
