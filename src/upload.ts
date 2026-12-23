// TikTok media transfer rules: chunks are 5-64 MB, sent in order, and the final chunk absorbs the remainder (up to 128 MB).
const MB = 1024 * 1024;
const MAX_SINGLE_CHUNK = 64_000_000;
const CHUNK_SIZE = 32 * MB;
export const MAX_VIDEO_BYTES = 4_000_000_000;

export interface UploadPart { content_length: number; content_range: string }
export interface UploadPlan { video_size: number; chunk_size: number; total_chunk_count: number; parts: UploadPart[] }

export function planUpload(videoSize: number): UploadPlan {
  if (!Number.isSafeInteger(videoSize) || videoSize < 1 || videoSize > MAX_VIDEO_BYTES) {
    throw new Error(`video_size must be a whole number of bytes between 1 and ${MAX_VIDEO_BYTES}.`);
  }
  const chunkSize = videoSize <= MAX_SINGLE_CHUNK ? videoSize : CHUNK_SIZE;
  const count = Math.floor(videoSize / chunkSize);
  const parts = Array.from({ length: count }, (_, i) => {
    const start = i * chunkSize;
    const end = i === count - 1 ? videoSize - 1 : start + chunkSize - 1;
    return { content_length: end - start + 1, content_range: `bytes ${start}-${end}/${videoSize}` };
  });
  return { video_size: videoSize, chunk_size: chunkSize, total_chunk_count: count, parts };
}
