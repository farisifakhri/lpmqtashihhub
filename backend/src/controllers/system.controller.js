import { prisma } from '../config/database.js';

/**
 * Controller untuk diagnostik sistem, pemeriksaan kesehatan BE dan DB (MySQL Laragon)
 */
export const getHealth = async (req, res, next) => {
  const startTime = Date.now();
  let dbStatus = 'DISCONNECTED';
  let dbLatency = null;
  let dbError = null;

  try {
    const dbCheckStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    dbLatency = Date.now() - dbCheckStart;
    dbStatus = 'CONNECTED';
  } catch (err) {
    dbStatus = 'DISCONNECTED';
    dbError = process.env.NODE_ENV === 'development' ? err.message : 'Database service unavailable';
  }

  const isHealthy = dbStatus === 'CONNECTED';
  const totalLatency = Date.now() - startTime;

  const isProd = process.env.NODE_ENV === 'production';

  res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    status: isHealthy ? 'UP' : 'DEGRADED',
    system: 'LPMQ Backend API',
    timestamp: new Date().toISOString(),
    uptime_seconds: Math.floor(process.uptime()),
    latency_ms: totalLatency,
    database: {
      status: dbStatus,
      latency_ms: dbLatency,
      ...(isProd ? {} : { provider: 'mysql', database_name: 'lpmq_db', error: dbError }),
    },
  });
};

