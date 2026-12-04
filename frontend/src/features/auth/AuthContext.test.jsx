import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import { authApi } from '@/api/auth.api';

vi.mock('@/api/auth.api', () => ({
  authApi: { getMe: vi.fn(), login: vi.fn(), loginWithGoogle: vi.fn(), registerPublisher: vi.fn() },
}));

const SessionView = () => {
  const { currentUser, isInitializing } = useAuth();
  return <div>{isInitializing ? 'Memeriksa sesi' : currentUser?.role || 'Tanpa sesi'}</div>;
};

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe('bootstrap autentikasi', () => {
  it('mengabaikan role cache sampai /auth/me mengembalikan identitas resmi', async () => {
    localStorage.setItem('lpmq_token', 'token-test');
    localStorage.setItem('lpmq_user', JSON.stringify({ role: 'SUPERADMIN' }));
    let resolveMe;
    authApi.getMe.mockReturnValue(new Promise((resolve) => { resolveMe = resolve; }));

    render(<AuthProvider><SessionView /></AuthProvider>);
    expect(screen.getByText('Memeriksa sesi')).toBeInTheDocument();
    expect(screen.queryByText('SUPERADMIN')).not.toBeInTheDocument();

    await act(async () => {
      resolveMe({ data: { id: 'user-1', name: 'Penerbit', roles: ['PENERBIT'] } });
    });

    expect(screen.getByText('PENERBIT')).toBeInTheDocument();
    expect(localStorage.getItem('lpmq_user')).toBeNull();
  });
  it('mendukung pergantian peran aktif (switchActiveRole) bagi pengguna dengan peran ganda (Item 21)', async () => {
    localStorage.setItem('lpmq_token', 'token-test');
    authApi.getMe.mockResolvedValue({
      data: {
        id: 'user-multi-1',
        name: 'Ahmad Falahudin, S.S',
        email: 'verifikator@lpmq.kemenag.go.id',
        roles: ['VERIFIKATOR', 'PENTASHIH'],
      },
    });

    const TestMultiRoleView = () => {
      const { currentUser, switchActiveRole } = useAuth();
      return (
        <div>
          <span data-testid="current-role">{currentUser?.role}</span>
          <button onClick={() => switchActiveRole('PENTASHIH')}>Pindah ke Pentashih</button>
        </div>
      );
    };

    render(<AuthProvider><TestMultiRoleView /></AuthProvider>);
    await act(async () => {});

    expect(screen.getByTestId('current-role')).toHaveTextContent('VERIFIKATOR');
    expect(localStorage.getItem('lpmq_active_role')).toBe('VERIFIKATOR');

    act(() => {
      screen.getByText('Pindah ke Pentashih').click();
    });

    expect(screen.getByTestId('current-role')).toHaveTextContent('PENTASHIH');
    expect(localStorage.getItem('lpmq_active_role')).toBe('PENTASHIH');
  });

  it('login menimpa peran aktif sisa akun sebelumnya agar header X-Active-Role sesuai akun baru', async () => {
    localStorage.setItem('lpmq_active_role', 'DISTRIBUTOR');
    authApi.login.mockResolvedValue({ success: true, data: { token: 't', user: { id: 'p1', name: 'Pemaraf', roles: ['PEMARAF'] } } });
    const LoginView = () => {
      const { currentUser, login } = useAuth();
      return <button onClick={() => login('p@x', 'pw')}>{currentUser?.role || 'masuk'}</button>;
    };
    render(<AuthProvider><LoginView /></AuthProvider>);
    await act(async () => { screen.getByRole('button').click(); });
    expect(screen.getByRole('button')).toHaveTextContent('PEMARAF');
    expect(localStorage.getItem('lpmq_active_role')).toBe('PEMARAF');
  });

  it('loginWithGoogle menyimpan token dan memperbarui sesi pengguna', async () => {
    authApi.loginWithGoogle.mockResolvedValue({
      success: true,
      data: {
        token: 'google-session-jwt',
        idle_minutes: 60,
        user: {
          id: 'pub-u1',
          name: 'Penerbit Google',
          email: 'google@penerbit.id',
          roles: ['PENERBIT'],
          publisher: { id: 'pub-1', legal_name: 'Penerbit Google', verification_status: 'VERIFIED' },
        },
      },
    });

    const GoogleView = () => {
      const { currentUser, loginWithGoogle } = useAuth();
      return (
        <button onClick={() => loginWithGoogle('google-credential-token')}>
          {currentUser?.email || 'masuk-google'}
        </button>
      );
    };

    render(<AuthProvider><GoogleView /></AuthProvider>);
    await act(async () => {
      screen.getByRole('button').click();
    });

    expect(authApi.loginWithGoogle).toHaveBeenCalledWith('google-credential-token');
    expect(localStorage.getItem('lpmq_token')).toBe('google-session-jwt');
    expect(screen.getByRole('button')).toHaveTextContent('google@penerbit.id');
  });

  it('loginWithGoogle mengembalikan NEEDS_REGISTRATION tanpa menyimpan token login saat email baru', async () => {
    authApi.loginWithGoogle.mockResolvedValue({
      success: true,
      data: {
        status: 'NEEDS_REGISTRATION',
        onboardingToken: 'google-onboarding-jwt',
        profile: { email: 'baru@penerbit.id', name: 'Penerbit Baru', picture: null },
      },
    });

    let capturedResult = null;
    const GoogleOnboardingView = () => {
      const { currentUser, loginWithGoogle } = useAuth();
      return (
        <button onClick={async () => { capturedResult = await loginWithGoogle('cred-baru'); }}>
          {currentUser ? 'logged-in' : 'guest'}
        </button>
      );
    };

    render(<AuthProvider><GoogleOnboardingView /></AuthProvider>);
    await act(async () => {
      screen.getByRole('button').click();
    });

    expect(capturedResult).toEqual({
      success: false,
      status: 'NEEDS_REGISTRATION',
      onboardingToken: 'google-onboarding-jwt',
      profile: { email: 'baru@penerbit.id', name: 'Penerbit Baru', picture: null },
    });
    expect(localStorage.getItem('lpmq_token')).toBeNull();
    expect(screen.getByRole('button')).toHaveTextContent('guest');
    expect(JSON.parse(sessionStorage.getItem('lpmq_google_onboarding')).onboardingToken).toBe('google-onboarding-jwt');
  });
});
