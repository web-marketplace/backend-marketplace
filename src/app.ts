import path from 'node:path';
import cors from 'cors';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiSpec } from './docs/openapi';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { aiSellerRouter } from './modules/ai-seller/ai.routes';
import { authRouter } from './modules/auth/auth.routes';
import { catalogRouter } from './modules/catalog/catalog.routes';
import { flashSaleRouter } from './modules/flash-sale/flashSale.routes';
import { liveVideoRouter } from './modules/live-video/liveVideo.routes';
import { feedbackRouter } from './modules/feedback/feedback.routes';
import { ordersRouter } from './modules/orders/orders.routes';
import chatRouter from './routes/chat';

export function createApp() {
  const app = express();

  const rawCors = (process.env.CORS_ORIGIN || '*').replace(/^["']|["']$/g, '').trim();
  const allowedOrigins = rawCors
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const cleanOrigin = origin.replace(/\/$/, '');
        if (
          rawCors === '*' ||
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(cleanOrigin) ||
          cleanOrigin.endsWith('.vercel.app') ||
          cleanOrigin.startsWith('http://localhost:')
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key'],
    })
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({
      success: true,
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api', liveVideoRouter);
  app.use('/api', flashSaleRouter);
  app.use('/api', aiSellerRouter);
  app.use('/api', feedbackRouter);
  app.use('/api', ordersRouter);
  app.use('/api', chatRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
