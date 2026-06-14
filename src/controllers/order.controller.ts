import { Request, Response, NextFunction } from 'express';
import { bulkOrderSchema, createOrderSchema, mapDtoToCreateOrderRequest } from '../dto/order.dto';
import { orderService } from '../services/order.service';
import { batchService } from '../services/batch.service';

export async function createOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const request = mapDtoToCreateOrderRequest(req.body);
    const result = await orderService.createOrder(request);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function trackOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const orderId = String(req.params.order_id);
    const result = await orderService.trackOrder(orderId);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function cancelOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const orderId = String(req.params.order_id);
    const result = await orderService.cancelOrder(orderId);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const orderId = String(req.params.order_id);
    const result = await orderService.getOrder(orderId);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function bulkCreateOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await batchService.submitBulkOrders(req.body.orders);
    res.status(202).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getBatchStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const batchId = String(req.params.batch_id);
    const result = await batchService.getBatchStatus(batchId);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export { createOrderSchema, bulkOrderSchema };
