import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles.css';
import Studio from './Studio.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter><Studio /></BrowserRouter>
  </StrictMode>,
);
