import { useEffect, useRef, useState } from 'react';
import { ListChecks, Sparkles, Trash2, Loader2, Play, ClipboardCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { callAI, formatDate } from '../lib/utils';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  PageSkeleton,
  ProgressBar,
  Select,
} from '../components/ui';
import { Markdown } from '../components/Markdown';
import { useToast } from '../components/Toast';
import type { Quiz, QuizQuestion, StudyDocument } from '../lib/types';

type Difficulty = 'easy' | 'medium' | 'hard';
type QuestionType = 'mcq' | 'true_false' | 'short_answer';

export function QuizzesPage() {
  const { session } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [topic, setTopic] = useState('');
  const [docId, setDocId] = useState('none');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [count, setCount] = useState(5);
  const [types, setTypes] = useState<QuestionType[]>(['mcq']);
  const [generating, setGenerating] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!session?.user) return;
      const [quizRes, docsRes] = await Promise.all([
        supabase.from('quizzes').select('*').order('created_at', { ascending: false }),
        supabase.from('documents').select('id,title').eq('status', 'ready'),
      ]);
      setQuizzes((quizRes.data ?? []) as Quiz[]);
      setDocuments((docsRes.data ?? []) as StudyDocument[]);
      setLoading(false);
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const toggleType = (t: QuestionType) => {
    setTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length === 1 ? prev : prev.filter((x) => x !== t);
      }
      return [...prev, t];
    });
  };

  const generate = async () => {
    const useDoc = docId !== 'none';
    if (!topic.trim() && !useDoc) {
      toast('Enter a topic or pick a document first.', 'error');
      return;
    }
    setGenerating(true);
    try {
      let documentText: string | null = null;
      let title = topic.trim();
      if (useDoc) {
        const doc = documents.find((d) => d.id === docId)!;
        const { data: fileData, error } = await supabase.storage
          .from('documents')
          .download(doc.file_path);
        if (error) throw new Error('Could not read the document file.');
        const { extractPdfText } = await import('../lib/utils');
        const { text } = await extractPdfText(
          new File([fileData], doc.title + '.pdf', { type: 'application/pdf' })
        );
        documentText = text;
        title = doc.title;
      }
      const result = await callAI('quiz', {
        topic: topic.trim(),
        questionTypes: types,
        difficulty,
        count,
        documentText,
      });
      const questions = (result as { questions?: QuizQuestion[] }).questions;
      if (!questions || questions.length === 0) throw new Error('The AI returned no questions.');
      const { data: saved, error: saveErr } = await supabase
        .from('quizzes')
        .insert({
          document_id: useDoc ? docId : null,
          title: title || 'Untitled quiz',
          difficulty,
          questions,
        })
        .select('*')
        .single();
      if (saveErr) throw saveErr;
      setQuizzes((prev) => [saved as Quiz, ...prev]);
      setTopic('');
      toast('Quiz created. Good luck!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the quiz.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('quizzes').delete().eq('id', id);
    if (error) {
      toast('Could not delete the quiz.', 'error');
      return;
    }
    setQuizzes((prev) => prev.filter((q) => q.id !== id));
    toast('Quiz deleted.', 'success');
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Quizzes
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Generate AI quizzes, answer them, and get instant scoring with explanations.
        </p>
      </div>

      <Card className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic, e.g. Cell biology"
            disabled={generating || docId !== 'none'}
          />
          <Select value={docId} onChange={(e) => setDocId(e.target.value)} disabled={generating}>
            <option value="none">From topic</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                From: {d.title.slice(0, 30)}
              </option>
            ))}
          </Select>
          <Select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            disabled={generating}
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['mcq', 'Multiple choice'],
                ['true_false', 'True / false'],
                ['short_answer', 'Short answer'],
              ] as [QuestionType, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() => toggleType(value)}
                disabled={generating}
                className={
                  'rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ' +
                  (types.includes(value)
                    ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300'
                    : 'border-slate-300 text-slate-500 hover:border-slate-400 dark:border-slate-700 dark:text-slate-400')
                }
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="qcount" className="text-xs text-slate-500">
              Questions
            </label>
            <Select
              id="qcount"
              value={String(count)}
              onChange={(e) => setCount(Number(e.target.value))}
              disabled={generating}
              className="w-20"
            >
              {[3, 5, 8, 10, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </div>
          <Button onClick={() => void generate()} loading={generating} className="ml-auto">
            <Sparkles className="h-4 w-4" /> Create quiz
          </Button>
        </div>
        {generating && (
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing questions — up to a minute.
          </p>
        )}
      </Card>

      {quizzes.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="h-6 w-6" />}
          title="No quizzes yet"
          description="Create your first quiz above. Pick question types and difficulty — every attempt is scored and saved to your progress."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => (
            <Card key={q.id} className="flex flex-col p-5" hover>
              <div className="flex items-start justify-between gap-2">
                <div className="rounded-xl bg-primary-50 p-2.5 text-primary-600 dark:bg-primary-950 dark:text-primary-400">
                  <ListChecks className="h-5 w-5" />
                </div>
                <Badge color={q.difficulty === 'hard' ? 'red' : q.difficulty === 'easy' ? 'primary' : 'amber'}>
                  {q.difficulty}
                </Badge>
              </div>
              <h3 className="mt-3 line-clamp-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                {q.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {q.questions.length} questions · created {formatDate(q.created_at.slice(0, 10))}
              </p>
              <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" onClick={() => setActiveQuiz(q)}>
                  <Play className="h-3.5 w-3.5" /> Start
                </Button>
                <button
                  onClick={() => setDeleteId(q.id)}
                  className="ml-auto rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                  aria-label="Delete quiz"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {activeQuiz && (
        <QuizRunner quiz={activeQuiz} onClose={() => setActiveQuiz(null)} />
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete quiz?"
        message="This removes the quiz and its attempt history."
        onConfirm={() => deleteId && void handleDelete(deleteId)}
        onClose={() => setDeleteId(null)}
      />
    </div>
  );
}

function QuizRunner({ quiz, onClose }: { quiz: Quiz; onClose: () => void }) {
  const { toast } = useToast();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [finished, setFinished] = useState(false);
  const [score, setScore] = useState<{ score: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const startedAt = useRef(Date.now());

  const q = quiz.questions[index]!;
  const total = quiz.questions.length;
  const answered = Object.keys(answers).length;

  const gradeShort = (question: QuizQuestion, answer: string): boolean => {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\w\s]/g, '')
        .trim();
    const model = question.modelAnswer ?? '';
    // Count keyword overlap with the model answer as a lenient grader.
    const keywords = norm(model).split(/\s+/).filter((w) => w.length > 3);
    if (keywords.length === 0) return norm(answer).length > 0;
    const ansWords = new Set(norm(answer).split(/\s+/));
    const hits = keywords.filter((w) => ansWords.has(w)).length;
    return hits / keywords.length >= 0.5;
  };

  const finish = async () => {
    let correct = 0;
    const answerRows: { questionId: number; answer: string; correct: boolean }[] = [];
    for (const question of quiz.questions) {
      const given = answers[question.id] ?? '';
      let ok = false;
      if (question.type === 'short_answer') {
        ok = gradeShort(question, given);
      } else {
        ok = String(question.correctIndex) === given;
      }
      if (ok) correct++;
      answerRows.push({ questionId: question.id, answer: given, correct: ok });
    }
    const duration = Math.round((Date.now() - startedAt.current) / 1000);
    setScore({ score: correct, total });
    setFinished(true);
    setSaving(true);
    const { error } = await supabase.from('quiz_attempts').insert({
      quiz_id: quiz.id,
      score: correct,
      total,
      duration_seconds: duration,
      answers: answerRows,
    });
    if (!error) {
      await supabase.from('study_activities').insert({
        activity_type: 'quiz',
        subject: quiz.subject,
        duration_seconds: duration,
        metadata: { quiz_title: quiz.title },
      });
    }
    setSaving(false);
    if (error) toast('Could not save your attempt.', 'error');
  };

  const setAnswer = (value: string) => {
    setAnswers((prev) => ({ ...prev, [q.id]: value }));
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm">
      <div className="mx-auto mt-8 max-w-2xl animate-fade-in rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {!finished ? (
          <>
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Question {index + 1} of {total}
              </p>
              <button
                onClick={onClose}
                className="text-xs text-slate-400 hover:text-slate-600"
                aria-label="Close quiz"
              >
                Exit quiz
              </button>
            </div>
            <ProgressBar value={((index + 1) / total) * 100} className="mt-2" />
            <h2 className="mt-6 font-display text-lg font-semibold text-slate-900 dark:text-white">
              {q.question}
            </h2>

            <div className="mt-5 space-y-2.5">
              {q.type === 'short_answer' ? (
                <textarea
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswer(e.target.value)}
                  rows={3}
                  placeholder="Type your answer…"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              ) : (
                (q.options ?? []).map((opt, i) => {
                  const selected = answers[q.id] === String(i);
                  return (
                    <button
                      key={i}
                      onClick={() => setAnswer(String(i))}
                      className={
                        'block w-full rounded-xl border px-4 py-3 text-left text-sm transition ' +
                        (selected
                          ? 'border-primary-500 bg-primary-50 text-primary-900 dark:bg-primary-950 dark:text-primary-200'
                          : 'border-slate-300 text-slate-700 hover:border-primary-300 dark:border-slate-700 dark:text-slate-200')
                      }
                    >
                      <span className="mr-2 font-semibold">{String.fromCharCode(65 + i)}.</span>
                      {opt}
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-6 flex items-center justify-between">
              <Button
                variant="ghost"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                disabled={index === 0}
              >
                Previous
              </Button>
              {index === total - 1 ? (
                <Button onClick={() => void finish()} disabled={saving}>
                  <ClipboardCheck className="h-4 w-4" /> Finish ({answered}/{total} answered)
                </Button>
              ) : (
                <Button onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}>Next</Button>
              )}
            </div>
          </>
        ) : (
          <div>
            <div className="text-center">
              <p className="font-display text-4xl font-bold text-primary-600 dark:text-primary-400">
                {score ? Math.round((score.score / score.total) * 100) : 0}%
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {score?.score}/{score?.total} correct
                {saving ? ' · saving…' : ' · saved'}
              </p>
            </div>
            <div className="mt-6 space-y-4">
              {quiz.questions.map((question, qi) => {
                const given = answers[question.id] ?? '';
                const ok =
                  question.type === 'short_answer'
                    ? gradeShort(question, given)
                    : String(question.correctIndex) === given;
                const correctText =
                  question.type === 'short_answer'
                    ? question.modelAnswer
                    : ((question.options ?? [])[question.correctIndex ?? -1] ?? '');
                return (
                  <div
                    key={question.id}
                    className={
                      'rounded-xl border p-4 ' +
                      (ok
                        ? 'border-primary-200 bg-primary-50/50 dark:border-primary-900 dark:bg-primary-950/30'
                        : 'border-red-200 bg-red-50/50 dark:border-red-900 dark:bg-red-950/30')
                    }
                  >
                    <p className="flex items-start gap-2 text-sm font-medium text-slate-900 dark:text-white">
                      <span className={ok ? 'text-primary-600' : 'text-red-500'}>
                        {ok ? '✓' : '✗'}
                      </span>
                      {qi + 1}. {question.question}
                    </p>
                    {!ok && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        Your answer:{' '}
                        {question.type === 'short_answer'
                          ? given || '(blank)'
                          : ((question.options ?? [])[Number(given)] ?? '(blank)')}
                        {' · '}Correct: {correctText}
                      </p>
                    )}
                    <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                      <Markdown content={question.explanation} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-6 flex justify-end">
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
