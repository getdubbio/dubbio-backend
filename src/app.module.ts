import { Module } from "@nestjs/common";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { DrizzleModule } from "@nestjs/drizzle";
import { QueueModule } from "./infrastructure/queue/queue.module.js";
import { DevPingController } from "./infrastructure/queue/dev-ping.controller.js";
import { db } from "./database/db.js";
import { AllExceptionsFilter } from "./common/errors/all-exceptions.filter.js";
import { AppValidationPipe } from "./common/pipes/zod-validation.pipe.js";
import { AuthModule } from "./modules/auth/auth.module.js";

@Module({
  imports: [
    // already register the module globally, pass to it the db instance created manually to be reused by nest
    DrizzleModule.forRoot({ db }),
    AuthModule,
    QueueModule,
  ],
  controllers: [DevPingController], // TEMP
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useClass: AppValidationPipe },
  ],
})
export class AppModule {}
