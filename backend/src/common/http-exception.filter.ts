import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import type { Request, Response } from "express";
import { ZodError } from "zod";

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const requestId = request.header("x-request-id")?.slice(0, 80) ?? crypto.randomUUID();

    let status = 500;
    let message = "An unexpected error occurred.";
    let details: string[] | undefined;

    if (exception instanceof ZodError) {
      status = 400;
      message = "Request validation failed.";
      details = exception.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const payload = exception.getResponse();
      if (typeof payload === "string") message = payload;
      else if (payload && typeof payload === "object") {
        const record = payload as Record<string, unknown>;
        message = typeof record.message === "string" ? record.message : message;
        details = Array.isArray(record.message)
          ? record.message.filter((entry): entry is string => typeof entry === "string")
          : undefined;
      }
    } else {
      this.logger.error(
        `Unhandled request failure ${request.method} ${request.path} requestId=${requestId}`,
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      ...(details?.length ? { details } : {}),
      requestId,
    });
  }
}
