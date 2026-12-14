import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardEdit,
  FileSpreadsheet,
  Wrench,
  Shield,
  Bell,
  LogOut,
  Check,
  ChevronDown,
  Mail,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';

function getInitials(name) {
  const parts = String(name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export function AppLayout() {
  const { user, signOut, signInDemo, hasAction, isConfigured } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const bellRef = useRef(null);
  const accountRef = useRef(null);

  const isOwnerOrAdmin = user?.role === 'OWNER' || user?.role === 'ADMIN';

  const loadNotifications = useCallback(async () => {
    if (!isOwnerOrAdmin) return;
    try {
      const res = await api.getNotifications();
      setNotifications(res?.notifications || []);
    } catch {
      // ignore transient poll failures
    }
  }, [isOwnerOrAdmin]);

  useEffect(() => {
    loadNotifications();
    if (!isOwnerOrAdmin) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadNotifications();
    }, 45000);
    return () => clearInterval(timer);
  }, [isOwnerOrAdmin, loadNotifications]);

  useEffect(() => {
    if (!bellOpen && !accountOpen) return;
    const onClickOutside = (e) => {
      if (bellOpen && bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
      if (accountOpen && accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [bellOpen, accountOpen]);

  const handleMarkRead = async (notificationId) => {
    try {
      await api.markNotificationRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === notificationId ? { ...n, unread: false } : n))
      );
    } catch {
      // ignore
    }
  };

  const unreadCount = notifications.filter((n) => n.unread).length;

  const tabs = [
    {
      to: '/dashboard',
      label: 'Overview',
      icon: LayoutDashboard,
      visible: hasAction('VIEW_OVERALL_DASHBOARD'),
    },
    {
      to: '/workbench',
      label: 'My Workbench',
      icon: Wrench,
      visible: !isOwnerOrAdmin && hasAction('VIEW_ENGINEER_DASHBOARD'),
    },
    {
      to: '/entry',
      label: 'Data Management',
      icon: ClipboardEdit,
      visible:
        hasAction('CREATE_TICKET') ||
        hasAction('UPDATE_OWN_TICKET') ||
        hasAction('UPDATE_ANY_TICKET'),
    },
    {
      to: '/data',
      label: 'Source Data',
      icon: FileSpreadsheet,
      visible: hasAction('VIEW_SOURCE_DATA'),
    },
    {
      to: '/management',
      label: hasAction('MANAGE_ALL_USERS_RBAC') ? 'Admin Panel' : 'Team & Access',
      icon: Shield,
      visible:
        hasAction('MANAGE_ENGINEERS') ||
        hasAction('CONFIGURE_GUEST_ACCESS') ||
        hasAction('MANAGE_ALL_USERS_RBAC'),
    },
  ].filter((t) => t.visible);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#141414]">
      {/* Compact Centered Frosted-Glass Pill Navbar + Account & Notifications Pill */}
      <div className="sticky top-0 z-30 pt-4 pb-2 px-4 flex flex-wrap items-center justify-center gap-3 pointer-events-none">
        <nav className="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-1 bg-white/65 backdrop-blur-xl p-1.5 rounded-full shadow-[0_8px_30px_rgba(20,20,20,0.08)] border border-[#141414]/12 ring-1 ring-white/60">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#141414] text-[#FAF7F2] font-semibold shadow-sm'
                      : 'text-[#44403C] hover:text-[#141414] hover:bg-[#141414]/6'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Notifications & Integrated Account Menu */}
        <div className="pointer-events-auto inline-flex items-center gap-1 bg-white/65 backdrop-blur-xl p-1.5 rounded-full shadow-[0_8px_30px_rgba(20,20,20,0.08)] border border-[#141414]/12 ring-1 ring-white/60">
          {isOwnerOrAdmin && (
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false);
                  setBellOpen((o) => !o);
                }}
                title="Reassignment Notifications"
                className="relative p-2 rounded-full text-[#44403C] hover:text-[#141414] hover:bg-[#141414]/6 transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[92vw] bg-white text-[#141414] rounded-2xl shadow-2xl border border-[#DFD6C5] z-50 overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#FAF7F2] border-b border-[#E7E0D3] flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#141414]">
                      Reassignment Alerts ({unreadCount} unread)
                    </span>
                    <button
                      type="button"
                      onClick={() => setBellOpen(false)}
                      className="text-xs text-[#57534E] hover:text-[#141414]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="custom-scrollbar max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-[#57534E]">No reassignment alerts yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.notificationId}
                          className={`p-3.5 text-xs space-y-1 ${n.unread ? 'bg-amber-50/70' : ''}`}
                        >
                          <div className="font-semibold text-[#141414]">
                            <span className="font-mono">{n.fileNo}</span>: {n.fromUser} → {n.toUser}
                          </div>
                          <div className="text-[#57534E]">Reason: &ldquo;{n.reason}&rdquo;</div>
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[11px] text-slate-400">
                              {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                            </span>
                            {n.unread && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n.notificationId)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#141414] text-[#FAF7F2] text-[11px] font-semibold"
                              >
                                <Check className="w-3 h-3" /> Mark Read
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Account Menu Trigger */}
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              onClick={() => {
                setBellOpen(false);
                setAccountOpen((o) => !o);
              }}
              className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full hover:bg-[#141414]/6 transition-colors cursor-pointer"
            >
              {user?.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="h-7 w-7 rounded-full object-cover border border-[#DFD6C5]"
                />
              ) : (
                <span className="h-7 w-7 rounded-full bg-[#141414] text-[#FAF7F2] text-[11px] font-bold flex items-center justify-center shrink-0">
                  {getInitials(user?.name)}
                </span>
              )}
              <div className="text-left leading-tight hidden sm:block">
                <div className="text-xs font-semibold text-[#141414] max-w-[120px] truncate">
                  {user?.name || 'User'}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                  {user?.role}
                </div>
              </div>
              <ChevronDown className={`h-3.5 w-3.5 text-[#57534E] transition-transform ${accountOpen ? 'rotate-180' : ''}`} />
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-2 w-72 max-w-[92vw] bg-white text-[#141414] rounded-2xl shadow-2xl border border-[#DFD6C5] z-50 overflow-hidden">
                {/* Account Header */}
                <div className="p-4 bg-[#FAF7F2] border-b border-[#E7E0D3] flex items-center gap-3">
                  <span className="h-10 w-10 rounded-full bg-[#141414] text-[#FAF7F2] text-sm font-bold flex items-center justify-center shrink-0">
                    {getInitials(user?.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#141414] truncate">{user?.name}</div>
                    <div className="text-xs text-[#57534E] flex items-center gap-1 truncate">
                      <Mail className="h-3 w-3 shrink-0" />
                      <span className="truncate">{user?.email}</span>
                    </div>
                  </div>
                </div>

                {/* Role & Permits */}
                <div className="p-3.5 space-y-2 border-b border-slate-100 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#57534E]">Role</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#EFE9DD] text-[#141414] font-bold text-[11px]">
                      {user?.role}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#57534E]">Permit Scope</span>
                    <span className="font-semibold text-[#141414]">
                      {(user?.allowedPermits || ['ALL']).join(', ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#57534E] flex items-center gap-1">
                      <KeyRound className="h-3 w-3" /> Permissions
                    </span>
                    <span className="font-semibold text-[#141414]">
                      {(user?.actions || []).length} enabled
                    </span>
                  </div>
                </div>

                {/* Quick Role Switcher in Local Preview Mode */}
                {!isConfigured && (
                  <div className="p-3 border-b border-slate-100 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                      Preview Role Switch
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {['ADMIN', 'OWNER', 'SUPPORT_ENGINEER', 'VIEWER'].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setAccountOpen(false);
                            signInDemo(r);
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                            user?.role === r
                              ? 'bg-[#141414] text-[#FAF7F2] border-[#141414]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {r === 'SUPPORT_ENGINEER' ? 'ENGINEER' : r}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      signOut();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Switch Account / Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
}
