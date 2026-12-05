import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { LAX_DB_STORAGE_KEY } from '../../db/schema';
import { downloadBlob } from '../../utils/download';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Top-level React error boundary preventing white/black screens of death and
 * allowing users to export raw localStorage state even after a render failure.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Lax UI boundary caught an error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleEmergencyBackup = () => {
    try {
      const raw = window.localStorage.getItem(LAX_DB_STORAGE_KEY) ?? '{}';
      downloadBlob(
        new Blob([raw], { type: 'application/json' }),
        `lax-emergency-backup-${Date.now()}.json`,
      );
    } catch {
      // Ignore storage access errors in restricted webviews
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="min-h-screen w-full bg-black text-white flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-[28px] border border-white/15 bg-zinc-950 p-6 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-400/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Lax hit a snag</h1>
              <p className="text-xs text-zinc-400">
                Your notes remain safely saved in local storage.
              </p>
            </div>
          </div>

          <p className="text-xs text-zinc-300 bg-white/5 border border-white/10 rounded-2xl px-3.5 py-2.5 break-words">
            {this.state.message}
          </p>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleEmergencyBackup}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full glass-pill text-xs font-medium text-white"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full nav-pill-orange text-black text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Lax
            </button>
          </div>
        </div>
      </div>
    );
  }
}
