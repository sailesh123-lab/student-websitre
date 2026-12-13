import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquareText,
  FileText,
  ListChecks,
  Layers,
  CalendarDays,
  Flame,
  Clock,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Card, StatCard, PageSkeleton, Badge, EmptyState } from '../components/ui';
import { formatDuration, formatDate } from '../lib/utils';
import type { StudyDocument, Conversation, StudyTask, QuizAttempt } from '../lib/types';

export function DashboardPage() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [docCount, setDocCount] = useState(0);
  const [chatCount, setChatCount] = useState(0);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [recentDocs, setRecentDocs] = useState<StudyDocument[]>([]);
  const [recentChats, setRecentChats] = useState<Conversation[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!session?.user) return;
      const uid = session.user.id;
      const [docs, convs, taskRes, attemptRes] = await Promise.all([
        supabase.from('documents').select('*').order('created_at', { ascending: false }),
        supabase.from('conversations').select('*').order('updated_at', { ascending: false }),
        supabase
          .from('study_tasks')
          .select('*')
          .eq('completed', false)
          .order('due_date', { ascending: true, nullsFirst: false })
          .limit(5),
        supabase
          .from('quiz_attempts')
          .select('*')
          .order('completed_at', { ascending: false })
          .limit(50),
      ]);
      if (cancelled) return;
      setDocCount(docs.data?.length ?? 0);
      setChatCount(convs.data?.length ?? 0);
      setTasks(taskRes.data ?? []);
      setAttempts(attemptRes.data ?? []);
      setRecentDocs((docs.data ?? []).slice(0, 3) as StudyDocument[]);
      setRecentChats((convs.data ?? []).slice(0, 3) as Conversation[]);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const streak = computeStreak(attempts);
  const avgScore =
    attempts.length > 0
      ? Math.round(
          (attempts.reduce((sum, a) => sum + (a.total > 0 ? a.score / a.total : 0), 0) /
            attempts.length) *
            100
        )
      : null;

  if (loading) return <PageSkeleton />;

  const quickLinks = [
    { to: '/tutor', icon: MessageSquareText, label: 'Ask the AI Tutor', desc: 'Chat in your preferred learning mode' },
    { to: '/documents', icon: FileText, label: 'Upload a PDF', desc: 'Chat with and analyze your documents' },
    { to: '/notes', icon: Sparkles, label: 'Generate notes', desc: 'From any topic or document' },
    { to: '/quizzes', icon: ListChecks, label: 'Create a quiz', desc: 'Test yourself with AI questions' },
    { to: '/flashcards', icon: Layers, label: 'Make flashcards', desc: 'Active recall made easy' },
    { to: '/planner', icon: CalendarDays, label: 'Plan your week', desc: 'Tasks, deadlines and exams' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Welcome back
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Here's your study overview. Pick up where you left off.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Flame className="h-5 w-5" />} label="Quiz streak" value={`${streak}d`} hint="Days in a row with a quiz" />
        <StatCard icon={<Clock className="h-5 w-5" />} label="Avg quiz score" value={avgScore !== null ? `${avgScore}%` : '—'} hint={`${attempts.length} attempts`} />
        <StatCard icon={<FileText className="h-5 w-5" />} label="Documents" value={String(docCount)} hint="Uploaded PDFs" />
        <StatCard icon={<MessageSquareText className="h-5 w-5" />} label="Conversations" value={String(chatCount)} hint="Tutor chats" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Quick actions
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {quickLinks.map(({ to, icon: Icon, label, desc }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-start gap-3 rounded-xl border border-slate-200 p-4 transition-all hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-sm dark:border-slate-800 dark:hover:border-primary-700"
              >
                <div className="rounded-lg bg-primary-50 p-2 text-primary-600 dark:bg-primary-950 dark:text-primary-400">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-white">
                    {label}
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Upcoming tasks
            </h2>
            <Link to="/planner" className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400">
              View all
            </Link>
          </div>
          {tasks.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              No open tasks. Enjoy the free time — or plan something new.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-start gap-3">
                  <span
                    className={
                      'mt-1.5 h-2 w-2 shrink-0 rounded-full ' +
                      (t.priority === 'high'
                        ? 'bg-red-500'
                        : t.priority === 'medium'
                          ? 'bg-amber-500'
                          : 'bg-slate-400')
                    }
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {t.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.subject} · due {formatDate(t.due_date)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {attempts.length > 0 && (
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent quiz results
            </h2>
            <Link to="/progress" className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400">
              Full analytics
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {attempts.slice(0, 3).map((a) => {
              const pct = a.total > 0 ? Math.round((a.score / a.total) * 100) : 0;
              return (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <Badge color={pct >= 70 ? 'primary' : pct >= 40 ? 'amber' : 'red'}>{pct}%</Badge>
                    <span className="text-xs text-slate-500">{formatDate(a.completed_at.slice(0, 10))}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    {a.score}/{a.total} correct
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {recentDocs.length === 0 && recentChats.length === 0 && (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="Your study space is ready"
          description="Start by uploading a PDF or asking the AI tutor a question — everything you create shows up here."
          action={
            <Link to="/tutor">
              <button className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-primary-700">
                Start with the AI tutor
              </button>
            </Link>
          }
        />
      )}
    </div>
  );
}

function computeStreak(attempts: QuizAttempt[]): number {
  const days = new Set(attempts.map((a) => a.completed_at.slice(0, 10)));
  let streak = 0;
  const d = new Date();
  // Allow the streak to start today or yesterday.
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}
