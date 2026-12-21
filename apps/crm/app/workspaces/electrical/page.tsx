import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function ElectricalWorkspacePage() {
  return <WorkspaceView slug="electrical" workspaceId={DepartmentWorkspace.ELECTRICAL} />;
}
