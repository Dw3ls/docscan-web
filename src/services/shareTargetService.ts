const SHARE_INBOX_CACHE = 'docscan-share-inbox';

interface SharedManifestEntry {
  path: string;
  name: string;
  type: string;
}

/**
 * Mengambil file gambar/PDF yang diterima melalui PWA Web Share Target
 * dari cache sementara lalu langsung membersihkannya.
 */
export async function consumeSharedInboxFiles(): Promise<File[]> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return [];
  }

  try {
    const cache = await window.caches.open(SHARE_INBOX_CACHE);
    const manifestRes = await cache.match('/__shared__/manifest.json');
    if (!manifestRes) {
      return [];
    }

    const entries = (await manifestRes.json()) as SharedManifestEntry[];
    const files: File[] = [];

    for (const entry of entries) {
      const res = await cache.match(entry.path);
      if (!res) continue;
      const blob = await res.blob();
      files.push(new File([blob], entry.name, { type: entry.type || blob.type }));
    }

    await window.caches.delete(SHARE_INBOX_CACHE);
    return files;
  } catch {
    return [];
  }
}
