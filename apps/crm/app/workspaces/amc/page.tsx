import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function AmcWorkspacePage() {
  return <WorkspaceView slug="amc" workspaceId={DepartmentWorkspace.AMC_SERVICE} />;
}
