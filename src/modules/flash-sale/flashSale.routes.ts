import { Router } from 'express';
import { FlashSaleStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { validateBody } from '../../middleware/validate';

const router = Router();

const flashSaleItemInputSchema = z.object({
  productId: z.string().min(1),
  promoPrice: z.number().int().positive(),
  quota: z.number().int().positive(),
  maxPerBuyer: z.number().int().positive().optional().default(1),
});

const createFlashSaleSchema = z.object({
  sellerId: z.string().min(1),
  title: z.string().min(3).max(160),
  description: z.string().max(2000).optional().default(''),
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  status: z.nativeEnum(FlashSaleStatus).optional().default(FlashSaleStatus.DRAFT),
  items: z.array(flashSaleItemInputSchema).optional().default([]),
});

const updateFlashSaleSchema = z.object({
  title: z.string().min(3).max(160).optional(),
  description: z.string().max(2000).optional(),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
  status: z.nativeEnum(FlashSaleStatus).optional(),
});

const updateFlashSaleItemSchema = z.object({
  promoPrice: z.number().int().positive().optional(),
  quota: z.number().int().positive().optional(),
  maxPerBuyer: z.number().int().positive().optional(),
});

const claimFlashSaleItemSchema = z.object({
  quantity: z.number().int().positive().optional().default(1),
});

async function validateFlashSaleItemRules(
  sellerId: string,
  productId: string,
  promoPrice: number,
  quota: number
) {
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || product.sellerId !== sellerId) {
    throw new AppError(`Product ${productId} not found for this seller`, 404);
  }
  if (promoPrice >= product.price) {
    throw new AppError(
      `Promo price (${promoPrice}) must be lower than normal price (${product.price})`,
      400
    );
  }
  if (quota > product.stock) {
    throw new AppError(
      `Flash sale quota (${quota}) cannot exceed product stock (${product.stock})`,
      400
    );
  }
  return product;
}

