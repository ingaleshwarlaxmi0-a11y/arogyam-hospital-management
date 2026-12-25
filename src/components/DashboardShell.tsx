import {
  Bell,
  Globe,
  LogOut,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n/translations';
import { api } from '../lib/api';
import type { NotificationItem } from '../types';
import { ArogyamLogo } from './ArogyamLogo';
import { StatusText } from './UiPrimitives';

export interface NavItem {
  id: string;
  label: string;
  icon: typeof Bell;
  badgeCount?: number;
}

export function DashboardShell({
  navItems,
  activeTab,
  onSelectTab,
  breadcrumb,
  globalSearch,
  onGlobalSearchChange,
  children,
}: {
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  breadcrumb: string;
  globalSearch?: string;
  onGlobalSearchChange?: (val: string) => void;
  children: ReactNode;
}) {
  const { user, logout, language, setLanguage } = useAuth();
  const navigate = useNavigate();
  const copy = t(language);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  async function loadNotifications() {
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Quietly ignore transient poll failure
    }
  }

  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 25000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleMarkRead(id: string) {
    await api.patch(`/notifications/${id}/read`);
    loadNotifications();
  }

  async function handleMarkAllRead() {
    await api.patch('/notifications/read-all');
    loadNotifications();
  }

  async function handleLogout() {
    await logout();
    navigate('/roles', { replace: true });
  }

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#0D1F3C] text-white">
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <ArogyamLogo size={32} />
        <div className="min-w-0">
          <p className="truncate font-display text-base font-bold tracking-tight text-white">
            {copy.appName}
          </p>
          <p className="truncate text-[11px] text-[#A7E4D5]">
            {user?.role ? copy.roles[user.role].title : ''}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Dashboard navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#0B7A75] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="font-mono-num text-xs font-semibold text-[#CFF0E8]">
                  {item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="mb-3 truncate px-1">
          <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
          <p className="truncate text-xs text-slate-400">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          {copy.nav.signOut}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7FAFA] text-[#0D1F3C]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#0D1F3C]/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1 text-slate-300 hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#DCE7E5] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-[#516278] hover:bg-[#EFF6F5] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 truncate text-sm font-medium text-[#516278]">
              <span className="text-[#0D1F3C] font-semibold">{copy.appName}</span>
              <span className="mx-2 text-[#DCE7E5]">/</span>
              <span className="truncate">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {onGlobalSearchChange && (
              <div className="relative hidden md:block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#516278]" />
                <input
                  value={globalSearch || ''}
                  onChange={(e) => onGlobalSearchChange(e.target.value)}
                  placeholder={copy.common.search}
                  className="w-56 rounded-lg border border-[#DCE7E5] bg-[#F7FAFA] py-1.5 pl-9 pr-3 text-xs text-[#0D1F3C] focus:border-[#0B7A75] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'kn' : 'en')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7E5] px-2.5 py-1.5 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5] whitespace-nowrap shrink-0"
              aria-label="Toggle language"
            >
              <Globe className="h-3.5 w-3.5 text-[#0B7A75]" />
              <span className="hidden sm:inline">{language === 'en' ? 'ಕನ್ನಡ' : 'English'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((s) => !s);
                  if (!notifOpen) loadNotifications();
                }}
                className="relative inline-flex items-center justify-center rounded-lg border border-[#DCE7E5] p-2 text-[#0D1F3C] hover:bg-[#EDF8F5]"
                aria-label={copy.common.notifications}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B91C1C] px-1 font-mono-num text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 top-12 z-40 w-80 max-w-[90vw] rounded-xl border border-[#DCE7E5] bg-white shadow-xl animate-fade-up">
                    <div className="flex items-center justify-between border-b border-[#DCE7E5] px-4 py-3">
                      <span className="text-xs font-semibold text-[#0D1F3C]">
                        {copy.common.notifications} ({unreadCount})
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[11px] font-semibold text-[#0B7A75] hover:underline"
                        >
                          {copy.common.markAllRead}
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#EFF6F5]">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-[#516278]">
                          {copy.common.noNotifications}
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n._id}
                            type="button"
                            onClick={() => handleMarkRead(n._id)}
                            className={`block w-full px-4 py-3 text-left transition-colors hover:bg-[#F7FAFA] ${
                              n.isRead ? 'opacity-70' : 'bg-[#EDF8F5]/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#0D1F3C]">{n.title}</span>
                              <StatusText status={n.severity} />
                            </div>
                            <p className="mt-1 text-xs text-[#516278] leading-relaxed">{n.message}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>

        <footer className="no-print border-t border-[#DCE7E5] bg-white px-6 py-3 text-center text-[11px] text-[#516278]">
          {copy.prototypeNote}
        </footer>
      </div>
    </div>
  );
}
