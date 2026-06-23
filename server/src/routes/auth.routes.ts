import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  sendCodeSchema,
  verifyCodeSchema,
  registerSchema,
  loginSchema,
  refreshSchema,
  deleteAccountByPhoneSchema,
} from '../validators/auth.schema';
import * as authService from '../services/auth.service';
import { getClientIp } from '../utils/geo';

const router = Router();

// POST /api/auth/send-code - Send verification code
router.post(
  '/send-code',
  validate(sendCodeSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { phone, type } = req.body;
      await authService.sendVerificationCode(phone, type);

      res.json({
        success: true,
        data: { message: 'Verification code sent' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/auth/verify-code - Verify code
router.post(
  '/verify-code',
  validate(verifyCodeSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { phone, code, type } = req.body;
      const result = await authService.verifyCode(phone, code, type);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/auth/register - Register new account
router.post(
  '/register',
  validate(registerSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { phone, password, nickname, gpsCountry } = req.body;
      const clientIp = getClientIp(req);
      const result = await authService.register(phone, password, nickname, clientIp, gpsCountry);

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/auth/login - Login
router.post(
  '/login',
  validate(loginSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { phone, password } = req.body;
      const result = await authService.login(phone, password);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/auth/refresh - Refresh tokens
router.post(
  '/refresh',
  validate(refreshSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { refreshToken } = req.body;
      const result = await authService.refreshSession(refreshToken);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/auth/delete-account-by-phone - Delete account after phone verification
router.delete(
  '/delete-account-by-phone',
  validate(deleteAccountByPhoneSchema),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { phone } = req.body;
      await authService.deleteAccountByVerifiedPhone(phone);
      res.json({
        success: true,
        data: { message: 'Account deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/auth/reset-account - Dev only: reset account by phone
router.delete(
  '/reset-account',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ success: false, error: { message: 'Not available in production' } });
    }
    try {
      const { phone } = req.body;
      if (!phone) {
        return res.status(400).json({ success: false, error: { message: 'Phone is required' } });
      }
      await authService.resetAccount(phone);
      res.json({ success: true, data: { message: 'Account reset successfully' } });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
