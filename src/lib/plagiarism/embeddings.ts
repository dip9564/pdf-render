import { pipeline, env } from '@xenova/transformers';

// Configure transformers environment for purely local, offline model loading
if (typeof window !== 'undefined') {
  // Browser environment - load from public/models hosted by Vite
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = '/models/';
  // Serve ONNX Runtime WASM files locally and run single-threaded to avoid SharedArrayBuffer/COOP hangs
  if (env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.wasmPaths = '/wasm/';
    env.backends.onnx.wasm.numThreads = 1;
  }
  // Use browser Cache API if available
  if ('caches' in window) {
    env.useBrowserCache = true;
  }
} else {
  // Node.js environment
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = './public/models/';
}

let extractorPromise: Promise<any> | null = null;

/**
 * Get or initialize the singleton Xenova/all-MiniLM-L6-v2 feature-extraction pipeline
 */
export async function getEmbeddingPipeline(): Promise<any> {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
      quantized: true,
    }).catch((err) => {
      extractorPromise = null;
      console.error('Failed to initialize embedding model:', err);
      throw err;
    });
  }
  return extractorPromise;
}

/**
 * Compute normalized 384-dimensional embedding vector for a string
 */
export async function computeEmbedding(text: string): Promise<Float32Array> {
  const extractor = await getEmbeddingPipeline();
  const clean = text.trim();
  if (!clean) {
    return new Float32Array(384);
  }
  const output = await extractor(clean, {
    pooling: 'mean',
    normalize: true,
  });
  return new Float32Array(output.data);
}

/**
 * Compute embeddings for multiple texts sequentially or in small batches
 */
export async function computeBatchEmbeddings(
  texts: string[],
  onProgress?: (completed: number, total: number) => void
): Promise<Float32Array[]> {
  const results: Float32Array[] = [];
  const extractor = await getEmbeddingPipeline();

  for (let i = 0; i < texts.length; i++) {
    const text = texts[i].trim();
    if (!text) {
      results.push(new Float32Array(384));
    } else {
      const output = await extractor(text, {
        pooling: 'mean',
        normalize: true,
      });
      results.push(new Float32Array(output.data));
    }
    onProgress?.(i + 1, texts.length);
  }

  return results;
}

/**
 * Compute cosine similarity between two normalized embedding vectors.
 * Because vectors from 'normalize: true' are unit vectors, cosine similarity is simply their dot product.
 */
export function computeCosineSimilarity(
  vecA: Float32Array | number[],
  vecB: Float32Array | number[]
): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i];
    const b = vecB[i];
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) return 0;
  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  // Bound to [-1, 1] and clamp negative to 0 for semantic similarity
  return Math.max(0, Math.min(1, similarity));
}
