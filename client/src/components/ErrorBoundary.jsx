import { Component } from 'react';
import { ErrorState } from './ErrorState.jsx';

/**
 * Catches a crash while rendering the page under it, so the rest of the app (the sidebar, the way
 * out) stays usable. Pass `resetKey` (the path) so navigating away clears the error.
 */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey)
      this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <ErrorState
        title="This page hit a problem"
        error={this.state.error}
        onRetry={() => this.setState({ error: null })}
      />
    );
  }
}
