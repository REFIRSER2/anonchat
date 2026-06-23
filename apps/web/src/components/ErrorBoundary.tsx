import { Component, type ReactNode } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-screen bg-dark-bg text-dark-text p-6">
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 flex items-center justify-center mb-5">
            <WifiOff size={28} className="text-red-400" />
          </div>
          <h2 className="text-lg font-bold mb-2">오류가 발생했습니다</h2>
          <p className="text-sm text-dark-text-tertiary text-center mb-6 max-w-xs">
            앱을 불러오는 중 문제가 발생했습니다. 서버 연결 상태를 확인하고 다시 시도해주세요.
          </p>
          <div className="flex gap-3">
            <button
              onClick={this.handleRetry}
              className="px-5 py-2.5 bg-dark-bg-tertiary border border-dark-border rounded-xl text-sm font-medium hover:bg-dark-bg-secondary transition-colors flex items-center gap-2"
            >
              <RefreshCw size={14} />
              다시 시도
            </button>
            <button
              onClick={this.handleReload}
              className="px-5 py-2.5 bg-white text-black rounded-xl text-sm font-medium hover:bg-gray-100 transition-colors"
            >
              새로고침
            </button>
          </div>
          {this.state.error && (
            <p className="mt-4 text-xs text-dark-text-tertiary/50 max-w-md text-center break-all">
              {this.state.error.message}
            </p>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
