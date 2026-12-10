import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { env } from "../../config/env.js";

export function setupOpenApi(app: INestApplication): void {
  if (env.NODE_ENV !== "development") return;

  const config = new DocumentBuilder()
    .setTitle("Dubbio API")
    .setVersion("0.0.1")
    .build();

  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, config), {
    jsonDocumentUrl: "docs/json",
    explorer: true,
    swaggerOptions: {
      urls: [
        { name: "API", url: "/docs/json" },
        { name: "Auth", url: "/api/auth/open-api/generate-schema" },
      ],
      "urls.primaryName": "API",
    },
  });
}
