import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { validateBody } from '../../middleware/validate';

const router = Router();

const createSellerSchema = z.object({
  name: z.string().min(2).max(100),
  storeName: z.string().min(2).max(120),
  email: z.string().email(),
});

const createProductSchema = z.object({
  sellerId: z.string().min(1),
  title: z.string().min(2).max(200),
  description: z.string().max(4000).optional().default(''),
  price: z.number().int().positive(),
  stock: z.number().int().min(0).optional().default(0),
  category: z.string().min(1).max(80).optional().default('Umum'),
  imageUrl: z.string().url().optional().nullable(),
});

const updateProductSchema = createProductSchema.omit({ sellerId: true }).partial();

// Sellers
router.get('/sellers', async (_req, res) => {
  const sellers = await prisma.seller.findMany({
    orderBy: { createdAt: 'desc' },
  });
  sendSuccess(res, sellers);
});

router.post('/sellers', validateBody(createSellerSchema), async (req, res) => {
  const seller = await prisma.seller.create({
    data: req.body,
  });
  sendSuccess(res, seller, 201);
});

const followSellerSchema = z.object({
  followerKey: z.string().trim().min(1).max(120),
});

router.get('/sellers/:id/follow-status', async (req, res) => {
  const followerKey =
    typeof req.query.followerKey === 'string' ? req.query.followerKey.trim() : '';

  const seller = await prisma.seller.findUnique({
    where: { id: req.params.id },
    select: { id: true, name: true, storeName: true, followerCount: true },
  });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  let isFollowing = false;
  if (followerKey) {
    const existing = await prisma.sellerFollow.findUnique({
      where: {
        sellerId_followerKey: {
          sellerId: seller.id,
          followerKey,
        },
      },
    });
    isFollowing = Boolean(existing);
  }

  sendSuccess(res, { ...seller, isFollowing });
});

router.post('/sellers/:id/follow', validateBody(followSellerSchema), async (req, res) => {
  const { followerKey } = req.body as { followerKey: string };
  const seller = await prisma.seller.findUnique({ where: { id: req.params.id } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.sellerFollow.findUnique({
      where: {
        sellerId_followerKey: {
          sellerId: seller.id,
          followerKey,
        },
      },
    });

    if (existing) {
      return {
        sellerId: seller.id,
        storeName: seller.storeName,
        followerCount: seller.followerCount,
        isFollowing: true,
      };
    }

    await tx.sellerFollow.create({
      data: {
        sellerId: seller.id,
        followerKey,
      },
    });

    const updatedSeller = await tx.seller.update({
      where: { id: seller.id },
      data: { followerCount: { increment: 1 } },
      select: { id: true, storeName: true, followerCount: true },
    });

    return {
      sellerId: updatedSeller.id,
      storeName: updatedSeller.storeName,
      followerCount: updatedSeller.followerCount,
      isFollowing: true,
    };
  });

  sendSuccess(res, result, 201);
});

router.delete('/sellers/:id/follow', async (req, res) => {
  const followerKey =
    (typeof req.body?.followerKey === 'string' && req.body.followerKey.trim()) ||
    (typeof req.query.followerKey === 'string' && req.query.followerKey.trim()) ||
    '';

  if (!followerKey) {
    throw new AppError('followerKey is required', 400);
  }

  const seller = await prisma.seller.findUnique({ where: { id: req.params.id } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  const result = await prisma.$transaction(async (tx) => {
    const deleted = await tx.sellerFollow.deleteMany({
      where: {
        sellerId: seller.id,
        followerKey,
      },
    });

    if (deleted.count > 0 && seller.followerCount > 0) {
      const updatedSeller = await tx.seller.update({
        where: { id: seller.id },
        data: { followerCount: { decrement: 1 } },
        select: { id: true, storeName: true, followerCount: true },
      });
      return {
        sellerId: updatedSeller.id,
        storeName: updatedSeller.storeName,
        followerCount: updatedSeller.followerCount,
        isFollowing: false,
      };
    }

    return {
      sellerId: seller.id,
      storeName: seller.storeName,
      followerCount: seller.followerCount,
      isFollowing: false,
    };
  });

  sendSuccess(res, result);
});

// Products
router.get('/products', async (req, res) => {
  const sellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId : undefined;
  const products = await prisma.product.findMany({
    where: sellerId ? { sellerId } : undefined,
    orderBy: { createdAt: 'desc' },
  });
  sendSuccess(res, products);
});

router.get('/products/:id', async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
  });
  if (!product) {
    throw new AppError('Product not found', 404);
  }
  sendSuccess(res, product);
});

router.post('/products', validateBody(createProductSchema), async (req, res) => {
  const seller = await prisma.seller.findUnique({ where: { id: req.body.sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }
  const product = await prisma.product.create({
    data: req.body,
  });
  sendSuccess(res, product, 201);
});

router.patch('/products/:id', validateBody(updateProductSchema), async (req, res) => {
  const product = await prisma.product.update({
    where: { id: req.params.id },
    data: req.body,
  });
  sendSuccess(res, product);
});

router.delete('/products/:id', async (req, res) => {
  await prisma.product.delete({ where: { id: req.params.id } });
  sendSuccess(res, { deleted: true });
});

export const catalogRouter = router;
