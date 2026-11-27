import { redirect } from 'next/navigation';
import { HttpError, requireFounder } from '@/lib/server';
import Dashboard from '@/components/dashboard';
export const dynamic = 'force-dynamic';
export default async function Page() {
  let email: string | undefined;
  try { email = (await requireFounder()).email; } catch(e) { if (e instanceof HttpError) redirect('/login'); throw e; }
  return <Dashboard email={email ?? ''}/>;
}
