import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();
const sellerId = 'seller-test-1';
let productId = '';

beforeAll(async () => {
  await prisma.aiGenerationLog.deleteMany({ where: { sellerId } });
  await prisma.flashSale.deleteMany({ where: { sellerId } });
  await prisma.shortVideo.deleteMany({ where: { sellerId } });
  await prisma.liveSession.deleteMany({ where: { sellerId } });
  await prisma.product.deleteMany({ where: { sellerId } });
  await prisma.seller.deleteMany({ where: { id: sellerId } });

  await prisma.seller.create({
    data: {
      id: sellerId,
      name: 'Test Seller',
      storeName: 'Toko Test',
      email: 'test-seller@example.com',
    },
  });

  const product = await prisma.product.create({
    data: {
      sellerId,
      title: 'Speaker Bluetooth Mini',
      description: 'Suara bass mantap',
      price: 200000,
      stock: 20,
      category: 'Elektronik',
    },
  });
  productId = product.id;
});

afterAll(async () => {
  await prisma.aiGenerationLog.deleteMany({ where: { sellerId } });
  await prisma.flashSale.deleteMany({ where: { sellerId } });
  await prisma.shortVideo.deleteMany({ where: { sellerId } });
  await prisma.liveSession.deleteMany({ where: { sellerId } });
  await prisma.product.deleteMany({ where: { sellerId } });
  await prisma.seller.deleteMany({ where: { id: sellerId } });
  await prisma.$disconnect();
});

describe('Health Check', () => {
  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('1. Live & Short Video CRUD', () => {
  it('supports full CRUD and status transition for live sessions', async () => {
    const createRes = await request(app).post('/api/live-sessions').send({
      sellerId,
      title: 'Live Promo Sore',
      productIds: [productId],
    });
    expect(createRes.status).toBe(201);
    const liveId = createRes.body.data.id;
    expect(createRes.body.data.status).toBe('SCHEDULED');
    expect(createRes.body.data.products).toHaveLength(1);

    const listRes = await request(app).get(`/api/live-sessions?sellerId=${sellerId}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((s: { id: string }) => s.id === liveId)).toBe(true);

    const startRes = await request(app)
      .patch(`/api/live-sessions/${liveId}/status`)
      .send({ status: 'LIVE' });
    expect(startRes.status).toBe(200);
    expect(startRes.body.data.status).toBe('LIVE');
    expect(startRes.body.data.startedAt).toBeTruthy();

    const updateRes = await request(app)
      .patch(`/api/live-sessions/${liveId}`)
      .send({ viewerCount: 42 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.viewerCount).toBe(42);

    const deleteRes = await request(app).delete(`/api/live-sessions/${liveId}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deleted).toBe(true);
  });

  it('supports full CRUD and like for short videos', async () => {
    const createRes = await request(app).post('/api/short-videos').send({
      sellerId,
      productId,
      title: 'Demo Speaker 15 Detik',
      videoUrl: 'https://example.com/demo.mp4',
      status: 'PUBLISHED',
    });
    expect(createRes.status).toBe(201);
    const videoId = createRes.body.data.id;

    const likeRes = await request(app).post(`/api/short-videos/${videoId}/like`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.likeCount).toBe(1);

    const patchRes = await request(app)
      .patch(`/api/short-videos/${videoId}`)
      .send({ caption: 'Bass nendang!' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.caption).toBe('Bass nendang!');

    const delRes = await request(app).delete(`/api/short-videos/${videoId}`);
    expect(delRes.status).toBe(200);
  });
});

describe('2. Flash Sale CRUD', () => {
  it('validates promo price and supports campaign + item CRUD + claim', async () => {
    const invalidRes = await request(app).post('/api/flash-sales').send({
      sellerId,
      title: 'Flash Sale Invalid',
      startAt: '2026-12-15T10:00:00.000Z',
      endAt: '2026-12-15T12:00:00.000Z',
      items: [{ productId, promoPrice: 250000, quota: 5 }],
    });
    expect(invalidRes.status).toBe(400);

    const createRes = await request(app).post('/api/flash-sales').send({
      sellerId,
      title: 'Flash Sale Tengah Malam',
      startAt: '2026-12-15T00:00:00.000Z',
      endAt: '2026-12-15T02:00:00.000Z',
      status: 'ACTIVE',
      items: [{ productId, promoPrice: 149000, quota: 5, maxPerBuyer: 2 }],
    });
    expect(createRes.status).toBe(201);
    const flashSaleId = createRes.body.data.id;
    const itemId = createRes.body.data.items[0].id;

    const claimRes = await request(app)
      .post(`/api/flash-sales/${flashSaleId}/items/${itemId}/claim`)
      .send({ quantity: 2 });
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.data.soldCount).toBe(2);

    const delRes = await request(app).delete(`/api/flash-sales/${flashSaleId}`);
    expect(delRes.status).toBe(200);
  });
});

describe('3. AI Seller Assistant', () => {
  it('generates listing copy, price recommendation, chat reply, and logs them', async () => {
    const copyRes = await request(app).post('/api/ai/listing-copy').send({
      sellerId,
      productId,
      productName: 'Speaker Bluetooth Mini',
      category: 'Elektronik',
      keyFeatures: ['Bass Mantap', 'Tahan Air IPX5'],
    });
    expect(copyRes.status).toBe(201);
    expect(copyRes.body.data.result.suggestedTitle).toBeTruthy();

    const priceRes = await request(app).post('/api/ai/price-recommendation').send({
      sellerId,
      productName: 'Speaker Bluetooth Mini',
      category: 'Elektronik',
      costPrice: 120000,
      competitorPrices: [190000, 210000],
    });
    expect(priceRes.status).toBe(201);
    expect(priceRes.body.data.result.recommendedPrice).toBeGreaterThan(0);

    const chatRes = await request(app).post('/api/ai/chat-reply').send({
      sellerId,
      productId,
      buyerMessage: 'Kak apakah barangnya ready?',
    });
    expect(chatRes.status).toBe(201);
    expect(chatRes.body.data.result.suggestedReply).toBeTruthy();

    const logsRes = await request(app).get(`/api/ai/logs?sellerId=${sellerId}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(3);

    const firstLogId = logsRes.body.data[0].id;
    const delLogRes = await request(app).delete(`/api/ai/logs/${firstLogId}`);
    expect(delLogRes.status).toBe(200);

    const delAgainRes = await request(app).delete(`/api/ai/logs/${firstLogId}`);
    expect(delAgainRes.status).toBe(404);
  }, 25000);
});
