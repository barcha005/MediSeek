import { ZodError } from 'zod';

// Reusable request validation structure for route schemas.
export function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    try {
      if (body) req.body = body.parse(req.body);
      if (query) req.query = query.parse(req.query);
      if (params) req.params = params.parse(req.params);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        error.status = 400;
        error.code = 'VALIDATION_ERROR';
      }
      next(error);
    }
  };
}
