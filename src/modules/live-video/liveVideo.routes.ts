import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { LiveStatus, VideoStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { uploadShortVideoBuffer } from '../../lib/storage';
import { validateBody } from '../../middleware/validate';

const router = Router();

const streamSignalSchema = z.object({
  peerId: z.string().min(8).max(100),
  from: z.enum(['host', 'viewer']),
  type: z.enum(['offer', 'answer', 'candidate', 'leave']),
  payload: z.unknown().optional(),
  streamKey: z.string().optional(),
});

async function getLiveStreamSession(sessionId: string) {
  const session = await prisma.liveSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AppError('Live session not found', 404);
  if (session.status !== LiveStatus.LIVE) throw new AppError('Live stream is not active', 409);
  return session;
}

// REST signaling relay for WebRTC persisted in DB (works across Vercel serverless instances).
router.post('/live-sessions/:id/stream/signals', validateBody(streamSignalSchema), async (req, res) => {
  const session = await getLiveStreamSession(req.params.id);
  const signal = req.body as z.infer<typeof streamSignalSchema>;
  if (signal.from === 'host' && signal.streamKey !== session.streamKey) {
    throw new AppError('Invalid stream key', 403);
  }

  const item = await prisma.liveSignal.create({
    data: {
      liveSessionId: session.id,
      peerId: signal.peerId,
      from: signal.from,
      type: signal.type,
      payload: signal.payload !== undefined ? JSON.stringify(signal.payload) : null,
    },
    select: { id: true },
  });

  // Clean up stale signals older than 30 minutes opportunistically
  const cutoff = new Date(Date.now() - 30 * 60 * 1000);
  prisma.liveSignal
    .deleteMany({
      where: { liveSessionId: session.id, createdAt: { lt: cutoff } },
    })
    .catch(() => {});

  sendSuccess(res, { accepted: true, signalId: item.id }, 202);
});

router.get('/live-sessions/:id/stream/signals', async (req, res) => {
  const session = await getLiveStreamSession(req.params.id);
  const role = req.query.role === 'host' ? 'host' : 'viewer';
  const peerId = typeof req.query.peerId === 'string' ? req.query.peerId : '';
  const after = Number(req.query.after || 0);
  if (!peerId || (role !== 'host' && peerId.length > 100) || !Number.isSafeInteger(after) || after < 0) {
    throw new AppError('Invalid signaling cursor or peer ID', 400);
  }
  if (role === 'host' && req.query.streamKey !== session.streamKey) {
    throw new AppError('Invalid stream key', 403);
  }

  const rows = await prisma.liveSignal.findMany({
    where: {
      liveSessionId: session.id,
      id: { gt: after },
      from: role === 'host' ? 'viewer' : 'host',
      ...(peerId !== '*' ? { peerId } : {}),
    },
    orderBy: { id: 'asc' },
    take: 200,
  });

  const signals = rows.map((row) => ({
    id: row.id,
    peerId: row.peerId,
    from: row.from,
    type: row.type,
    payload: row.payload ? JSON.parse(row.payload) : undefined,
    createdAt: row.createdAt.getTime(),
  }));

  sendSuccess(res, signals);
});

// ==========================================
// LIVE SESSIONS
// ==========================================

const createLiveSessionSchema = z.object({
  sellerId: z.string().min(1),
  title: z.string().min(3).max(160),
  description: z.string().max(2000).optional().default(''),
  thumbnailUrl: z.string().url().optional().nullable(),
  scheduledAt: z.coerce.date().optional().nullable(),
  productIds: z.array(z.string().min(1)).optional().default([]),
});

const updateLiveSessionSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  description: z.string().max(2000).optional(),
  thumbnailUrl: z.string().url().optional().nullable(),
  scheduledAt: z.coerce.date().optional().nullable(),
  viewerCount: z.number().int().min(0).optional(),
});

const updateLiveStatusSchema = z.object({
  status: z.nativeEnum(LiveStatus),
});

const attachLiveProductSchema = z.object({
  productId: z.string().min(1),
  isPinned: z.boolean().optional().default(false),
  displayOrder: z.number().int().min(0).optional().default(0),
});

const updateLiveProductSchema = z.object({
  isPinned: z.boolean().optional(),
  displayOrder: z.number().int().min(0).optional(),
});

