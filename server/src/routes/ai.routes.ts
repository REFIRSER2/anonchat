import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import * as aiService from '../services/ai.service';

const router = Router();

// ─── Provider Settings ─────────────────────────────────

// GET /api/ai/providers - Get my AI provider settings
router.get(
  '/providers',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const settings = await aiService.getProviderSettings(req.userId!);
      // Strip sensitive config fields (apiKey) from response
      const safeSettings = settings.map((s) => ({
        ...s,
        config: {
          ...(s.config as any),
          apiKey: (s.config as any).apiKey ? '********' : undefined,
          chatgptRefreshToken: undefined, // Never expose refresh token to client
        },
      }));
      res.json({ success: true, data: safeSettings });
    } catch (error) {
      next(error);
    }
  },
);

// PUT /api/ai/providers/:provider - Upsert AI provider setting
router.put(
  '/providers/:provider',
  authenticate,
  validate(
    z.object({
      name: z.string().min(1).max(100),
      config: z.object({
        authMethod: z.enum(['api-key', 'chatgpt-oauth']).optional(),
        apiKey: z.string().optional(),
        baseUrl: z.string().url().optional(),
        gatewayUrl: z.string().optional(),
        model: z.string().optional(),
      }),
      isActive: z.boolean().optional(),
    }),
  ),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const provider = req.params.provider;
      if (!['openai', 'openclaw'].includes(provider)) {
        return res.status(400).json({
          success: false,
          error: { message: 'Unsupported provider. Use "openai" or "openclaw".' },
        });
      }

      // Preserve existing OAuth fields that are managed by the /oauth/* routes.
      // The Zod schema intentionally strips sensitive OAuth fields (manual tokens,
      // session cookies, connected email) so the client can't tamper with them.
      // But we must preserve them when the user just changes model or other settings.
      const existing = await aiService.getProviderSettings(req.userId!);
      const existingSetting = existing.find((s) => s.provider === provider);
      const existingConfig = (existingSetting?.config as any) || {};

      const OAUTH_FIELDS = [
        'chatgptRefreshToken',
        'chatgptTokenExpiresAt',
        'chatgptConnectedEmail',
      ] as const;

      const mergedConfig = { ...req.body.config };
      if (mergedConfig.authMethod === 'chatgpt-oauth') {
        for (const field of OAUTH_FIELDS) {
          if (existingConfig[field] && !(field in mergedConfig)) {
            mergedConfig[field] = existingConfig[field];
          }
        }
      }

      const setting = await aiService.upsertProviderSetting(
        req.userId!,
        provider,
        { ...req.body, config: mergedConfig },
      );

      res.json({ success: true, data: setting });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/ai/providers/:provider - Delete AI provider setting
router.delete(
  '/providers/:provider',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await aiService.deleteProviderSetting(req.userId!, req.params.provider);
      res.json({ success: true, data: { message: 'Provider setting deleted' } });
    } catch (error) {
      next(error);
    }
  },
);

// ─── Conversations ─────────────────────────────────────

// GET /api/ai/conversations - List conversations
router.get(
  '/conversations',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await aiService.getConversations(
        req.userId!,
        req.query.cursor as string | undefined,
        req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
      );
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/ai/conversations - Create conversation
router.post(
  '/conversations',
  authenticate,
  validate(
    z.object({
      provider: z.enum(['openai', 'openclaw']),
      title: z.string().min(1).max(200),
      model: z.string().max(100).optional(),
    }),
  ),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const conversation = await aiService.createConversation(
        req.userId!,
        req.body,
      );
      res.status(201).json({ success: true, data: conversation });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/ai/conversations/:id - Get conversation
router.get(
  '/conversations/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const conversation = await aiService.getConversation(
        req.userId!,
        req.params.id,
      );
      res.json({ success: true, data: conversation });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/ai/conversations/:id - Update conversation title
router.patch(
  '/conversations/:id',
  authenticate,
  validate(z.object({ title: z.string().min(1).max(200) })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const conversation = await aiService.updateConversationTitle(
        req.userId!,
        req.params.id,
        req.body.title,
      );
      res.json({ success: true, data: conversation });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/ai/conversations/:id - Delete conversation
router.delete(
  '/conversations/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await aiService.deleteConversation(req.userId!, req.params.id);
      res.json({ success: true, data: { message: 'Conversation deleted' } });
    } catch (error) {
      next(error);
    }
  },
);

// ─── Messages ──────────────────────────────────────────

// GET /api/ai/conversations/:id/messages - Get messages
router.get(
  '/conversations/:id/messages',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await aiService.getMessages(
        req.userId!,
        req.params.id,
        req.query.cursor as string | undefined,
        req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
      );
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
);

// ─── Chat ──────────────────────────────────────────────

// POST /api/ai/conversations/:id/chat - Send message and get AI response
router.post(
  '/conversations/:id/chat',
  authenticate,
  validate(z.object({ message: z.string().min(1).max(10000) })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await aiService.chatCompletion(
        req.userId!,
        req.params.id,
        req.body.message,
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/ai/conversations/:id/chat/stream - Send message with streaming response
router.post(
  '/conversations/:id/chat/stream',
  authenticate,
  validate(z.object({ message: z.string().min(1).max(10000) })),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      // Set up SSE (Server-Sent Events) for streaming
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      // Track client disconnection to avoid writing to dead sockets
      let clientDisconnected = false;
      res.on('close', () => { clientDisconnected = true; });
      res.on('error', () => { clientDisconnected = true; });

      const safeWrite = (data: string) => {
        if (clientDisconnected || res.writableEnded) return;
        try { res.write(data); } catch { clientDisconnected = true; }
      };

      await aiService.chatCompletionStream(
        req.userId!,
        req.params.id,
        req.body.message,
        // onChunk
        (chunk: string) => {
          safeWrite(`data: ${JSON.stringify({ type: 'chunk', content: chunk })}\n\n`);
        },
        // onDone
        (fullContent: string, model: string | null) => {
          safeWrite(`data: ${JSON.stringify({ type: 'done', content: fullContent, model })}\n\n`);
          if (!clientDisconnected && !res.writableEnded) res.end();
        },
        // onError
        (error: string) => {
          safeWrite(`data: ${JSON.stringify({ type: 'error', error })}\n\n`);
          if (!clientDisconnected && !res.writableEnded) res.end();
        },
      );
    } catch (error) {
      if (!res.headersSent) {
        next(error);
      }
    }
  },
);

// ─── ChatGPT OAuth (PKCE) ───────────────────────────────

// POST /api/ai/oauth/chatgpt/start - Start OAuth PKCE flow (returns auth URL)
router.post(
  '/oauth/chatgpt/start',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = aiService.chatgptOAuthStart(req.userId!);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/ai/oauth/chatgpt/callback - Complete OAuth PKCE flow (exchange code)
router.post(
  '/oauth/chatgpt/callback',
  authenticate,
  validate(
    z.object({
      code: z.string().min(1),
    }),
  ),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await aiService.chatgptOAuthCallback(
        req.userId!,
        req.body.code,
      );
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/ai/oauth/chatgpt/status - Check ChatGPT OAuth connection status
router.get(
  '/oauth/chatgpt/status',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const status = await aiService.chatgptOAuthStatus(req.userId!);
      res.json({ success: true, data: status });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/ai/oauth/chatgpt/disconnect - Disconnect ChatGPT account
router.delete(
  '/oauth/chatgpt/disconnect',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await aiService.chatgptOAuthDisconnect(req.userId!);
      res.json({ success: true, data: { message: 'ChatGPT 계정 연결이 해제되었습니다' } });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
