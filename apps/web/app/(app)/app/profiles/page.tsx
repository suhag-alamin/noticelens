import type { Metadata } from 'next';
import Link from 'next/link';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { ProfilesSkeleton, ProfilesView } from '@/components/app/profile/profiles-view';
import { buttonVariants } from '@/components/ui/button';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Profiles' };

export default async function ProfilesPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  return (
    <StateBoundary
      title="Company profiles"
      state={resolveScreenState(await searchParams)}
      skeleton={<ProfilesSkeleton />}
      empty={{
        title: 'No company profile yet',
        description: 'A profile tells TenderLens what you do, so it can match the right tenders.',
        action: (
          <Link href="/onboarding" className={buttonVariants()}>
            Create a profile
          </Link>
        ),
      }}
    >
      <ProfilesView />
    </StateBoundary>
  );
}
