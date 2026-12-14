import { Router } from 'express';
import { AiTaskType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { validateBody } from '../../middleware/validate';
import {
  generateChatReply,
  generateListingCopy,
  generatePriceRecommendation,
} from './ai.service';

const router = Router();

const listingCopySchema = z.object({
  sellerId: z.string().min(1),
  productId: z.string().min(1).optional(),
  productName: z.string().min(2).max(200),
  category: z.string().min(1).max(100).optional().default('Umum'),
  keyFeatures: z.array(z.string().min(1)).optional().default([]),
  condition: z.enum(['NEW', 'USED']).optional().default('NEW'),
  tone: z.enum(['PERSUASIVE', 'PROFESSIONAL', 'CASUAL']).optional().default('PERSUASIVE'),
  applyToProduct: z.boolean().optional().default(false),
});

const priceRecommendationSchema = z.object({
  sellerId: z.string().min(1),
  productId: z.string().min(1).optional(),
  productName: z.string().min(2).max(200),
  category: z.string().min(1).max(100).optional().default('Umum'),
  condition: z.enum(['NEW', 'USED']).optional().default('NEW'),
  costPrice: z.number().int().positive().optional(),
  competitorPrices: z.array(z.number().int().positive()).optional().default([]),
});

const chatReplySchema = z.object({
  sellerId: z.string().min(1),
  productId: z.string().min(1).optional(),
  buyerMessage: z.string().min(1).max(2000),
  tone: z.enum(['FRIENDLY', 'FORMAL', 'CONCISE']).optional().default('FRIENDLY'),
});

async function assertSellerAndOptionalProduct(sellerId: string, productId?: string) {
  const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  if (!productId) {
    return null;
  }

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || product.sellerId !== sellerId) {
    throw new AppError('Product not found for this seller', 404);
  }
  return product;
}

router.post('/ai/listing-copy', validateBody(listingCopySchema), async (req, res) => {
  const { sellerId, productId, applyToProduct, ...input } = req.body;
  const product = await assertSellerAndOptionalProduct(sellerId, productId);

  const { provider, output } = await generateListingCopy(input);

  if (applyToProduct && product) {
    await prisma.product.update({
      where: { id: product.id },
      data: {
        title: output.suggestedTitle,
        description: output.suggestedDescription,
      },
    });
  }

  const log = await prisma.aiGenerationLog.create({
    data: {
      sellerId,
      productId: product?.id ?? null,
      taskType: AiTaskType.LISTING_COPY,
      provider,
      promptInput: JSON.stringify(input),
      resultOutput: JSON.stringify(output),
    },
  });

  sendSuccess(res, {
    logId: log.id,
    provider,
    appliedToProduct: Boolean(applyToProduct && product),
    result: output,
  }, 201);
});

router.post(
  '/ai/price-recommendation',
  validateBody(priceRecommendationSchema),
  async (req, res) => {
    const { sellerId, productId, ...input } = req.body;
    const product = await assertSellerAndOptionalProduct(sellerId, productId);

    const { provider, output } = await generatePriceRecommendation(input);

    const log = await prisma.aiGenerationLog.create({
      data: {
        sellerId,
        productId: product?.id ?? null,
        taskType: AiTaskType.PRICE_RECOMMENDATION,
        provider,
        promptInput: JSON.stringify(input),
        resultOutput: JSON.stringify(output),
      },
    });

    sendSuccess(res, {
      logId: log.id,
      provider,
      result: output,
    }, 201);
  }
);

router.post('/ai/chat-reply', validateBody(chatReplySchema), async (req, res) => {
  const { sellerId, productId, buyerMessage, tone } = req.body;
  const product = await assertSellerAndOptionalProduct(sellerId, productId);

  const input = {
    buyerMessage,
    tone,
    ...(product
      ? {
          productTitle: product.title,
          productPrice: product.price,
          productStock: product.stock,
        }
      : {}),
  };

  const { provider, output } = await generateChatReply(input);

  const log = await prisma.aiGenerationLog.create({
    data: {
      sellerId,
      productId: product?.id ?? null,
      taskType: AiTaskType.CHAT_REPLY,
      provider,
      promptInput: JSON.stringify(input),
      resultOutput: JSON.stringify(output),
    },
  });

  sendSuccess(res, {
    logId: log.id,
    provider,
    result: output,
  }, 201);
});

router.get('/ai/logs', async (req, res) => {
  const sellerId = typeof req.query.sellerId === 'string' ? req.query.sellerId : undefined;
  const taskTypeParam = typeof req.query.taskType === 'string' ? req.query.taskType : undefined;
  const taskType =
    taskTypeParam && Object.values(AiTaskType).includes(taskTypeParam as AiTaskType)
      ? (taskTypeParam as AiTaskType)
      : undefined;

  const logs = await prisma.aiGenerationLog.findMany({
    where: {
      ...(sellerId ? { sellerId } : {}),
      ...(taskType ? { taskType } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const formatted = logs.map((log) => ({
    ...log,
    promptInput: JSON.parse(log.promptInput),
    resultOutput: JSON.parse(log.resultOutput),
  }));

  sendSuccess(res, formatted);
});

router.get('/ai/logs/:id', async (req, res) => {
  const log = await prisma.aiGenerationLog.findUnique({ where: { id: req.params.id } });
  if (!log) {
    throw new AppError('AI generation log not found', 404);
  }

  sendSuccess(res, {
    ...log,
    promptInput: JSON.parse(log.promptInput),
    resultOutput: JSON.parse(log.resultOutput),
  });
});

router.delete('/ai/logs/:id', async (req, res) => {
  const deleted = await prisma.aiGenerationLog.deleteMany({
    where: { id: req.params.id },
  });
  if (deleted.count === 0) {
    throw new AppError('AI generation log not found', 404);
  }
  sendSuccess(res, { deleted: true });
});

export const aiSellerRouter = router;
