import { PrismaClient, ShipmentStatus } from '@prisma/client';
import { config } from '../config';

export const prisma = new PrismaClient({
  datasources: { db: { url: config.databaseUrl } },
});

export async function connectDatabase(): Promise<void> {
  await prisma.$connect();
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export { ShipmentStatus };
