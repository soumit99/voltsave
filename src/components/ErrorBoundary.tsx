import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('VoltSave ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="main-area" style={{ paddingTop: 48 }}>
          <div className="card empty-state" role="alert">
            <h1 className="empty-title">Something went wrong</h1>
            <p className="empty-desc">
              {this.state.message || 'The app ran into an unexpected storage or display error.'}
            </p>
            <button
              id="error-boundary-reload-btn"
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload App
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
