import React from 'react';
import { PreferencesProvider } from './PreferencesContext.jsx';

export default function AppProviders({ children }) {
  return (
    <PreferencesProvider>{children}</PreferencesProvider>
  );
}
