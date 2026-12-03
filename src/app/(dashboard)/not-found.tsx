import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="font-display text-2xl font-bold">Not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have been deleted, or the link is wrong.</p>
      <Link href="/" className="mt-6 inline-block text-sm font-semibold text-lime hover:underline">
        Back to the dashboard
      </Link>
    </div>
  );
}
