import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { ensureProfile } from '../lib/utils';
import type { Profile } from '../lib/types';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  profile: null,
  loading: true,
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (
    userId: string,
    email: string | null,
    preferredName: string | null
  ) => {
    try {
      const p = await ensureProfile(userId, email, preferredName);
      setProfile(p);
    } catch (err) {
      console.error('Failed to load profile:', err);
      setProfile(null);
    }
  };

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session);
        if (data.session?.user) {
          const preferredName = data.session.user.user_metadata.display_name;
          void loadProfile(
            data.session.user.id,
            data.session.user.email ?? null,
            typeof preferredName === 'string' ? preferredName : null
          );
        }
      })
      .catch((err: unknown) => console.error('Session check failed:', err))
      .finally(() => setLoading(false));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event: AuthChangeEvent, newSession: Session | null) => {
        setSession(newSession);
        if (newSession?.user) {
          const preferredName = newSession.user.user_metadata.display_name;
          void loadProfile(
            newSession.user.id,
            newSession.user.email ?? null,
            typeof preferredName === 'string' ? preferredName : null
          );
        } else {
          setProfile(null);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const refreshProfile = async () => {
    if (session?.user) {
      const preferredName = session.user.user_metadata.display_name;
      await loadProfile(
        session.user.id,
        session.user.email ?? null,
        typeof preferredName === 'string' ? preferredName : null
      );
    }
  };

  return (
    <AuthContext.Provider value={{ session, profile, loading, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
