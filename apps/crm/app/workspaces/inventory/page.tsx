import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function InventoryWorkspacePage() {
  return <WorkspaceView slug="inventory" workspaceId={DepartmentWorkspace.INVENTORY_PROCUREMENT} />;
}
