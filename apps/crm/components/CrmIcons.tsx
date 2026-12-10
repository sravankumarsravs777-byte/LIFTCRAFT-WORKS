import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Boxes,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Globe,
  HardHat,
  History,
  Image,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  PanelLeft,
  Bell,
  Plus,
  Receipt,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';

export type CrmIconName =
  | 'dashboard'
  | 'customers'
  | 'leads'
  | 'quotations'
  | 'agreements'
  | 'projects'
  | 'services'
  | 'technicians'
  | 'employees'
  | 'hrms'
  | 'attendance'
  | 'inventory'
  | 'finance'
  | 'invoices'
  | 'expenses'
  | 'gst'
  | 'reports'
  | 'documents'
  | 'amc'
  | 'notifications'
  | 'settings'
  | 'sites'
  | 'audit'
  | 'logout'
  | 'chevronDown'
  | 'menu'
  | 'close'
  | 'arrowRight'
  | 'apps'
  | 'search'
  | 'plus'
  | 'panelLeft'
  | 'chevronRight'
  | 'calendar'
  | 'trendingUp'
  | 'check'
  | 'alert'
  | 'cms'
  | 'portfolio'
  | 'media'
  | 'blog'
  | 'seo';

interface CrmIconProps {
  name: CrmIconName;
  className?: string;
}

export function CrmIcon({ name, className = 'h-5 w-5' }: CrmIconProps) {
  const props = { className, strokeWidth: 1.85, 'aria-hidden': true as const };

  switch (name) {
    case 'dashboard':
      return <LayoutDashboard {...props} />;
    case 'apps':
      return <LayoutGrid {...props} />;
    case 'customers':
      return <Users {...props} />;
    case 'leads':
      return <UserPlus {...props} />;
    case 'quotations':
      return <FileSpreadsheet {...props} />;
    case 'agreements':
      return <FileCheck2 {...props} />;
    case 'projects':
      return <FolderKanban {...props} />;
    case 'sites':
      return <MapPin {...props} />;
    case 'services':
      return <Wrench {...props} />;
    case 'technicians':
      return <HardHat {...props} />;
    case 'employees':
      return <UserCog {...props} />;
    case 'hrms':
    case 'attendance':
      return <CalendarCheck2 {...props} />;
    case 'inventory':
      return <Boxes {...props} />;
    case 'finance':
      return <CreditCard {...props} />;
    case 'invoices':
      return <ReceiptText {...props} />;
    case 'expenses':
      return <Wallet {...props} />;
    case 'gst':
      return <Receipt {...props} />;
    case 'reports':
      return <BarChart3 {...props} />;
    case 'documents':
      return <FileText {...props} />;
    case 'amc':
      return <ShieldCheck {...props} />;
    case 'notifications':
      return <Bell {...props} />;
    case 'settings':
      return <Settings {...props} />;
    case 'audit':
      return <History {...props} />;
    case 'logout':
      return <LogOut {...props} />;
    case 'chevronDown':
      return <ChevronDown {...props} />;
    case 'chevronRight':
      return <ChevronRight {...props} />;
    case 'menu':
      return <Menu {...props} />;
    case 'close':
      return <X {...props} />;
    case 'arrowRight':
      return <ArrowRight {...props} />;
    case 'search':
      return <Search {...props} />;
    case 'plus':
      return <Plus {...props} />;
    case 'panelLeft':
      return <PanelLeft {...props} />;
    case 'calendar':
      return <Calendar {...props} />;
    case 'trendingUp':
      return <TrendingUp {...props} />;
    case 'check':
      return <CheckCircle2 {...props} />;
    case 'alert':
      return <AlertTriangle {...props} />;
    case 'cms':
      return <Globe {...props} />;
    case 'portfolio':
      return <Award {...props} />;
    case 'media':
      return <Image {...props} />;
    case 'blog':
      return <BookOpen {...props} />;
    case 'seo':
      return <TrendingUp {...props} />;
    default:
      return <LayoutGrid {...props} />;
  }
}
