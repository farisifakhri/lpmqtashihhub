import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import authService from '../services/auth.service.js';

export const login = async (req, res, next) => {
  try {
    const result = await authService.login({
      email: req.body.email,
      password: req.body.password,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'Login berhasil.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const loginWithGoogle = async (req, res, next) => {
  try {
    const result = await authService.loginWithGoogle({
      credential: req.body.credential,
      req,
    });

    let message = 'Login berhasil.';
    if (result?.status === 'NEEDS_REGISTRATION') {
      message = 'Akun Google terverifikasi. Silakan lengkapi pendaftaran akun penerbit.';
    } else if (result?.status === 'REGISTRATION_STATUS') {
      message = 'Permohonan pendaftaran penerbit ditemukan.';
    }

    res.status(200).json({
      success: true,
      message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const registerPublisher = async (req, res, next) => {
  try {
    const result = await authService.registerPublisher(req.body, req);

    res.status(201).json({
      success: true,
      message: 'Pendaftaran penerbit berhasil.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      // Klien menerima role identitas (PEMARAF tetap PEMARAF), bukan role hak akses server
      // idleMinutes dipakai klien untuk menghitung mundur logout otomatis.
      data: { ...req.user, roles: req.user.identityRoles || req.user.roles, idle_minutes: req.user.idleMinutes },
    });
  } catch (error) {
    next(error);
  }
};

// Memperpanjang sesi saat pengguna masih beraktivitas: token baru menggeser iat,
// sehingga hitungan diam (idle) di authenticate dimulai lagi dari nol.
export const refreshSession = async (req, res, next) => {
  try {
    const token = jwt.sign(
      {
        userId: req.user.id,
        email: req.user.email,
        roles: req.user.roles,
        publisherId: req.user.publisherId,
        type: 'access',
      },
      ENV.JWT_SECRET,
      { expiresIn: ENV.JWT_EXPIRES_IN }
    );
    res.status(200).json({ success: true, data: { token, idle_minutes: req.user.idleMinutes } });
  } catch (error) {
    next(error);
  }
};

export const updateProfileImage = async (req, res, next) => {
  try {
    const result = await authService.updateMyProfileImage(req.body.profile_image_file_id, req.user, req);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const result = await authService.forgotPassword({
      email: req.body.email,
      phone: req.body.phone,
      method: req.body.method,
      req,
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const result = await authService.resetPassword({
      token: req.body.token,
      new_password: req.body.new_password,
      req,
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export const changePassword = async (req, res, next) => {
  try {
    const result = await authService.changePassword({
      user: req.user,
      current_password: req.body.current_password,
      new_password: req.body.new_password,
      req,
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

export default { login, loginWithGoogle, registerPublisher, getMe, refreshSession, updateProfileImage, forgotPassword, resetPassword, changePassword };
