import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export type DownloadedFile = {
  url: string;
  buffer: Buffer;
  contentType: string | null;
  lastModified: Date | null;
  sha256?: string;
};

function normalizeContentType(value: string | null): string {
  return (value ?? "").replace(/"/g, "").split(";")[0]?.trim().toLowerCase() ?? "";
}

export async function downloadPublicRegisterFile(
  url: string,
  options: { maxBytes: number; timeoutMs?: number; accept?: string[] },
): Promise<DownloadedFile> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { Accept: "*/*" },
    });
    if (!response.ok) {
      throw new Error(`Preuzimanje nije uspjelo (${response.status}) za ${url}.`);
    }
    const contentType = response.headers.get("content-type");
    const normalizedType = normalizeContentType(contentType);
    if (options.accept && normalizedType && !options.accept.includes(normalizedType) && normalizedType !== "application/octet-stream") {
      throw new Error(`Neočekivani Content-Type ${contentType} za ${url}.`);
    }
    const lengthHeader = response.headers.get("content-length");
    if (lengthHeader && Number(lengthHeader) > options.maxBytes) {
      throw new Error(`Datoteka je veća od dopuštenih ${options.maxBytes} bajtova.`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > options.maxBytes) {
      throw new Error(`Datoteka je veća od dopuštenih ${options.maxBytes} bajtova.`);
    }
    if (buffer.length === 0) {
      throw new Error(`Prazna datoteka s ${url}.`);
    }
    const lastModifiedRaw = response.headers.get("last-modified");
    const lastModified = lastModifiedRaw ? new Date(lastModifiedRaw) : null;
    return {
      url,
      buffer,
      contentType,
      lastModified: lastModified && !Number.isNaN(lastModified.getTime()) ? lastModified : null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function writeTempDownload(dir: string, fileName: string, buffer: Buffer): string {
  mkdirSync(dir, { recursive: true });
  const target = path.join(dir, fileName);
  writeFileSync(target, buffer);
  return target;
}
