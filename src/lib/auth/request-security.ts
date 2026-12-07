import "server-only";

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }

  try {
    const parsedOrigin = new URL(origin);
    return (
      parsedOrigin.origin === origin &&
      parsedOrigin.origin === new URL(request.url).origin
    );
  } catch {
    return false;
  }
}

export function hasJsonContentType(request: Request): boolean {
  const contentType = request.headers.get("content-type");
  return (
    contentType !== null &&
    contentType.split(";", 1)[0].trim().toLowerCase() === "application/json"
  );
}

export type BoundedJsonBodyResult =
  | { ok: true; value: unknown }
  | {
      ok: false;
      status: 400 | 413 | 415;
      message: string;
    };

export async function readBoundedJsonBody(
  request: Request,
  maxBytes: number,
  contentTypeMessage: string,
): Promise<BoundedJsonBodyResult> {
  if (!hasJsonContentType(request)) {
    return { ok: false, status: 415, message: contentTypeMessage };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      return { ok: false, status: 400, message: "Invalid request." };
    }
    if (declaredLength > maxBytes) {
      return { ok: false, status: 413, message: "Request body is too large." };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      message: "Invalid JSON request body.",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let tooLarge = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value.byteLength > maxBytes - totalBytes) {
        tooLarge = true;
        break;
      }
      totalBytes += value.byteLength;
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, message: "Invalid request body." };
  } finally {
    if (tooLarge) {
      try {
        await reader.cancel();
      } catch {
        // Keep the size-limit response if stream cancellation fails.
      }
    }
    reader.releaseLock();
  }

  if (tooLarge) {
    return { ok: false, status: 413, message: "Request body is too large." };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      ok: true,
      value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    };
  } catch {
    return { ok: false, status: 400, message: "Invalid JSON request body." };
  }
}
