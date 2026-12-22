import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const OPENCV_CACHE_NAME = 'opencv-wasm-cache';
const OPENCV_PATH = '/opencv/opencv.js';

export function usePwaStatus(onStorageChanged?: () => void) {
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [isOpenCvCached, setIsOpenCvCached] = useState<boolean>(false);
  const [isCachingOpenCv, setIsCachingOpenCv] = useState<boolean>(false);
  const [pwaError, setPwaError] = useState<string | null>(null);

  const checkOpenCvCached = useCallback(async () => {
    if (typeof window === 'undefined' || !('caches' in window)) {
      setIsOpenCvCached(false);
      return false;
    }
    try {
      const cache = await window.caches.open(OPENCV_CACHE_NAME);
      const match = await cache.match(OPENCV_PATH);
      if (match) {
        setIsOpenCvCached(true);
        return true;
      }
      const globalMatch = await window.caches.match(OPENCV_PATH);
      const exists = Boolean(globalMatch);
      setIsOpenCvCached(exists);
      return exists;
    } catch {
      setIsOpenCvCached(false);
      return false;
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (window.matchMedia?.('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    void checkOpenCvCached();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [checkOpenCvCached]);

  const installApp = useCallback(async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setInstallPrompt(null);
    } catch {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  const cacheOpenCvForOffline = useCallback(async () => {
    if (isCachingOpenCv) return;
    setIsCachingOpenCv(true);
    setPwaError(null);
    try {
      const response = await fetch(OPENCV_PATH, { cache: 'default' });
      if (!response.ok) {
        throw new Error(`Gagal mengunduh mesin pemindai (HTTP ${response.status}).`);
      }

      if ('caches' in window) {
        const cache = await window.caches.open(OPENCV_CACHE_NAME);
        await cache.put(OPENCV_PATH, response.clone());
      } else {
        await response.arrayBuffer();
      }

      setIsOpenCvCached(true);
      onStorageChanged?.();
    } catch (error) {
      setPwaError(
        error instanceof Error
          ? error.message
          : 'Gagal menyiapkan mesin pemindai offline. Periksa koneksi internet Anda.',
      );
    } finally {
      setIsCachingOpenCv(false);
    }
  }, [isCachingOpenCv, onStorageChanged]);

  const clearPwaError = useCallback(() => setPwaError(null), []);

  return {
    isOffline,
    canInstall: Boolean(installPrompt) && !isInstalled,
    installApp,
    isOpenCvCached,
    isCachingOpenCv,
    cacheOpenCvForOffline,
    checkOpenCvCached,
    pwaError,
    clearPwaError,
  };
}
