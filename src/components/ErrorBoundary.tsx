import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('MODELBOARD ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          friendly = parsed.error.includes('Quota exceeded')
            ? 'Firestore daily quota exceeded. Quota resets at midnight Pacific time.'
            : `${parsed.error}${parsed.path ? ` (${parsed.operationType} on ${parsed.path})` : ''}`;
        }
      } catch {
        // Keep raw message if not JSON
      }

      return (
        <div className="min-h-screen bg-[#F5F5F0] text-[#171717] dark:bg-[#111110] dark:text-[#F5F5F0] flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] p-8">
            <div className="flex items-center gap-3 mb-4">
              <AlertTriangle className="w-5 h-5 text-[#171717] dark:text-[#F5C542]" />
              <h1 className="font-hand text-3xl font-semibold">Something went off-grid</h1>
            </div>
            <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed mb-6 break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#171717] text-white dark:bg-[#F5F5F0] dark:text-[#171717] text-xs font-ui font-medium tracking-wide hover:bg-neutral-800 dark:hover:bg-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
