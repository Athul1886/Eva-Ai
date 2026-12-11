import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  backTo?: string;
  backLabel?: string;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught rendering error:', error, info);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const {
      fallbackTitle = 'Something went wrong while rendering this page',
      backTo = '/admin/dashboard',
      backLabel = 'Back to Admin Dashboard',
    } = this.props;

    return (
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-margin-mobile md:px-margin py-12 flex items-center justify-center">
        <div className="max-w-xl w-full p-8 rounded-3xl bg-surface-container-high/80 backdrop-blur-xl border border-error/35 shadow-2xl text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-error/15 text-error flex items-center justify-center mx-auto border border-error/30">
            <Icon name="warning" className="text-[32px]" />
          </div>

          <div className="space-y-2">
            <h2 className="font-title-lg text-xl font-bold text-on-surface">
              {fallbackTitle}
            </h2>
            <p className="text-body-sm text-on-surface-variant break-words">
              {this.state.errorMessage}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="px-5 py-2.5 rounded-xl bg-primary hover:bg-tertiary text-on-primary font-bold text-body-sm transition-all flex items-center gap-2"
            >
              <Icon name="refresh" className="text-[16px]" />
              <span>Try Again</span>
            </button>

            <Link
              to={backTo}
              onClick={this.handleReset}
              className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface font-semibold text-body-sm border border-surface-container-highest transition-all"
            >
              {backLabel}
            </Link>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface font-semibold text-body-sm border border-surface-container-highest/60 transition-all"
            >
              Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
