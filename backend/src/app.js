import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import apiRouter from './routes/index.js';
import { errorHandler } from './middlewares/error.middleware.js';
import { fileAsJson } from './middlewares/file-as-json.middleware.js';

import { ENV } from './config/env.js';

const app = express();

// Konfigurasi trust proxy untuk deployment di balik Nginx / reverse proxy / Cloudflare
app.set('trust proxy', process.env.TRUST_PROXY ? (Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY) : true);

// `?status[not]=x` tetap teks biasa, tidak menjadi objek yang bisa masuk sebagai operator ke filter Prisma.
app.set('query parser', 'simple');

// Disable ETag dan aktifkan no-store untuk mencegah kebocoran cache antar akun / sesi (P0 Tenant Isolation)
app.set('etag', false);

// Security & utility middlewares
app.use(helmet());
app.use((req, res, next) => {
  // Tanpa Pragma: Chrome menganggap `Pragma: no-cache` selalu basi, sehingga gambar beranda ber-max-age ikut diunduh ulang.
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Expires', '0');
  res.set('Surrogate-Control', 'no-store');
  res.set('Vary', 'Authorization, Accept-Encoding, X-Active-Role, X-File-As-Json');
  next();
});

const corsOptions = {
  origin: (origin, callback) => {
    // Izinkan request tanpa origin (seperti mobile apps, curl, server-to-server)
    if (!origin) return callback(null, true);
    if (ENV.ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Akses diblokir oleh kebijakan CORS untuk origin: ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Active-Role', 'X-File-Name', 'X-File-Label', 'X-File-As-Json'],
};

app.use(cors(corsOptions));
// Token tautan perbaikan pendaftaran masih berlaku saat tercatat, jadi tidak ditulis ke log.
morgan.token('url', req => req.originalUrl.replace(/(\/publisher-registrations\/revision\/)[^/?]+/, '$1***'));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Redirect root / to /api/v1
app.get('/', (req, res) => res.redirect('/api/v1'));

// Mount API v1
app.use(fileAsJson);
app.use('/api/v1', apiRouter);

// 404 Not Found Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`,
  });
});

// Global Error Handler
app.use(errorHandler);

export default app;
