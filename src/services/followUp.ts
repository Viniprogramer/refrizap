import { config } from "../config.js";
import { getFollowUpCandidates, recordFollowUpEvent, saveMessage } from "../db.js";
import { sendTextMessage } from "./whatsapp.js";

let followUpTimer: NodeJS.Timeout | null = null;
let isRunning = false;

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function startFollowUpWorker(): void {
  if (!config.FOLLOW_UP_ENABLED || followUpTimer) return;

  followUpTimer = setInterval(() => {
    void processFollowUpTick();
  }, config.FOLLOW_UP_POLL_INTERVAL_MS);

  void processFollowUpTick();
}

export function stopFollowUpWorker(): void {
  if (!followUpTimer) return;

  clearInterval(followUpTimer);
  followUpTimer = null;
}

async function processFollowUpTick(): Promise<void> {
  if (isRunning) return;
  isRunning = true;

  try {
    const candidates = await getFollowUpCandidates({
      cooldownHours: config.FOLLOW_UP_COOLDOWN_HOURS,
      maxPerConversation: config.FOLLOW_UP_MAX_PER_CONVERSATION,
      limit: config.FOLLOW_UP_BATCH_SIZE
    });

    for (const candidate of candidates) {
      try {
        await sendTextMessage(candidate.whatsappNumber, candidate.templateText);
        await saveMessage({
          companyId: candidate.companyId,
          whatsappNumber: candidate.whatsappNumber,
          direction: "outbound",
          content: `[FOLLOW_UP_AUTO_STEP_${candidate.stepNumber}] ${candidate.templateText}`
        });
        await recordFollowUpEvent({
          companyId: candidate.companyId,
          whatsappNumber: candidate.whatsappNumber,
          stepNumber: candidate.stepNumber,
          templateText: candidate.templateText,
          status: "sent"
        });
      } catch (error) {
        await recordFollowUpEvent({
          companyId: candidate.companyId,
          whatsappNumber: candidate.whatsappNumber,
          stepNumber: candidate.stepNumber,
          templateText: candidate.templateText,
          status: "failed",
          error: toErrorMessage(error)
        });
      }
    }
  } finally {
    isRunning = false;
  }
}
