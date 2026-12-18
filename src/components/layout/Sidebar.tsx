import React from 'react';
import { Users, Clock, User, LogOut, X, Mail } from 'lucide-react';
import { NavTab } from '../../types';

interface SidebarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  recallCount: number;
  clientsCount: number;
  userName?: string;
  userEmail?: string;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenChangeEmail: () => void;
  onSignOut: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  recallCount,
  clientsCount,
  userName,
  userEmail,
  isMobileOpen,
  onCloseMobile,
  onOpenChangeEmail,
  onSignOut,
}) => {
  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    {
      id: 'clients',
      label: 'Clienti',
      icon: <Users className="w-4 h-4 shrink-0" />,
      count: clientsCount,
    },
    {
      id: 'recalls',
      label: 'Da ricontattare',
      icon: <Clock className="w-4 h-4 shrink-0" />,
      count: recallCount,
    },
    {
      id: 'profile',
      label: 'Profilo',
      icon: <User className="w-4 h-4 shrink-0" />,
    },
  ];

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/25 z-40 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 ease-out md:translate-x-0 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand */}
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              ClientRecall
            </span>
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md md:hidden"
              aria-label="Chiudi menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="p-3 space-y-1" aria-label="Menu principale">
            {navItems.map((item) => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-teal-50 text-teal-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={isActive ? 'text-teal-700' : 'text-slate-400'}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        item.id === 'recalls' && !isActive
                          ? 'text-amber-700 font-semibold'
                          : isActive
                          ? 'text-teal-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account & Sign Out */}
        <div className="p-4 border-t border-slate-200 space-y-2">
          <div className="px-2 pb-1">
            {userName && (
              <p className="text-xs font-semibold text-slate-900 truncate">{userName}</p>
            )}
            <p className="text-xs text-slate-500 truncate">{userEmail || 'Account connesso'}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenChangeEmail();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <Mail className="w-4 h-4 shrink-0" />
            <span>Cambia email</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Esci</span>
          </button>
        </div>
      </aside>
    </>
  );
};
