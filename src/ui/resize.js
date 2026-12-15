// Downscales an image file so its longer side is at most maxSide, re-encoded as JPEG.
export async function resizeImage(file, maxSide = 1600) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Bild konnte nicht gelesen werden');
  }
  let canvas;
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; // JPEG has no alpha: transparent areas become white, not black
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Bild konnte nicht gelesen werden');
    return blob;
  } finally {
    bitmap.close?.();
    if (canvas) canvas.width = 0; // release the backing store at once (iOS canvas memory limit)
  }
}
