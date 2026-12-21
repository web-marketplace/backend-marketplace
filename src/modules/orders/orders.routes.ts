import crypto from 'node:crypto';
import { Router } from 'express';
import { OrderStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError, sendSuccess } from '../../lib/http';
import { validateBody } from '../../middleware/validate';

const router = Router();

const createOrderSchema = z.object({
  sellerId: z.string().min(1).optional().default('seller-demo-1'),
  buyerName: z.string().trim().min(1).max(100).optional().default('Pembeli'),
  buyerEmail: z.string().trim().email().optional().nullable(),
  outletName: z.string().trim().min(1).max(160),
  outletArea: z.string().trim().max(160).optional().default(''),
  detailInfo: z.string().trim().max(240).optional().default(''),
  paymentMethod: z.string().trim().max(40).optional().default('QRIS'),
  totalAmount: z.number().int().positive(),
  items: z.array(z.unknown()).min(1),
});

const transferProofSchema = z.object({
  transferRef: z.string().trim().min(2).max(200),
});

function formatOrder(order: {
  id: string;
  orderCode: string;
  sellerId: string;
  buyerName: string;
  buyerEmail: string | null;
  outletName: string;
  outletArea: string;
  detailInfo: string;
  paymentMethod: string;
  totalAmount: number;
  itemsJson: string;
  transferRef: string | null;
  status: OrderStatus;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...order,
    items: JSON.parse(order.itemsJson),
  };
}

// Buyer creates an order (always starts as PENDING_PAYMENT)
router.post('/orders', validateBody(createOrderSchema), async (req, res) => {
  const {
    sellerId,
    buyerName,
    buyerEmail,
    outletName,
    outletArea,
    detailInfo,
    paymentMethod,
    totalAmount,
    items,
  } = req.body;

  const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
  if (!seller) {
    throw new AppError('Seller not found', 404);
  }

  const orderCode = `#TC-${crypto.randomInt(1000, 9999)}`;
  const order = await prisma.order.create({
    data: {
      orderCode,
      sellerId: seller.id,
      buyerName,
      buyerEmail: buyerEmail ?? null,
      outletName,
      outletArea,
      detailInfo,
      paymentMethod,
      totalAmount,
      itemsJson: JSON.stringify(items),
      status: OrderStatus.PENDING_PAYMENT,
    },
  });

  sendSuccess(res, formatOrder(order), 201);
});

// Buyer polls order status (cannot mark PAID by themselves)
router.get('/orders/:id/status', async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    select: {
      id: true,
      orderCode: true,
      status: true,
      transferRef: true,
      paidAt: true,
      updatedAt: true,
    },
  });

  if (!order) {
    throw new AppError('Pesanan tidak ditemukan', 404);
  }

  sendSuccess(res, order);
});

// Buyer submits transfer reference / sender name (status stays PENDING_PAYMENT until Seller/Admin verifies)
router.patch('/orders/:id/transfer-proof', validateBody(transferProofSchema), async (req, res) => {
  const existing = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    throw new AppError('Pesanan tidak ditemukan', 404);
  }
  if (existing.status !== OrderStatus.PENDING_PAYMENT) {
    throw new AppError('Pesanan ini sudah tidak dalam status menunggu pembayaran.', 400);
  }

  const updated = await prisma.order.update({
    where: { id: existing.id },
    data: { transferRef: req.body.transferRef },
  });

  sendSuccess(res, formatOrder(updated));
});

// Seller / Admin lists orders to verify incoming transfers
router.get('/orders', async (req, res) => {
  const sellerId = typeof req.query.sellerId === 'string' && req.query.sellerId ? req.query.sellerId : undefined;
  const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
  const status =
    statusParam && Object.values(OrderStatus).includes(statusParam as OrderStatus)
      ? (statusParam as OrderStatus)
      : undefined;

  const orders = await prisma.order.findMany({
    where: {
      ...(sellerId ? { sellerId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  sendSuccess(res, orders.map(formatOrder));
});

// Seller / Admin confirms incoming transfer -> PAID
router.patch('/orders/:id/confirm-payment', async (req, res) => {
  const existing = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    throw new AppError('Pesanan tidak ditemukan', 404);
  }
  if (existing.status === OrderStatus.CANCELLED) {
    throw new AppError('Pesanan sudah dibatalkan.', 400);
  }

  const updated = await prisma.order.update({
    where: { id: existing.id },
    data: {
      status: OrderStatus.PAID,
      paidAt: existing.paidAt ?? new Date(),
    },
  });

  sendSuccess(res, formatOrder(updated));
});

// Cancel pending order
router.patch('/orders/:id/cancel', async (req, res) => {
  const existing = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    throw new AppError('Pesanan tidak ditemukan', 404);
  }
  if (existing.status === OrderStatus.PAID) {
    throw new AppError('Pesanan yang sudah dibayar tidak dapat dibatalkan.', 400);
  }

  const updated = await prisma.order.update({
    where: { id: existing.id },
    data: { status: OrderStatus.CANCELLED },
  });

  sendSuccess(res, formatOrder(updated));
});

export const ordersRouter = router;
