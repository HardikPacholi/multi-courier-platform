import { ShipmentStatus } from '@prisma/client';

export interface Address {
  name: string;
  email?: string;
  mobile: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  addressType?: string;
}

export interface OrderItem {
  description: string;
  quantity: number;
  weight: number;
  length?: number;
  breadth?: number;
  height?: number;
  declaredValue: number;
  collectableValue?: number;
  hsn?: string;
  sku?: string;
}

export interface CreateOrderRequest {
  orderId: string;
  courierPartner: string;
  serviceType?: string;
  payMode: 'COD' | 'PPD' | 'PREPAID';
  shipper: Address;
  consignee: Address;
  returnAddress?: Address;
  items: OrderItem[];
  invoiceNumber?: string;
  invoiceDate?: string;
  invoiceValue?: number;
}

export interface CreateOrderResult {
  courierOrderId?: string;
  awbNumber?: string;
  status: ShipmentStatus;
  rawRequest: unknown;
  rawResponse: unknown;
}

export interface TrackingEventResult {
  status: ShipmentStatus;
  courierStatus: string;
  location?: string;
  timestamp?: Date;
  rawPayload: unknown;
}

export interface TrackingResult {
  awbNumber: string;
  currentStatus: ShipmentStatus;
  events: TrackingEventResult[];
  rawResponse: unknown;
}

export interface CancelOrderResult {
  success: boolean;
  status: ShipmentStatus;
  rawRequest: unknown;
  rawResponse: unknown;
}

export interface CourierAdapter {
  readonly partnerId: string;

  createOrder(request: CreateOrderRequest): Promise<CreateOrderResult>;
  trackShipment(awbNumber: string): Promise<TrackingResult>;
  cancelOrder(awbNumber: string): Promise<CancelOrderResult>;
}
