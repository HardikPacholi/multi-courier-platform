import PQueue from 'p-queue';
import { BatchItemStatus, BatchStatus } from '@prisma/client';
import { config } from '../config';
import { mapDtoToCreateOrderRequest, CreateOrderDto } from '../dto/order.dto';
import { AppError, ErrorCode } from '../errors/AppError';
import { batchRepository } from '../repositories/order.repository';
import { orderService } from './order.service';
import { logFailure } from '../utils/logger';

export class BatchService {
  private readonly queue = new PQueue({ concurrency: config.bulkConcurrency });

  async submitBulkOrders(orders: CreateOrderDto[]) {
    if (orders.length > config.bulkMaxOrders) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Maximum ${config.bulkMaxOrders} orders allowed per batch`,
        400,
      );
    }

    const orderIds = orders.map((o) => o.order_id);
    const batch = await batchRepository.createBatch(orderIds);

    this.processBatch(batch.id, orders).catch((error) => {
      logFailure({
        errorType: 'BATCH_PROCESSING_ERROR',
        message: `Batch ${batch.id} processing failed: ${error instanceof Error ? error.message : 'Unknown'}`,
        stack: error instanceof Error ? error.stack : undefined,
      });
    });

    return {
      success: true as const,
      data: {
        batch_id: batch.id,
        status: batch.status,
        total_orders: batch.totalOrders,
        message:
          'Batch accepted for processing. Poll GET /api/v1/batches/{batch_id} for results.',
      },
    };
  }

  private async processBatch(batchId: string, orders: CreateOrderDto[]): Promise<void> {
    await batchRepository.setBatchProcessing(batchId);
    const batch = await batchRepository.findById(batchId);
    if (!batch) return;

    let successCount = 0;
    let failureCount = 0;
    let skippedCount = 0;

    const tasks = orders.map((orderDto) =>
      this.queue.add(async () => {
        const item = batch.items.find((i) => i.orderId === orderDto.order_id);
        if (!item) return;

        await batchRepository.updateItem(item.id, { status: BatchItemStatus.PROCESSING });

        try {
          const request = mapDtoToCreateOrderRequest(orderDto);
          const result = await orderService.createOrder(request);

          await batchRepository.updateItem(item.id, {
            status: BatchItemStatus.SUCCESS,
            internalOrderId: result.data.internal_id,
          });
          successCount++;
        } catch (error) {
          if (error instanceof AppError && error.code === ErrorCode.DUPLICATE_ORDER) {
            await batchRepository.updateItem(item.id, {
              status: BatchItemStatus.SKIPPED,
              errorCode: ErrorCode.DUPLICATE_ORDER,
              errorMessage: error.message,
            });
            skippedCount++;
            return;
          }

          const errorCode =
            error instanceof AppError ? error.code : ErrorCode.INTERNAL_ERROR;
          const errorMessage =
            error instanceof Error ? error.message : 'Unknown error during batch processing';

          await batchRepository.updateItem(item.id, {
            status: BatchItemStatus.FAILED,
            errorCode,
            errorMessage,
          });
          failureCount++;

          logFailure({
            orderId: orderDto.order_id,
            courierPartner: orderDto.courier_partner,
            errorType: errorCode,
            message: errorMessage,
            stack: error instanceof Error ? error.stack : undefined,
          });
        }
      }),
    );

    await Promise.all(tasks);

    let batchStatus: BatchStatus = BatchStatus.COMPLETED;
    if (failureCount > 0 && successCount > 0) {
      batchStatus = BatchStatus.PARTIALLY_COMPLETED;
    } else if (failureCount > 0 && successCount === 0) {
      batchStatus = BatchStatus.FAILED;
    }

    await batchRepository.updateBatchStatus(batchId, batchStatus, {
      success: successCount,
      failure: failureCount,
      skipped: skippedCount,
    });
  }

  async getBatchStatus(batchId: string) {
    const batch = await batchRepository.findById(batchId);
    if (!batch) {
      throw new AppError(ErrorCode.BATCH_NOT_FOUND, `Batch '${batchId}' not found`, 404);
    }

    return {
      success: true as const,
      data: {
        batch_id: batch.id,
        status: batch.status,
        total_orders: batch.totalOrders,
        success_count: batch.successCount,
        failure_count: batch.failureCount,
        skipped_count: batch.skippedCount,
        created_at: batch.createdAt,
        completed_at: batch.completedAt,
        orders: batch.items.map((item) => ({
          order_id: item.orderId,
          status: item.status,
          internal_id: item.internalOrderId,
          awb_number: item.order?.awbNumber,
          shipment_status: item.order?.status,
          error_code: item.errorCode,
          error_message: item.errorMessage,
        })),
      },
    };
  }
}

export const batchService = new BatchService();
