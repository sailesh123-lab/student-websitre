import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Plus, Trash2, CheckCircle2, Circle, Flag } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatDate, SUBJECT_COLORS, colorClasses } from '../lib/utils';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  PageSkeleton,
  Select,
  Textarea,
} from '../components/ui';
import { useToast } from '../components/Toast';
import type { StudyTask, Subject } from '../lib/types';

export function PlannerPage() {
  const { session } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // new task form
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('General');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // subject form
  const [subjectName, setSubjectName] = useState('');
  const [examDate, setExamDate] = useState('');
  const [subjectSaving, setSubjectSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (!session?.user) return;
      const [taskRes, subjRes] = await Promise.all([
        supabase.from('study_tasks').select('*').order('completed', { ascending: true }).order('due_date', { ascending: true, nullsFirst: false }),
        supabase.from('subjects').select('*').order('created_at', { ascending: false }),
      ]);
      setTasks((taskRes.data ?? []) as StudyTask[]);
      setSubjects((subjRes.data ?? []) as Subject[]);
      setLoading(false);
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const addTask = async () => {
    if (title.trim().length < 2) {
      toast('Give the task a name.', 'error');
      return;
    }
    setSaving(true);
    const { data, error } = await supabase
      .from('study_tasks')
      .insert({
        title: title.trim(),
        subject,
        due_date: dueDate || null,
        priority,
        notes: notes.trim() || null,
      })
      .select('*')
      .single();
    setSaving(false);
    if (error) {
      toast('Could not save the task.', 'error');
      return;
    }
    setTasks((prev) => [...prev, data as StudyTask]);
    setAddOpen(false);
    setTitle('');
    setDueDate('');
    setNotes('');
    toast('Task added.', 'success');
  };

  const toggleTask = async (task: StudyTask) => {
    const done = !task.completed;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: done } : t)));
    const { error } = await supabase
      .from('study_tasks')
      .update({ completed: done, completed_at: done ? new Date().toISOString() : null })
      .eq('id', task.id);
    if (error) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: !done } : t)));
      toast('Could not update the task.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('study_tasks').delete().eq('id', id);
    if (error) {
      toast('Could not delete the task.', 'error');
      return;
    }
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const addSubject = async () => {
    if (subjectName.trim().length < 2) {
      toast('Give the subject a name.', 'error');
      return;
    }
    setSubjectSaving(true);
    const color = SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]!;
    const { data, error } = await supabase
      .from('subjects')
      .insert({ name: subjectName.trim(), exam_date: examDate || null, color })
      .select('*')
      .single();
    setSubjectSaving(false);
    if (error) {
      toast('Could not save the subject.', 'error');
      return;
    }
    setSubjects((prev) => [data as Subject, ...prev]);
    setSubjectOpen(false);
    setSubjectName('');
    setExamDate('');
    toast('Subject added.', 'success');
  };

  const deleteSubject = async (id: string) => {
    const { error } = await supabase.from('subjects').delete().eq('id', id);
    if (error) {
      toast('Could not delete the subject.', 'error');
      return;
    }
    setSubjects((prev) => prev.filter((s) => s.id !== id));
  };

  const { open, done, overdue } = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      open: tasks.filter((t) => !t.completed),
      done: tasks.filter((t) => t.completed),
      overdue: tasks.filter((t) => !t.completed && t.due_date && t.due_date < today),
    };
  }, [tasks]);

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Study planner
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Tasks, deadlines and exam dates in one place.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setSubjectOpen(true)}>
            Subjects & exams
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> Add task
          </Button>
        </div>
      </div>

      {subjects.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {subjects.map((s) => {
            const daysLeft = s.exam_date
              ? Math.ceil((new Date(s.exam_date + 'T00:00:00').getTime() - Date.now()) / 86400000)
              : null;
            return (
              <Card key={s.id} className="group relative p-4">
                <div className="flex items-center gap-2.5">
                  <span className={'h-2.5 w-2.5 rounded-full ' + colorClasses(s.color)} />
                  <p className="font-medium text-slate-900 dark:text-white">{s.name}</p>
                  <button
                    onClick={() => void deleteSubject(s.id)}
                    className="ml-auto rounded p-1 text-slate-300 opacity-0 transition hover:text-red-500 group-hover:opacity-100"
                    aria-label={`Remove ${s.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {daysLeft !== null && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Exam {formatDate(s.exam_date)}{' '}
                    {daysLeft > 0 ? (
                      <span className="font-medium text-orange-600 dark:text-orange-400">
                        · in {daysLeft} days
                      </span>
                    ) : (
                      '· passed'
                    )}
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {overdue.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {overdue.length} task{overdue.length > 1 ? 's' : ''} past due — review them below.
        </div>
      )}

      {tasks.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title="Nothing planned yet"
          description="Add your first study task — homework, revision blocks or reading — with a due date and priority."
          action={
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add task
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {[
            { label: 'To do', items: open },
            { label: 'Completed', items: done },
          ].map(({ label, items }) =>
            items.length === 0 ? null : (
              <div key={label}>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {label} ({items.length})
                </h2>
                <div className="space-y-2">
                  {items.map((t) => (
                    <Card key={t.id} className="flex items-start gap-3 p-4">
                      <button
                        onClick={() => void toggleTask(t)}
                        className="mt-0.5 shrink-0 text-primary-600 transition hover:text-primary-700 dark:text-primary-400"
                        aria-label={t.completed ? 'Mark as not done' : 'Mark as done'}
                      >
                        {t.completed ? (
                          <CheckCircle2 className="h-5 w-5" />
                        ) : (
                          <Circle className="h-5 w-5 text-slate-300 dark:text-slate-600" />
                        )}
                      </button>
                      <div className={'min-w-0 flex-1 ' + (t.completed ? 'opacity-50' : '')}>
                        <p
                          className={
                            'text-sm font-medium text-slate-900 dark:text-white ' +
                            (t.completed ? 'line-through' : '')
                          }
                        >
                          {t.title}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{t.subject}</span>
                          {t.due_date && <span>· due {formatDate(t.due_date)}</span>}
                          {t.priority === 'high' && !t.completed && (
                            <span className="inline-flex items-center gap-1 font-medium text-red-500">
                              <Flag className="h-3 w-3" /> high priority
                            </span>
                          )}
                        </p>
                        {t.notes && (
                          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t.notes}</p>
                        )}
                      </div>
                      <button
                        onClick={() => setDeleteId(t.id)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                        aria-label="Delete task"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </Card>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add study task">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void addTask();
          }}
        >
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What do you need to study?" />
          <div className="grid grid-cols-2 gap-3">
            <Select value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option>General</option>
              {subjects.map((s) => (
                <option key={s.id}>{s.name}</option>
              ))}
            </Select>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </Select>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Due date (optional)
            </span>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (optional) — pages, chapters, links…"
            rows={2}
          />
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Add task
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={subjectOpen} onClose={() => setSubjectOpen(false)} title="Subjects & exam dates">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void addSubject();
          }}
        >
          <Input value={subjectName} onChange={(e) => setSubjectName(e.target.value)} placeholder="Subject name, e.g. Biology" />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Exam date (optional)
            </span>
            <Input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </label>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setSubjectOpen(false)}>
              Close
            </Button>
            <Button type="submit" loading={subjectSaving}>
              Add subject
            </Button>
          </div>
        </form>
        {subjects.length > 0 && (
          <p className="mt-4 text-xs text-slate-400">
            Hover a subject card above to remove it.
          </p>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete task?"
        message="This permanently removes the task from your planner."
        onConfirm={() => deleteId && void handleDelete(deleteId)}
        onClose={() => setDeleteId(null)}
      />
    </div>
  );
}
