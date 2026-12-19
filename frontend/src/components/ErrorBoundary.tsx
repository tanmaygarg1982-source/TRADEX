import { Component, type ErrorInfo, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error("TRADEX render error", error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="fallback-screen">
          <h1>Workspace unavailable</h1>
          <p>Reload the page to reconnect to the application.</p>
          <button className="button button--primary" onClick={() => window.location.assign("/")}>Reload TRADEX</button>
        </main>
      );
    }
    return this.props.children;
  }
}
