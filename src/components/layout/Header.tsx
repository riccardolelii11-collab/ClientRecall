import React from 'react';
import { Menu, Plus } from 'lucide-react';
import { NavTab } from '../../types';

interface HeaderProps {
  currentTab: NavTab;
  onOpenMobileSidebar: () => void;
  onOpenNewClient: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onOpenMobileSidebar,
  onOpenNewClient,
}) => {
  const title =
    currentTab === 'clients'
      ? 'Clienti'
      : currentTab === 'recalls'
      ? 'Da ricontattare'
      : 'Profilo professionale';

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg md:hidden"
          aria-label="Apri menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <h1 className="text-lg font-semibold text-slate-900 tracking-tight truncate">
          {title}
        </h1>
      </div>

      {currentTab === 'clients' && (
        <button
          type="button"
          onClick={onOpenNewClient}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nuovo cliente</span>
        </button>
      )}
    </header>
  );
};
