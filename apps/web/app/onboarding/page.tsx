import { PermissionDenied } from '@/components/app/state/state-boundary';
import { Wizard } from '@/components/onboarding/wizard';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  const state = resolveScreenState(await searchParams);
  if (state === 'denied') {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="sr-only">Set up your workspace</h1>
        <PermissionDenied />
      </div>
    );
  }
  return <Wizard forced={state} />;
}
