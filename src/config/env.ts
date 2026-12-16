/** Variables de entorno validadas al arrancar: si falta algo, la app no inicia. */
export interface Env {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  databaseUrl: string;
  webOrigin: string;
  isProduction: boolean;
  sessionDays: number;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const databaseUrl = source.DATABASE_URL;
  if (!databaseUrl) throw new Error('Falta DATABASE_URL');
  const nodeEnv = (source.NODE_ENV ?? 'development') as Env['nodeEnv'];
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    throw new Error(`NODE_ENV inválido: ${nodeEnv}`);
  }
  const webOrigin = source.WEB_ORIGIN ?? 'http://localhost:3001';
  if (nodeEnv === 'production' && !webOrigin.startsWith('https://')) {
    throw new Error('En producción WEB_ORIGIN debe ser https://');
  }
  return {
    nodeEnv,
    port: Number(source.PORT ?? 3000),
    databaseUrl,
    webOrigin,
    isProduction: nodeEnv === 'production',
    sessionDays: Number(source.SESSION_DAYS ?? 30),
  };
}
