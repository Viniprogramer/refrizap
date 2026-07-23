import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import axios from "axios";
import { config } from "../config.js";
import { executeWithIntegrationTelemetry } from "./integrationTelemetry.js";
import { withRetry } from "../utils/resilience.js";

const hasS3 = Boolean(
  config.S3_REGION && config.S3_BUCKET && config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
);

const s3Client = hasS3
  ? new S3Client({
      region: config.S3_REGION,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID!,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY!
      }
    })
  : null;

export async function downloadMedia(mediaUrl: string): Promise<Buffer> {
  const response = await executeWithIntegrationTelemetry("media_download", () =>
    withRetry(
      async () =>
        axios.get<ArrayBuffer>(mediaUrl, {
          timeout: config.HTTP_TIMEOUT_MS,
          responseType: "arraybuffer"
        }),
      {
        maxRetries: config.INTEGRATION_MAX_RETRIES,
        baseDelayMs: config.INTEGRATION_RETRY_BASE_MS
      }
    )
  );
  return Buffer.from(response.data);
}

export async function uploadMediaAndGetPublicUrl(params: {
  mediaUrl: string;
  fileName: string;
  contentType?: string;
}): Promise<string> {
  if (!s3Client || !config.S3_BUCKET) {
    return params.mediaUrl;
  }

  const fileBuffer = await downloadMedia(params.mediaUrl);

  await executeWithIntegrationTelemetry("s3_upload", () =>
    s3Client.send(
      new PutObjectCommand({
        Bucket: config.S3_BUCKET,
        Key: params.fileName,
        Body: fileBuffer,
        ContentType: params.contentType
      })
    )
  );

  if (config.PUBLIC_MEDIA_BASE_URL) {
    return `${config.PUBLIC_MEDIA_BASE_URL.replace(/\/$/, "")}/${params.fileName}`;
  }

  return `https://${config.S3_BUCKET}.s3.${config.S3_REGION}.amazonaws.com/${params.fileName}`;
}
