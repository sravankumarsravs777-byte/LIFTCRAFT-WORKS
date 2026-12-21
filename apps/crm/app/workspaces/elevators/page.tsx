import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function ElevatorsWorkspacePage() {
  return <WorkspaceView slug="elevators" workspaceId={DepartmentWorkspace.ELEVATORS} />;
}
