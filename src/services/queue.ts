import { config } from "../config.js";
import {
  claimNextQueuedMessage,
  completeQueuedMessage,
  markQueuedMessageDeadLetter,
  scheduleQueuedMessageRetry
} from "../db.js";
import { processIncomingMessage } from "./conversation.js";

let workerTimer: NodeJS.Timeout | null = null;
let isProcessing = false;

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function startInboundQueueWorker(): void {
  if (workerTimer) return;

  workerTimer = setInterval(() => {
    void processQueueTick();
  }, config.QUEUE_POLL_INTERVAL_MS);

  void processQueueTick();
}

export function stopInboundQueueWorker(): void {
  if (!workerTimer) return;

  clearInterval(workerTimer);
  workerTimer = null;
}

async function processQueueTick(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;

  try {
    let keepRunning = true;

    while (keepRunning) {
      const job = await claimNextQueuedMessage();
      if (!job) {
        keepRunning = false;
        continue;
      }

      try {
        await processIncomingMessage(job.normalizedPayload as any, job.rawPayload);
        await completeQueuedMessage(job.id);
      } catch (error) {
        const attempts = job.attempts + 1;
        const errorMessage = toErrorMessage(error);
        const maxAttempts = config.QUEUE_MAX_ATTEMPTS;

        if (attempts >= maxAttempts) {
          await markQueuedMessageDeadLetter({
            id: job.id,
            companyId: job.companyId,
            messageId: job.messageId,
            payload: {
              normalizedPayload: job.normalizedPayload,
              rawPayload: job.rawPayload,
              attempts
            },
            error: errorMessage
          });
        } else {
          const retryAfterMs = config.INTEGRATION_RETRY_BASE_MS * 2 ** (attempts - 1);
          await scheduleQueuedMessageRetry({
            id: job.id,
            attempts,
            error: errorMessage,
            retryAfterMs
          });
        }
      }
    }
  } finally {
    isProcessing = false;
  }
}
