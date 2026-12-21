import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { hashPassword } from '../src/lib/auth';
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

    // Live Room Like & Comments
    const likeLiveRes = await request(app).post(`/api/live-sessions/${liveId}/like`);
    expect(likeLiveRes.status).toBe(200);
    expect(likeLiveRes.body.data.likeCount).toBe(1);

    const commentRes = await request(app)
      .post(`/api/live-sessions/${liveId}/comments`)
      .send({ senderName: 'Budi', message: 'Spill produk kopi gula aren kak!' });
    expect(commentRes.status).toBe(201);

    const commentsListRes = await request(app).get(`/api/live-sessions/${liveId}/comments`);
    expect(commentsListRes.status).toBe(200);
    expect(commentsListRes.body.data.length).toBeGreaterThanOrEqual(1);

    // Follow & Unfollow Seller
    const followRes = await request(app)
      .post(`/api/sellers/${sellerId}/follow`)
      .send({ followerKey: 'buyer-test-key' });
    expect(followRes.status).toBe(201);
    expect(followRes.body.data.isFollowing).toBe(true);
    expect(followRes.body.data.followerCount).toBe(1);

    const unfollowRes = await request(app)
      .delete(`/api/sellers/${sellerId}/follow`)
      .send({ followerKey: 'buyer-test-key' });
    expect(unfollowRes.status).toBe(200);
    expect(unfollowRes.body.data.isFollowing).toBe(false);
    expect(unfollowRes.body.data.followerCount).toBe(0);

    // Ending a live session automatically deletes it
    const endRes = await request(app)
      .patch(`/api/live-sessions/${liveId}/status`)
      .send({ status: 'ENDED' });
    expect(endRes.status).toBe(200);
    expect(endRes.body.data.deleted).toBe(true);

    const afterEndRes = await request(app).get(`/api/live-sessions/${liveId}`);
    expect(afterEndRes.status).toBe(404);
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

describe('4. User Feedback & Admin/User Auth', () => {
  const testAdminEmail = 'admin-test@toco.id';
  const testUserEmail = 'user-test@toco.id';

  afterAll(async () => {
    await prisma.feedback.deleteMany({ where: { senderName: 'Pembeli Test' } });
    await prisma.admin.deleteMany({ where: { email: testAdminEmail } });
    await prisma.user.deleteMany({ where: { email: testUserEmail } });
  });

  it('registers/logs in regular user, logs in admin, and restricts feedback viewing to admin', async () => {
    await prisma.admin.deleteMany({ where: { email: testAdminEmail } });
    await prisma.user.deleteMany({ where: { email: testUserEmail } });

    // Create manual admin in DB
    await prisma.admin.create({
      data: {
        name: 'Admin Test',
        email: testAdminEmail,
        passwordHash: hashPassword('admin12345'),
      },
    });

    // Regular user registers in User table
    const regUserRes = await request(app).post('/api/auth/user/register').send({
      name: 'User Biasa',
      email: testUserEmail,
      password: 'user12345',
    });
    expect(regUserRes.status).toBe(201);
    const userId = regUserRes.body.data.user.id;
    const userToken = regUserRes.body.data.token;

    // Regular user submits feedback
    const submitRes = await request(app).post('/api/feedback').send({
      userId,
      senderName: 'Pembeli Test',
      category: 'Saran Fitur',
      rating: 5,
      message: 'Tolong tambahkan filter ongkir termurah ya min.',
    });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.submitted).toBe(true);
    const feedbackId = submitRes.body.data.id;

    // Regular user token or unauthenticated request CANNOT view feedback
    const unauthRes = await request(app).get('/api/feedback');
    expect(unauthRes.status).toBe(401);
    const userGetRes = await request(app)
      .get('/api/feedback')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userGetRes.status).toBe(401);

    // Admin logs in via /api/auth/admin/login
    const adminLoginRes = await request(app).post('/api/auth/admin/login').send({
      email: testAdminEmail,
      password: 'admin12345',
    });
    expect(adminLoginRes.status).toBe(200);
    const adminToken = adminLoginRes.body.data.token;

    // Admin can view, update status, and delete
    const listRes = await request(app)
      .get('/api/feedback')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((f: { id: string }) => f.id === feedbackId)).toBe(true);

    const patchRes = await request(app)
      .patch(`/api/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REVIEWED' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.status).toBe('REVIEWED');

    // User can check status of their own feedback by tracking ID
    const statusRes = await request(app).get(`/api/feedback/status/${feedbackId}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('REVIEWED');

    const delRes = await request(app)
      .delete(`/api/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
  });
});

describe('5. Orders & Transfer Payment Verification', () => {
  it('starts order as PENDING_PAYMENT, accepts buyer transfer proof without marking paid, and marks PAID on seller confirmation', async () => {
    const createRes = await request(app).post('/api/orders').send({
      sellerId,
      buyerName: 'Pembeli Transfer',
      outletName: 'toco market - Cisauk',
      outletArea: 'Cisauk',
      paymentMethod: 'QRIS',
      totalAmount: 42000,
      items: [{ id: productId, name: 'Speaker Bluetooth Mini', qty: 1, unitPrice: 42000 }],
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.status).toBe('PENDING_PAYMENT');
    const orderId = createRes.body.data.id;

    // Buyer submits transfer proof -> still PENDING_PAYMENT
    const proofRes = await request(app)
      .patch(`/api/orders/${orderId}/transfer-proof`)
      .send({ transferRef: 'BCA a.n. Budi 1234' });
    expect(proofRes.status).toBe(200);
    expect(proofRes.body.data.status).toBe('PENDING_PAYMENT');
    expect(proofRes.body.data.transferRef).toBe('BCA a.n. Budi 1234');

    // Seller confirms incoming transfer -> PAID
    const confirmRes = await request(app).patch(`/api/orders/${orderId}/confirm-payment`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('PAID');

    const statusRes = await request(app).get(`/api/orders/${orderId}/status`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('PAID');

    await prisma.order.delete({ where: { id: orderId } });
  });
});

describe('6. Product Ratings & Store Trust Reviews', () => {
  it('submits product rating and comment, aggregates product & store rating, and marks trusted store', async () => {
    const reviewRes = await request(app)
      .post(`/api/products/${productId}/reviews`)
      .send({
        reviewerName: 'Andi',
        rating: 5,
        comment: 'Produknya mantap, pengiriman cepat dan suara jernih!',
      });
    expect(reviewRes.status).toBe(201);
    expect(reviewRes.body.data.rating).toBe(5);

    const listRes = await request(app).get(`/api/products/${productId}/reviews`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.ratingAvg).toBe(5);
    expect(listRes.body.data.isTrustedStore).toBe(true);
    expect(listRes.body.data.reviews.length).toBeGreaterThanOrEqual(1);

    const sellerRatingRes = await request(app).get(`/api/sellers/${sellerId}/rating`);
    expect(sellerRatingRes.status).toBe(200);
    expect(sellerRatingRes.body.data.isTrustedStore).toBe(true);

    await prisma.productReview.delete({ where: { id: reviewRes.body.data.id } });
  });
});
