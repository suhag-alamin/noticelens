import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { EvalView } from '@/components/admin/eval-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: eval' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="Evaluation and labeling"
      description="Label pairs, review runs and compare them."
      empty={{
        title: 'Nothing left to label',
        description: 'Every pair in the queue has a label.',
      }}
    >
      <EvalView />
    </AdminScreen>
  );
}
