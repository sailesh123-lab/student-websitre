/*
# StudyMind AI — Core Schema (retry: fix storage bucket column)

1. Extensions
- Enable `vector` (pgvector) in the `extensions` schema for document embeddings.

2. New Tables (all owner-scoped; every table has user_id defaulting to the signed-in user)
- `profiles` — student profile: display name, education level, preferred subjects.
- `subjects` — subjects the student is studying, with optional exam dates.
- `documents` — uploaded PDFs: storage path, processing status, AI summary/topics/definitions.
- `document_chunks` — extracted text chunks with a 768-dim embedding for RAG retrieval.
- `conversations` — AI tutor chats, with a learning mode and optional linked document.
- `messages` — individual chat messages belonging to a conversation.
- `notes` — AI-generated notes (short / detailed / exam / revision) saved to the library.
- `quizzes` — AI-generated quizzes with questions stored as JSON.
- `quiz_attempts` — a student's completed quiz attempt: answers, score, elapsed time.
- `flashcard_decks` — decks generated from a topic or document.
- `flashcards` — individual cards: front, back, difficulty rating, review tracking.
- `study_tasks` — planner tasks: title, subject, due date, priority, completion.
- `study_activities` — activity log feeding analytics: type, subject, measured duration, metadata.

3. Helper Functions
- `match_document_chunks` — vector similarity search over a document's chunks (used by the
  AI server function for RAG). Executable by `authenticated` and `service_role` only.

4. Security
- RLS enabled on every table; all policies scoped `TO authenticated` with
  `auth.uid() = user_id` ownership checks (SELECT/INSERT/UPDATE/DELETE separately).
- Storage bucket `documents` (private) with folder-per-user policies: each student can
  only manage objects under `documents/<their-user-id>/`.
- Grants: full CRUD on all tables to `authenticated` and `service_role`.
*/

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- ========================= PROFILES =========================
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  education_level text NOT NULL DEFAULT 'undergraduate',
  preferred_subjects text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ========================= SUBJECTS =========================
CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT 'emerald',
  exam_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ========================= DOCUMENTS =========================
CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  file_path text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','ready','failed')),
  summary text,
  topics jsonb,
  definitions jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ========================= DOCUMENT CHUNKS (RAG) =========================
CREATE TABLE IF NOT EXISTS document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  content text NOT NULL,
  chunk_index int NOT NULL,
  page_number int,
  embedding extensions.vector(768) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_chunks_document ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding ON document_chunks
  USING ivfflat (embedding extensions.vector_cosine_ops) WITH (lists = 100);

-- ========================= CONVERSATIONS & MESSAGES =========================
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New conversation',
  mode text NOT NULL DEFAULT 'beginner' CHECK (mode IN ('beginner','intermediate','advanced','exam_prep')),
  document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

-- ========================= NOTES =========================
CREATE TABLE IF NOT EXISTS notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  title text NOT NULL,
  topic text NOT NULL DEFAULT '',
  format text NOT NULL DEFAULT 'detailed' CHECK (format IN ('short','detailed','exam','revision')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ========================= QUIZZES =========================
CREATE TABLE IF NOT EXISTS quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  subject text NOT NULL DEFAULT 'General',
  title text NOT NULL,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  questions jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  score int NOT NULL,
  total int NOT NULL,
  duration_seconds int NOT NULL DEFAULT 0,
  answers jsonb NOT NULL DEFAULT '[]',
  completed_at timestamptz NOT NULL DEFAULT now()
);

-- ========================= FLASHCARDS =========================
CREATE TABLE IF NOT EXISTS flashcard_decks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  title text NOT NULL,
  topic text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL REFERENCES flashcard_decks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  front text NOT NULL,
  back text NOT NULL,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','difficult')),
  times_reviewed int NOT NULL DEFAULT 0,
  last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcards_deck ON flashcards(deck_id);

-- ========================= STUDY PLANNER =========================
CREATE TABLE IF NOT EXISTS study_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL DEFAULT 'General',
  due_date date,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  notes text,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_tasks_user_due ON study_tasks(user_id, due_date);

-- ========================= ACTIVITY LOG (ANALYTICS) =========================
CREATE TABLE IF NOT EXISTS study_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_type text NOT NULL CHECK (activity_type IN ('tutor_chat','document_chat','quiz','flashcard_review','notes_generated','document_uploaded')),
  subject text,
  duration_seconds int NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_activities_user_time ON study_activities(user_id, occurred_at);

-- ========================= GRANTS =========================
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles, subjects, documents, document_chunks,
  conversations, messages, notes, quizzes, quiz_attempts, flashcard_decks, flashcards,
  study_tasks, study_activities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles, subjects, documents, document_chunks,
  conversations, messages, notes, quizzes, quiz_attempts, flashcard_decks, flashcards,
  study_tasks, study_activities TO service_role;

-- ========================= RLS =========================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE flashcard_decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_activities ENABLE ROW LEVEL SECURITY;

