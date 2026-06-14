import { AppError, ErrorCode } from '../errors/AppError';
import { SUPPORTED_COURIERS } from '../config';
import { CourierAdapter } from './types';

export class CourierRegistry {
  private readonly adapters = new Map<string, CourierAdapter>();

  register(adapter: CourierAdapter): void {
    this.adapters.set(adapter.partnerId.toLowerCase(), adapter);
  }

  get(partnerId: string): CourierAdapter {
    const normalized = partnerId.toLowerCase();
    const adapter = this.adapters.get(normalized);
    if (!adapter) {
      throw new AppError(
        ErrorCode.UNKNOWN_COURIER,
        `Unknown courier partner: '${partnerId}'`,
        400,
        undefined,
        [...SUPPORTED_COURIERS],
      );
    }
    return adapter;
  }

  getSupportedCouriers(): string[] {
    return Array.from(this.adapters.keys());
  }
}

export const courierRegistry = new CourierRegistry();
