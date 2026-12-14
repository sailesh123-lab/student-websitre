import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileText,
  Trash2,
  Loader2,
  BookOpen,
  MessageSquareText,
  Download,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { callAI, formatDateTime } from '../lib/utils';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageSkeleton,
} from '../components/ui';
import { Markdown } from '../components/Markdown';
import { useToast } from '../components/Toast';
import type { StudyDocument, DocumentAnalysis } from '../lib/types';

export function DocumentsPage() {
  const { session } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<string>('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [viewDoc, setViewDoc] = useState<StudyDocument | null>(null);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const load = async () => {
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      toast('Could not load your documents.', 'error');
    }
    setDocuments((data ?? []) as StudyDocument[]);
    setLoading(false);
  };

  useEffect(() => {
    if (session?.user) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const handleUpload = async (file: File) => {
    if (!session?.user) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      toast('Please choose a PDF file.', 'error');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast('That file is too large — the limit is 20 MB.', 'error');
      return;
    }

    setUploading(true);
    try {
      setUploadStage('Reading the PDF…');
      const { extractPdfText, chunkText } = await import('../lib/pdf-utils');
      const { text, pages } = await extractPdfText(file);
      if (text.trim().length < 50) {
        throw new Error(
          'No readable text found in this PDF. It may be a scanned image, which is not supported yet.'
        );
      }

      setUploadStage('Saving the file…');
      const filePath = `${session.user.id}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, '_')}`;
      const { error: upErr } = await supabase.storage
        .from('documents')
        .upload(filePath, file, { contentType: 'application/pdf' });
      if (upErr) throw new Error('Could not save the file: ' + upErr.message);

      setUploadStage('Creating the record…');
      const { data: doc, error: docErr } = await supabase
        .from('documents')
        .insert({ title: file.name.replace(/\.pdf$/i, ''), file_path: filePath, file_size: file.size })
        .select('*')
        .single();
      if (docErr) throw new Error('Could not create the document record: ' + docErr.message);
      const document = doc as StudyDocument;
      setDocuments((prev) => [document, ...prev]);

      // Chunk + embed for RAG (best effort: analysis failure still leaves a usable doc)
      setUploadStage('Analyzing with AI…');
      try {
        const result = await callAI<{ analysis?: DocumentAnalysis }>('document', {
          action: 'analyze',
          text,
          title: document.title,
        });
        const analysis = result.analysis;
        if (!analysis) throw new Error('empty analysis');
        const { error: updErr } = await supabase
          .from('documents')
          .update({ status: 'ready', summary: analysis.summary, topics: analysis.topics, definitions: analysis.definitions })
          .eq('id', document.id);
        if (updErr) throw updErr;

        setUploadStage('Building document search…');
        const chunks = chunkText(text, pages);
        const batchSize = 48;
        for (let i = 0; i < chunks.length; i += batchSize) {
          const batch = chunks.slice(i, i + batchSize);
          const embRes = await callAI<{ embeddings: number[][] }>('embed', {
            texts: batch.map((chunk) => chunk.content),
          });
          const rows = batch.map((c, j) => ({
            document_id: document.id,
            content: c.content,
            chunk_index: c.chunkIndex,
            page_number: c.pageNumber,
            embedding: JSON.stringify(embRes.embeddings[j]),
          }));
          const { error: chunkErr } = await supabase.from('document_chunks').insert(rows);
          if (chunkErr) throw chunkErr;
        }

        await supabase.from('study_activities').insert({
          activity_type: 'document_uploaded',
          metadata: { title: document.title },
        });
        setDocuments((prev) =>
          prev.map((d) => (d.id === document.id ? { ...d, status: 'ready' as const } : d))
        );
        toast('Document ready — you can chat with it now.', 'success');
      } catch (procErr) {
        const msg = procErr instanceof Error ? procErr.message : 'Processing failed.';
        await supabase
          .from('documents')
          .update({ status: 'failed', error: msg })
          .eq('id', document.id);
        setDocuments((prev) =>
          prev.map((d) => (d.id === document.id ? { ...d, status: 'failed' as const, error: msg } : d))
        );
        toast('Saved the file, but AI processing failed: ' + msg, 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
      setUploadStage('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (id: string) => {
    const doc = documents.find((d) => d.id === id);
    if (!doc) return;
    const { error: dbErr } = await supabase.from('documents').delete().eq('id', id);
    if (dbErr) {
      toast('Could not delete the document.', 'error');
      return;
    }
    await supabase.storage.from('documents').remove([doc.file_path]);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    toast('Document deleted.', 'success');
  };

  const openSummary = async (doc: StudyDocument) => {
    setViewDoc(doc);
    setSummaryText(doc.summary);
    if (doc.status !== 'ready' || !doc.summary) {
      setSummaryLoading(true);
      try {
        const { data: fileData, error } = await supabase.storage
          .from('documents')
          .download(doc.file_path);
        if (error) throw error;
        const { extractPdfText } = await import('../lib/pdf-utils');
        const { text } = await extractPdfText(new File([fileData], doc.title + '.pdf', { type: 'application/pdf' }));
        const result = await callAI<{ summary?: string }>('document', {
          action: 'summarize',
          text,
          title: doc.title,
        });
        const summary = result.summary;
        if (!summary) throw new Error('empty summary');
        setSummaryText(summary);
        await supabase.from('documents').update({ summary }).eq('id', doc.id);
      } catch {
        setSummaryText('Could not generate a summary for this document.');
      } finally {
        setSummaryLoading(false);
      }
    }
  };

  const downloadFile = async (doc: StudyDocument) => {
    const { data, error } = await supabase.storage.from('documents').download(doc.file_path);
    if (error || !data) {
      toast('Could not download the file.', 'error');
      return;
    }
    const url = URL.createObjectURL(data);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = doc.title + '.pdf';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <PageSkeleton />;

  const statusBadge = (d: StudyDocument) => {
    if (d.status === 'ready') return <Badge color="primary">Ready</Badge>;
    if (d.status === 'failed') return <Badge color="red">Failed</Badge>;
    return <Badge color="amber">Processing</Badge>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Documents
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Upload PDFs, get AI summaries, and chat with their content.
          </p>
        </div>
        <Button onClick={() => fileInputRef.current?.click()} loading={uploading} size="lg">
          <UploadCloud className="h-4 w-4" /> Upload PDF
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUpload(f);
          }}
        />
      </div>

      {uploading && (
        <Card className="flex items-center gap-3 p-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
          <p className="text-sm text-slate-600 dark:text-slate-300">{uploadStage}</p>
        </Card>
      )}

      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No documents yet"
          description="Upload a lecture slide deck, textbook chapter or paper. StudyMind extracts the text, analyzes it, and lets you chat with it."
          action={
            <Button onClick={() => fileInputRef.current?.click()}>
              <UploadCloud className="h-4 w-4" /> Upload your first PDF
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {documents.map((d) => (
            <Card key={d.id} className="flex flex-col p-5" hover>
              <div className="flex items-start justify-between gap-2">
                <div className="rounded-xl bg-primary-50 p-2.5 text-primary-600 dark:bg-primary-950 dark:text-primary-400">
                  <FileText className="h-5 w-5" />
                </div>
                {statusBadge(d)}
              </div>
              <h3 className="mt-3 line-clamp-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                {d.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {(d.file_size / 1024 / 1024).toFixed(1)} MB · {formatDateTime(d.created_at)}
              </p>
              {d.status === 'failed' && d.error && (
                <p className="mt-2 line-clamp-2 text-xs text-red-500">{d.error}</p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" variant="secondary" onClick={() => void openSummary(d)}>
                  <BookOpen className="h-3.5 w-3.5" /> Summary
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigate('/tutor?doc=' + d.id)}
                  disabled={d.status !== 'ready'}
                  title={d.status !== 'ready' ? 'Document is not ready yet' : 'Chat with this document'}
                >
                  <MessageSquareText className="h-3.5 w-3.5" /> Chat
                </Button>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    onClick={() => void downloadFile(d)}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                    aria-label="Download PDF"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteId(d.id)}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                    aria-label="Delete document"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete document?"
        message="This permanently removes the PDF, its extracted text and any notes or quizzes linked to it."
        onConfirm={() => deleteId && void handleDelete(deleteId)}
        onClose={() => setDeleteId(null)}
      />

      <Modal open={viewDoc !== null} onClose={() => setViewDoc(null)} title={viewDoc?.title ?? ''} wide>
        {summaryLoading ? (
          <div className="flex items-center gap-3 py-8">
            <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
            <p className="text-sm text-slate-500">Generating summary…</p>
          </div>
        ) : summaryText ? (
          <Markdown content={summaryText} />
        ) : (
          <p className="text-sm text-slate-500">No summary available.</p>
        )}
        {viewDoc?.topics && viewDoc.topics.length > 0 && (
          <div className="mt-6">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Key topics
            </h3>
            <ul className="mt-2 space-y-2">
              {viewDoc.topics.map((t, i) => (
                <li key={i} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">{t.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.description}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {viewDoc?.definitions && viewDoc.definitions.length > 0 && (
          <div className="mt-6">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Definitions
            </h3>
            <dl className="mt-2 space-y-2">
              {viewDoc.definitions.map((d, i) => (
                <div key={i} className="text-sm">
                  <dt className="font-medium text-primary-700 dark:text-primary-300">{d.term}</dt>
                  <dd className="text-slate-600 dark:text-slate-300">{d.definition}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Modal>
    </div>
  );
}
