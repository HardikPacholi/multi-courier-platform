import winston from 'winston';
import { config } from '../config';

const { combine, timestamp, json, colorize, printf } = winston.format;

const devFormat = printf(({ level, message, timestamp: ts, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `${ts} [${level}]: ${message}${metaStr}`;
});

export const logger = winston.createLogger({
  level: config.logLevel,
  format: combine(timestamp(), json()),
  defaultMeta: { service: 'multi-courier-platform' },
  transports: [
    new winston.transports.Console({
      format:
        config.nodeEnv === 'development'
          ? combine(colorize(), timestamp(), devFormat)
          : combine(timestamp(), json()),
    }),
  ],
});

export function logFailure(context: {
  orderId?: string;
  courierPartner?: string;
  requestId?: string;
  errorType: string;
  message: string;
  stack?: string;
}): void {
  logger.error(context.message, {
    orderId: context.orderId,
    courierPartner: context.courierPartner,
    requestId: context.requestId,
    errorType: context.errorType,
    stack: context.stack,
  });
}
