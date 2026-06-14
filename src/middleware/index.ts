import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodSchema } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { AppError, ErrorCode } from '../errors/AppError';
import { logger } from '../utils/logger';
import { courierRegistry } from '../couriers/CourierRegistry';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export function requestIdMiddleware(req: Request, _res: Response, next: NextFunction): void {
  req.requestId = (req.headers['x-request-id'] as string) || uuidv4();
  next();
}

export function validateBody(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    const response = error.toResponse();
    if (req.requestId) {
      response.error.requestId = req.requestId;
    }
    res.status(error.statusCode).json(response);
    return;
  }

  if (error instanceof ZodError) {
    const details = error.errors.map((e) => ({
      field: e.path.join('.') || 'body',
      message: e.message,
    }));

    res.status(400).json({
      success: false,
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request validation failed',
        details,
        requestId: req.requestId,
      },
    });
    return;
  }

  logger.error('Unhandled error', {
    requestId: req.requestId,
    errorType: 'UNHANDLED',
    message: error instanceof Error ? error.message : 'Unknown error',
    stack: error instanceof Error ? error.stack : undefined,
  });

  res.status(500).json({
    success: false,
    error: {
      code: ErrorCode.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
      requestId: req.requestId,
    },
  });
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: ErrorCode.ORDER_NOT_FOUND,
      message: 'Endpoint not found',
    },
  });
}

export function healthHandler(_req: Request, res: Response): void {
  res.json({
    success: true,
    data: {
      status: 'healthy',
      supported_couriers: courierRegistry.getSupportedCouriers(),
    },
  });
}
