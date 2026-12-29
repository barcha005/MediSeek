import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { customerRouter } from './routes/customer.js';
import { sellerRouter } from './routes/seller.js';
import { csrfSynchronisedProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';

function configuredOrigins(env) {
  return (env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
}

export function createApp({ sessionMiddleware = null, authUnavailableCode = 'AUTH_NOT_CONFIGURED', env = process.env } = {}) {
  const app = express();
  const allowedOrigins = configuredOrigins(env);

  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 240, standardHeaders: 'draft-7', legacyHeaders: false }));

  app.use('/api/health', healthRouter);
  if (sessionMiddleware) {
    app.use(sessionMiddleware);
    app.use('/api', (req, res, next) => {
      const origin = req.get('origin');
      if (origin && !allowedOrigins.includes(origin)) {
        return res.status(403).json({ error: { code: 'ORIGIN_FORBIDDEN', message: 'This request origin is not allowed.' } });
      }
      return next();
    });
    app.use('/api', csrfSynchronisedProtection);
  } else {
    app.use('/api', (_req, res) => res.status(503).json({
      error: { code: authUnavailableCode, message: 'Authentication is temporarily unavailable. Please try again shortly.' },
    }));
  }

  app.use('/api/auth', authRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/seller', sellerRouter);
  app.use('/api/admin', adminRouter);
  app.get('/', (_req, res) => res.status(200).json({
    status: 'ok',
    message: 'MediSeek API is running',
  }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp();
