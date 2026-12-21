import Link from 'next/link';
import { BrandMark } from '@/components/app/brand';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <BrandMark className="h-12 w-12" />
      <h1 className="mt-6 font-display text-3xl font-semibold">No such page</h1>
      <p className="mt-2 max-w-sm text-muted-foreground">The link may be old, or the job posting it pointed to has closed.</p>
      <div className="mt-6 flex gap-2">
        <Button asChild>
          <Link href="/jobs">Browse jobs</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Home</Link>
        </Button>
      </div>
    </main>
  );
}
