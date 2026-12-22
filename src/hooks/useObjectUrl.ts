import { useEffect, useState } from 'react';

/**
 * Mengubah Blob menjadi Object URL dan selalu menjalankan URL.revokeObjectURL
 * saat Blob berganti atau komponen unmount agar bebas memory leak.
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  return url;
}
