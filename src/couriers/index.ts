import { config } from '../config';
import { courierRegistry } from './CourierRegistry';
import { MockCourierAdapter } from './mock/MockCourierAdapter';
import { UrbaneBoltAdapter } from './urbanebolt/UrbaneBoltAdapter';

export function registerCouriers(): void {
  courierRegistry.register(new UrbaneBoltAdapter());

  if (config.mockCourierEnabled) {
    courierRegistry.register(new MockCourierAdapter());
  }
}
