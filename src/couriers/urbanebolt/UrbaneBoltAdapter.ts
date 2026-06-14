import { ShipmentStatus } from '@prisma/client';
import { config } from '../../config';
import { AppError, ErrorCode } from '../../errors/AppError';
import { HttpClient, isAxiosError } from '../../utils/httpClient';
import { logFailure } from '../../utils/logger';
import {
  CancelOrderResult,
  CourierAdapter,
  CreateOrderRequest,
  CreateOrderResult,
  TrackingResult,
} from '../types';

interface TokenResponse {
  status?: string;
  message?: string;
  token?: string;
  access_token?: string;
  data?: { token?: string };
}

interface ManifestSuccessItem {
  status?: string;
  orderNumber?: string;
  awbNumber?: string | number;
  awb?: string | number;
  AWB?: string | number;
  message?: string;
}

interface ManifestResponse {
  status?: string;
  message?: string;
  successResponse?: ManifestSuccessItem[];
  errorResponse?: Array<{ orderNumber?: string; message?: string; error?: string }>;
}

interface TrackingScan {
  statusDateTime?: string;
  statusCode?: string;
  statusCodeDescription?: string;
  currentLocation?: string;
  reasonCode?: string;
  reasonCodeDescription?: string;
}

interface TrackingData {
  awbNumber?: string | number;
  orderNumber?: string;
  currentStatusCode?: string;
  currentStatusCodeDescription?: string;
  currentLocation?: string;
  scans?: TrackingScan[];
}

interface TrackingResponse {
  status?: string;
  message?: string;
  data?: TrackingData;
}

const STATUS_MAP: Record<string, ShipmentStatus> = {
  created: ShipmentStatus.CREATED,
  manifested: ShipmentStatus.CREATED,
  shipment_manifested: ShipmentStatus.CREATED,
  success: ShipmentStatus.CREATED,
  man: ShipmentStatus.CREATED,
  booked: ShipmentStatus.CREATED,
  pending: ShipmentStatus.PENDING,
  picked: ShipmentStatus.PICKED_UP,
  picked_up: ShipmentStatus.PICKED_UP,
  pickup: ShipmentStatus.PICKED_UP,
  in_transit: ShipmentStatus.IN_TRANSIT,
  transit: ShipmentStatus.IN_TRANSIT,
  ofd: ShipmentStatus.OUT_FOR_DELIVERY,
  out_for_delivery: ShipmentStatus.OUT_FOR_DELIVERY,
  delivered: ShipmentStatus.DELIVERED,
  dl: ShipmentStatus.DELIVERED,
  cancelled: ShipmentStatus.CANCELLED,
  canceled: ShipmentStatus.CANCELLED,
  failed: ShipmentStatus.FAILED,
  rto: ShipmentStatus.FAILED,
  undelivered: ShipmentStatus.FAILED,
};

function mapStatus(raw?: string): ShipmentStatus {
  if (!raw) return ShipmentStatus.CREATED;
  const key = raw.toLowerCase().replace(/\s+/g, '_');
  return STATUS_MAP[key] ?? ShipmentStatus.IN_TRANSIT;
}

function extractAwb(item?: ManifestSuccessItem): string | undefined {
  if (!item) return undefined;
  const awb = item.awbNumber ?? item.awb ?? item.AWB;
  return awb !== undefined && awb !== null ? String(awb) : undefined;
}

function parseManifestResponse(
  rawResponse: ManifestResponse,
  orderId: string,
): { awbNumber: string; courierOrderId: string; status: ShipmentStatus } {
  if (rawResponse.status?.toLowerCase() === 'failed') {
    const errorItem = rawResponse.errorResponse?.[0];
    throw new AppError(
      ErrorCode.COURIER_CLIENT_ERROR,
      errorItem?.message ?? errorItem?.error ?? rawResponse.message ?? 'Courier rejected the order',
      502,
    );
  }

  const successItem =
    rawResponse.successResponse?.find((item) => item.orderNumber === orderId) ??
    rawResponse.successResponse?.[0];

  const awbNumber = extractAwb(successItem);
  if (!awbNumber) {
    const errorItem = rawResponse.errorResponse?.[0];
    if (errorItem) {
      throw new AppError(
        ErrorCode.COURIER_CLIENT_ERROR,
        errorItem.message ?? errorItem.error ?? 'Courier rejected the order',
        502,
      );
    }
    throw new AppError(
      ErrorCode.COURIER_CLIENT_ERROR,
      'Courier did not return an AWB number for the order',
      502,
    );
  }

  return {
    awbNumber,
    courierOrderId: successItem?.orderNumber ?? orderId,
    status: mapStatus(successItem?.status ?? 'CREATED'),
  };
}

