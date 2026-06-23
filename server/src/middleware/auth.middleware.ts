import { Request, Response, NextFunction } from 'express';
import { Socket } from 'socket.io';
import { verifyToken } from '../utils/jwt';
import { AppError } from './error.middleware';
import { getActiveBan } from '../services/admin.service';

export interface AuthRequest extends Request {
  userId?: string;
  params: Record<string, string>;
}

export function authenticate(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'SESSION_EXPIRED', 'Authentication required');
    }

    const token = authHeader.substring(7);
    const payload = verifyToken(token);

    req.userId = payload.userId;

    // Check for full_ban - reject if user is fully banned
    // Skip ban check for ban-related endpoints so users can see their own bans
    const path = req.originalUrl || req.url;
    const skipBanCheck = path.includes('/users/me/active-bans') ||
                         path.includes('/sanctions/') ||
                         path.includes('/auth/');
    if (!skipBanCheck) {
      getActiveBan(payload.userId, ['full_ban']).then((ban) => {
        if (ban) {
          const expiryMsg = ban.expiresAt
            ? ` (만료: ${new Date(ban.expiresAt).toLocaleString('ko-KR')})`
            : ' (영구)';
          next(new AppError(403, 'USER_BANNED', `계정이 정지되었습니다${expiryMsg}`));
        } else {
          next();
        }
      }).catch(() => {
        // If ban check fails, allow the request to proceed
        next();
      });
      return;
    }

    next();
  } catch (error) {
    if (error instanceof AppError) {
      next(error);
      return;
    }

    const message = error instanceof Error ? error.message : 'Authentication failed';

    if (message === 'TOKEN_EXPIRED') {
      next(new AppError(401, 'SESSION_EXPIRED', 'Access token has expired'));
      return;
    }

    next(new AppError(401, 'INVALID_TOKEN', 'Invalid access token'));
  }
}

export function authenticateSocket(
  socket: Socket,
  next: (err?: Error) => void
): void {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace('Bearer ', '');

    if (!token) {
      next(new Error('SESSION_EXPIRED'));
      return;
    }

    const payload = verifyToken(token);
    socket.data.userId = payload.userId;
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication failed';

    if (message === 'TOKEN_EXPIRED') {
      next(new Error('SESSION_EXPIRED'));
      return;
    }

    next(new Error('INVALID_TOKEN'));
  }
}
