import Link from 'next/link';
import { EmptyState } from '@/components/ui/empty-state';
import { buttonVariants } from '@/components/ui/button';

export default function TenderNotFound() {
  return (
    <EmptyState
      title="Tender not found"
      description="The link may be old, or the notice was archived."
      action={
        <Link href="/app/tenders" className={buttonVariants({ variant: 'secondary' })}>
          Back to tenders
        </Link>
      }
    />
  );
}
