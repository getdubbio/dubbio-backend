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
};

// Every error leaves the API as { error: { code, message, details? } }.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppError) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      // A 5xx is a server bug (for example a route skipping validation).
      if (status >= 500)
        this.logger.error(exception.stack ?? exception.message);
      res.status(status).json({
        error: {
          code: CODE_BY_STATUS[status] ?? "INTERNAL_ERROR",
          message: exception.message,
        },
      });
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
