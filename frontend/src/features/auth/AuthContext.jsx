import React, { createContext, useContext, useState, useEffect } from 'react';
import { authApi } from '@/api/auth.api';
import { setAuthToken, getAuthToken } from '@/api/client';
import { useIdleTimeout } from './useIdleTimeout';
import { SessionTimeoutDialog } from './SessionTimeoutDialog';
import { clearGoogleOnboardingState, saveGoogleOnboardingState } from './googleOnboarding';

export const SEED_ACCOUNTS = [
  {
    role: 'PENERBIT',
    label: 'Penerbit Mushaf',
    email: 'penerbit@mushafnusantara.com',
    desc: 'PT Mushaf Nusantara Mandiri (Pemohon)',
    portalPath: '/publisher',
  },
  {
    role: 'SUPERADMIN',
    label: 'Super Admin',
    email: 'admin@lpmq.kemenag.go.id',
    desc: 'Administrator Sistem LPMQ',
    portalPath: '/internal',
  },
  {
    role: 'VERIFIKATOR',
    label: 'Verifikator Naskah',
    email: 'verifikator@lpmq.kemenag.go.id',
    desc: 'Pemeriksa berkas & naskah penanda',
    portalPath: '/internal',
  },
  {
    role: 'DISTRIBUTOR',
    label: 'Distributor Naskah',
    email: 'distributor@lpmq.kemenag.go.id',
    desc: 'Koordinator sidang & penugasan tim',
    portalPath: '/internal',
  },
  {
    role: 'PENTASHIH',
    label: 'Pentashih',
    email: 'pentashih@lpmq.kemenag.go.id',
    desc: 'Anggota pembaca/pentashih lafaz ayat',
    portalPath: '/internal',
  },
  {
    role: 'DOKUMENTATOR',
    label: 'Dokumentator',
    email: 'dokumentator@lpmq.kemenag.go.id',
    desc: 'Pemberkasan eksemplar pasca-STT',
    portalPath: '/internal',
  },
  {
    role: 'KEPALA_LPMQ',
    label: 'Kepala LPMQ',
    email: 'kepala@lpmq.kemenag.go.id',
    desc: 'Penetapan Surat Tanda Tashih & persetujuan',
    portalPath: '/internal',
  },
];

export const AuthContext = createContext(undefined);

