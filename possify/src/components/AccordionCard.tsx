'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';

interface AccordionCardProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/**
 * Kartu section yang dapat dibuka/tutup untuk mengelompokkan halaman pengaturan panjang.
 */
export const AccordionCard: React.FC<AccordionCardProps> = ({
  title,
  subtitle,
  icon,
  badge,
  isOpen,
  onToggle,
  children,
}) => (
  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs min-w-0 overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="shrink-0">{icon}</div>
        <div className="min-w-0">
          <h3 className="font-bold text-sm text-slate-900 truncate">{title}</h3>
          {subtitle && (
            <p className="text-[11px] text-slate-500 truncate mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {badge}
        <ChevronDown
          className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </div>
    </button>
    <div className={isOpen ? 'px-4 sm:px-6 pb-5 pt-3 border-t border-slate-100' : 'hidden'}>
      {children}
    </div>
  </div>
);
