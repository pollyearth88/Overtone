import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { UsernamePicker } from '@/components/auth/UsernamePicker';
import { Wordmark } from '@/components/Wordmark';
import { safeNextPath } from '@/lib/auth/redirects';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Choose a username — Overtone',
  description: 'The name other players see on leaderboards and challenges.',
  robots: { index: false },
};

interface PageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function UsernamePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect('/');

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/auth/sign-in?next=${encodeURIComponent('/auth/username')}`);

  // Already has one: this page is reachable by typing the URL, and the gate in
  // `UsernameGate` sends people here, so it has to be idempotent.
  const { data: profile } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.username) redirect(next);

  return (
    <main id="main" className="pt-6">
      <div className="mb-7 lg:hidden">
        <Wordmark />
      </div>

      <h1 className="text-2xl font-semibold tracking-tight">One last thing</h1>
      <p className="text-muted mt-1 mb-5 text-sm">
        Pick the name other players will see on leaderboards and challenges.
      </p>

      <UsernamePicker next={next} />
    </main>
  );
}