export class UrbaneBoltAdapter implements CourierAdapter {
  readonly partnerId = 'urbanebolt';
  private readonly httpClient: HttpClient;
  private token: string | null = null;
  private tokenExpiresAt = 0;

  constructor() {
    this.httpClient = new HttpClient(config.urbanebolt.baseUrl);
  }

  private mapToManifestPayload(request: CreateOrderRequest): Record<string, unknown> {
    const item = request.items[0];
    const returnAddr = request.returnAddress ?? request.shipper;

    return {
      customerCode: config.urbanebolt.customerCode,
      orderNumber: request.orderId,
      declaredValue: item.declaredValue,
      itemDescription: item.description,
      collectableValue: item.collectableValue ?? (request.payMode === 'COD' ? item.declaredValue : 0),
      height: item.height ?? 10,
      length: item.length ?? 10,
      breadth: item.breadth ?? 10,
      weight: item.weight,
      pieces: item.quantity,
      serviceType: request.serviceType ?? 'SDD',
      payMode: request.payMode === 'PREPAID' ? 'PPD' : request.payMode,
      shprName: request.shipper.name,
      shprEmail: request.shipper.email ?? '',
      shprMobile: Number(request.shipper.mobile),
      shprAddress: request.shipper.address,
      shprCity: request.shipper.city,
      shprState: request.shipper.state,
      shprPincode: Number(request.shipper.pincode),
      shprCountry: request.shipper.country ?? 'INDIA',
      shprAddressType: request.shipper.addressType ?? 'Seller',
      consName: request.consignee.name,
      consEmail: request.consignee.email ?? '',
      consMobile: Number(request.consignee.mobile),
      consAddress: request.consignee.address,
      consCity: request.consignee.city,
      consState: request.consignee.state,
      consPincode: Number(request.consignee.pincode),
      consCountry: request.consignee.country ?? 'INDIA',
      consAddressType: request.consignee.addressType ?? 'Home',
      rtnName: returnAddr.name,
      rtnEmail: returnAddr.email ?? '',
      rtnMobile: Number(returnAddr.mobile),
      rtnAddress: returnAddr.address,
      rtnCity: returnAddr.city,
      rtnState: returnAddr.state,
      rtnPincode: Number(returnAddr.pincode),
      rtnCountry: returnAddr.country ?? 'INDIA',
      rtnAddressType: returnAddr.addressType ?? 'Seller',
      invoiceNumber: request.invoiceNumber ?? request.orderId,
      invoiceDate: request.invoiceDate ?? new Date().toISOString().split('T')[0],
      invoiceValue: request.invoiceValue ?? item.declaredValue,
      itemQuantity: item.quantity,
    };
  }

  private async authenticate(force = false): Promise<string> {
    if (!force && this.token && Date.now() < this.tokenExpiresAt) {
      return this.token;
    }

    try {
      const response = await this.httpClient.post<TokenResponse>('/api/v1/auth/getToken/', {
        username: config.urbanebolt.username,
        password: config.urbanebolt.password,
      });

      if (response.status?.toLowerCase() === 'failed') {
        throw new AppError(
          ErrorCode.COURIER_AUTH_ERROR,
          response.message ?? 'Courier authentication failed',
          502,
        );
      }

      const token =
        response.access_token ?? response.token ?? response.data?.token ?? null;

      if (!token) {
        throw new AppError(
          ErrorCode.COURIER_AUTH_ERROR,
          'Failed to obtain authentication token from courier',
          502,
        );
      }

      this.token = token;
      this.tokenExpiresAt = Date.now() + 55 * 60 * 1000;
      return token;
    } catch (error) {
      this.handleCourierError(error, 'authenticate');
      throw error;
    }
  }

  private async withAuth<T>(fn: (token: string) => Promise<T>, retried = false): Promise<T> {
    try {
      const token = await this.authenticate();
      return await fn(token);
    } catch (error) {
      if (!retried && error instanceof AppError && error.code === ErrorCode.COURIER_AUTH_ERROR) {
        await this.authenticate(true);
        return this.withAuth(fn, true);
      }
      if (
        !retried &&
        isAxiosError(error) &&
        (error.response?.status === 401 || error.response?.status === 403)
      ) {
        await this.authenticate(true);
        return this.withAuth(fn, true);
      }
      throw error;
    }
  }

