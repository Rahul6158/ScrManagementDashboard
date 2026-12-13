import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, ClipboardEdit, FileSpreadsheet } from 'lucide-react';

export function AppLayout() {
  const tabs = [
    { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/entry', label: 'Data Management', icon: ClipboardEdit },
    { to: '/data', label: 'Source Data', icon: FileSpreadsheet },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#141414]">
      {/* Compact Centered Frosted-Glass Pill Navbar */}
      <div className="sticky top-0 z-30 pt-4 pb-2 px-4 flex justify-center pointer-events-none">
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
      </div>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
}
