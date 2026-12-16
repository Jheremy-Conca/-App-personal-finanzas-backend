import 'dotenv/config';
import { AuthService } from '../auth/auth.service.js';
import { createPrismaClient } from '../prisma/prisma.service.js';
import { Prompter } from './prompt.js';

/** Uso: npm run user:create   (pregunta usuario y contraseña; sin registro público). */
const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');
const prisma = createPrismaClient(url);
const prompter = new Prompter();
try {
  const username = (await prompter.ask('Usuario: ')).trim();
  const password = await prompter.ask(
    'Contraseña (mínimo 12 caracteres): ',
    true,
  );
  const again = await prompter.ask('Repite la contraseña: ', true);
  if (password !== again) throw new Error('Las contraseñas no coinciden');
  // AuthService solo necesita Prisma para crear el usuario
  await new AuthService(prisma as never).createUser(username, password);
  console.log(`Usuario "${username}" creado.`);
} catch (error) {
  console.error(`Error: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  prompter.close();
  await prisma.$disconnect();
}
