import { useState, type FormEvent, type ReactNode } from 'react';
import { GraduationCap } from 'lucide-react';
import { Button, Input } from './ui';

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      {/* Left brand panel */}
      <div className="relative hidden w-1/2 overflow-hidden bg-primary-950 lg:block">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 30% 30%, #249b72 0, transparent 50%), radial-gradient(circle at 70% 70%, #0f4234 0, transparent 55%)',
          }}
        />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white/10 p-2.5 backdrop-blur">
              <GraduationCap className="h-6 w-6" />
            </div>
            <span className="font-display text-lg font-bold">StudyMind AI</span>
          </div>
          <div>
            <h1 className="font-display text-4xl font-bold leading-tight">
              Learn anything.
              <br />
              Remember everything.
            </h1>
            <p className="mt-4 max-w-md text-primary-100/90">
              Your AI-powered study companion: chat with an intelligent tutor, turn any PDF into
              interactive notes, quizzes, and flashcards — and track your progress as you improve.
            </p>
          </div>
          <p className="text-xs text-primary-200/60">
            © {new Date().getFullYear()} StudyMind AI
          </p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex w-full items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950 lg:w-1/2">
        <div className="w-full max-w-md animate-fade-in">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="rounded-xl bg-primary-600 p-2 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
              StudyMind AI
            </span>
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {title}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {footer}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  placeholder = 'Password',
  autoComplete = 'current-password',
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  error?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className={
            'w-full rounded-xl border bg-white px-3.5 py-2.5 pr-16 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500 ' +
            (error
              ? 'border-red-400 focus:ring-red-400'
              : 'border-slate-300 focus:border-primary-500 focus:ring-primary-500 dark:border-slate-700')
          }
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400"
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      {error && <p className="mt-1.5 text-xs text-red-500">{error}</p>}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
      {message}
    </div>
  );
}

export { Button, Input };
