import { ShipmentStatus } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import {
  CancelOrderResult,
  CreateOrderRequest,
  CreateOrderResult,
  CourierAdapter,
  TrackingResult,
} from '../types';

const mockStore = new Map<
  string,
  {
    awb: string;
    status: ShipmentStatus;
    orderId: string;
    history: Array<{ status: ShipmentStatus; courierStatus: string; location?: string }>;
  }
>();

export class MockCourierAdapter implements CourierAdapter {
  readonly partnerId = 'mockcourier';

  async createOrder(request: CreateOrderRequest): Promise<CreateOrderResult> {
    await this.simulateLatency();

    if (request.orderId.startsWith('FAIL-')) {
      throw new Error('Mock courier simulated failure');
    }

    const awbNumber = `MOCK${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const rawRequest = { ...request, mappedBy: 'mockcourier' };
    const rawResponse = {
      success: true,
      awb: awbNumber,
      orderNumber: request.orderId,
      status: 'CREATED',
    };

    mockStore.set(awbNumber, {
      awb: awbNumber,
      status: ShipmentStatus.CREATED,
      orderId: request.orderId,
      history: [
        {
          status: ShipmentStatus.CREATED,
          courierStatus: 'MANIFESTED',
          location: 'Mock Hub',
        },
      ],
    });

    return {
      courierOrderId: request.orderId,
      awbNumber,
      status: ShipmentStatus.CREATED,
      rawRequest,
      rawResponse,
    };
  }

  async trackShipment(awbNumber: string): Promise<TrackingResult> {
    await this.simulateLatency();

    const shipment = mockStore.get(awbNumber);
    if (!shipment) {
      return {
        awbNumber,
        currentStatus: ShipmentStatus.IN_TRANSIT,
        events: [
          {
            status: ShipmentStatus.CREATED,
            courierStatus: 'MANIFESTED',
            location: 'Mock Hub',
            rawPayload: { simulated: true },
          },
          {
            status: ShipmentStatus.IN_TRANSIT,
            courierStatus: 'IN_TRANSIT',
            location: 'Mock Transit Center',
            rawPayload: { simulated: true },
          },
        ],
        rawResponse: { awb: awbNumber, status: 'IN_TRANSIT', simulated: true },
      };
    }

    return {
      awbNumber,
      currentStatus: shipment.status,
      events: shipment.history.map((h) => ({
        ...h,
        rawPayload: h,
      })),
      rawResponse: { awb: awbNumber, status: shipment.status, history: shipment.history },
    };
  }

  async cancelOrder(awbNumber: string): Promise<CancelOrderResult> {
    await this.simulateLatency();

    const shipment = mockStore.get(awbNumber);
    if (shipment) {
      shipment.status = ShipmentStatus.CANCELLED;
      shipment.history.push({
        status: ShipmentStatus.CANCELLED,
        courierStatus: 'CANCELLED',
        location: 'Mock Hub',
      });
    }

    return {
      success: true,
      status: ShipmentStatus.CANCELLED,
      rawRequest: { awbs: awbNumber },
      rawResponse: { success: true, awb: awbNumber, status: 'CANCELLED' },
    };
  }

  private async simulateLatency(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 100));
  }
}

export function generateMockOrderId(): string {
  return `MOCK-${uuidv4().slice(0, 8).toUpperCase()}`;
}
