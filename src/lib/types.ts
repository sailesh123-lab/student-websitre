export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type LearningMode = 'beginner' | 'intermediate' | 'advanced' | 'exam_prep';
export type DocumentStatus = 'processing' | 'ready' | 'failed';
export type QuizDifficulty = 'easy' | 'medium' | 'hard';
export type QuestionType = 'mcq' | 'true_false' | 'short_answer';
export type NoteFormat = 'short' | 'detailed' | 'exam' | 'revision';
export type TaskPriority = 'low' | 'medium' | 'high';
export type FlashcardDifficulty = 'easy' | 'medium' | 'difficult';
export type ActivityType =
  | 'tutor_chat'
  | 'document_chat'
  | 'quiz'
  | 'flashcard_review'
  | 'notes_generated'
  | 'document_uploaded';

export type DocumentTopic = {
  title: string;
  description: string;
  page_hint?: string | number | null;
};

export type DocumentDefinition = {
  term: string;
  definition: string;
};

export type DocumentAnalysis = {
  summary: string;
  topics: DocumentTopic[];
  definitions: DocumentDefinition[];
};

export type Profile = {
  id: string;
  display_name: string;
  education_level: string;
  preferred_subjects: string[];
  created_at: string;
  updated_at: string;
};

export type Subject = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  exam_date: string | null;
  created_at: string;
};

export type StudyDocument = {
  id: string;
  user_id: string;
  title: string;
  file_path: string;
  file_size: number;
  status: DocumentStatus;
  summary: string | null;
  topics: DocumentTopic[] | null;
  definitions: DocumentDefinition[] | null;
  error: string | null;
  created_at: string;
};

export type DocumentChunk = {
  id: string;
  document_id: string;
  user_id: string;
  content: string;
  chunk_index: number;
  page_number: number | null;
  embedding: string;
  created_at: string;
};

export type Conversation = {
  id: string;
  user_id: string;
  title: string;
  mode: LearningMode;
  document_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ChatMessage = {
  id?: string;
  conversation_id?: string;
  user_id?: string;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
};

export type Note = {
  id: string;
  user_id: string;
  document_id: string | null;
  title: string;
  topic: string;
  format: NoteFormat;
  content: string;
  created_at: string;
  updated_at: string;
};

export type QuizQuestion = {
  id: number;
  type: QuestionType;
  question: string;
  options?: string[];
  correctIndex?: number;
  modelAnswer?: string;
  explanation: string;
};

export type Quiz = {
  id: string;
  user_id: string;
  document_id: string | null;
  subject: string;
  title: string;
  difficulty: QuizDifficulty;
  questions: QuizQuestion[];
  created_at: string;
};

export type QuizAttemptAnswer = {
  questionId: number;
  answer: string;
  correct: boolean;
};

export type QuizAttempt = {
  id: string;
  quiz_id: string;
  user_id: string;
  score: number;
  total: number;
  duration_seconds: number;
  answers: QuizAttemptAnswer[];
  completed_at: string;
};

export type FlashcardDeck = {
  id: string;
  user_id: string;
  document_id: string | null;
  title: string;
  topic: string;
  created_at: string;
};

export type Flashcard = {
  id: string;
  deck_id: string;
  user_id: string;
  front: string;
  back: string;
  difficulty: FlashcardDifficulty;
  times_reviewed: number;
  last_reviewed_at: string | null;
  created_at: string;
};

export type StudyTask = {
  id: string;
  user_id: string;
  title: string;
  subject: string;
  due_date: string | null;
  priority: TaskPriority;
  notes: string | null;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
};

export type StudyActivity = {
  id: string;
  user_id: string;
  activity_type: ActivityType;
  subject: string | null;
  duration_seconds: number;
  metadata: Json;
  occurred_at: string;
};

type Table<Row, Insert> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Insert>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        Profile,
        {
          id?: string;
          display_name?: string;
          education_level?: string;
          preferred_subjects?: string[];
          created_at?: string;
          updated_at?: string;
        }
      >;
      subjects: Table<
        Subject,
        {
          id?: string;
          user_id?: string;
          name: string;
          color?: string;
          exam_date?: string | null;
          created_at?: string;
        }
      >;
      documents: Table<
        StudyDocument,
        {
          id?: string;
          user_id?: string;
          title: string;
          file_path: string;
          file_size?: number;
          status?: DocumentStatus;
          summary?: string | null;
          topics?: DocumentTopic[] | null;
          definitions?: DocumentDefinition[] | null;
          error?: string | null;
          created_at?: string;
        }
      >;
      document_chunks: Table<
        DocumentChunk,
        {
          id?: string;
          document_id: string;
          user_id?: string;
          content: string;
          chunk_index: number;
          page_number?: number | null;
          embedding: string;
          created_at?: string;
        }
      >;
      conversations: Table<
        Conversation,
        {
          id?: string;
          user_id?: string;
          title?: string;
          mode?: LearningMode;
          document_id?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      messages: Table<
        Required<ChatMessage>,
        {
          id?: string;
          conversation_id: string;
          user_id?: string;
          role: ChatMessage['role'];
          content: string;
          created_at?: string;
        }
      >;
      notes: Table<
        Note,
        {
          id?: string;
          user_id?: string;
          document_id?: string | null;
          title: string;
          topic?: string;
          format?: NoteFormat;
          content: string;
          created_at?: string;
          updated_at?: string;
        }
      >;
      quizzes: Table<
        Quiz,
        {
          id?: string;
          user_id?: string;
          document_id?: string | null;
          subject?: string;
          title: string;
          difficulty?: QuizDifficulty;
          questions: QuizQuestion[];
          created_at?: string;
        }
      >;
      quiz_attempts: Table<
        QuizAttempt,
        {
          id?: string;
          quiz_id: string;
          user_id?: string;
          score: number;
          total: number;
          duration_seconds?: number;
          answers?: QuizAttemptAnswer[];
          completed_at?: string;
        }
      >;
      flashcard_decks: Table<
        FlashcardDeck,
        {
          id?: string;
          user_id?: string;
          document_id?: string | null;
          title: string;
          topic?: string;
          created_at?: string;
        }
      >;
      flashcards: Table<
        Flashcard,
        {
          id?: string;
          deck_id: string;
          user_id?: string;
          front: string;
          back: string;
          difficulty?: FlashcardDifficulty;
          times_reviewed?: number;
          last_reviewed_at?: string | null;
          created_at?: string;
        }
      >;
      study_tasks: Table<
        StudyTask,
        {
          id?: string;
          user_id?: string;
          title: string;
          subject?: string;
          due_date?: string | null;
          priority?: TaskPriority;
          notes?: string | null;
          completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
        }
      >;
      study_activities: Table<
        StudyActivity,
        {
          id?: string;
          user_id?: string;
          activity_type: ActivityType;
          subject?: string | null;
          duration_seconds?: number;
          metadata?: Json;
          occurred_at?: string;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      match_document_chunks: {
        Args: {
          p_document_id: string;
          p_query_embedding: string;
          p_match_count?: number;
        };
        Returns: {
          id: string;
          content: string;
          page_number: number | null;
          similarity: number;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
