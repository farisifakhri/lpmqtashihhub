import React from 'react';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { AuthProvider } from '@/features/auth/AuthContext';
import { AvatarProvider } from '@/context/AvatarContext';
import { AppRouter } from './router';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export const App = () => {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <AuthProvider>
        <AvatarProvider>
          <AppRouter />
        </AvatarProvider>
      </AuthProvider>
    </GoogleOAuthProvider>
  );
};

export default App;
