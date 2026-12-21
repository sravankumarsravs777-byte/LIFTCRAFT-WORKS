import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function TechniciansWorkspacePage() {
  return <WorkspaceView slug="technicians" workspaceId={DepartmentWorkspace.EMPLOYEES_TECHNICIANS} />;
}
