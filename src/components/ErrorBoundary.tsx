import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getFriendlyErrorMessage } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: getFriendlyErrorMessage(error, 'An unexpected error occurred.'),
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('WedWish ErrorBoundary caught:', error, errorInfo);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.href = '/';
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF7F2] text-[#221E1C] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E7DDD2] rounded-2xl p-8 text-center">
            <p className="text-sm font-medium text-[#9A6B42] mb-2">WedWish</p>
            <h1 className="font-display text-3xl font-semibold text-[#221E1C] mb-3">
              Something went wrong
            </h1>
            <p className="text-sm text-[#5E544E] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
