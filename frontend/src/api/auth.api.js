import apiClient from './client';

export const authApi = {
  login: async (credentials) => {
    return apiClient('/auth/login', {
      method: 'POST',
      body: credentials,
    });
  },

  loginWithGoogle: async (credential) => {
    return apiClient('/auth/google', {
      method: 'POST',
      body: { credential },
    });
  },

  registerPublisher: async (payload) => {
    return apiClient('/auth/register-publisher', {
      method: 'POST',
      body: payload,
    });
  },

  getMe: async () => {
    return apiClient('/auth/me', {
      method: 'GET',
    });
  },

  // Menggeser iat token agar hitungan diam (idle) dimulai lagi dari nol.
  refreshSession: async () => {
    return apiClient('/auth/refresh', { method: 'POST', silent: true });
  },

  updateProfileImage: async (profileImageFileId) => apiClient('/auth/me/profile-image', {
    method: 'PUT',
    body: { profile_image_file_id: profileImageFileId },
  }),

  forgotPassword: async (identifier, method = 'email') => {
    return apiClient('/auth/forgot-password', {
      method: 'POST',
      body: method === 'whatsapp' ? { phone: identifier, method } : { email: identifier, method },
    });
  },

  resetPassword: async ({ token, new_password }) => {
    return apiClient('/auth/reset-password', {
      method: 'POST',
      body: { token, new_password },
    });
  },

  changePassword: async ({ current_password, new_password }) => {
    return apiClient('/auth/change-password', {
      method: 'POST',
      body: { current_password, new_password },
    });
  },
};

export default authApi;
