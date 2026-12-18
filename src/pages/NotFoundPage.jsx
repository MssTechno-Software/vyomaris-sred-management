import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';

export function NotFoundPage() {
  return <EmptyState icon={SearchX} title="There is no page here" message="The link may be old, or the item was deleted." action={<Button to="/dashboard">Go to dashboard</Button>} />;
}
