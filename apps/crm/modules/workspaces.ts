import { DOCUMENT_STUDIO_CATALOG } from '@lcw/shared';
import { isSuperAdminUser, isTechnicianOnlyUser } from './rbac';

export type Workspace = 'overview' | 'sales' | 'operations' | 'finance' | 'people' | 'inventory' | 'reports' | 'website' | 'administration' | 'documents';
export const WORKSPACES: ReadonlyArray<{ id: Workspace; label: string }> = [
  { id: 'overview', label: 'Dashboard' },
  { id: 'sales', label: 'Sales & customers' },
  { id: 'operations', label: 'Projects & service' },
  { id: 'finance', label: 'Finance & billing' },
  { id: 'people', label: 'Technicians & employees' },
  { id: 'inventory', label: 'Inventory & stock' },
  { id: 'documents', label: 'Documents' },
  { id: 'reports', label: 'Reports & analytics' },
  { id: 'website', label: 'Website CMS' },
  { id: 'administration', label: 'Administration' },
];

const MODULES: Record<Workspace, Array<{ path: string; permissions: string[] }>> = {
  overview: [{ path: '/', permissions: ['dashboard.read'] }],
  sales: [
    { path: '/enquiries', permissions: ['enquiries.read'] },
    { path: '/customers', permissions: ['customers.read'] },
    { path: '/quotations', permissions: ['quotations.read'] },
  ],
  operations: [
    { path: '/agreements', permissions: ['projects.read'] },
    { path: '/projects', permissions: ['projects.read'] },
    { path: '/sites', permissions: ['sites.read'] },
    { path: '/jobs', permissions: ['jobs.read'] },
    { path: '/amc', permissions: ['projects.read'] },
  ],
  finance: [{ path: '/finance', permissions: ['finance.read'] }],
  people: [
    { path: '/employees', permissions: ['employees.read'] },
    { path: '/technicians', permissions: ['technicians.read', 'technicians.verify'] },
  ],
  inventory: [{ path: '/materials', permissions: ['materials.read'] }],
  documents: [{ path: '/documents', permissions: [...new Set(DOCUMENT_STUDIO_CATALOG.map(e=>e.requiredReadPermission))] }],
  reports: [{ path: '/reports', permissions: ['reports.read'] }],
  website: [
    { path: '/cms', permissions: ['cms.read'] },
    { path: '/portfolio', permissions: ['portfolio.read'] },
    { path: '/testimonials-cms', permissions: ['testimonials.read'] },
    { path: '/media-library', permissions: ['media.read'] },
    { path: '/blog-cms', permissions: ['blog.read'] },
    { path: '/seo', permissions: ['seo.read'] },
  ],
  administration: [
    { path: '/employees', permissions: ['employees.read'] },
    { path: '/audit-logs', permissions: ['audit.read'] },
    { path: '/settings', permissions: ['settings.payment.manage'] },
  ],
};

type WorkspaceUser = { role?: string | null; department?: string | null; permissions?: string[] | null };

export function workspaceForHref(href: string): Workspace | undefined {
  const path = href.split('?')[0].replace(/\/$/, '') || '/';
  return WORKSPACES.find(({ id }) => MODULES[id].some(({ path: root }) =>
    path === root || (root !== '/' && path.startsWith(root + '/')),
  ))?.id;
}

export function isWorkspaceHref(workspace: Workspace, href: string): boolean {
  const path = href.split('?')[0];
  return path === '/' || path === '/notifications' || (workspace === 'administration' && path === '/employees' && !href.includes('tab=attendance')) || workspaceForHref(href) === workspace;
}

export function availableWorkspaces(user: WorkspaceUser | null | undefined, hasPermission: (permission: string) => boolean): Workspace[] {
  if (!user || isTechnicianOnlyUser(user)) return [];
  const executive = isSuperAdminUser(user) || /executive|management|director|owner/i.test(user.department || '');
  return WORKSPACES.filter(({ id }) => {
    if (id === 'website' && !isSuperAdminUser(user)) return false;
    if (id === 'overview' && !executive) return false;
    return MODULES[id].some(({ permissions }) => permissions.some(hasPermission));
  }).map(({ id }) => id);
}

export function preferredWorkspace(user: WorkspaceUser | null | undefined, available: Workspace[]): Workspace {
  const department = (user?.department || '').toLowerCase();
  let preferred: Workspace = 'overview';
  if (/finance|account|billing|tax/.test(department)) preferred = 'finance';
  else if (/sales|marketing|customer|business development/.test(department)) preferred = 'sales';
  else if (/hr|human resource|employee|personnel|technician/.test(department)) preferred = 'people';
  else if (/inventory|store|warehouse|procurement|material/.test(department)) preferred = 'inventory';
  else if (/service|operation|project|elevator|lift|cctv|electrical|security|engineering/.test(department)) preferred = 'operations';
  else if (/web|content|seo|digital/.test(department)) preferred = 'website';
  else if (/report|analytics/.test(department)) preferred = 'reports';
  else if (/admin|it support/.test(department)) preferred = 'administration';
  if (isSuperAdminUser(user)) preferred = 'overview';
  return available.includes(preferred) ? preferred : available[0] || 'overview';
}
