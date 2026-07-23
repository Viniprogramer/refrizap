import axios from "axios";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableAxiosError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;

  const status = error.response?.status;
  if (status && (status >= 500 || status === 429)) {
    return true;
  }

  return Boolean(error.code);
}

function isRetryableOpenAiError(error: unknown): boolean {
  const status = typeof error === "object" && error ? (error as { status?: number }).status : undefined;
  return typeof status === "number" && (status >= 500 || status === 429);
}

function isRetryableError(error: unknown): boolean {
  return isRetryableAxiosError(error) || isRetryableOpenAiError(error);
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxRetries: number;
    baseDelayMs: number;
  }
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      const isLastAttempt = attempt >= options.maxRetries;
      if (isLastAttempt || !isRetryableError(error)) {
        throw error;
      }

      const delay = options.baseDelayMs * 2 ** attempt;
      await sleep(delay);
    }
  }

  throw lastError;
}
