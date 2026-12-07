'use client';

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
  X,
} from 'lucide-react';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary';
}

export interface AlertOptions {
  title?: string;
  message: string;
  confirmText?: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
}

interface DialogContextValue {
  showConfirm: (options: ConfirmOptions) => Promise<boolean>;
  showAlert: (options: AlertOptions) => Promise<void>;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export const useDialog = (): DialogContextValue => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog must be used inside DialogProvider');
  }
  return ctx;
};

type ActiveDialog =
  | { kind: 'confirm'; options: ConfirmOptions }
  | { kind: 'alert'; options: AlertOptions }
  | null;

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const resolverRef = useRef<((value: any) => void) | null>(null);

  const showConfirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({ kind: 'confirm', options });
    });
  }, []);

  const showAlert = useCallback((options: AlertOptions): Promise<void> => {
    return new Promise((resolve) => {
      resolverRef.current = () => resolve();
      setDialog({ kind: 'alert', options });
    });
  }, []);

  const handleClose = (result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(result);
  };

  const renderIcon = () => {
    if (!dialog) return null;
    if (dialog.kind === 'confirm') {
      const isDanger = dialog.options.variant === 'danger';
      return (
        <div
          className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
            isDanger
              ? 'bg-rose-50 text-rose-600 border border-rose-200'
              : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
          }`}
        >
          <AlertTriangle className="w-6 h-6" />
        </div>
      );
    }

    const variant = dialog.options.variant || 'info';
    if (variant === 'success') {
      return (
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-emerald-50 text-emerald-600 border border-emerald-200">
          <CheckCircle2 className="w-6 h-6" />
        </div>
      );
    }
    if (variant === 'error') {
      return (
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-rose-50 text-rose-600 border border-rose-200">
          <XCircle className="w-6 h-6" />
        </div>
      );
    }
    if (variant === 'warning') {
      return (
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-amber-50 text-amber-600 border border-amber-200">
          <AlertTriangle className="w-6 h-6" />
        </div>
      );
    }
    return (
      <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-indigo-50 text-indigo-600 border border-indigo-200">
        <Info className="w-6 h-6" />
      </div>
    );
  };

  return (
    <DialogContext.Provider value={{ showConfirm, showAlert }}>
      {children}

      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          onClick={() => handleClose(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl border border-slate-100 max-w-sm w-full p-6 space-y-4 text-center relative animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => handleClose(false)}
              className="absolute right-4 top-4 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            {renderIcon()}

            <div className="space-y-1.5">
              <h3 className="text-base font-extrabold text-slate-900">
                {dialog.options.title ||
                  (dialog.kind === 'confirm' ? 'Konfirmasi' : 'Informasi')}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {dialog.options.message}
              </p>
            </div>

            {dialog.kind === 'confirm' ? (
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => handleClose(false)}
                  className="py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
                >
                  {dialog.options.cancelText || 'Batal'}
                </button>
                <button
                  type="button"
                  onClick={() => handleClose(true)}
                  className={`py-2.5 px-4 rounded-xl text-white text-xs font-bold shadow-sm transition-all active:scale-95 ${
                    dialog.options.variant === 'danger'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {dialog.options.confirmText || 'Ya, Lanjutkan'}
                </button>
              </div>
            ) : (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handleClose(true)}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95"
                >
                  {dialog.options.confirmText || 'Mengerti'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
};
