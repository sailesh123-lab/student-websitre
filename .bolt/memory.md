# Project memory

## Product intent & audience

- **StudyMind AI**: production-oriented AI learning platform for students. Core features: AI tutor chat (with learning modes: Beginner/Intermediate/Advanced/Exam Prep), PDF chat via RAG, notes generator (Short/Detailed/Exam/Revision formats), quiz generator (MCQ/true-false/short-answer, difficulty, scoring, explanations, history), flashcards (flip animation, Easy/Medium/Difficult marking, memorization tracking), study planner (schedules, exam dates, goals, calendar), and learning analytics (study time, streaks, strong/weak subjects, recommendations).
- Imported GitHub repo ("student-websitre") is **empty** — only `.gitignore`, MIT license, placeholder README. This is a fresh build; nothing to preserve.
- User wants real working features with full backend persistence and validation — no mockups, no fake data. Every button/form must function.

## Brand personality & voice

- Professional, modern SaaS feel; clean and uncluttered; student-friendly, encouraging tone.

## Visual design & UX direction

- Premium SaaS interface: sidebar navigation, dashboard cards, smooth animations, consistent spacing, professional typography.
- Responsive mobile layout; light and dark themes.
- Required states: loading animations, empty states, error handling, toast notifications.
- Avoid visual clutter.

## Decisions, constraints & rationale

- Bolt cannot host a Python/FastAPI backend; agreed to implement backend via Supabase (database with per-student privacy, private file storage buckets, server functions) instead of FastAPI — preserves all functional requirements without external hosting.
- Frontend: React + TypeScript + Tailwind CSS (Bolt's stack).
- RAG for PDF chat (retrieval-augmented generation with embeddings/vector storage); AI must prioritize uploaded document content and never invent citations.
- Per-user data isolation: each student accesses only their own documents, conversations, notes, and progress. Keep authentication requirements and secure/private storage references; never expose API keys or DB credentials in frontend code.
- Missing external API credentials: build integration structure and document required env vars rather than faking functionality.
- Build follows the user's 9-phase order (analyze → foundation → backend → AI/RAG → features → auth/progress → test → deploy readiness), verifying existing functionality after each phase.
- AI features powered by a Gemini key stored as a Bolt secret named `GEMINI_API_KEY` (add via database Secrets settings).

## Open questions & assumptions

- Assumed Supabase-compatible equivalents fully replace FastAPI functionality; confirm if user later requires an actual Python backend hosted externally.
- Which LLM features (chat, quiz/notes/flashcard generation) share one Gemini integration vs. separate configurations — to be decided during implementation.
- Exact vector store approach (Supabase pgvector vs. alternative) pending actual database capabilities check.
- Export format(s) for notes (PDF, Markdown, etc.) not yet specified.