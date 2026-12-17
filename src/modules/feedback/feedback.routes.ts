import { NextFunction, Request, Response, Router } from 'express';
import { FeedbackStatus } from '@prisma/client';
import { z } from 'zod';
import { verifyAuthToken } from '../../lib/auth';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { validateBody } from '../../middleware/validate';

const router = Router();

const createFeedbackSchema = z.object({
  userId: z.string().min(1).optional().nullable(),
  senderName: z.string().trim().max(80).optional().default('Anonim'),
  category: z.string().trim().min(2).max(60).optional().default('Saran Fitur'),
  rating: z.coerce.number().int().min(1).max(5).optional().default(5),
  message: z.string().trim().min(5).max(2000),
});

const updateFeedbackStatusSchema = z.object({
  status: z.nativeEnum(FeedbackStatus),
});

async function requireAdmin(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.header('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (bearerToken) {
    const payload = verifyAuthToken(bearerToken);
    if (payload && payload.role === 'ADMIN') {
      const admin = await prisma.admin.findUnique({
        where: { id: payload.sub },
        select: { id: true, isActive: true },
      });
      if (admin && admin.isActive) {
        next();
        return;
      }
    }
  }

  // Optional fallback via x-admin-key if configured in .env
  const configuredKey = process.env.ADMIN_KEY?.trim();
  const providedKey = req.header('x-admin-key')?.trim();
  if (configuredKey && providedKey && providedKey === configuredKey) {
    next();
    return;
  }

  throw new AppError('Akses ditolak: silakan login sebagai Admin.', 401);
}

// Public / User: submit feedback/suggestion
router.post('/feedback', validateBody(createFeedbackSchema), async (req, res) => {
  const { userId, senderName, category, rating, message } = req.body;
  const feedback = await prisma.feedback.create({
    data: {
      userId: userId ?? null,
      senderName: senderName || 'Anonim',
      category,
      rating,
      message,
    },
  });

  sendSuccess(
    res,
    {
      id: feedback.id,
      status: feedback.status,
      submitted: true,
      message: 'Terima kasih! Saran kamu sudah diterima dan hanya dapat dilihat oleh Admin.',
    },
    201
  );
});

// Public: Check status of a specific feedback by its tracking ID (no list exposed)
router.get('/feedback/status/:id', async (req, res) => {
  const feedback = await prisma.feedback.findUnique({
    where: { id: req.params.id },
    select: {
      id: true,
      category: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!feedback) {
    throw new AppError('Kode saran tidak ditemukan.', 404);
  }

  sendSuccess(res, feedback);
});

// Admin-only: List all feedback
router.get('/feedback', requireAdmin, async (req, res) => {
  const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
  const status =
    statusParam && Object.values(FeedbackStatus).includes(statusParam as FeedbackStatus)
      ? (statusParam as FeedbackStatus)
      : undefined;

  const list = await prisma.feedback.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: 'desc' },
  });

  sendSuccess(res, list);
});

// Admin-only: Update feedback status
router.patch(
  '/feedback/:id',
  requireAdmin,
  validateBody(updateFeedbackStatusSchema),
  async (req, res) => {
    const updated = await prisma.feedback.update({
      where: { id: req.params.id },
      data: { status: req.body.status },
    });
    sendSuccess(res, updated);
  }
);

// Admin-only: Delete feedback
router.delete('/feedback/:id', requireAdmin, async (req, res) => {
  const deleted = await prisma.feedback.deleteMany({
    where: { id: req.params.id },
  });
  if (deleted.count === 0) {
    throw new AppError('Feedback not found', 404);
  }
  sendSuccess(res, { deleted: true });
});

export const feedbackRouter = router;
