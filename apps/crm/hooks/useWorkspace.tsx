'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from './useAuth';
import { availableWorkspaces, preferredWorkspace, workspaceForHref, Workspace } from '../modules/workspaces';

const WorkspaceContext = createContext<{ workspace: Workspace; choices: Workspace[]; selectWorkspace: (workspace: Workspace) => void } | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user, hasPermission } = useAuth();
  const pathname = usePathname();
  const choices = useMemo(() => availableWorkspaces(user, hasPermission), [user, hasPermission]);
  const [selection, setSelection] = useState<{ userId: string; workspace: Workspace } | null>(null);
  const preferred = preferredWorkspace(user, choices);
  const workspace = selection?.userId === user?.id && selection && choices.includes(selection.workspace)
    ? selection.workspace : preferred;

  // A direct link to a granted module selects its workspace, without fetching other modules.
  useEffect(() => {
    const routeWorkspace = workspaceForHref(pathname);
    if (user && routeWorkspace && routeWorkspace !== 'overview' && choices.includes(routeWorkspace)) {
      setSelection({ userId: user.id, workspace: routeWorkspace });
    }
  }, [pathname, user, choices]);

  function selectWorkspace(next: Workspace) {
    if (user && choices.includes(next)) setSelection({ userId: user.id, workspace: next });
  }

  return <WorkspaceContext.Provider value={{ workspace, choices, selectWorkspace }}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('WorkspaceProvider is required');
  return workspace;
}
