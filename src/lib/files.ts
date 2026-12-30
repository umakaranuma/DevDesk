/** Upload policy (specification section 8). Shared by the browser form and the server. */
export const ALLOWED_TYPES: Record<string, string[]> = {
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  txt: ["text/plain"],
  md: ["text/markdown"],
  csv: ["text/csv"],
  json: ["application/json"],
  // Source files are stored as plain text so a browser never executes them.
  ts: ["text/plain"],
  tsx: ["text/plain"],
  js: ["text/plain"],
  jsx: ["text/plain"],
  py: ["text/plain"],
  java: ["text/plain"],
  kt: ["text/plain"],
  dart: ["text/plain"],
  go: ["text/plain"],
  rs: ["text/plain"],
  php: ["text/plain"],
  css: ["text/plain"],
  sql: ["text/plain"],
  yml: ["text/plain"],
  yaml: ["text/plain"],
};

const SENSITIVE = /(^\.env)|(\.env$)|(\.(pem|key|p12|pfx|jks|keystore)$)|(id_rsa)|(service[-_]?account.*\.json$)/i;

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export type FileCheck = { ok: true; mime: string } | { ok: false; error: string };

export function checkFile(name: string, bytes: number, declaredType: string, maxBytes = MAX_UPLOAD_BYTES): FileCheck {
  if (!name || name.length > 200 || /[\\/\u0000-\u001f]/.test(name)) return { ok: false, error: "That file name is not allowed." };
  if (SENSITIVE.test(name)) return { ok: false, error: "Keys, credentials and environment files must not be stored here." };
  const allowed = ALLOWED_TYPES[extensionOf(name)];
  if (!allowed) return { ok: false, error: "That file type is not allowed." };
  if (bytes <= 0) return { ok: false, error: "The file is empty." };
  if (bytes > maxBytes) return { ok: false, error: `Files must be ${Math.floor(maxBytes / 1024 / 1024)} MB or smaller.` };
  // Browsers report source and markdown files inconsistently; binary types must match exactly.
  const mime = allowed[0];
  if (declaredType && declaredType !== mime && !mime.startsWith("text/") && mime !== "application/json") {
    return { ok: false, error: "The file content type does not match its extension." };
  }
  return { ok: true, mime };
}

/** Confirms the first bytes of a binary upload match the claimed type. */
export function matchesSignature(mime: string, head: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => head[i] === b);
  switch (mime) {
    case "application/pdf":
      return starts(0x25, 0x50, 0x44, 0x46);
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/webp":
      return starts(0x52, 0x49, 0x46, 0x46) && [0x57, 0x45, 0x42, 0x50].every((b, i) => head[8 + i] === b);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return starts(0x50, 0x4b);
    default:
      // Text: reject obvious executables and binaries.
      return !starts(0x4d, 0x5a) && !starts(0x7f, 0x45, 0x4c, 0x46) && !head.includes(0);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
