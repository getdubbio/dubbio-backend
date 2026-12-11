import { HttpException } from "@nestjs/common";

// Codes and statuses are defined in docs/errors.md.
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "PAYLOAD_TOO_LARGE"
  | "INVALID_PROJECT_STATUS"
  | "UPLOAD_ALREADY_PENDING"
  | "UPLOAD_EXPIRED"
  | "QUOTA_EXCEEDED"
  | "INTERNAL_ERROR";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  INVALID_PROJECT_STATUS: 409,
  UPLOAD_ALREADY_PENDING: 409,
  UPLOAD_EXPIRED: 410,
  QUOTA_EXCEEDED: 422,
  INTERNAL_ERROR: 500,
};

export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super({ error: { code, message, details } }, STATUS[code]);
  }
}
