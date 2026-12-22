export function downloadPdfBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Beri jeda singkat agar unduhan browser tidak batal sebelum URL dicabut.
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export function canSharePdf(blob: Blob, fileName: string): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const file = new File([blob], fileName, { type: 'application/pdf' });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function sharePdfBlob(blob: Blob, fileName: string): Promise<'shared' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'application/pdf' });
  try {
    await navigator.share({
      files: [file],
      title: fileName,
    });
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return 'cancelled';
    }
    throw error;
  }
}
