import { useEffect, useState } from 'react';
import { Sparkles, Trash2, StickyNote, Loader2, Download, FileText } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { callAI } from '../lib/utils';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  PageSkeleton,
  Select,
  TabsBar,
} from '../components/ui';
import { Markdown } from '../components/Markdown';
import { useToast } from '../components/Toast';
import type { Note, StudyDocument } from '../lib/types';

type NoteFormat = 'short' | 'detailed' | 'exam' | 'revision';

const FORMAT_OPTIONS: { value: NoteFormat; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'detailed', label: 'Detailed' },
  { value: 'exam', label: 'Exam' },
  { value: 'revision', label: 'Revision' },
];

export function NotesPage() {
  const { session } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Note[]>([]);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<NoteFormat>('detailed');
  const [docId, setDocId] = useState<string>('none');
  const [generating, setGenerating] = useState(false);
  const [viewNote, setViewNote] = useState<Note | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!session?.user) return;
      const [notesRes, docsRes] = await Promise.all([
        supabase.from('notes').select('*').order('created_at', { ascending: false }),
        supabase.from('documents').select('*').eq('status', 'ready'),
      ]);
      setNotes((notesRes.data ?? []) as Note[]);
      setDocuments((docsRes.data ?? []) as StudyDocument[]);
      setLoading(false);
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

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
        const doc = documents.find((d) => d.id === docId);
        const { data: fileData, error } = await supabase.storage
          .from('documents')
          .download(doc!.file_path);
        if (error) throw new Error('Could not read the document file.');
        const { extractPdfText } = await import('../lib/pdf-utils');
        const { text } = await extractPdfText(
          new File([fileData], doc!.title + '.pdf', { type: 'application/pdf' })
        );
        documentText = text;
        title = doc!.title;
      }

      const result = await callAI<{ content?: string }>('notes', {
        topic: topic.trim(),
        format,
        documentText,
      });
      const content = result.content;
      if (!content) throw new Error('The AI returned empty notes. Try again.');

      const { data: saved, error: saveErr } = await supabase
        .from('notes')
        .insert({
          document_id: useDoc ? docId : null,
          title: title || 'Untitled notes',
          topic: topic.trim(),
          format,
          content,
        })
        .select('*')
        .single();
      if (saveErr) throw saveErr;

      await supabase.from('study_activities').insert({
        activity_type: 'notes_generated',
        metadata: { format },
      });

      setNotes((prev) => [saved as Note, ...prev]);
      setViewNote(saved as Note);
      setTopic('');
      toast('Notes generated and saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not generate notes.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('notes').delete().eq('id', id);
    if (error) {
      toast('Could not delete the note.', 'error');
      return;
    }
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (viewNote?.id === id) setViewNote(null);
    toast('Note deleted.', 'success');
  };

  const downloadNote = (note: Note) => {
    const blob = new Blob([`# ${note.title}\n\n${note.content}`], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = note.title.replace(/[^\w\- ]/g, '') + '.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Notes
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Generate study notes from any topic — or from one of your documents.
        </p>
      </div>

      <Card className="p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic, e.g. Photosynthesis or the French Revolution"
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
          <Button onClick={() => void generate()} loading={generating} size="lg" className="sm:w-auto w-full">
            <Sparkles className="h-4 w-4" /> Generate
          </Button>
        </div>
        <div className="mt-3">
          <TabsBar value={format} onChange={setFormat} options={FORMAT_OPTIONS} />
        </div>
        {generating && (
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing your notes — this can take up
            to a minute.
          </p>
        )}
      </Card>

      {notes.length === 0 ? (
        <EmptyState
          icon={<StickyNote className="h-6 w-6" />}
          title="No notes yet"
          description="Type a topic above and pick a style — Short for a quick overview, Detailed to learn deeply, Exam for revision questions, or Revision for a cram sheet."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {notes.map((n) => (
            <Card key={n.id} className="flex flex-col p-5" hover>
              <div className="flex items-start justify-between gap-2">
                <div className="rounded-xl bg-primary-50 p-2.5 text-primary-600 dark:bg-primary-950 dark:text-primary-400">
                  {n.document_id ? (
                    <FileText className="h-5 w-5" />
                  ) : (
                    <StickyNote className="h-5 w-5" />
                  )}
                </div>
                <TabsBarBadge format={n.format} />
              </div>
              <button className="mt-3 text-left" onClick={() => setViewNote(n)}>
                <h3 className="line-clamp-2 font-display text-sm font-semibold text-slate-900 hover:underline dark:text-white">
                  {n.title}
                </h3>
              </button>
              <p className="mt-1 line-clamp-3 flex-1 text-xs text-slate-500 dark:text-slate-400">
                {n.content.replace(/[#*`\n]/g, ' ').slice(0, 160)}…
              </p>
              <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" variant="secondary" onClick={() => setViewNote(n)}>
                  Open
                </Button>
                <button
                  onClick={() => downloadNote(n)}
                  className="ml-auto rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                  aria-label="Download note"
                >
                  <Download className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setDeleteId(n.id)}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                  aria-label="Delete note"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={viewNote !== null} onClose={() => setViewNote(null)} title={viewNote?.title ?? ''} wide>
        {viewNote && (
          <>
            <Markdown content={viewNote.content} />
            <div className="mt-6 flex justify-end">
              <Button variant="outline" size="sm" onClick={() => downloadNote(viewNote)}>
                <Download className="h-4 w-4" /> Download as Markdown
              </Button>
            </div>
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete note?"
        message="This permanently removes the note from your library."
        onConfirm={() => deleteId && void handleDelete(deleteId)}
        onClose={() => setDeleteId(null)}
      />
    </div>
  );
}

function TabsBarBadge({ format }: { format: NoteFormat }) {
  const labels: Record<NoteFormat, { label: string; color: 'slate' | 'primary' | 'orange' | 'sky' }> = {
    short: { label: 'Short', color: 'sky' },
    detailed: { label: 'Detailed', color: 'primary' },
    exam: { label: 'Exam', color: 'orange' },
    revision: { label: 'Revision', color: 'slate' },
  };
  const { label, color } = labels[format];
  return (
    <span
      className={
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ' +
        {
          slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
          primary: 'bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300',
          orange: 'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
          sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
        }[color]
      }
    >
      {label}
    </span>
  );
}
