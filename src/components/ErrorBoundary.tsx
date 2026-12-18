import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useAppStore } from '../app/store';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    useAppStore
      .getState()
      .logDiagnostic(
        'error',
        'ui:boundary',
        error.message || 'Unhandled render error',
        info.componentStack?.slice(0, 400)
      );
  }

  private handleReset = () => {
    this.setState({ error: null });
    window.location.hash = '#/';
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8f9fb] p-6 text-slate-900 dark:bg-[#0e1116] dark:text-slate-100">
        <div
          role="alert"
          className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#161b22]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0">
              <h1 className="text-base font-semibold">Something went wrong</h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {this.state.error.message || 'An unexpected UI error occurred. Your local library data is safe.'}
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Return to Library
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium dark:border-slate-700"
            >
              Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
