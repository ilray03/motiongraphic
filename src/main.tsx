import React from 'react';
import ReactDOM from 'react-dom/client';
import '../library/motion-runtime.js';
import App from './App';
import './styles/tokens.css';
import './styles/landing.css';
import './styles/studio.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
