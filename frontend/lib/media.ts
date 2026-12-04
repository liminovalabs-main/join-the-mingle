/**
 * Resolves a Django media URL or relative storage path into a browser-loadable URL.
 * - Full http(s):// or data: URLs are returned as-is.
 * - Root-relative /media/... paths are returned as-is (proxied by Caddy in production)
 *   or prefixed with the local API origin during local dev.
 */
export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/media/${trimmed}`;
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "";
  if (apiUrl.startsWith("http://localhost") || apiUrl.startsWith("http://127.0.0.1")) {
    try {
      const origin = new URL(apiUrl).origin;
      return `${origin}${normalizedPath}`;
    } catch {
      return normalizedPath;
    }
  }
  return normalizedPath;
}
