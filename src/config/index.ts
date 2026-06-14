import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const configSchema = z.object({
  port: z.coerce.number().default(3000),
  nodeEnv: z.string().default('development'),
  logLevel: z.string().default('info'),
  databaseUrl: z.string().default('file:./dev.db'),
  httpTimeoutMs: z.coerce.number().default(30000),
  httpRetryCount: z.coerce.number().default(3),
  httpRetryDelayMs: z.coerce.number().default(1000),
  bulkConcurrency: z.coerce.number().default(10),
  bulkMaxOrders: z.coerce.number().default(100),
  urbanebolt: z.object({
    baseUrl: z.string().default('https://uat.urbanebolt.in'),
    username: z.string().default(''),
    password: z.string().default(''),
    customerCode: z.string().default('UEBCUS0008'),
  }),
  mockCourierEnabled: z
    .string()
    .transform((v) => v === 'true')
    .pipe(z.boolean())
    .default('true'),
});

export type AppConfig = z.infer<typeof configSchema>;

export const config: AppConfig = configSchema.parse({
  port: process.env.PORT,
  nodeEnv: process.env.NODE_ENV,
  logLevel: process.env.LOG_LEVEL,
  databaseUrl: process.env.DATABASE_URL,
  httpTimeoutMs: process.env.HTTP_TIMEOUT_MS,
  httpRetryCount: process.env.HTTP_RETRY_COUNT,
  httpRetryDelayMs: process.env.HTTP_RETRY_DELAY_MS,
  bulkConcurrency: process.env.BULK_CONCURRENCY,
  bulkMaxOrders: process.env.BULK_MAX_ORDERS,
  urbanebolt: {
    baseUrl: process.env.URBANEBOLT_BASE_URL,
    username: process.env.URBANEBOLT_USERNAME,
    password: process.env.URBANEBOLT_PASSWORD,
    customerCode: process.env.URBANEBOLT_CUSTOMER_CODE,
  },
  mockCourierEnabled: process.env.MOCK_COURIER_ENABLED ?? 'true',
});

export const SUPPORTED_COURIERS = ['urbanebolt', 'mockcourier'] as const;
export type CourierPartner = (typeof SUPPORTED_COURIERS)[number];
