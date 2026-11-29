import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { AiView } from '@/components/admin/ai-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: AI usage' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="AI usage"
      description="Calls, tokens, latency and failovers by task."
      empty={{
        title: 'No AI calls yet',
        description: 'Usage appears after the first enrichment job.',
      }}
    >
      <AiView />
    </AdminScreen>
  );
}
