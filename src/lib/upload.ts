"use client";
import { checkFile } from "./files";

/** initiate → direct upload to storage → server verification. Returns the ready file id. */
export async function uploadFile(file: File, onProgress: (fraction: number) => void): Promise<string> {
  const early = checkFile(file.name, file.size, file.type);
  if (!early.ok && !early.error.includes("MB")) throw new Error(early.error);

  const started = await fetch("/api/files/initiate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, type: file.type }),
  });
  const info = await started.json();
  if (!started.ok) throw new Error(info.error);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", info.url);
    xhr.setRequestHeader("Content-Type", info.mime);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("Storage rejected the upload.")));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and the bucket CORS settings."));
    xhr.send(file);
  });

  const finished = await fetch(`/api/files/${info.id}/complete`, { method: "POST" });
  if (!finished.ok) throw new Error((await finished.json()).error);
  return info.id;
}
