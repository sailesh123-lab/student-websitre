import { useEffect, useState } from 'react';
import {
  Layers,
  Sparkles,
  Trash2,
  Loader2,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Check,
  X,
  Minus,
} from 'lucide-react';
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
} from '../components/ui';
import { useToast } from '../components/Toast';
import type { FlashcardDeck, Flashcard, StudyDocument } from '../lib/types';

export function FlashcardsPage() {
  const { session } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [topic, setTopic] = useState('');
  const [docId, setDocId] = useState('none');
  const [count, setCount] = useState(10);
  const [generating, setGenerating] = useState(false);
  const [openDeck, setOpenDeck] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!session?.user) return;
      const [deckRes, docsRes] = await Promise.all([
        supabase.from('flashcard_decks').select('*').order('created_at', { ascending: false }),
        supabase.from('documents').select('*').eq('status', 'ready'),
      ]);
      setDecks((deckRes.data ?? []) as FlashcardDeck[]);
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
        const doc = documents.find((d) => d.id === docId)!;
        const { data: fileData, error } = await supabase.storage
          .from('documents')
          .download(doc.file_path);
        if (error) throw new Error('Could not read the document file.');
        const { extractPdfText } = await import('../lib/pdf-utils');
        const { text } = await extractPdfText(
          new File([fileData], doc.title + '.pdf', { type: 'application/pdf' })
        );
        documentText = text;
        title = doc.title;
      }
      const result = await callAI<{ cards?: { front: string; back: string }[] }>('flashcards', {
        topic: topic.trim(),
        count,
        documentText,
      });
      const cards = result.cards;
      if (!cards || cards.length === 0) throw new Error('The AI returned no cards.');
      const { data: deck, error: deckErr } = await supabase
        .from('flashcard_decks')
        .insert({ document_id: useDoc ? docId : null, title: title || 'Untitled deck', topic: topic.trim() })
        .select('*')
        .single();
      if (deckErr) throw deckErr;
      const rows = cards.map((c) => ({
        deck_id: (deck as FlashcardDeck).id,
        front: c.front,
        back: c.back,
      }));
      const { error: cardErr } = await supabase.from('flashcards').insert(rows);
      if (cardErr) throw cardErr;
      setDecks((prev) => [deck as FlashcardDeck, ...prev]);
      setTopic('');
      toast('Flashcard deck created.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the deck.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('flashcard_decks').delete().eq('id', id);
    if (error) {
      toast('Could not delete the deck.', 'error');
      return;
    }
    setDecks((prev) => prev.filter((d) => d.id !== id));
    if (openDeck === id) setOpenDeck(null);
    toast('Deck deleted.', 'success');
  };

  if (loading) return <PageSkeleton />;

  if (openDeck) {
    return (
      <DeckStudy
        deckId={openDeck}
        onBack={() => setOpenDeck(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Flashcards
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Active-recall decks with flip animation. Mark cards Easy / Medium / Difficult as you go.
        </p>
      </div>

      <Card className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic, e.g. Spanish vocabulary — food"
            disabled={generating || docId !== 'none'}
          />
          <select
            value={docId}
            onChange={(e) => setDocId(e.target.value)}
            disabled={generating}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-auto"
          >
            <option value="none">From topic</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                From: {d.title.slice(0, 30)}
              </option>
            ))}
          </select>
          <select
            value={String(count)}
            onChange={(e) => setCount(Number(e.target.value))}
            disabled={generating}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-auto"
          >
            {[5, 10, 15, 20, 30].map((n) => (
              <option key={n} value={n}>
                {n} cards
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end">
          <Button onClick={() => void generate()} loading={generating}>
            <Sparkles className="h-4 w-4" /> Create deck
          </Button>
        </div>
        {generating && (
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Making your cards…
          </p>
        )}
      </Card>

      {decks.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title="No decks yet"
          description="Create your first deck above from any topic or document, then flip through the cards and rate how well you know each one."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {decks.map((d) => (
            <Card key={d.id} className="flex flex-col p-5" hover>
              <div className="rounded-xl bg-primary-50 p-2.5 text-primary-600 dark:bg-primary-950 dark:text-primary-400 w-fit">
                <Layers className="h-5 w-5" />
              </div>
              <h3 className="mt-3 line-clamp-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                {d.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Created {formatDate(d.created_at.slice(0, 10))}
              </p>
              <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" onClick={() => setOpenDeck(d.id)}>
                  Study
                </Button>
                <button
                  onClick={() => setDeleteId(d.id)}
                  className="ml-auto rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                  aria-label="Delete deck"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete deck?"
        message="This permanently removes the deck and all its cards."
        onConfirm={() => deleteId && void handleDelete(deleteId)}
        onClose={() => setDeleteId(null)}
      />
    </div>
  );
}

function DeckStudy({ deckId, onBack }: { deckId: string; onBack: () => void }) {
  const { toast } = useToast();
  const [cards, setCards] = useState<Flashcard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [roundDone, setRoundDone] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data, error } = await supabase
        .from('flashcards')
        .select('*')
        .eq('deck_id', deckId)
        .order('created_at', { ascending: true });
      if (error) {
        toast('Could not load the cards.', 'error');
        setCards([]);
        return;
      }
      setCards((data ?? []) as Flashcard[]);
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckId]);

  const mark = async (difficulty: Flashcard['difficulty']) => {
    const card = cards?.[index];
    if (!card) return;
    setCards((prev) =>
      prev
        ? prev.map((c) =>
            c.id === card.id
              ? {
                  ...c,
                  difficulty,
                  times_reviewed: c.times_reviewed + 1,
                  last_reviewed_at: new Date().toISOString(),
                }
              : c
          )
        : prev
    );
    const { error } = await supabase
      .from('flashcards')
      .update({
        difficulty,
        times_reviewed: card.times_reviewed + 1,
        last_reviewed_at: new Date().toISOString(),
      })
      .eq('id', card.id);
    if (error) toast('Could not save your rating.', 'error');

    if (!card.last_reviewed_at || card.times_reviewed === 0) {
      await supabase.from('study_activities').insert({
        activity_type: 'flashcard_review',
        duration_seconds: 0,
        metadata: { deck_id: deckId },
      });
    }

    const next = index + 1;
    if (cards && next >= cards.length) {
      setRoundDone(true);
    } else {
      setIndex(next);
      setFlipped(false);
    }
  };

  if (cards === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" />
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> All decks
        </Button>
        <EmptyState icon={<Layers className="h-6 w-6" />} title="Empty deck" description="This deck has no cards." />
      </div>
    );
  }

  const card = cards[index]!;
  const mastered = cards.filter((c) => c.difficulty === 'easy').length;

  if (roundDone) {
    return (
      <div className="mx-auto max-w-xl space-y-6 py-10 text-center animate-fade-in">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Round complete
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {mastered}/{cards.length} cards marked as easy. Review the difficult ones again tomorrow.
        </p>
        <ProgressBar value={(mastered / cards.length) * 100} />
        <div className="flex justify-center gap-3">
          <Button
            variant="outline"
            onClick={() => {
              setIndex(0);
              setFlipped(false);
              setRoundDone(false);
            }}
          >
            <RotateCcw className="h-4 w-4" /> Go again
          </Button>
          <Button onClick={onBack}>Back to decks</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Decks
        </Button>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Card {index + 1} of {cards.length}
        </p>
        <Badge className="ml-auto" color={card.difficulty === 'easy' ? 'primary' : card.difficulty === 'difficult' ? 'red' : 'amber'}>
          {card.difficulty}
        </Badge>
      </div>
      <ProgressBar value={((index + 1) / cards.length) * 100} />

      <div className="flip-scene mx-auto h-64 max-w-xl">
        <div
          className={'flip-inner relative h-full w-full ' + (flipped ? 'flipped' : '')}
          onClick={() => setFlipped((f) => !f)}
          role="button"
          aria-label="Flip card"
        >
          <div className="flip-face absolute inset-0 flex cursor-pointer items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="font-display text-lg font-medium text-slate-900 dark:text-white">
              {card.front}
            </p>
            <span className="absolute bottom-4 text-xs text-slate-400">Click to flip</span>
          </div>
          <div className="flip-face flip-back absolute inset-0 flex cursor-pointer items-center justify-center overflow-y-auto rounded-2xl bg-primary-600 p-8 text-center shadow-sm scrollbar-thin">
            <p className="text-base leading-relaxed text-white">{card.back}</p>
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-3">
        <Button
          variant="outline"
          onClick={() => {
            setIndex((i) => Math.max(0, i - 1));
            setFlipped(false);
          }}
          disabled={index === 0}
          aria-label="Previous card"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
          onClick={() => void mark('easy')}
        >
          <Check className="h-4 w-4" /> Easy
        </Button>
        <Button
          variant="outline"
          className="border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
          onClick={() => void mark('medium')}
        >
          <Minus className="h-4 w-4" /> Medium
        </Button>
        <Button
          variant="outline"
          className="border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
          onClick={() => void mark('difficult')}
        >
          <X className="h-4 w-4" /> Difficult
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setIndex((i) => Math.min(cards.length - 1, i + 1));
            setFlipped(false);
          }}
          disabled={index === cards.length - 1}
          aria-label="Next card"
        >
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-center text-xs text-slate-400">Click the card to reveal the answer first.</p>
    </div>
  );
}
