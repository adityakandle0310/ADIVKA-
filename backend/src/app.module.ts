import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { APP_GUARD } from "@nestjs/core";
import { HttpExceptionFilter } from "./common/http-exception.filter.js";
import { RequestLoggingInterceptor } from "./common/request-logging.interceptor.js";
import { BigIntSerializationInterceptor } from "./common/bigint-serialization.interceptor.js";
import { AuthModule } from "./auth/auth.module.js";
import { CsrfGuard } from "./auth/csrf.guard.js";
import { HealthModule } from "./health/health.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { AuditModule } from "./common/audit.module.js";
import { PropertiesModule } from "./properties/properties.module.js";
import { BookingsModule } from "./bookings/bookings.module.js";
import { PaymentsModule } from "./payments/payments.module.js";
import { OwnersModule } from "./owners/owners.module.js";
import { FavouritesModule } from "./favourites/favourites.module.js";
import { SupportModule } from "./support/support.module.js";
import { CommissionsModule } from "./commissions/commissions.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env", "../.env"] }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuditModule,
    AuthModule,
    HealthModule,
    PropertiesModule,
    BookingsModule,
    PaymentsModule,
    OwnersModule,
    FavouritesModule,
    SupportModule,
    CommissionsModule,
    NotificationsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    HttpExceptionFilter,
    RequestLoggingInterceptor,
    BigIntSerializationInterceptor,
  ],
})
export class AppModule {}
