import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Flame,
  Clock,
  TrendingUp,
  BookOpen,
  MessageSquareText,
  ListChecks,
  Layers,
  Upload,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatDuration } from '../lib/utils';
import { Card, EmptyState, PageSkeleton, ProgressBar, StatCard, Badge } from '../components/ui';
import type { StudyActivity } from '../lib/types';

const DAY_MS = 86400000;

export function ProgressPage() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activities, setActivities] = useState<StudyActivity[]>([]);

  useEffect(() => {
    const load = async () => {
      if (!session?.user) return;
      const { data, error } = await supabase
        .from('study_activities')
        .select('*')
        .gte('occurred_at', new Date(Date.now() - 30 * DAY_MS).toISOString())
        .order('occurred_at', { ascending: true });
      if (error) {
        setLoading(false);
        return;
      }
      setActivities((data ?? []) as StudyActivity[]);
      setLoading(false);
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const stats = useMemo(() => {
    const byDay = new Map<string, number>();
    const byType = new Map<string, number>();
    let totalSeconds = 0;
    for (const a of activities) {
      const day = a.occurred_at.slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
      byType.set(a.activity_type, (byType.get(a.activity_type) ?? 0) + 1);
      totalSeconds += a.duration_seconds;
    }

    const last14: { day: string; label: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * DAY_MS);
      const key = d.toISOString().slice(0, 10);
      last14.push({
        day: key,
        label: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }),
        count: byDay.get(key) ?? 0,
      });
    }

    // Streak: consecutive active days ending today or yesterday.
    let streak = 0;
    const cursor = new Date();
    if (!byDay.has(cursor.toISOString().slice(0, 10))) cursor.setTime(cursor.getTime() - DAY_MS);
    while (byDay.has(cursor.toISOString().slice(0, 10))) {
      streak++;
      cursor.setTime(cursor.getTime() - DAY_MS);
    }

    return { last14, byType, streak, totalSeconds, count: activities.length };
  }, [activities]);

  if (loading) return <PageSkeleton />;

  const typeMeta: [string, string, typeof MessageSquareText][] = [
    ['tutor_chat', 'Tutor chats', MessageSquareText],
    ['document_chat', 'Document chats', BookOpen],
    ['quiz', 'Quizzes', ListChecks],
    ['flashcard_review', 'Flashcard reviews', Layers],
    ['notes_generated', 'Notes generated', Sparkles],
    ['document_uploaded', 'Documents uploaded', Upload],
  ];
  const totalCount = Math.max(1, stats.count);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Progress
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Your study activity over the last 30 days.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Flame className="h-5 w-5" />} label="Active-day streak" value={`${stats.streak}d`} hint="Consecutive days studying" />
        <StatCard icon={<TrendingUp className="h-5 w-5" />} label="Total activities" value={String(stats.count)} hint="Last 30 days" />
        <StatCard icon={<Clock className="h-5 w-5" />} label="Tracked time" value={formatDuration(stats.totalSeconds)} hint="From timed activities" />
        <StatCard
          icon={<BarChart3 className="h-5 w-5" />}
          label="Busiest day"
          value={
            stats.last14.reduce((best, d) => (d.count > best.count ? d : best), stats.last14[0]!)
              .count > 0
              ? String(
                  stats.last14.reduce((best, d) => (d.count > best.count ? d : best), stats.last14[0]!)
                    .count
                )
              : '0'
          }
          hint="Activities in one day"
        />
      </div>

      {stats.count === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="No activity yet"
          description="Chat with the tutor, take a quiz or review flashcards — your activity will show up here automatically."
        />
      ) : (
        <>
          <Card className="p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Daily activity (last 14 days)
            </h2>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.last14}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={2} stroke="currentColor" className="text-slate-400" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="currentColor" className="text-slate-400" />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: '1px solid rgb(203 213 225)' }}
                    labelStyle={{ fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill="#249b72" radius={[6, 6, 0, 0]} name="Activities" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Where your time goes
            </h2>
            <ul className="mt-4 space-y-3">
              {typeMeta.map(([type, label, Icon]) => {
                const n = stats.byType.get(type) ?? 0;
                return (
                  <li key={type} className="flex items-center gap-3">
                    <div className="rounded-lg bg-slate-100 p-2 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-700 dark:text-slate-300">{label}</span>
                        <span className="text-slate-500">{n}</span>
                      </div>
                      <ProgressBar value={(n / totalCount) * 100} className="mt-1.5 h-1.5" />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
