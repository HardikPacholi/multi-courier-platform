import { CourierRegistry } from '../couriers/CourierRegistry';
import { MockCourierAdapter } from '../couriers/mock/MockCourierAdapter';
import { CreateOrderRequest } from '../couriers/types';

describe('CourierRegistry', () => {
  it('registers and retrieves adapters', () => {
    const registry = new CourierRegistry();
    const mock = new MockCourierAdapter();
    registry.register(mock);

    expect(registry.get('mockcourier')).toBe(mock);
    expect(registry.getSupportedCouriers()).toContain('mockcourier');
  });

  it('throws for unknown courier', () => {
    const registry = new CourierRegistry();
    expect(() => registry.get('unknown')).toThrow('Unknown courier partner');
  });
});

describe('MockCourierAdapter', () => {
  const adapter = new MockCourierAdapter();

  const sampleRequest: CreateOrderRequest = {
    orderId: 'TEST-001',
    courierPartner: 'mockcourier',
    payMode: 'PPD',
    shipper: {
      name: 'Shipper',
      mobile: '9876543210',
      address: '123 St',
      city: 'Delhi',
      state: 'Delhi',
      pincode: '110001',
    },
    consignee: {
      name: 'Consignee',
      mobile: '9123456780',
      address: '456 Ave',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
    },
    items: [{ description: 'Item', quantity: 1, weight: 1, declaredValue: 100 }],
  };

  it('creates order and returns AWB', async () => {
    const result = await adapter.createOrder(sampleRequest);
    expect(result.awbNumber).toMatch(/^MOCK/);
    expect(result.status).toBe('CREATED');
  });

  it('tracks shipment', async () => {
    const created = await adapter.createOrder({ ...sampleRequest, orderId: 'TEST-002' });
    const tracking = await adapter.trackShipment(created.awbNumber!);
    expect(tracking.awbNumber).toBe(created.awbNumber);
    expect(tracking.events.length).toBeGreaterThan(0);
  });

  it('cancels shipment', async () => {
    const created = await adapter.createOrder({ ...sampleRequest, orderId: 'TEST-003' });
    const cancelled = await adapter.cancelOrder(created.awbNumber!);
    expect(cancelled.success).toBe(true);
    expect(cancelled.status).toBe('CANCELLED');
  });
});
