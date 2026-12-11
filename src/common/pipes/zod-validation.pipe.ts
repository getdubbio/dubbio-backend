import type { PipeTransform, Type } from "@nestjs/common";
import { createZodValidationPipe } from "nestjs-zod";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error.js";

// Global validation pipe (registered as APP_PIPE in AppModule). Validates any
// @Body/@Param/@Query typed with a DTO made by createZodDto(schema), and hands
// the controller the parsed value (transforms and defaults applied).
// A failure becomes our VALIDATION_FAILED error (docs/errors.md).
export const AppValidationPipe: Type<PipeTransform> = createZodValidationPipe({
  strictSchemaDeclaration: true,
  createValidationException: (error) =>
    new AppError("VALIDATION_FAILED", "Request validation failed.", {
      fields:
        error instanceof ZodError
          ? error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            }))
          : [],
    }),
});
