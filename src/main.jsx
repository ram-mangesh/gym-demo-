import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { resetDemo } from './store.js';

/** Shows a way back if a page fails, instead of a blank screen. */
class Guard extends Component {
    state = { error: null };
    static getDerivedStateFromError(error) {
        return { error };
    }
    render() {
        if (!this.state.error) return this.props.children;
        const restart = () => {
            resetDemo();
            window.location.hash = '/dashboard';
            window.location.reload();
        };
        return (
            <div className="mx-auto max-w-md p-10 text-center">
                <h1 className="title text-xl font-bold">Something went wrong</h1>
                <p className="muted my-4 text-sm">{String(this.state.error.message)}</p>
                <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>{' '}
                <button className="btn btn-plain" onClick={restart}>Load the sample data again</button>
            </div>
        );
    }
}

createRoot(document.getElementById('root')).render(<Guard><App /></Guard>);
