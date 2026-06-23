import { Router } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { uploadLimiter } from '../middleware/rate-limit.middleware';
import * as mediaService from '../services/media.service';

const router = Router();

const presignedUrlSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileType: z.string().min(1),
  fileSize: z.number().int().positive().max(500 * 1024 * 1024),
  purpose: z.string().optional(),
  roomId: z.string().uuid().optional(),
});

router.post(
  '/presigned-url',
  authenticate,
  uploadLimiter,
  validate(presignedUrlSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const { fileName, fileType, fileSize, purpose, roomId } = req.body;
      const result = await mediaService.getPresignedUrl(
        req.userId!,
        fileName,
        fileType,
        fileSize,
        purpose,
        roomId
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

// NOTE: The local upload PUT handler is registered in app.ts BEFORE body
// parsers to avoid express.json() / express.urlencoded() consuming the raw
// binary stream.  Do NOT add a duplicate handler here.

export default router;
