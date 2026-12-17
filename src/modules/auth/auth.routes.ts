import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from '../../lib/auth';
import { AppError, sendSuccess } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { validateBody } from '../../middleware/validate';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const registerUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(6).max(100),
});

// ==========================================
// ADMIN LOGIN (Akun Admin dibuat manual di DB / CLI)
// ==========================================
router.post('/auth/admin/login', validateBody(loginSchema), async (req, res) => {
  const email = req.body.email.toLowerCase();
  const admin = await prisma.admin.findUnique({ where: { email } });

  if (!admin || !admin.isActive || !verifyPassword(req.body.password, admin.passwordHash)) {
    throw new AppError('Email atau password Admin salah.', 401);
  }

  const token = signAuthToken({
    sub: admin.id,
    role: 'ADMIN',
    email: admin.email,
  });

  sendSuccess(res, {
    token,
    admin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
    },
  });
});

router.get('/auth/admin/me', async (req, res) => {
  const authHeader = req.header('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = token ? verifyAuthToken(token) : null;

  if (!payload || payload.role !== 'ADMIN') {
    throw new AppError('Sesi Admin tidak valid atau sudah berakhir.', 401);
  }

  const admin = await prisma.admin.findUnique({
    where: { id: payload.sub },
    select: { id: true, name: true, email: true, isActive: true },
  });

  if (!admin || !admin.isActive) {
    throw new AppError('Akun Admin tidak aktif atau tidak ditemukan.', 401);
  }

  sendSuccess(res, { admin });
});

// ==========================================
// USER BIASA (Tabel User terpisah dari Admin)
// ==========================================
router.post('/auth/user/register', validateBody(registerUserSchema), async (req, res) => {
  const email = req.body.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError('Email sudah terdaftar.', 409);
  }

  const user = await prisma.user.create({
    data: {
      name: req.body.name,
      email,
      passwordHash: hashPassword(req.body.password),
    },
    select: { id: true, name: true, email: true, createdAt: true },
  });

  const token = signAuthToken({
    sub: user.id,
    role: 'USER',
    email: user.email,
  });

  sendSuccess(res, { token, user }, 201);
});

router.post('/auth/user/login', validateBody(loginSchema), async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !verifyPassword(req.body.password, user.passwordHash)) {
    throw new AppError('Email atau password salah.', 401);
  }

  const token = signAuthToken({
    sub: user.id,
    role: 'USER',
    email: user.email,
  });

  sendSuccess(res, {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
  });
});

export const authRouter = router;
