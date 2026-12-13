import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sun, Moon, LogOut, Save, User } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Button, Card, Input, PageSkeleton, Select } from '../components/ui';
import { useToast } from '../components/Toast';

export function SettingsPage() {
  const { session, profile, refreshProfile } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [education, setEducation] = useState('undergraduate');
  const [subjects, setSubjects] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setName(profile.display_name);
      setEducation(profile.education_level);
      setSubjects(profile.preferred_subjects.join(', '));
    }
  }, [profile]);

  const save = async () => {
    if (!session?.user) return;
    if (name.trim().length < 2) {
      toast('Your name needs at least 2 characters.', 'error');
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        display_name: name.trim(),
        education_level: education,
        preferred_subjects: subjects
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.user.id);
    setSaving(false);
    if (error) {
      toast('Could not save your profile.', 'error');
      return;
    }
    await refreshProfile();
    toast('Profile saved.', 'success');
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  if (!profile) return <PageSkeleton />;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Your profile, appearance and account.
        </p>
      </div>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
          <User className="h-4 w-4" /> Profile
        </h2>
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Display name
            </span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Education level
            </span>
            <Select value={education} onChange={(e) => setEducation(e.target.value)}>
              <option value="high_school">High school</option>
              <option value="undergraduate">Undergraduate</option>
              <option value="postgraduate">Postgraduate</option>
              <option value="self_study">Self-study</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Preferred subjects (comma-separated)
            </span>
            <Input
              value={subjects}
              onChange={(e) => setSubjects(e.target.value)}
              placeholder="Biology, History, Calculus"
            />
          </label>
          <Button type="submit" loading={saving}>
            <Save className="h-4 w-4" /> Save profile
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Appearance
        </h2>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {theme === 'light' ? (
              <Sun className="h-5 w-5 text-slate-500" />
            ) : (
              <Moon className="h-5 w-5 text-slate-400" />
            )}
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                {theme === 'light' ? 'Light' : 'Dark'} theme
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch anytime — we'll remember your choice.
              </p>
            </div>
          </div>
          <Button variant="outline" onClick={toggleTheme}>
            Switch to {theme === 'light' ? 'dark' : 'light'}
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Account
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Signed in as <span className="font-medium text-slate-700 dark:text-slate-200">{session?.user.email}</span>
        </p>
        <Button variant="danger" className="mt-4" onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </Card>
    </div>
  );
}
