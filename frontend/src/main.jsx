import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Catches render errors so a data issue shows a readable message instead of a
// blank white screen.
class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('RouteFind crashed:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: '40px 24px', maxWidth: 640, margin: '40px auto', fontFamily: 'system-ui, sans-serif' }}>
          <h2 style={{ marginBottom: 12 }}>Something went wrong 😕</h2>
          <p style={{ color: '#555', marginBottom: 16 }}>
            An unexpected error occurred while rendering. This is usually a data issue, not a
            problem with your query.
          </p>
          <pre
            style={{
              background: '#fef2f2',
              color: '#b91c1c',
              padding: 14,
              borderRadius: 8,
              overflow: 'auto',
              fontSize: 13,
              whiteSpace: 'pre-wrap',
            }}
          >
            {String(this.state.error?.message || this.state.error)}
          </pre>
          <button
            onClick={() => location.reload()}
            style={{ marginTop: 16, padding: '10px 16px', cursor: 'pointer' }}
          >
            Reload
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
