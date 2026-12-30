import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MAX_UPLOAD_BYTES } from "../files";

export const r2Configured = () =>
  !!(process.env.R2_BUCKET_NAME && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY &&
     (process.env.R2_ENDPOINT || process.env.R2_ACCOUNT_ID));

export const maxUploadBytes = () => {
  const mb = Number(process.env.MAX_UPLOAD_MB);
  return mb > 0 ? mb * 1024 * 1024 : MAX_UPLOAD_BYTES;
};

let client: S3Client | undefined;
function r2() {
  client ??= new S3Client({
    region: "auto",
    endpoint: process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
    // Browser uploads cannot send the SDK's default checksum headers.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

const Bucket = () => process.env.R2_BUCKET_NAME!;

export const signUpload = (Key: string, ContentType: string, ContentLength: number) =>
  getSignedUrl(r2(), new PutObjectCommand({ Bucket: Bucket(), Key, ContentType, ContentLength }), { expiresIn: 300 });

export const signDownload = (Key: string, filename: string, inline: boolean, ContentType: string) =>
  getSignedUrl(
    r2(),
    new GetObjectCommand({
      Bucket: Bucket(),
      Key,
      ResponseContentType: ContentType,
      ResponseContentDisposition: `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    }),
    { expiresIn: 120 },
  );

/** Actual size and leading bytes of the stored object. */
export async function inspectObject(Key: string): Promise<{ bytes: number; head: Uint8Array }> {
  const info = await r2().send(new HeadObjectCommand({ Bucket: Bucket(), Key }));
  const part = await r2().send(new GetObjectCommand({ Bucket: Bucket(), Key, Range: "bytes=0-4095" }));
  return { bytes: info.ContentLength ?? 0, head: await part.Body!.transformToByteArray() };
}

export const removeObject = (Key: string) => r2().send(new DeleteObjectCommand({ Bucket: Bucket(), Key }));
