/** Validates that an image URL is safe to render inside <img src>. */
export function isSafeImageUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Compresses a user-selected image file into a compact JPEG data URL (max 640px). */
export function compressImageFile(file: File, maxDim = 640, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      reject(new Error('Please choose a JPG, PNG, or WebP image file.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image file must be smaller than 10 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.max(1, Math.round((height / width) * maxDim));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width / height) * maxDim));
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const DEFAULT_CONSOLE_TYPES: string[] = ['PS5', 'PS4', 'VR', 'Racing Wheel'];

export const DEFAULT_FOOD_CATEGORIES = [
  { id: 'cat-drinks', name: 'Drinks', description: 'Cold brews, sodas, energy cans', imageUrl: '/src/assets/images/station_snack_bar_1798646255064.jpg', sortOrder: 1 },
  { id: 'cat-snacks', name: 'Snacks', description: 'Fries, nachos, quick bites', imageUrl: '', sortOrder: 2 },
  { id: 'cat-meals', name: 'Meals', description: 'Sandwiches, plates, hot food', imageUrl: '', sortOrder: 3 },
  { id: 'cat-desserts', name: 'Desserts', description: 'Sweet treats & shakes', imageUrl: '', sortOrder: 4 },
  { id: 'cat-combos', name: 'Combos', description: 'Group packs & player deals', imageUrl: '', sortOrder: 5 },
];

const DEFAULT_CONSOLE_IMG = '/src/assets/images/station_console_lounge_1798646256240.jpg';
const DEFAULT_LOUNGE_IMG = '/src/assets/images/station_snack_bar_1798646255064.jpg';

export function getDefaultStationImage(category: string): string {
  if (category === 'Console' || category === 'PC' || category === 'VR' || category === 'Racing') {
    return DEFAULT_CONSOLE_IMG;
  }
  return DEFAULT_LOUNGE_IMG;
}

export function resolveStationImage(station: { category: string; imageUrl?: string }): string {
  if (isSafeImageUrl(station.imageUrl)) {
    return station.imageUrl!.trim();
  }
  return getDefaultStationImage(station.category);
}

