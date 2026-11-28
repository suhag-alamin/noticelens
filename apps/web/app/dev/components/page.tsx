import { notFound } from 'next/navigation';
import { ComponentGallery } from './gallery';

export const metadata = { title: 'Components', robots: { index: false, follow: false } };

export default function DevComponentsPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto max-w-[1200px] px-4 py-10 outline-none sm:px-6"
    >
      <h1 className="mb-2 text-2xl font-semibold">Components</h1>
      <p className="mb-10 text-base text-ink-muted">
        Every component in every state. Development only.
      </p>
      <ComponentGallery />
    </main>
  );
}
