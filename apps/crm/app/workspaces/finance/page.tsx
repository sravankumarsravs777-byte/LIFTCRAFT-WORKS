import { DepartmentWorkspace } from '@lcw/shared';
import { WorkspaceView } from '../../../components/WorkspaceView';

export default function FinanceWorkspacePage() {
  return <WorkspaceView slug="finance" workspaceId={DepartmentWorkspace.FINANCE_ACCOUNTS} />;
}
