import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function CctvWorkspacePage() {
  return <WorkspaceView slug="cctv" workspaceId={DepartmentWorkspace.CCTV_SECURITY} />;
}
