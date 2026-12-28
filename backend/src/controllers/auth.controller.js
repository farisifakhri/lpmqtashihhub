import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import authService from '../services/auth.service.js';
import * as twoFactorService from '../services/two-factor.service.js';

export const login = async (req, res, next) => {
  try {
    const result = await authService.login({
      email: req.body.email,
      password: req.body.password,
      code: req.body.code,
      req,
    });

    res.status(200).json({
      success: true,
      message: result.two_factor_required ? 'Masukkan kode dari aplikasi autentikator.' : 'Login berhasil.',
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

const twoFactorAction = (fn) => async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await fn(req) });
  } catch (error) {
    next(error);
  }
};

export const getTwoFactor = twoFactorAction((req) => twoFactorService.getTwoFactorStatus(req.user));
export const setupTwoFactor = twoFactorAction((req) => twoFactorService.setupTwoFactor(req.user));
export const enableTwoFactor = twoFactorAction((req) => twoFactorService.enableTwoFactor(req.user, req.body.code, req));
export const disableTwoFactor = twoFactorAction((req) => twoFactorService.disableTwoFactor(req.user, req.body, req));

export default { getTwoFactor, setupTwoFactor, enableTwoFactor, disableTwoFactor, login, getMe, refreshSession, updateProfileImage, forgotPassword, resetPassword, changePassword };
