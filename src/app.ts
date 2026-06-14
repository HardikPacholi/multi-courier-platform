import express from 'express';
import {
  bulkCreateOrders,
  bulkOrderSchema,
  cancelOrder,
  createOrder,
  createOrderSchema,
  getBatchStatus,
  getOrder,
  trackOrder,
} from './controllers/order.controller';
import {
  errorHandler,
  healthHandler,
  notFoundHandler,
  requestIdMiddleware,
  validateBody,
} from './middleware';

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '2mb' }));
  app.use(requestIdMiddleware);

  app.get('/health', healthHandler);

  const router = express.Router();

  router.post('/orders', validateBody(createOrderSchema), createOrder);
  router.post('/orders/bulk', validateBody(bulkOrderSchema), bulkCreateOrders);
  router.get('/orders/:order_id', getOrder);
  router.get('/orders/:order_id/track', trackOrder);
  router.post('/orders/:order_id/cancel', cancelOrder);
  router.get('/batches/:batch_id', getBatchStatus);

  app.use('/api/v1', router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
