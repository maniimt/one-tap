import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ONE TAP crashed:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center p-6 bg-gradient-to-br from-[#0b1026] via-[#1b1448] to-[#08152d] text-white">
          <div className="surface-glass max-w-md w-full rounded-3xl p-8 text-center">
            <h1 className="font-display text-2xl font-bold mb-2">Something glitched</h1>
            <p className="text-sm text-white/70 mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3.5 px-6 rounded-2xl bg-[#a3e635] text-[#08111f] font-display font-bold text-base hover:brightness-110 transition cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
