import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/auth';

const prisma = new PrismaClient();

async function main() {
  const [, , nameArg, emailArg, passwordArg] = process.argv;

  if (!nameArg || !emailArg || !passwordArg) {
    console.error('Usage: npm run admin:create -- "<Nama Admin>" "<email@domain.com>" "<password>"');
    process.exit(1);
  }

  const email = emailArg.trim().toLowerCase();
  const admin = await prisma.admin.upsert({
    where: { email },
    update: {
      name: nameArg.trim(),
      passwordHash: hashPassword(passwordArg),
      isActive: true,
    },
    create: {
      name: nameArg.trim(),
      email,
      passwordHash: hashPassword(passwordArg),
      isActive: true,
    },
    select: { id: true, name: true, email: true, isActive: true, createdAt: true },
  });

  console.log('Admin account ready:', admin);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
