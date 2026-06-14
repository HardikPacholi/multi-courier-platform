export enum ErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  UNKNOWN_COURIER = 'UNKNOWN_COURIER',
  ORDER_NOT_FOUND = 'ORDER_NOT_FOUND',
  BATCH_NOT_FOUND = 'BATCH_NOT_FOUND',
  DUPLICATE_ORDER = 'DUPLICATE_ORDER',
  COURIER_CLIENT_ERROR = 'COURIER_CLIENT_ERROR',
  COURIER_SERVER_ERROR = 'COURIER_SERVER_ERROR',
  COURIER_AUTH_ERROR = 'COURIER_AUTH_ERROR',
  COURIER_TIMEOUT = 'COURIER_TIMEOUT',
  COURIER_NETWORK_ERROR = 'COURIER_NETWORK_ERROR',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  CANCELLATION_NOT_ALLOWED = 'CANCELLATION_NOT_ALLOWED',
}

export interface FieldError {
  field: string;
  message: string;
}

export interface NormalizedErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: FieldError[];
    supportedCouriers?: string[];
    requestId?: string;
  };
}

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly statusCode: number = 500,
    public readonly details?: FieldError[],
    public readonly supportedCouriers?: string[],
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toResponse(): NormalizedErrorResponse {
    return {
      success: false,
      error: {
        code: this.code,
        message: this.message,
        ...(this.details && { details: this.details }),
        ...(this.supportedCouriers && { supportedCouriers: this.supportedCouriers }),
        ...(this.requestId && { requestId: this.requestId }),
      },
    };
  }
}
