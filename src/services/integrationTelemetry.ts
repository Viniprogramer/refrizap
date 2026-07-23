import axios from "axios";
import { recordIntegrationEvent } from "../db.js";

function getHttpStatus(error: unknown): number | undefined {
  if (axios.isAxiosError(error)) {
    return error.response?.status;
  }

  const status = typeof error === "object" && error ? (error as { status?: number }).status : undefined;
  return typeof status === "number" ? status : undefined;
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export async function executeWithIntegrationTelemetry<T>(
  integration: string,
  operation: () => Promise<T>
): Promise<T> {
  const startedAt = Date.now();

  try {
    const result = await operation();
    await recordIntegrationEvent({
      integration,
      status: "success",
      durationMs: Date.now() - startedAt
    });
    return result;
  } catch (error) {
    await recordIntegrationEvent({
      integration,
      status: "error",
      durationMs: Date.now() - startedAt,
      httpStatus: getHttpStatus(error),
      error: toErrorMessage(error)
    });
    throw error;
  }
}
