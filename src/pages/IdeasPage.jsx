import { IdeaList } from '@/components/ideas/IdeaList';
import { PageHeader } from '@/components/ui/Display';

export function IdeasPage() {
  return (
    <>
      <PageHeader title="Project ideas" description="Possible SR&ED work for every client. An approved idea becomes a project with one form." />
      <IdeaList />
    </>
  );
}
