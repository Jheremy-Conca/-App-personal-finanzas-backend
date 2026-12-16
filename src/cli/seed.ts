import 'dotenv/config';
import { createPrismaClient } from '../prisma/prisma.service.js';
import { runSeed } from '../seed/seed.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');
const prisma = createPrismaClient(url);
try {
  await runSeed(prisma);
  console.log('Datos iniciales cargados.');
} catch (error) {
  console.error(`Error: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
