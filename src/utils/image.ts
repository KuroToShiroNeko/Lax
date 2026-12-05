export async function processAvatarFile(
  file: File,
  maxSize = 256,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }

  const dataUrl = await readFileAsDataUrl(file);
  if (typeof document === 'undefined') {
    return dataUrl;
  }

  try {
    const img = await loadImage(dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = maxSize;
    canvas.height = maxSize;

    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;

    const side = Math.min(img.naturalWidth || maxSize, img.naturalHeight || maxSize);
    const sx = Math.max(0, ((img.naturalWidth || side) - side) / 2);
    const sy = Math.max(0, ((img.naturalHeight || side) - side) / 2);

    ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return dataUrl;
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image.'));
    img.src = src;
  });
}
