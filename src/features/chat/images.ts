// Images the student attaches to a question. Each one becomes a data URL to
// send (big photos are scaled down first, so a phone photo doesn't make a
// 10 MB request), a small preview saved with the conversation, and a medium copy
// for the big view, saved apart from it.

export interface Attachment {
  /** Sent to the model. */
  url: string;
  /** Shown in the composer and saved with the conversation. */
  thumb: string;
  /** For the big view; saved on its own (account.ts saveImages). */
  view: string;
}

export const MAX_IMAGES = 4;
const MAX_SIDE = 2048;
const KEEP_AS_IS = 1.5 * 1024 * 1024;
// The preview is the fallback when the big copy is gone: sharp enough for the message's image on a 2x screen.
const THUMB_SIDE = 320;
const VIEW_SIDE = 1400;
// What OpenAI, Gemini, Anthropic and OpenRouter all take.
const SENDABLE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const dataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

function decode(file: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

type Picture = { source: CanvasImageSource; width: number; height: number };

const failed = () => new Error('Billedet var for stort til at blive behandlet. Prøv et mindre billede.');

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // iOS refuses a canvas when the page has used up its canvas memory.
  if (!ctx) throw failed();
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

/** Frees a canvas's pixels now instead of at the next garbage collection (iOS caps canvas memory). */
const release = (source: CanvasImageSource) => {
  if (source instanceof HTMLCanvasElement) source.width = source.height = 0;
};

/**
 * The picture at most `side` pixels on its longest side, on white (JPEG has no transparency).
 * Shrunk by halves first: one big step skips most pixels and turns text to mush. The
 * halves in between are freed; the picture passed in is left to the caller.
 */
function shrink(picture: Picture, side: number): Picture & { source: HTMLCanvasElement } {
  const ratio = Math.min(1, side / Math.max(picture.width, picture.height));
  const width = Math.max(1, Math.round(picture.width * ratio));
  const height = Math.max(1, Math.round(picture.height * ratio));
  let { source, width: w, height: h } = picture;
  while (w / 2 >= width && h / 2 >= height) {
    const half = canvasOf(Math.round(w / 2), Math.round(h / 2));
    half.ctx.drawImage(source, 0, 0, half.canvas.width, half.canvas.height);
    if (source !== picture.source) release(source);
    [source, w, h] = [half.canvas, half.canvas.width, half.canvas.height];
  }
  const out = canvasOf(width, height);
  out.ctx.fillStyle = '#fff';
  out.ctx.fillRect(0, 0, width, height);
  out.ctx.drawImage(source, 0, 0, width, height);
  if (source !== picture.source) release(source);
  return { source: out.canvas, width, height };
}

const jpeg = (picture: Picture & { source: HTMLCanvasElement }, quality: number) => {
  const url = picture.source.toDataURL('image/jpeg', quality);
  // An empty "data:," when the canvas couldn't be read.
  if (url.length < 32) throw failed();
  return url;
};

export async function readImage(file: File): Promise<Attachment> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name || 'Filen'} er ikke et billede.`);
  let img: HTMLImageElement;
  try {
    img = await decode(file);
  } catch {
    throw new Error(`${file.name || 'Billedet'} kunne ikke åbnes. Prøv et PNG- eller JPEG-billede.`);
  }
  const original = { source: img, width: img.naturalWidth, height: img.naturalHeight };
  const small = SENDABLE.has(file.type) && file.size <= KEEP_AS_IS && Math.max(original.width, original.height) <= MAX_SIDE;
  // One chain from the full size (original → 2048 → 1400 → 320), so a 48 MP photo is halved only once.
  const sent = shrink(original, MAX_SIDE);
  const view = shrink(sent, VIEW_SIDE);
  const thumb = shrink(view, THUMB_SIDE);
  try {
    return { url: small ? await dataUrl(file) : jpeg(sent, 0.85), view: jpeg(view, 0.8), thumb: jpeg(thumb, 0.8) };
  } finally {
    for (const p of [sent, view, thumb]) release(p.source);
    img.src = '';
  }
}

/** Reads images one at a time: several phone photos decoded at once can run out of memory on iOS. */
export async function readImages(files: File[]): Promise<PromiseSettledResult<Attachment>[]> {
  const out: PromiseSettledResult<Attachment>[] = [];
  for (const file of files) {
    try {
      out.push({ status: 'fulfilled', value: await readImage(file) });
    } catch (reason) {
      out.push({ status: 'rejected', reason });
    }
  }
  return out;
}

/** Image files from a paste or a drop. */
export const imageFiles = (list: FileList | DataTransferItemList | null | undefined): File[] => {
  if (!list) return [];
  const files = list instanceof FileList ? [...list] : [...list].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((f): f is File => !!f);
  return files.filter((f) => f.type.startsWith('image/'));
};
