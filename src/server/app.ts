import express, { type Express } from 'express';
import { publicRouter } from './routes/public.ts';
import { adminRouter } from './routes/admin.ts';
import { businessRouter } from './routes/business.ts';
import { scannerRouter } from './routes/scanner.ts';
import { customerRouter } from './routes/customer.ts';
import { webhooksRouter } from './routes/webhooks.ts';
import { isPrivateWalletPath, seoRootRouter, seoRouter } from './routes/seo.ts';

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Preserve raw body for Razorpay webhook signature verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );

  // Basic security headers compatible with iframe embedding
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (isPrivateWalletPath(req.path)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // Dynamic SEO endpoints (/robots.txt and /sitemap.xml)
  app.use(seoRootRouter);

  // Mount API routes
  app.use('/api', publicRouter);
  app.use('/api', seoRouter);
  app.use('/api', adminRouter);
  app.use('/api', businessRouter);
  app.use('/api', scannerRouter);
  app.use('/api', customerRouter);
  app.use('/api', webhooksRouter);

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Express error handler (handles malformed JSON, unexpected route errors cleanly)
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const syntaxErr = err as { status?: number; type?: string; message?: string };
    if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    console.error(`Unhandled server error on ${req.method} ${req.originalUrl}:`, err);
    if (req.originalUrl.startsWith('/api')) {
      res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
      return;
    }
    res.status(500).type('text/plain').send('Internal Server Error');
  });

  return app;
}
