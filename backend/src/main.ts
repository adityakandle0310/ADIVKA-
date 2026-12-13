import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { AppModule } from "./app.module.js";
import { HttpExceptionFilter } from "./common/http-exception.filter.js";
import { RequestLoggingInterceptor } from "./common/request-logging.interceptor.js";
import { BigIntSerializationInterceptor } from "./common/bigint-serialization.interceptor.js";
import { env } from "./config/env.js";
import { AuthSessionService } from "./auth/session.service.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const sessions = app.get(AuthSessionService);
  await sessions.initialize();
  app.use(sessions.middleware);
  app.use(helmet());
  app.enableCors({
    origin: env.WEB_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  });
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());
  app.useGlobalInterceptors(new BigIntSerializationInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle("ADIVKA API")
    .setDescription(
      "ADIVKA marketplace API. Production authentication and payment capabilities remain gated by owner decisions.",
    )
    .setVersion("1.0")
    .build();
  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, swaggerConfig));

  app.enableShutdownHooks();
  app
    .getHttpAdapter()
    .getInstance()
    .set("trust proxy", env.NODE_ENV === "production" ? 1 : false);
  await app.listen(env.API_PORT, env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
}

void bootstrap();
