import type { Metadata } from 'next';
import { InvitePageClient } from './invite-page-client';

export const metadata: Metadata = { title: 'Set up your staff account' };

export default async function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  const { token } = await params;
  return <InvitePageClient token={token} />;
}
