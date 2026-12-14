import type { Profile } from './types';
import { supabase } from './supabase';

export const MODE_LABELS = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  exam_prep: 'Exam prep',
} as const;

export const SUBJECT_COLORS = ['emerald', 'blue', 'violet', 'amber', 'rose', 'cyan'] as const;

const SUBJECT_COLOR_CLASSES: Record<(typeof SUBJECT_COLORS)[number], string> = {
  emerald: 'bg-emerald-500',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  cyan: 'bg-cyan-500',
};

export function colorClasses(color: string): string {
  return color in SUBJECT_COLOR_CLASSES
    ? SUBJECT_COLOR_CLASSES[color as keyof typeof SUBJECT_COLOR_CLASSES]
    : SUBJECT_COLOR_CLASSES.emerald;
}

export function displayName(profile: Profile | null, email: string | null): string {
  const name = profile?.display_name.trim();
  if (name) return name;
  const emailName = email?.split('@')[0]?.trim();
  return emailName || 'Student';
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  return parts
    .slice(0, 2)
    .map((part) => part[0]!.toLocaleUpperCase())
    .join('');
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.max(0, Math.floor(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export function getStoredTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const storedTheme = window.localStorage.getItem('studymind-theme');
  if (storedTheme === 'light' || storedTheme === 'dark') return storedTheme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  window.localStorage.setItem('studymind-theme', theme);
}

export async function ensureProfile(
  userId: string,
  email: string | null,
  preferredName?: string | null
): Promise<Profile> {
  const { data: existing, error: readError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) return existing;

  const emailName = email?.split('@')[0] ?? '';
  const { data: created, error: createError } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      display_name: preferredName?.trim() || emailName,
    })
    .select('*')
    .single();
  if (createError) {
    if (createError.code !== '23505') throw createError;
    const { data: concurrentlyCreated, error: retryError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (retryError) throw retryError;
    return concurrentlyCreated;
  }
  return created;
}

export type AIAction = 'chat' | 'document' | 'notes' | 'quiz' | 'flashcards' | 'embed';

export async function callAI<T>(
  action: AIAction,
  payload: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('ai', {
    body: { ...payload, action },
  });
  if (error) throw error;
  if (data === null) throw new Error('The AI service returned no response.');
  return data;
}