-- ========================= POLICIES (owner-scoped) =========================
DROP POLICY IF EXISTS "Profiles: select own" ON profiles;
CREATE POLICY "Profiles: select own" ON profiles FOR SELECT
TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles: insert own" ON profiles;
CREATE POLICY "Profiles: insert own" ON profiles FOR INSERT
TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles: update own" ON profiles;
CREATE POLICY "Profiles: update own" ON profiles FOR UPDATE
TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Subjects: select own" ON subjects;
CREATE POLICY "Subjects: select own" ON subjects FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Subjects: insert own" ON subjects;
CREATE POLICY "Subjects: insert own" ON subjects FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Subjects: update own" ON subjects;
CREATE POLICY "Subjects: update own" ON subjects FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Subjects: delete own" ON subjects;
CREATE POLICY "Subjects: delete own" ON subjects FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Documents: select own" ON documents;
CREATE POLICY "Documents: select own" ON documents FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Documents: insert own" ON documents;
CREATE POLICY "Documents: insert own" ON documents FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Documents: update own" ON documents;
CREATE POLICY "Documents: update own" ON documents FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Documents: delete own" ON documents;
CREATE POLICY "Documents: delete own" ON documents FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Chunks: select own" ON document_chunks;
CREATE POLICY "Chunks: select own" ON document_chunks FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Chunks: insert own" ON document_chunks;
CREATE POLICY "Chunks: insert own" ON document_chunks FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Chunks: delete own" ON document_chunks;
CREATE POLICY "Chunks: delete own" ON document_chunks FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Conversations: select own" ON conversations;
CREATE POLICY "Conversations: select own" ON conversations FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Conversations: insert own" ON conversations;
CREATE POLICY "Conversations: insert own" ON conversations FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Conversations: update own" ON conversations;
CREATE POLICY "Conversations: update own" ON conversations FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Conversations: delete own" ON conversations;
CREATE POLICY "Conversations: delete own" ON conversations FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Messages: select own" ON messages;
CREATE POLICY "Messages: select own" ON messages FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Messages: insert own" ON messages;
CREATE POLICY "Messages: insert own" ON messages FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Messages: delete own" ON messages;
CREATE POLICY "Messages: delete own" ON messages FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Notes: select own" ON notes;
CREATE POLICY "Notes: select own" ON notes FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Notes: insert own" ON notes;
CREATE POLICY "Notes: insert own" ON notes FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Notes: update own" ON notes;
CREATE POLICY "Notes: update own" ON notes FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Notes: delete own" ON notes;
CREATE POLICY "Notes: delete own" ON notes FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Quizzes: select own" ON quizzes;
CREATE POLICY "Quizzes: select own" ON quizzes FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Quizzes: insert own" ON quizzes;
CREATE POLICY "Quizzes: insert own" ON quizzes FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Quizzes: delete own" ON quizzes;
CREATE POLICY "Quizzes: delete own" ON quizzes FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Quiz attempts: select own" ON quiz_attempts;
CREATE POLICY "Quiz attempts: select own" ON quiz_attempts FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Quiz attempts: insert own" ON quiz_attempts;
CREATE POLICY "Quiz attempts: insert own" ON quiz_attempts FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Decks: select own" ON flashcard_decks;
CREATE POLICY "Decks: select own" ON flashcard_decks FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Decks: insert own" ON flashcard_decks;
CREATE POLICY "Decks: insert own" ON flashcard_decks FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Decks: update own" ON flashcard_decks;
CREATE POLICY "Decks: update own" ON flashcard_decks FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Decks: delete own" ON flashcard_decks;
CREATE POLICY "Decks: delete own" ON flashcard_decks FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Flashcards: select own" ON flashcards;
CREATE POLICY "Flashcards: select own" ON flashcards FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Flashcards: insert own" ON flashcards;
CREATE POLICY "Flashcards: insert own" ON flashcards FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Flashcards: update own" ON flashcards;
CREATE POLICY "Flashcards: update own" ON flashcards FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Flashcards: delete own" ON flashcards;
CREATE POLICY "Flashcards: delete own" ON flashcards FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tasks: select own" ON study_tasks;
CREATE POLICY "Tasks: select own" ON study_tasks FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tasks: insert own" ON study_tasks;
CREATE POLICY "Tasks: insert own" ON study_tasks FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tasks: update own" ON study_tasks;
CREATE POLICY "Tasks: update own" ON study_tasks FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Tasks: delete own" ON study_tasks;
CREATE POLICY "Tasks: delete own" ON study_tasks FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Activities: select own" ON study_activities;
CREATE POLICY "Activities: select own" ON study_activities FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Activities: insert own" ON study_activities;
CREATE POLICY "Activities: insert own" ON study_activities FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

-- ========================= RAG MATCH FUNCTION =========================
CREATE OR REPLACE FUNCTION match_document_chunks(
  p_document_id uuid,
  p_query_embedding extensions.vector(768),
  p_match_count int DEFAULT 6
)
RETURNS TABLE (
  id uuid,
  content text,
  page_number int,
  similarity double precision
)
LANGUAGE sql STABLE
AS $$
  SELECT dc.id, dc.content, dc.page_number,
         1 - (dc.embedding <=> p_query_embedding) AS similarity
  FROM document_chunks dc
  WHERE dc.document_id = p_document_id
    AND dc.user_id = auth.uid()
  ORDER BY dc.embedding <=> p_query_embedding
  LIMIT LEAST(p_match_count, 20);
$$;

REVOKE EXECUTE ON FUNCTION match_document_chunks(uuid, extensions.vector(768), int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION match_document_chunks(uuid, extensions.vector(768), int) TO authenticated, service_role;

-- ========================= STORAGE =========================
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Documents: upload own files" ON storage.objects;
CREATE POLICY "Documents: upload own files" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Documents: read own files" ON storage.objects;
CREATE POLICY "Documents: read own files" ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Documents: update own files" ON storage.objects;
CREATE POLICY "Documents: update own files" ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Documents: delete own files" ON storage.objects;
CREATE POLICY "Documents: delete own files" ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);
