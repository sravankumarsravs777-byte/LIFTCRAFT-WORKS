import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function SalesWorkspacePage() {
  return <WorkspaceView slug="sales" workspaceId={DepartmentWorkspace.SALES_CRM} />;
}