router.get('/flash-sales', async (req, res) => {
  const sellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId : undefined;
  const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
  const status =
    statusParam && Object.values(FlashSaleStatus).includes(statusParam as FlashSaleStatus)
      ? (statusParam as FlashSaleStatus)
      : undefined;

  const campaigns = await prisma.flashSale.findMany({
    where: {
      ...(sellerId ? { sellerId } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      items: {
        include: { product: true },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { startAt: 'desc' },
  });

  sendSuccess(res, campaigns);
});

router.get('/flash-sales/:id', async (req, res) => {
  const campaign = await prisma.flashSale.findUnique({
    where: { id: req.params.id },
    include: {
      seller: { select: { id: true, name: true, storeName: true } },
      items: {
        include: { product: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!campaign) {
    throw new AppError('Flash sale campaign not found', 404);
  }

  sendSuccess(res, campaign);
});

router.post('/flash-sales', validateBody(createFlashSaleSchema), async (req, res) => {
  const { sellerId, title, description, startAt, endAt, status, items } = req.body;

  if (endAt <= startAt) {
    throw new AppError('endAt must be after startAt', 400);
  }

  const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  for (const item of items) {
    await validateFlashSaleItemRules(sellerId, item.productId, item.promoPrice, item.quota);
  }

  const campaign = await prisma.flashSale.create({
    data: {
      sellerId,
      title,
      description,
      startAt,
      endAt,
      status,
      items: {
        create: items,
      },
    },
    include: {
      items: { include: { product: true } },
    },
  });

  sendSuccess(res, campaign, 201);
});

router.patch('/flash-sales/:id', validateBody(updateFlashSaleSchema), async (req, res) => {
  const existing = await prisma.flashSale.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    throw new AppError('Flash sale campaign not found', 404);
  }

  const nextStart = req.body.startAt ?? existing.startAt;
  const nextEnd = req.body.endAt ?? existing.endAt;
  if (nextEnd <= nextStart) {
    throw new AppError('endAt must be after startAt', 400);
  }

  const campaign = await prisma.flashSale.update({
    where: { id: req.params.id },
    data: req.body,
    include: {
      items: { include: { product: true } },
    },
  });

  sendSuccess(res, campaign);
});

router.delete('/flash-sales/:id', async (req, res) => {
  await prisma.flashSale.delete({ where: { id: req.params.id } });
  sendSuccess(res, { deleted: true });
});

router.post(
  '/flash-sales/:id/items',
  validateBody(flashSaleItemInputSchema),
  async (req, res) => {
    const campaign = await prisma.flashSale.findUnique({ where: { id: req.params.id } });
    if (!campaign) {
      throw new AppError('Flash sale campaign not found', 404);
    }

    const { productId, promoPrice, quota, maxPerBuyer } = req.body;
    await validateFlashSaleItemRules(campaign.sellerId, productId, promoPrice, quota);

    const item = await prisma.flashSaleItem.upsert({
      where: {
        flashSaleId_productId: {
          flashSaleId: campaign.id,
          productId,
        },
      },
      update: { promoPrice, quota, maxPerBuyer },
      create: {
        flashSaleId: campaign.id,
        productId,
        promoPrice,
        quota,
        maxPerBuyer,
      },
      include: { product: true },
    });

    sendSuccess(res, item, 201);
  }
);

router.patch(
  '/flash-sales/:id/items/:itemId',
  validateBody(updateFlashSaleItemSchema),
  async (req, res) => {
    const existing = await prisma.flashSaleItem.findFirst({
      where: { id: req.params.itemId, flashSaleId: req.params.id },
      include: { flashSale: true },
    });
    if (!existing) {
      throw new AppError('Flash sale item not found', 404);
    }

    const nextPromoPrice = req.body.promoPrice ?? existing.promoPrice;
    const nextQuota = req.body.quota ?? existing.quota;

    if (nextQuota < existing.soldCount) {
      throw new AppError(
        `Quota (${nextQuota}) cannot be lower than soldCount (${existing.soldCount})`,
        400
      );
    }

    await validateFlashSaleItemRules(
      existing.flashSale.sellerId,
      existing.productId,
      nextPromoPrice,
      nextQuota
    );

    const updated = await prisma.flashSaleItem.update({
      where: { id: existing.id },
      data: req.body,
      include: { product: true },
    });

    sendSuccess(res, updated);
  }
);

router.post(
  '/flash-sales/:id/items/:itemId/claim',
  validateBody(claimFlashSaleItemSchema),
  async (req, res) => {
    const { quantity } = req.body as { quantity: number };

    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.flashSaleItem.findFirst({
        where: { id: req.params.itemId, flashSaleId: req.params.id },
        include: { flashSale: true },
      });

      if (!item) {
        throw new AppError('Flash sale item not found', 404);
      }
      if (item.flashSale.status !== FlashSaleStatus.ACTIVE) {
        throw new AppError('Flash sale is not ACTIVE', 400);
      }
      if (quantity > item.maxPerBuyer) {
        throw new AppError(`Maximum ${item.maxPerBuyer} item(s) per buyer`, 400);
      }
      if (item.soldCount + quantity > item.quota) {
        throw new AppError('Insufficient flash sale quota', 409);
      }

      return tx.flashSaleItem.update({
        where: { id: item.id },
        data: { soldCount: { increment: quantity } },
        include: { product: true },
      });
    });

    sendSuccess(res, updated);
  }
);

router.delete('/flash-sales/:id/items/:itemId', async (req, res) => {
  const existing = await prisma.flashSaleItem.findFirst({
    where: { id: req.params.itemId, flashSaleId: req.params.id },
  });
  if (!existing) {
    throw new AppError('Flash sale item not found', 404);
  }

  await prisma.flashSaleItem.delete({ where: { id: existing.id } });
  sendSuccess(res, { deleted: true });
});

export const flashSaleRouter = router;
