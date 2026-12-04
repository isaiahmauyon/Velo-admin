import { notFound, redirect } from 'next/navigation';

/** `/invite?token=…` is the same as `/invite/{token}`, in case an invite email links that way. */
export default async function InviteQueryPage({ searchParams }: PageProps<'/invite'>) {
  const { token } = await searchParams;
  const t = (Array.isArray(token) ? token[0] : token)?.trim();
  if (!t) notFound();
  redirect(`/invite/${encodeURIComponent(t)}`);
}
