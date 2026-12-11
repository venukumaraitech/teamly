import { Component, type ReactNode } from 'react'

/** Keeps one broken page from blanking the whole window: shows what failed and a way back. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidUpdate(prev: { resetKey?: string }): void {
    // Moving to another page clears the error.
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="mx-auto max-w-lg px-8 py-24 text-center">
        <p className="text-[15px] font-semibold text-[#141414]">This page hit a problem</p>
        <p className="mt-2 text-[13px] text-[#636261]">Your teammates and data are fine. Reload the page, or go to another one from the sidebar.</p>
        <pre className="mt-4 max-h-32 overflow-auto rounded-lg bg-[#f7f7f7] p-3 text-left text-[11px] text-[#8e8c8b]">{error.message}</pre>
        <button onClick={() => location.reload()} className="mt-5 h-8 rounded-md bg-[#141414] px-4 text-[13px] font-medium text-white">
          Reload
        </button>
      </div>
    )
  }
}
