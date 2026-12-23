import { Router } from 'express';
import { AiTaskType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { validateBody } from '../../middleware/validate';
import {
  CatalogProductSummary,
  CompetitorCard,
  generateChatReply,
  generateListingCopy,
  generatePriceRecommendation,
  generateSellerConsult,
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

const consultSchema = z.object({
  sellerId: z.string().min(1),
  message: z.string().min(1).max(2000),
  productId: z.string().min(1).optional(),
  language: z.enum(['id', 'en']).optional().default('id'),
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

router.post('/ai/consult', validateBody(consultSchema), async (req, res) => {
  const { sellerId, message, productId, language } = req.body;
  const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  // Read ALL products across the entire marketplace catalog
  const allProducts = await prisma.product.findMany({
    include: { seller: true },
    orderBy: { price: 'asc' },
  });

  const mapped: CatalogProductSummary[] = allProducts.map((p) => ({
    id: p.id,
    title: p.title,
    category: p.category,
    price: p.price,
    stock: p.stock,
    sellerId: p.sellerId,
    storeName: p.seller.storeName,
    sellerName: p.seller.name,
  }));

  const ownProducts = mapped.filter((p) => p.sellerId === sellerId);
  const competitorProducts = mapped.filter((p) => p.sellerId !== sellerId);

  const includeComparison = /(banding|perbandingan|kompetitor|pesaing|persaingan|seller lain|toko lain|siapa aja|siapa saja|yang jual|harga pasar|lebih murah|lebih mahal)/i.test(
    message
  );

  const tokens = message
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w: string) => w.length >= 3 && !['yang', 'dan', 'atau', 'dari', 'dengan', 'untuk', 'apa', 'aja', 'saja', 'jual', 'toko', 'lain', 'seller', 'harga', 'bandingkan', 'persaingan', 'kompetitor', 'produk', 'barang'].includes(w));

  const normalizeTitle = (value: string) => value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const focusProduct = productId
    ? ownProducts.find((product) => product.id === productId)
    : ownProducts
        .map((product) => ({
          product,
          score: tokens.filter((token: string) => normalizeTitle(product.title).includes(token)).length,
        }))
        .filter((match) => match.score > 0)
        .sort((a, b) => b.score - a.score)[0]?.product;

  const focusTitleTokens = focusProduct
    ? normalizeTitle(focusProduct.title).split(' ').filter((token) => token.length >= 2)
    : [];
  const minimumTitleMatches = focusTitleTokens.length <= 1 ? focusTitleTokens.length : 2;
  const selectedCompetitors = includeComparison && focusProduct
    ? competitorProducts
        .map((competitor) => ({
          competitor,
          titleMatches: focusTitleTokens.filter((token) => normalizeTitle(competitor.title).split(' ').includes(token)).length,
        }))
        .filter((match) => match.titleMatches >= minimumTitleMatches)
        .sort((a, b) => b.titleMatches - a.titleMatches || a.competitor.price - b.competitor.price)
        .slice(0, 6)
        .map((match) => match.competitor)
    : [];

  const matchedCompetitors: CompetitorCard[] = includeComparison
    ? selectedCompetitors.map((comp) => {
        const refOwn = focusProduct;
        return {
          id: comp.id,
          sellerId: comp.sellerId,
          title: comp.title,
          category: comp.category,
          price: comp.price,
          stock: comp.stock,
          storeName: comp.storeName,
          sellerName: comp.sellerName,
          ...(refOwn
            ? {
                compareToTitle: refOwn.title,
                compareToPrice: refOwn.price,
                priceDiff: comp.price - refOwn.price,
              }
            : {}),
        };
      })
    : [];

  const { provider, output } = await generateSellerConsult({
    sellerStoreName: seller.storeName,
    message,
    language,
    includeComparison,
    ownProducts: includeComparison && !focusProduct ? [] : focusProduct ? [focusProduct] : ownProducts,
    competitorProducts: includeComparison ? selectedCompetitors : [],
    matchedCompetitors,
  });

  const log = await prisma.aiGenerationLog.create({
    data: {
      sellerId,
      productId: focusProduct?.id ?? null,
      taskType: AiTaskType.CHAT_REPLY,
      provider,
      promptInput: JSON.stringify({ message, productId }),
      resultOutput: JSON.stringify(output),
    },
  });

  sendSuccess(
    res,
    {
      logId: log.id,
      provider,
      result: output,
    },
    201
  );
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
