import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { AppError, type ErrorCode } from "./app-error.js";

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: "VALIDATION_FAILED",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  413: "PAYLOAD_TOO_LARGE",
};

// Every error leaves the API as { error: { code, message, details? } }.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      // A 5xx is a server bug (for example a route skipping validation).
      if (status >= 500)
        this.logger.error(exception.stack ?? exception.message);

      const code: ErrorCode =
        CODE_BY_STATUS[status] ??
        (status >= 500 ? "INTERNAL_ERROR" : "VALIDATION_FAILED");

      const body =
        exception instanceof AppError
          ? exception.getResponse()
          : { error: { code, message: exception.message } };
      res.status(status).json(body);
      return;
    }

    this.logger.error(
      exception instanceof Error
        ? (exception.stack ?? exception.message)
        : exception,
    );
    res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Unexpected server error." },
    });
  }
}
