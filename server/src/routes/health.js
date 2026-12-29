import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('mediseek-api'),
  timestamp: z.string().datetime(),
});

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const payload = {
    status: 'ok',
    service: 'mediseek-api',
    timestamp: new Date().toISOString(),
  };
  const validated = healthResponseSchema.parse(payload);
  res.json(validated);
});
