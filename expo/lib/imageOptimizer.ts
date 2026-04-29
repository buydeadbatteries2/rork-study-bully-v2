import * as ImageManipulator from "expo-image-manipulator";
import * as Crypto from "expo-crypto";
const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.75;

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
  const { uri, base64, mimeType, plan = "starter" } = params;
  const originalSizeBytes = base64.length;

  console.log("[imageOptimizer] Starting compression", {
    originalSizeBytes,
    mimeType,
  });

  try {
    const manipResult = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: MAX_DIMENSION } }],
      {
        compress: JPEG_QUALITY,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      }
    );

    const compressedBase64 = manipResult.base64 ?? base64;
    const compressedSizeBytes = compressedBase64.length;
    const compressedMimeType = "image/jpeg";

    console.log("[imageOptimizer] Compression complete", {
      originalSizeBytes,
      compressedSizeBytes,
      ratio: ((compressedSizeBytes / originalSizeBytes) * 100).toFixed(1) + "%",
      width: manipResult.width,
      height: manipResult.height,
    });

    const hash = await generateImageHash(compressedBase64, plan);

    console.log("[imageOptimizer] Hash generated:", hash.substring(0, 16) + "...");

    return {
      base64: compressedBase64,
      mimeType: compressedMimeType,
      hash,
      originalSizeBytes,
      compressedSizeBytes,
    };
  } catch (e) {
    console.log("[imageOptimizer] Compression failed, falling back to original", e);

    const hash = await generateImageHash(base64, plan);

    return {
      base64,
      mimeType,
      hash,
      originalSizeBytes,
      compressedSizeBytes: originalSizeBytes,
    };
  }
}

async function generateImageHash(base64Data: string, plan: string): Promise<string> {
  try {
    const sample = base64Data.length > 10000
      ? base64Data.substring(0, 5000) + base64Data.substring(base64Data.length - 5000)
      : base64Data;

    const hashInput = `${base64Data.length}:${sample}:${plan}`;

    const digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      hashInput
    );

    return digest;
  } catch (e) {
    console.log("[imageOptimizer] Crypto hash failed, using fallback", e);
    return fallbackHash(base64Data);
  }
}

function fallbackHash(str: string): string {
  let hash1 = 5381;
  let hash2 = 52711;
  const len = str.length;

  const step = Math.max(1, Math.floor(len / 2000));

  for (let i = 0; i < len; i += step) {
    const ch = str.charCodeAt(i);
    hash1 = ((hash1 << 5) + hash1 + ch) | 0;
    hash2 = ((hash2 << 5) + hash2 + ch) | 0;
  }

  const h1 = (hash1 >>> 0).toString(16).padStart(8, "0");
  const h2 = (hash2 >>> 0).toString(16).padStart(8, "0");
  return `${h1}${h2}${len.toString(16)}`;
}
