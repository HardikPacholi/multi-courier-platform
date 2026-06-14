import { BatchItemStatus, BatchStatus, ShipmentStatus } from '@prisma/client';
import { prisma } from '../db/prisma';
import { CreateOrderRequest } from '../couriers/types';

export class OrderRepository {
  async findByOrderId(orderId: string) {
    return prisma.order.findUnique({
      where: { orderId },
      include: { trackingHistory: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async createPending(orderId: string, courierPartner: string, requestPayload: unknown) {
    return prisma.order.create({
      data: {
        orderId,
        courierPartner,
        status: ShipmentStatus.PROCESSING,
        requestPayload: JSON.stringify(requestPayload),
      },
    });
  }

  async updateSuccess(
    id: string,
    data: {
      courierOrderId?: string;
      awbNumber?: string;
      status: ShipmentStatus;
      requestPayload: unknown;
      responsePayload: unknown;
    },
  ) {
    const order = await prisma.order.update({
      where: { id },
      data: {
        courierOrderId: data.courierOrderId,
        awbNumber: data.awbNumber,
        status: data.status,
        requestPayload: JSON.stringify(data.requestPayload),
        responsePayload: JSON.stringify(data.responsePayload),
        errorMessage: null,
      },
    });

    await prisma.trackingEvent.create({
      data: {
        orderId: id,
        status: data.status,
        courierStatus: data.status,
        rawPayload: JSON.stringify(data.responsePayload),
      },
    });

    return order;
  }

  async updateFailure(id: string, errorMessage: string, responsePayload?: unknown) {
    return prisma.order.update({
      where: { id },
      data: {
        status: ShipmentStatus.FAILED,
        errorMessage,
        responsePayload: responsePayload ? JSON.stringify(responsePayload) : undefined,
      },
    });
  }

  async updateStatus(id: string, status: ShipmentStatus) {
    return prisma.order.update({
      where: { id },
      data: { status },
    });
  }

  async appendTrackingEvents(
    orderId: string,
    events: Array<{
      status: ShipmentStatus;
      courierStatus: string;
      location?: string;
      rawPayload: unknown;
    }>,
  ) {
    if (events.length === 0) return;

    await prisma.trackingEvent.createMany({
      data: events.map((event) => ({
        orderId,
        status: event.status,
        courierStatus: event.courierStatus,
        location: event.location,
        rawPayload: JSON.stringify(event.rawPayload),
      })),
    });
  }
}

export class BatchRepository {
  async createBatch(orderIds: string[]) {
    return prisma.batch.create({
      data: {
        totalOrders: orderIds.length,
        status: BatchStatus.PENDING,
        items: {
          create: orderIds.map((orderId) => ({
            orderId,
            status: BatchItemStatus.PENDING,
          })),
        },
      },
      include: { items: true },
    });
  }

  async findById(batchId: string) {
    const batch = await prisma.batch.findUnique({
      where: { id: batchId },
      include: { items: true },
    });

    if (!batch) return null;

    const internalIds = batch.items
      .map((item) => item.internalOrderId)
      .filter((id): id is string => Boolean(id));

    const orders =
      internalIds.length > 0
        ? await prisma.order.findMany({ where: { id: { in: internalIds } } })
        : [];

    const orderMap = new Map(orders.map((order) => [order.id, order]));

    return {
      ...batch,
      items: batch.items.map((item) => ({
        ...item,
        order: item.internalOrderId ? orderMap.get(item.internalOrderId) : undefined,
      })),
    };
  }

  async updateBatchStatus(
    batchId: string,
    status: BatchStatus,
    counts: { success: number; failure: number; skipped: number },
  ) {
    return prisma.batch.update({
      where: { id: batchId },
      data: {
        status,
        successCount: counts.success,
        failureCount: counts.failure,
        skippedCount: counts.skipped,
        completedAt: new Date(),
      },
    });
  }

  async updateItem(
    itemId: string,
    data: {
      status: BatchItemStatus;
      internalOrderId?: string;
      errorCode?: string;
      errorMessage?: string;
    },
  ) {
    return prisma.batchItem.update({
      where: { id: itemId },
      data,
    });
  }

  async setBatchProcessing(batchId: string) {
    return prisma.batch.update({
      where: { id: batchId },
      data: { status: BatchStatus.PROCESSING },
    });
  }
}

export const orderRepository = new OrderRepository();
export const batchRepository = new BatchRepository();