export const AuthProvider = ({ children }) => {
  // User cache is never an authority for portal access. Only /auth/me or login is.
  const [currentUser, setCurrentUser] = useState(null);
  const [token, setTokenState] = useState(getAuthToken());
  const [isInitializing, setIsInitializing] = useState(Boolean(getAuthToken()));
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState(null);
  // Batas diam sebelum logout otomatis (60 menit), dikirim server saat login / /auth/me.
  const [idleMinutes, setIdleMinutes] = useState(null);

  // Sync session on mount with /api/v1/auth/me if token exists
  useEffect(() => {
    let cancelled = false;
    const initSession = async () => {
      localStorage.removeItem('lpmq_user');
      const activeToken = getAuthToken();
      if (!activeToken) {
        setIsInitializing(false);
        return;
      }

      try {
        const res = await authApi.getMe();
        if (!cancelled && getAuthToken() === activeToken && res?.data) {
          const u = res.data;
          const savedActiveRole = localStorage.getItem('lpmq_active_role');
          const userRoles = u.roles || [];
          const effectiveRole = (savedActiveRole && userRoles.includes(savedActiveRole))
            ? savedActiveRole
            : (userRoles[0] || 'PENERBIT');
          const isPemaraf = effectiveRole === 'PEMARAF'
            ? true
            : (['KEPALA_LPMQ', 'SUPERADMIN', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'PENERBIT'].includes(effectiveRole)
              ? false
              : Boolean(u.isPemaraf || (userRoles.includes('PEMARAF') && !userRoles.includes('KEPALA_LPMQ'))));

          const userObj = {
            id: u.id,
            name: u.name,
            email: u.email,
            nip: u.nip,
            profileImageFileId: u.profileImageFileId || u.profile_image_file_id || null,
            roles: userRoles,
            isPemaraf,
            role: effectiveRole,
            activeRole: effectiveRole,
            publisherId: u.publisher?.id,
            publisherName: u.publisher?.legal_name,
            publisher: u.publisher || null,
            verificationStatus: u.publisher?.verification_status || null,
          };
          setCurrentUser(userObj);
          setIdleMinutes(res.data.idle_minutes ?? null);
          localStorage.setItem('lpmq_active_role', effectiveRole);
        }
      } catch (err) {
        // Jika token tidak valid / kedaluwarsa (401 / 403), bersihkan sesi lokal
        if (!cancelled && getAuthToken() === activeToken && (err?.status === 401 || err?.status === 403)) {
          console.warn('Sesi tidak valid atau telah kedaluwarsa (401/403). Membersihkan sesi lokal.');
          logout();
        } else if (!cancelled) {
          console.warn('Gagal sinkronisasi sesi dengan server:', err?.message);
        }
      } finally {
        if (!cancelled && getAuthToken() === activeToken) setIsInitializing(false);
      }
    };

    initSession();
    return () => { cancelled = true; };
  }, []);

  const authenticateWith = async (requestFn, fallbackError) => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const response = await requestFn();
      if (response.success && response.data) {
        if (!response.data.token && response.data.status === 'NEEDS_REGISTRATION') {
          saveGoogleOnboardingState({
            onboardingToken: response.data.onboardingToken,
            profile: response.data.profile,
          });
          return {
            success: false,
            status: 'NEEDS_REGISTRATION',
            onboardingToken: response.data.onboardingToken,
            profile: response.data.profile,
          };
        }

        if (!response.data.token && response.data.status === 'REGISTRATION_STATUS') {
          clearGoogleOnboardingState();
          return {
            success: false,
            status: 'REGISTRATION_STATUS',
            registrationStatus: response.data.registrationStatus,
            registrationCode: response.data.registrationCode,
            email: response.data.email,
            reason: response.data.reason || null,
          };
        }

        const { token: receivedToken, user: u } = response.data;
        setIdleMinutes(response.data.idle_minutes ?? null);
        setAuthToken(receivedToken);
        setTokenState(receivedToken);
        setIsInitializing(false);

        const savedActiveRole = localStorage.getItem('lpmq_active_role');
        const userRoles = u.roles || [];
        const effectiveRole = (savedActiveRole && userRoles.includes(savedActiveRole))
          ? savedActiveRole
          : (userRoles[0] || 'PENERBIT');
        const isPemaraf = effectiveRole === 'PEMARAF'
          ? true
          : (['KEPALA_LPMQ', 'SUPERADMIN', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'PENERBIT'].includes(effectiveRole)
            ? false
            : Boolean(u.isPemaraf || (userRoles.includes('PEMARAF') && !userRoles.includes('KEPALA_LPMQ'))));

        const userObj = {
          id: u.id,
          name: u.name,
          email: u.email,
          nip: u.nip,
          profileImageFileId: u.profileImageFileId || u.profile_image_file_id || null,
          roles: userRoles,
          isPemaraf,
          role: effectiveRole,
          activeRole: effectiveRole,
          publisherId: u.publisher?.id || (userRoles.includes('PENERBIT') ? u.id : null),
          publisherName: u.publisher?.legal_name || (userRoles.includes('PENERBIT') ? u.name : null),
          publisher: u.publisher || null,
          verificationStatus: u.publisher?.verification_status || null,
        };

        setCurrentUser(userObj);
        // Header X-Active-Role harus sama dengan peran yang tampil; nilai sisa akun sebelumnya di browser ini
        // (mis. DISTRIBUTOR) membuat backend menolak akses Pemaraf sehingga antrean paraf tampak kosong.
        localStorage.setItem('lpmq_active_role', effectiveRole);
        localStorage.removeItem('lpmq_user');
        return { success: true, user: userObj };
      }
      throw new Error(response.message || 'Login gagal');
    } catch (err) {
      setAuthError(err.message || fallbackError);
      return { success: false, error: err.message, code: err.data?.code || err.code, data: err.data };
    } finally {
      setIsLoading(false);
    }
  };

  const login = (email, password) =>
    authenticateWith(() => authApi.login({ email, password }), 'Gagal login ke server');

  const loginWithGoogle = (credential) =>
    authenticateWith(() => authApi.loginWithGoogle(credential), 'Gagal masuk menggunakan Google');

  const registerPublisher = async (payload) => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const response = await authApi.registerPublisher(payload);
      return response;
    } catch (err) {
      setAuthError(err.message || 'Pendaftaran penerbit gagal');
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfileImage = async (profileImageFileId) => {
    const response = await authApi.updateProfileImage(profileImageFileId);
    const updatedFileId = response?.data?.profile_image_file_id || null;
    setCurrentUser((user) => user ? { ...user, profileImageFileId: updatedFileId } : user);
    return updatedFileId;
  };

  const logout = () => {
    setAuthToken(null);
    setTokenState(null);
    setIsInitializing(false);
    localStorage.removeItem('lpmq_user');
    localStorage.removeItem('lpmq_active_role');
    // Clear all registration autosave drafts (security: prevent cross-user data exposure)
    try {
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith('lpmq_registration_autosave_v'))
        .forEach((key) => sessionStorage.removeItem(key));
    } catch {
      // sessionStorage not available
    }
    setCurrentUser(null);
    setIdleMinutes(null);
  };

  // Ganti peran aktif untuk pengguna yang memiliki multi-role (Item 21)
  const switchActiveRole = (targetRole) => {
    if (currentUser?.roles?.includes(targetRole)) {
      const isPemaraf = targetRole === 'PEMARAF';
      const updatedUser = {
        ...currentUser,
        role: targetRole,
        activeRole: targetRole,
        isPemaraf,
      };
      setCurrentUser(updatedUser);
      localStorage.setItem('lpmq_active_role', targetRole);
      return true;
    }
    return false;
  };

  // Quick switch role (hanya untuk simulasi development lokal, tidak membuat user mock)
  const setRole = async (targetRole) => {
    if (!import.meta.env.DEV) {
      console.warn('Pergantian role demo dinonaktifkan di luar mode development.');
      return;
    }
    const seed = SEED_ACCOUNTS.find((s) => s.role === targetRole);
    if (seed) {
      try {
        await login(seed.email, 'password123');
      } catch (err) {
        console.error('Gagal berganti ke akun demo:', err.message);
        throw err;
      }
    }
  };

  const availableRoles = [
    'PENERBIT',
    'SUPERADMIN',
    'VERIFIKATOR',
    'DISTRIBUTOR',
    'PENTASHIH',
    'DOKUMENTATOR',
    'KEPALA_LPMQ',
    'PEMARAF',
  ];

  // Logout otomatis saat sesi didiamkan; server tetap menolak token lewat batas,
  // jadi ini hanya memberi peringatan dan membersihkan sesi lebih cepat di browser.
  const { secondsLeft, staySignedIn } = useIdleTimeout({
    idleMinutes,
    enabled: Boolean(currentUser && idleMinutes),
    onTimeout: logout,
  });

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        token,
        isAuthenticated: !!currentUser && !isInitializing,
        isInitializing,
        isLoading,
        authError,
        login,
        loginWithGoogle,
        registerPublisher,
        updateProfileImage,
        logout,
        setRole,
        switchActiveRole,
        availableRoles,
        idleMinutes,
        seedAccounts: import.meta.env.DEV ? SEED_ACCOUNTS : [],
      }}
    >
      {children}
      <SessionTimeoutDialog secondsLeft={secondsLeft} onStay={staySignedIn} onLogout={logout} />
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const useOptionalAuth = () => {
  return useContext(AuthContext) || null;
};
