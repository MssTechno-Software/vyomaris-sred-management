import { Component } from 'react';

/** Last resort for rendering bugs. Expected errors are handled by QueryBoundary. */
export class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="empty-state full-page" role="alert">
        <h1>This page stopped working</h1>
        <p>Reload to continue. Your saved work is kept.</p>
        <button type="button" className="button button-primary" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
