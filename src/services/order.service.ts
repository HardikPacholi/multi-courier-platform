import { ShipmentStatus } from '@prisma/client';
import { courierRegistry } from '../couriers/CourierRegistry';
import { CreateOrderRequest } from '../couriers/types';
import { AppError, ErrorCode } from '../errors/AppError';
import { orderRepository } from '../repositories/order.repository';
import { logFailure } from '../utils/logger';
import { isAxiosError } from '../utils/httpClient';

function mapErrorToCode(error: unknown): { code: ErrorCode; message: string } {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message };
  }
  if (isAxiosError(error)) {
    if (error.code === 'ECONNABORTED') {
      return { code: ErrorCode.COURIER_TIMEOUT, message: 'Courier request timed out' };
    }
    if (!error.response) {
      return { code: ErrorCode.COURIER_NETWORK_ERROR, message: 'Unable to reach courier service' };
    }
    if (error.response.status >= 500) {
      return {
        code: ErrorCode.COURIER_SERVER_ERROR,
        message: 'Courier service is temporarily unavailable',
      };
    }
    return { code: ErrorCode.COURIER_CLIENT_ERROR, message: 'Courier rejected the request' };
  }
  return {
    code: ErrorCode.INTERNAL_ERROR,
    message: error instanceof Error ? error.message : 'Unknown error',
  };
}

export class OrderService {
  async createOrder(request: CreateOrderRequest) {
    const existing = await orderRepository.findByOrderId(request.orderId);
    if (existing && existing.status !== ShipmentStatus.FAILED) {
      throw new AppError(
        ErrorCode.DUPLICATE_ORDER,
        `Order with order_id '${request.orderId}' already exists`,
        409,
      );
    }

    const adapter = courierRegistry.get(request.courierPartner);

    const orderRecord =
      existing ??
      (await orderRepository.createPending(request.orderId, request.courierPartner, request));

    try {
      const result = await adapter.createOrder(request);

      const order = await orderRepository.updateSuccess(orderRecord.id, {
        courierOrderId: result.courierOrderId,
        awbNumber: result.awbNumber,
        status: result.status,
        requestPayload: result.rawRequest,
        responsePayload: result.rawResponse,
      });

      return {
        success: true as const,
        data: {
          order_id: order.orderId,
          internal_id: order.id,
          courier_partner: order.courierPartner,
          courier_order_id: order.courierOrderId,
          awb_number: order.awbNumber,
          status: order.status,
          created_at: order.createdAt,
        },
      };
    } catch (error) {
      const mapped = mapErrorToCode(error);

      await orderRepository.updateFailure(orderRecord.id, mapped.message);

      logFailure({
        orderId: request.orderId,
        courierPartner: request.courierPartner,
        errorType: mapped.code,
        message: mapped.message,
        stack: error instanceof Error ? error.stack : undefined,
      });

      throw error instanceof AppError
        ? error
        : new AppError(mapped.code, mapped.message, 502);
    }
  }

  async trackOrder(orderId: string) {
    const order = await orderRepository.findByOrderId(orderId);
    if (!order) {
      throw new AppError(ErrorCode.ORDER_NOT_FOUND, `Order '${orderId}' not found`, 404);
    }

    if (!order.awbNumber) {
      throw new AppError(
        ErrorCode.COURIER_CLIENT_ERROR,
        'Order does not have an AWB number yet',
        400,
      );
    }

    const adapter = courierRegistry.get(order.courierPartner);
    const tracking = await adapter.trackShipment(order.awbNumber);

    await orderRepository.updateStatus(order.id, tracking.currentStatus);

    const newEvents = tracking.events.filter(
      (event) =>
        !order.trackingHistory.some(
          (h) => h.courierStatus === event.courierStatus && h.location === event.location,
        ),
    );

    if (newEvents.length > 0) {
      await orderRepository.appendTrackingEvents(order.id, newEvents);
    }

    const updated = await orderRepository.findByOrderId(orderId);

    return {
      success: true as const,
      data: {
        order_id: order.orderId,
        awb_number: order.awbNumber,
        courier_partner: order.courierPartner,
        current_status: tracking.currentStatus,
        tracking_history: (updated?.trackingHistory ?? []).map((event) => ({
          status: event.status,
          courier_status: event.courierStatus,
          location: event.location,
          timestamp: event.createdAt,
        })),
      },
    };
  }

  async cancelOrder(orderId: string) {
    const order = await orderRepository.findByOrderId(orderId);
    if (!order) {
      throw new AppError(ErrorCode.ORDER_NOT_FOUND, `Order '${orderId}' not found`, 404);
    }

    if (order.status === ShipmentStatus.CANCELLED) {
      return {
        success: true as const,
        data: {
          order_id: order.orderId,
          awb_number: order.awbNumber,
          status: ShipmentStatus.CANCELLED,
          message: 'Order was already cancelled',
        },
      };
    }

    if (
      order.status === ShipmentStatus.DELIVERED ||
      order.status === ShipmentStatus.PICKED_UP ||
      order.status === ShipmentStatus.IN_TRANSIT
    ) {
      throw new AppError(
        ErrorCode.CANCELLATION_NOT_ALLOWED,
        `Cannot cancel order in '${order.status}' status`,
        400,
      );
    }

    if (!order.awbNumber) {
      throw new AppError(
        ErrorCode.COURIER_CLIENT_ERROR,
        'Order does not have an AWB number to cancel',
        400,
      );
    }

    const adapter = courierRegistry.get(order.courierPartner);
    const result = await adapter.cancelOrder(order.awbNumber);

    await orderRepository.updateStatus(order.id, result.status);

    await orderRepository.appendTrackingEvents(order.id, [
      {
        status: ShipmentStatus.CANCELLED,
        courierStatus: 'CANCELLED',
        rawPayload: result.rawResponse,
      },
    ]);

    return {
      success: true as const,
      data: {
        order_id: order.orderId,
        awb_number: order.awbNumber,
        status: ShipmentStatus.CANCELLED,
        message: 'Order cancelled successfully',
      },
    };
  }

  async getOrder(orderId: string) {
    const order = await orderRepository.findByOrderId(orderId);
    if (!order) {
      throw new AppError(ErrorCode.ORDER_NOT_FOUND, `Order '${orderId}' not found`, 404);
    }

    return {
      success: true as const,
      data: {
        order_id: order.orderId,
        internal_id: order.id,
        courier_partner: order.courierPartner,
        courier_order_id: order.courierOrderId,
        awb_number: order.awbNumber,
        status: order.status,
        error_message: order.errorMessage,
        created_at: order.createdAt,
        updated_at: order.updatedAt,
        tracking_history: order.trackingHistory.map((event) => ({
          status: event.status,
          courier_status: event.courierStatus,
          location: event.location,
          timestamp: event.createdAt,
        })),
      },
    };
  }
}

export const orderService = new OrderService();
