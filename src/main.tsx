import React, { Component, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#101311] p-6 text-center text-[#F3F4EF]">
          <h1 className="font-display text-2xl font-bold text-[#A5C96B]">
            OFFROAD : WILD TERRAIN - ZUHYRE&apos;s ONE
          </h1>
          <p className="mt-3 max-w-md text-sm text-[#A3AAA0]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded bg-[#A5C96B] px-5 py-2.5 text-xs font-bold tracking-wider text-[#101311] cursor-pointer"
          >
            RELOAD SIMULATOR
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>,
);
