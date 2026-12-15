import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { enableTheme } from './api';
import './styles.css';

enableTheme();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
