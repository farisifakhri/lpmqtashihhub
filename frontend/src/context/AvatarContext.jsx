import React, { createContext, useContext, useEffect, useState } from 'react';
import { useOptionalAuth } from '@/features/auth/AuthContext';

const AvatarContext = createContext({
  avatarId: null,
  setAvatarId: () => {},
});

const STORAGE_KEY = 'lpmq_user_avatar';
const getUserStorageKey = (userId) => `${STORAGE_KEY}:${userId}`;

export const AvatarProvider = ({ children }) => {
  const currentUser = useOptionalAuth()?.currentUser;
  const userId = currentUser?.id || null;
  const [avatarState, setAvatarState] = useState({ userId: null, avatarId: null });
  const avatarId = avatarState.userId === userId ? avatarState.avatarId : null;

  useEffect(() => {
    if (!userId) {
      setAvatarState({ userId: null, avatarId: null });
      return;
    }

    try {
      const userKey = getUserStorageKey(userId);
      const savedAvatar = localStorage.getItem(userKey);
      if (savedAvatar) {
        setAvatarState({ userId, avatarId: savedAvatar });
        return;
      }

      // Migrate the previous browser-wide preference to the first signed-in account.
      const legacyAvatar = localStorage.getItem(STORAGE_KEY);
      setAvatarState({ userId, avatarId: legacyAvatar || null });
      if (legacyAvatar) localStorage.setItem(userKey, legacyAvatar);
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      setAvatarState({ userId, avatarId: null });
    }
  }, [userId]);

  const setAvatarId = (newId) => {
    setAvatarState({ userId, avatarId: newId });
    try {
      if (!userId) return;
      const userKey = getUserStorageKey(userId);
      if (newId) {
        localStorage.setItem(userKey, newId);
      } else {
        localStorage.removeItem(userKey);
      }
    } catch {
      // ignore
    }
  };

  return (
    <AvatarContext.Provider value={{ avatarId, setAvatarId }}>
      {children}
    </AvatarContext.Provider>
  );
};

export const useAvatar = () => useContext(AvatarContext);

