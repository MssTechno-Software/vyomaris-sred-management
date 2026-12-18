import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { PERMISSION, ROLE } from '@/config';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { ProjectsView } from '@/components/projects/ProjectsView';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/Display';
import { useAuth } from '@/context/AuthContext';

export function ProjectsPage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [isCreating, setIsCreating] = useState(false);
  return (
    <>
      <PageHeader title={user.roleId === ROLE.EMPLOYEE ? 'My projects' : 'Projects'} description="The stage a project is in is separate from how complete its documents are."
        actions={can(PERMISSION.PROJECT_CREATE) && <Button variant="primary" icon={Plus} onClick={() => setIsCreating(true)}>New project</Button>} />
      <ProjectsView />
      {isCreating && <ProjectFormModal onClose={() => setIsCreating(false)} onSuccess={(project) => navigate(`/projects/${project.id}`)} />}
    </>
  );
}
