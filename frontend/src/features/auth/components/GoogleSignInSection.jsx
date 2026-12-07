import React from 'react';
import { GoogleLogin, GoogleOAuthProvider, useGoogleOAuth } from '@react-oauth/google';

// Provider dipasang di sini, bukan di root App, agar skrip accounts.google.com hanya dimuat
// di halaman yang menampilkan tombol Google. Tanpa clientId, skrip tidak dimuat sama sekali.

const GoogleIcon = ({ className = 'w-4 h-4 shrink-0' }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
  </svg>
);

const FallbackGoogleButton = ({ isLoading, disabled, title, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    title={title}
    className="w-full py-2.5 px-4 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle text-ink font-semibold text-xs sm:text-sm transition-all shadow-2xs flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/20"
  >
    {isLoading ? (
      <>
        <span className="w-4 h-4 border-2 border-line-strong border-t-brand-fg rounded-full animate-spin" />
        <span>Memvalidasi akun Google...</span>
      </>
    ) : (
      <>
        <GoogleIcon />
        <span>Masuk dengan Google</span>
      </>
    )}
  </button>
);

class GoogleOAuthBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const GoogleButtonContent = ({ onCredential, onError, isLoading }) => {
  const { clientId, scriptLoadedSuccessfully } = useGoogleOAuth();

  if (isLoading) {
    return <FallbackGoogleButton isLoading disabled />;
  }

  if (clientId && scriptLoadedSuccessfully) {
    return (
      <div className="flex justify-center w-full" data-testid="google-login-widget">
        <GoogleLogin
          onSuccess={(response) => {
            if (response?.credential) {
              onCredential(response.credential);
            } else {
              onError?.('Kredensial Google tidak ditemukan.');
            }
          }}
          onError={() => onError?.('Gagal terhubung ke layanan Google. Silakan coba lagi.')}
          theme="outline"
          size="large"
          text="signin_with"
          shape="rectangular"
          locale="id"
          logo_alignment="center"
        />
      </div>
    );
  }

  return (
    <FallbackGoogleButton
      isLoading={false}
      disabled={!clientId}
      title={!clientId ? 'Masuk dengan Google belum dikonfigurasi' : 'Masuk dengan Google'}
      onClick={() => onError?.('Layanan Google Sign-In belum siap atau terblokir. Pastikan koneksi aktif lalu muat ulang halaman.')}
    />
  );
};

export const GoogleSignInSection = ({ onCredential, onError, isLoading = false }) => {
  const fallback = <FallbackGoogleButton isLoading={isLoading} disabled title="Masuk dengan Google belum tersedia" />;
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

  return (
    <div className="space-y-3">
      <div className="relative flex items-center py-0.5" role="separator" aria-label="atau">
        <div className="flex-grow border-t border-line" />
        <span className="mx-3 shrink-0 text-xs font-medium text-ink-muted">atau</span>
        <div className="flex-grow border-t border-line" />
      </div>
      <GoogleOAuthBoundary fallback={fallback}>
        {clientId ? (
          <GoogleOAuthProvider clientId={clientId}>
            <GoogleButtonContent onCredential={onCredential} onError={onError} isLoading={isLoading} />
          </GoogleOAuthProvider>
        ) : (
          <FallbackGoogleButton isLoading={false} disabled title="Masuk dengan Google belum dikonfigurasi" />
        )}
      </GoogleOAuthBoundary>
    </div>
  );
};

export default GoogleSignInSection;
