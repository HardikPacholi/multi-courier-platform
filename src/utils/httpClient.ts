import axios, { AxiosError, AxiosInstance, AxiosRequestConfig } from 'axios';
import axiosRetry from 'axios-retry';
import { config } from '../config';
import { logger } from './logger';

export class HttpClient {
  private readonly client: AxiosInstance;

  constructor(baseURL?: string, timeoutMs?: number) {
    this.client = axios.create({
      baseURL,
      timeout: timeoutMs ?? config.httpTimeoutMs,
      headers: { 'Content-Type': 'application/json' },
    });

    axiosRetry(this.client, {
      retries: config.httpRetryCount,
      retryDelay: (retryCount) =>
        axiosRetry.exponentialDelay(retryCount, undefined, config.httpRetryDelayMs),
      retryCondition: (error: AxiosError) => {
        const status = error.response?.status;
        if (status && status >= 400 && status < 500 && status !== 429) {
          return false;
        }
        return (
          axiosRetry.isNetworkOrIdempotentRequestError(error) ||
          (status !== undefined && status >= 500) ||
          status === 429
        );
      },
      onRetry: (retryCount, error, requestConfig) => {
        logger.warn('Retrying HTTP request', {
          retryCount,
          url: requestConfig.url,
          method: requestConfig.method,
          status: (error as AxiosError).response?.status,
        });
      },
    });
  }

  async get<T>(url: string, requestConfig?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.get<T>(url, requestConfig);
    return response.data;
  }

  async post<T>(url: string, data?: unknown, requestConfig?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.post<T>(url, data, requestConfig);
    return response.data;
  }
}

export function isAxiosError(error: unknown): error is AxiosError {
  return axios.isAxiosError(error);
}