router.get('/live-sessions', async (req, res) => {
  const sellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId : undefined;
  const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
  const status =
    statusParam && Object.values(LiveStatus).includes(statusParam as LiveStatus)
      ? (statusParam as LiveStatus)
      : undefined;

  const sessions = await prisma.liveSession.findMany({
    where: {
      ...(sellerId ? { sellerId } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      seller: { select: { id: true, name: true, storeName: true, storeAddress: true, followerCount: true } },
      products: {
        include: { product: true },
        orderBy: [{ isPinned: 'desc' }, { displayOrder: 'asc' }],
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  sendSuccess(res, sessions);
});

router.get('/live-sessions/:id', async (req, res) => {
  const session = await prisma.liveSession.findUnique({
    where: { id: req.params.id },
    include: {
      seller: { select: { id: true, name: true, storeName: true, storeAddress: true, followerCount: true } },
      products: {
        include: { product: true },
        orderBy: [{ isPinned: 'desc' }, { displayOrder: 'asc' }],
      },
    },
  });

  if (!session) {
    throw new AppError('Live session not found', 404);
  }

  sendSuccess(res, session);
});

router.post('/live-sessions', validateBody(createLiveSessionSchema), async (req, res) => {
  const { sellerId, title, description, thumbnailUrl, scheduledAt, productIds } = req.body;

  const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  if (productIds.length > 0) {
    const ownedCount = await prisma.product.count({
      where: { id: { in: productIds }, sellerId },
    });
    if (ownedCount !== productIds.length) {
      throw new AppError('One or more products do not exist or do not belong to this seller', 400);
    }
  }

  const streamKey = `live_${crypto.randomBytes(8).toString('hex')}`;
  const playbackUrl = `https://stream.toco-demo.local/hls/${streamKey}.m3u8`;

  const session = await prisma.liveSession.create({
    data: {
      sellerId,
      title,
      description,
      thumbnailUrl: thumbnailUrl ?? null,
      scheduledAt: scheduledAt ?? null,
      streamKey,
      playbackUrl,
      products: {
        create: productIds.map((productId: string, index: number) => ({
          productId,
          displayOrder: index,
          isPinned: true,
        })),
      },
    },
    include: {
      products: { include: { product: true } },
    },
  });

  sendSuccess(res, session, 201);
});

router.patch('/live-sessions/:id', validateBody(updateLiveSessionSchema), async (req, res) => {
  const session = await prisma.liveSession.update({
    where: { id: req.params.id },
    data: req.body,
    include: {
      products: { include: { product: true } },
    },
  });

  sendSuccess(res, session);
});

router.patch('/live-sessions/:id/status', validateBody(updateLiveStatusSchema), async (req, res) => {
  const { status } = req.body as { status: LiveStatus };
  const existing = await prisma.liveSession.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    throw new AppError('Live session not found', 404);
  }

  const now = new Date();
  if (status === LiveStatus.ENDED) {
    await prisma.liveSession.delete({ where: { id: existing.id } });
    sendSuccess(res, { id: existing.id, status: LiveStatus.ENDED, deleted: true });
    return;
  }

  if (status === LiveStatus.LIVE) {
    await prisma.liveSignal.deleteMany({ where: { liveSessionId: existing.id } });
  }
  const session = await prisma.liveSession.update({
    where: { id: req.params.id },
    data: {
      status,
      ...(status === LiveStatus.LIVE && !existing.startedAt ? { startedAt: now } : {}),
    },
  });

  sendSuccess(res, session);
});

router.delete('/live-sessions/:id', async (req, res) => {
  await prisma.liveSession.delete({ where: { id: req.params.id } });
  sendSuccess(res, { deleted: true });
});

router.post(
  '/live-sessions/:id/products',
  validateBody(attachLiveProductSchema),
  async (req, res) => {
    const liveSession = await prisma.liveSession.findUnique({ where: { id: req.params.id } });
    if (!liveSession) {
      throw new AppError('Live session not found', 404);
    }

    const { productId, isPinned, displayOrder } = req.body;
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product || product.sellerId !== liveSession.sellerId) {
      throw new AppError('Product not found for this seller', 404);
    }

    const link = await prisma.liveSessionProduct.upsert({
      where: {
        liveSessionId_productId: {
          liveSessionId: liveSession.id,
          productId,
        },
      },
      update: { isPinned, displayOrder },
      create: {
        liveSessionId: liveSession.id,
        productId,
        isPinned,
        displayOrder,
      },
      include: { product: true },
    });

    sendSuccess(res, link, 201);
  }
);

const createLiveCommentSchema = z.object({
  senderName: z.string().trim().min(1).max(60).optional().default('Pembeli'),
  message: z.string().trim().min(1).max(500),
});

router.post('/live-sessions/:id/like', async (req, res) => {
  const session = await prisma.liveSession.update({
    where: { id: req.params.id },
    data: { likeCount: { increment: 1 } },
    select: { id: true, likeCount: true },
  });
  sendSuccess(res, session);
});

router.get('/live-sessions/:id/comments', async (req, res) => {
  const comments = await prisma.liveComment.findMany({
    where: { liveSessionId: req.params.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  sendSuccess(res, comments.reverse());
});

router.post(
  '/live-sessions/:id/comments',
  validateBody(createLiveCommentSchema),
  async (req, res) => {
    const liveSession = await prisma.liveSession.findUnique({ where: { id: req.params.id } });
    if (!liveSession) {
      throw new AppError('Live session not found', 404);
    }

    const comment = await prisma.liveComment.create({
      data: {
        liveSessionId: liveSession.id,
        senderName: req.body.senderName || 'Pembeli',
        message: req.body.message,
      },
    });

    sendSuccess(res, comment, 201);
  }
);

router.patch(
  '/live-sessions/:id/products/:productId',
  validateBody(updateLiveProductSchema),
  async (req, res) => {
    const updated = await prisma.liveSessionProduct.update({
      where: {
        liveSessionId_productId: {
          liveSessionId: req.params.id,
          productId: req.params.productId,
        },
      },
      data: req.body,
      include: { product: true },
    });

    sendSuccess(res, updated);
  }
);

router.delete('/live-sessions/:id/products/:productId', async (req, res) => {
  await prisma.liveSessionProduct.delete({
    where: {
      liveSessionId_productId: {
        liveSessionId: req.params.id,
        productId: req.params.productId,
      },
    },
  });

  sendSuccess(res, { deleted: true });
});

// ==========================================
// SHORT VIDEOS
// ==========================================

const uploadVideoMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB max
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new AppError('Only video files (mp4, webm, mov) are allowed', 400));
    }
  },
});

const uploadShortVideoFieldsSchema = z.object({
  sellerId: z.string().min(1),
  productId: z.string().min(1).optional().nullable(),
  affiliateProductIds: z.array(z.string().min(1)).optional().default([]),
  title: z.string().min(3).max(160),
  caption: z.string().max(1000).optional().default(''),
  durationSeconds: z.coerce.number().int().min(1).max(300).optional().default(30),
  status: z.nativeEnum(VideoStatus).optional().default(VideoStatus.PUBLISHED),
});

router.post(
  '/short-videos/upload',
  uploadVideoMiddleware.single('video'),
  async (req, res) => {
    if (!req.file) {
      throw new AppError('Video file (field: video) is required', 400);
    }

    const parsed = uploadShortVideoFieldsSchema.parse({
      ...req.body,
      productId: req.body.productId ? req.body.productId : null,
      affiliateProductIds: req.body.affiliateProductIds ? JSON.parse(req.body.affiliateProductIds) : [],
    });

    const seller = await prisma.seller.findUnique({ where: { id: parsed.sellerId } });
    if (!seller) {
      throw new AppError('Seller not found', 404);
    }

    const affiliateProductIds = Array.from(new Set([
      ...parsed.affiliateProductIds,
      ...(parsed.productId ? [parsed.productId] : []),
    ]));
    if (affiliateProductIds.length) {
      const count = await prisma.product.count({ where: { id: { in: affiliateProductIds }, sellerId: parsed.sellerId } });
      if (count !== affiliateProductIds.length) throw new AppError('One or more affiliate products do not belong to this seller', 404);
    }

    const requestOrigin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const uploaded = await uploadShortVideoBuffer({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sellerId: parsed.sellerId,
      requestOrigin,
    });

    const video = await prisma.shortVideo.create({
      data: {
        sellerId: parsed.sellerId,
        productId: affiliateProductIds[0] ?? null,
        affiliateProductIds: JSON.stringify(affiliateProductIds),
        title: parsed.title,
        caption: parsed.caption,
        videoUrl: uploaded.publicUrl,
        durationSeconds: parsed.durationSeconds,
        status: parsed.status,
      },
      include: { product: true },
    });

    sendSuccess(res, { ...video, storage: uploaded.storage }, 201);
  }
);

const createShortVideoSchema = z.object({
  sellerId: z.string().min(1),
  productId: z.string().min(1).optional().nullable(),
  affiliateProductIds: z.array(z.string().min(1)).optional().default([]),
  title: z.string().min(3).max(160),
  caption: z.string().max(1000).optional().default(''),
  videoUrl: z.string().url(),
  thumbnailUrl: z.string().url().optional().nullable(),
  durationSeconds: z.number().int().min(1).max(300).optional().default(30),
  status: z.nativeEnum(VideoStatus).optional().default(VideoStatus.DRAFT),
});

const updateShortVideoSchema = createShortVideoSchema
  .omit({ sellerId: true })
  .partial()
  .extend({
    viewCount: z.number().int().min(0).optional(),
    likeCount: z.number().int().min(0).optional(),
  });

router.get('/short-videos', async (req, res) => {
  const sellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId : undefined;
  const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
  const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
  const status =
    statusParam && Object.values(VideoStatus).includes(statusParam as VideoStatus)
      ? (statusParam as VideoStatus)
      : undefined;

  const videos = await prisma.shortVideo.findMany({
    where: {
      ...(sellerId ? { sellerId } : {}),
      ...(productId ? { productId } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      seller: { select: { id: true, name: true, storeName: true, storeAddress: true } },
      product: { select: { id: true, title: true, price: true, imageUrl: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const enriched = await Promise.all(videos.map(async (video) => {
    let affiliateProductIds: string[] = [];
    try { affiliateProductIds = JSON.parse(video.affiliateProductIds || '[]'); } catch { affiliateProductIds = video.productId ? [video.productId] : []; }
    const affiliateProducts = affiliateProductIds.length
      ? await prisma.product.findMany({ where: { id: { in: affiliateProductIds } }, select: { id: true, title: true, price: true, imageUrl: true, category: true } })
      : [];
    return { ...video, affiliateProductIds, affiliateProducts };
  }));

  sendSuccess(res, enriched);
});

router.get('/short-videos/:id', async (req, res) => {
  const video = await prisma.shortVideo.findUnique({
    where: { id: req.params.id },
    include: {
      seller: { select: { id: true, name: true, storeName: true, storeAddress: true } },
      product: true,
    },
  });

  if (!video) {
    throw new AppError('Short video not found', 404);
  }

  let affiliateProductIds: string[] = [];
  try { affiliateProductIds = JSON.parse(video.affiliateProductIds || '[]'); } catch { affiliateProductIds = video.productId ? [video.productId] : []; }
  const affiliateProducts = affiliateProductIds.length
    ? await prisma.product.findMany({ where: { id: { in: affiliateProductIds } } })
    : [];
  sendSuccess(res, { ...video, affiliateProductIds, affiliateProducts });
});

router.post('/short-videos', validateBody(createShortVideoSchema), async (req, res) => {
  const { sellerId, productId } = req.body;
  const affiliateProductIds = Array.from(new Set([...(req.body.affiliateProductIds || []), ...(productId ? [productId] : [])]));

  const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  if (affiliateProductIds.length) {
    const count = await prisma.product.count({ where: { id: { in: affiliateProductIds }, sellerId } });
    if (count !== affiliateProductIds.length) throw new AppError('One or more affiliate products do not belong to this seller', 404);
  }

  const video = await prisma.shortVideo.create({
    data: { ...req.body, productId: affiliateProductIds[0] ?? null, affiliateProductIds: JSON.stringify(affiliateProductIds) },
    include: { product: true },
  });

  sendSuccess(res, video, 201);
});

router.patch('/short-videos/:id', validateBody(updateShortVideoSchema), async (req, res) => {
  const existing = await prisma.shortVideo.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    throw new AppError('Short video not found', 404);
  }

  const affiliateProductIds = req.body.affiliateProductIds
    ? Array.from(new Set([...(req.body.affiliateProductIds || []), ...(req.body.productId ? [req.body.productId] : [])]))
    : req.body.productId === undefined
      ? JSON.parse(existing.affiliateProductIds || '[]')
      : req.body.productId ? [req.body.productId] : [];
  if (affiliateProductIds.length) {
    const count = await prisma.product.count({ where: { id: { in: affiliateProductIds }, sellerId: existing.sellerId } });
    if (count !== affiliateProductIds.length) throw new AppError('One or more affiliate products do not belong to this seller', 404);
  }

  const video = await prisma.shortVideo.update({
    where: { id: req.params.id },
    data: { ...req.body, productId: affiliateProductIds[0] ?? null, affiliateProductIds: JSON.stringify(affiliateProductIds) },
    include: { product: true },
  });

  sendSuccess(res, video);
});

router.post('/short-videos/:id/like', async (req, res) => {
  const video = await prisma.shortVideo.update({
    where: { id: req.params.id },
    data: { likeCount: { increment: 1 } },
  });
  sendSuccess(res, video);
});

router.delete('/short-videos/:id', async (req, res) => {
  await prisma.shortVideo.delete({ where: { id: req.params.id } });
  sendSuccess(res, { deleted: true });
});

export const liveVideoRouter = router;
