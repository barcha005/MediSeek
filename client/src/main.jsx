import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import './styles.css';
import './redesign.css';

class AppErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('MediSeek could not render this page.', error, info);
  }

  render() {
    if (this.state.failed) {
      return <main className="access-page" role="alert" aria-live="assertive"><section className="access-card">
        <div className="eyebrow">PAGE ERROR</div><h1>This page could not load</h1>
        <p>Try again. If the problem continues, return to the MediSeek home page.</p>
        <div className="access-action-row"><button className="button button-outline" type="button" onClick={() => window.location.reload()}>Reload page</button><a className="button" href="/">Return home</a></div>
      </section></main>;
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><AppErrorBoundary>
    <BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter>
  </AppErrorBoundary></React.StrictMode>,
);