  private handleCourierError(error: unknown, operation: string, orderId?: string): never {
    if (error instanceof AppError) throw error;

    if (isAxiosError(error)) {
      logFailure({
        orderId,
        courierPartner: this.partnerId,
        errorType: 'COURIER_API_ERROR',
        message: `UrbaneBolt ${operation} failed: ${error.message}`,
        stack: error.stack,
      });

      const status = error.response?.status;
      if (status === 401 || status === 403) {
        throw new AppError(
          ErrorCode.COURIER_AUTH_ERROR,
          'Courier authentication failed',
          502,
        );
      }
      if (status && status >= 400 && status < 500) {
        throw new AppError(
          ErrorCode.COURIER_CLIENT_ERROR,
          `Courier rejected the ${operation} request`,
          502,
        );
      }
      if (error.code === 'ECONNABORTED') {
        throw new AppError(ErrorCode.COURIER_TIMEOUT, 'Courier request timed out', 504);
      }
      if (!error.response) {
        throw new AppError(
          ErrorCode.COURIER_NETWORK_ERROR,
          'Unable to reach courier service',
          503,
        );
      }
      throw new AppError(
        ErrorCode.COURIER_SERVER_ERROR,
        'Courier service is temporarily unavailable',
        503,
      );
    }

    logFailure({
      orderId,
      courierPartner: this.partnerId,
      errorType: 'UNKNOWN',
      message: `Unexpected error during UrbaneBolt ${operation}`,
      stack: error instanceof Error ? error.stack : undefined,
    });

    throw new AppError(ErrorCode.INTERNAL_ERROR, 'An unexpected error occurred', 500);
  }

  async createOrder(request: CreateOrderRequest): Promise<CreateOrderResult> {
    const manifestPayload = this.mapToManifestPayload(request);

    try {
      const rawResponse = await this.withAuth((token) =>
        this.httpClient.post<ManifestResponse>(
          '/api/v1/services/manifest/',
          [manifestPayload],
          { headers: { Authorization: `Bearer ${token}` } },
        ),
      );

      const parsed = parseManifestResponse(rawResponse, request.orderId);

      return {
        courierOrderId: parsed.courierOrderId,
        awbNumber: parsed.awbNumber,
        status: parsed.status,
        rawRequest: [manifestPayload],
        rawResponse,
      };
    } catch (error) {
      this.handleCourierError(error, 'createOrder', request.orderId);
    }
  }

  async trackShipment(awbNumber: string): Promise<TrackingResult> {
    try {
      const rawResponse = await this.withAuth((token) =>
        this.httpClient.get<TrackingResponse>(
          `/api/v1/services/tracking-pub/?awb=${encodeURIComponent(awbNumber)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        ),
      );

      if (rawResponse.status?.toLowerCase() === 'failed') {
        throw new AppError(
          ErrorCode.COURIER_CLIENT_ERROR,
          rawResponse.message ?? 'Courier could not track the shipment',
          502,
        );
      }

      const data = rawResponse.data;
      const currentRawStatus =
        data?.currentStatusCodeDescription ??
        data?.currentStatusCode ??
        'CREATED';

      const events = (data?.scans ?? []).map((scan) => ({
        status: mapStatus(scan.statusCodeDescription ?? scan.statusCode),
        courierStatus: scan.statusCodeDescription ?? scan.statusCode ?? 'UNKNOWN',
        location: scan.currentLocation,
        timestamp: scan.statusDateTime ? new Date(scan.statusDateTime) : undefined,
        rawPayload: scan,
      }));

      return {
        awbNumber: data?.awbNumber ? String(data.awbNumber) : awbNumber,
        currentStatus: mapStatus(currentRawStatus),
        events,
        rawResponse,
      };
    } catch (error) {
      this.handleCourierError(error, 'trackShipment');
    }
  }

  async cancelOrder(awbNumber: string): Promise<CancelOrderResult> {
    const cancelPayload = { awbs: awbNumber };

    try {
      const rawResponse = await this.withAuth((token) =>
        this.httpClient.post<{ status?: string; failureResponse?: Array<{ message?: string }> }>(
          '/api/v1/services/cancel/',
          cancelPayload,
          { headers: { Authorization: `Bearer ${token}` } },
        ),
      );

      if (rawResponse.status?.toLowerCase() === 'failed') {
        const reason = rawResponse.failureResponse?.[0]?.message ?? 'Courier rejected cancellation';
        throw new AppError(ErrorCode.COURIER_CLIENT_ERROR, reason, 502);
      }

      return {
        success: true,
        status: ShipmentStatus.CANCELLED,
        rawRequest: cancelPayload,
        rawResponse,
      };
    } catch (error) {
      this.handleCourierError(error, 'cancelOrder');
    }
  }
}
