import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Send, Plus, FileText, Trash2, BrainCircuit } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { callAI, MODE_LABELS } from '../lib/utils';
import { Markdown } from '../components/Markdown';
import { Button, Card, TabsBar, EmptyState, PageSkeleton } from '../components/ui';
import { useToast } from '../components/Toast';
import type { Conversation, ChatMessage, StudyDocument, LearningMode } from '../lib/types';

const MODE_OPTIONS: { value: LearningMode; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'exam_prep', label: 'Exam prep' },
];

export function TutorPage() {
  const { session } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<LearningMode>('beginner');
  const [docFilter, setDocFilter] = useState<'none' | string>('none');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeDoc = documents.find((d) => d.id === docFilter) ?? null;

  useEffect(() => {
    const load = async () => {
      if (!session?.user) return;
      const [convs, docs] = await Promise.all([
        supabase
          .from('conversations')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(50),
        supabase.from('documents').select('id,title,status').eq('status', 'ready'),
      ]);
      setConversations((convs.data ?? []) as Conversation[]);
      setDocuments((docs.data ?? []) as StudyDocument[]);
      const fromUrl = searchParams.get('c');
      if (fromUrl && convs.data?.some((c) => c.id === fromUrl)) {
        setActiveId(fromUrl);
      } else if (convs.data && convs.data.length > 0) {
        setActiveId(convs.data[0]!.id);
      } else {
        // Arriving from a document with no past conversation: start doc-focused chat.
        const docParam = searchParams.get('doc');
        if (docParam) {
          setDocFilter(docParam);
          setActiveId(null);
        }
      }
      setLoading(false);
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    const load = async () => {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', activeId)
        .order('created_at', { ascending: true });
      setMessages((data ?? []) as ChatMessage[]);
      const conv = conversations.find((c) => c.id === activeId);
      if (conv) {
        setMode(conv.mode);
        setDocFilter(conv.document_id ?? 'none');
      }
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const startNew = () => {
    setActiveId(null);
    setMessages([]);
    setDocFilter('none');
    setSearchParams({});
    setSidebarOpen(false);
  };

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || sending || !session?.user) return;
    setInput('');
    setSending(true);

    let conversationId = activeId;
    const userMsg: ChatMessage = { role: 'user', content: text };
    const optimistic = [...messages, userMsg];
    setMessages(optimistic);

    try {
      if (!conversationId) {
        const { data: conv, error } = await supabase
          .from('conversations')
          .insert({
            title: text.slice(0, 60),
            mode,
            document_id: docFilter === 'none' ? null : docFilter,
          })
          .select('*')
          .single();
        if (error) throw error;
        conversationId = (conv as Conversation).id;
        setActiveId(conversationId);
        setConversations((prev) => [conv as Conversation, ...prev]);
        setSearchParams({ c: conversationId });
      }

      await supabase.from('messages').insert({
        conversation_id: conversationId,
        role: 'user',
        content: text,
      });

      const result = await callAI('chat', {
        mode,
        documentId: docFilter === 'none' ? null : docFilter,
        messages: optimistic.map((m) => ({ role: m.role, content: m.content })),
      });
      const answer = (result as { answer?: string })?.answer;
      if (!answer) throw new Error('The tutor did not return an answer. Try again.');

      await supabase.from('messages').insert({
        conversation_id: conversationId,
        role: 'assistant',
        content: answer,
      });
      await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);
      await supabase.from('study_activities').insert({
        activity_type: activeDoc ? 'document_chat' : 'tutor_chat',
        subject: null,
        duration_seconds: 0,
        metadata: {},
      });

      setMessages((prev) => [...prev, { role: 'assistant', content: answer }]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send the message.', 'error');
      setMessages((prev) => prev.slice(0, -1)); // remove optimistic user msg
      setInput(text);
    } finally {
      setSending(false);
    }
  }, [input, sending, session, activeId, messages, mode, docFilter, activeDoc, toast, setSearchParams]);

  const deleteConversation = async (id: string) => {
    const { error } = await supabase.from('conversations').delete().eq('id', id);
    if (error) {
      toast('Could not delete the conversation.', 'error');
      return;
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) startNew();
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="flex h-[calc(100vh-9rem)] gap-4 lg:h-[calc(100vh-10rem)]">
      {/* Conversation list */}
      <aside
        className={
          'w-64 shrink-0 flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex ' +
          (sidebarOpen ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden')
        }
      >
        <div className="p-3">
          <Button className="w-full" onClick={startNew}>
            <Plus className="h-4 w-4" /> New chat
          </Button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-3 scrollbar-thin">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={
                'group flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition ' +
                (activeId === c.id
                  ? 'bg-primary-50 text-primary-800 dark:bg-primary-950 dark:text-primary-200'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')
              }
            >
              <button
                className="min-w-0 flex-1 truncate text-left"
                onClick={() => {
                  setActiveId(c.id);
                  setSidebarOpen(false);
                  setSearchParams({ c: c.id });
                }}
              >
                {c.title}
              </button>
              <button
                onClick={() => void deleteConversation(c.id)}
                className="shrink-0 rounded p-1 text-slate-400 opacity-0 transition hover:text-red-500 group-hover:opacity-100"
                aria-label="Delete conversation"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {conversations.length === 0 && (
            <p className="px-3 py-4 text-xs text-slate-400">No conversations yet.</p>
          )}
        </div>
      </aside>
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Chat pane */}
      <Card className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
          <button
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Show conversations"
          >
            <Plus className="h-4 w-4" />
          </button>
          <TabsBar value={mode} onChange={setMode} options={MODE_OPTIONS} />
          <select
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value)}
            className="ml-auto max-w-[220px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            aria-label="Chat with a document"
          >
            <option value="none">General tutor</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title.slice(0, 40)}
              </option>
            ))}
          </select>
        </div>

        {activeDoc && (
          <div className="flex items-center gap-2 border-b border-primary-100 bg-primary-50/60 px-4 py-2 text-xs text-primary-800 dark:border-primary-900 dark:bg-primary-950/40 dark:text-primary-300">
            <FileText className="h-3.5 w-3.5" />
            Chatting with <strong>{activeDoc.title}</strong> — answers prioritize this document.
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin">
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <EmptyState
                icon={<BrainCircuit className="h-6 w-6" />}
                title="Ask anything"
                description="Pick a learning mode above, optionally attach one of your documents, and ask your first question."
              />
            </div>
          ) : (
            messages.map((m, i) => (
              <div
                key={m.id ?? `local-${i}`}
                className={'flex ' + (m.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={
                    'max-w-[85%] rounded-2xl px-4 py-3 sm:max-w-[75%] ' +
                    (m.role === 'user'
                      ? 'bg-primary-600 text-white'
                      : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100')
                  }
                >
                  {m.role === 'user' ? (
                    <p className="whitespace-pre-wrap text-sm">{m.content}</p>
                  ) : (
                    <Markdown content={m.content} />
                  )}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-slate-800">
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              rows={1}
              placeholder={`Message your tutor (${MODE_LABELS[mode] ?? mode})…`}
              className="max-h-40 min-h-[44px] flex-1 resize-y rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <Button type="submit" loading={sending} disabled={!input.trim()} aria-label="Send message">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
