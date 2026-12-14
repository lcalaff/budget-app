import { Component, type ReactNode } from 'react';

/** Shows a recovery screen instead of a blank page if a screen crashes. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-lg font-bold">Something went wrong on this screen</p>
        <p className="mt-2 text-sm text-zinc-500">Your data is safe. Try another tab, or reload the app.</p>
        <pre className="mt-4 overflow-auto rounded-2xl bg-zinc-200 p-3 text-left text-xs dark:bg-zinc-800">{this.state.error.message}</pre>
        <button className="mt-4 rounded-2xl bg-accent px-4 py-2 font-semibold text-white" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
