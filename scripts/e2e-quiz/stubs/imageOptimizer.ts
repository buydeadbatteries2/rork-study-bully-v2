// Stand-in for expo-image-manipulator: images are already small JPEGs.
import { createHash } from "node:crypto";

export interface OptimizedImage {
  base64: string;
  mimeType: string;
  hash: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
}

export async function compressAndHashImage(params: {
  uri: string;
  base64: string;
  mimeType: string;
  plan?: string;
}): Promise<OptimizedImage> {
  const hash = createHash("sha256").update(params.base64).digest("hex").slice(0, 16);
  return {
    base64: params.base64,
    mimeType: params.mimeType,
    hash,
    originalSizeBytes: params.base64.length,
    compressedSizeBytes: params.base64.length,
  };
}
