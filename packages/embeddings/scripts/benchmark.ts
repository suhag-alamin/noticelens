import { createEmbedder } from '../src/embedder';

const CHUNK_COUNT = 256;
const WORDS_PER_CHUNK = 120;
const VOCABULARY = [
  'supply', 'maintenance', 'services', 'contract', 'tender', 'procurement', 'equipment', 'delivery',
  'construction', 'software', 'consulting', 'municipal', 'regional', 'framework', 'agreement', 'quality',
];

function syntheticChunk(index: number): string {
  return Array.from({ length: WORDS_PER_CHUNK }, (_, i) => VOCABULARY[(index * 7 + i * 3) % VOCABULARY.length]).join(' ');
}

async function main(): Promise<void> {
  const embedder = createEmbedder(process.env['HF_CACHE_DIR'] ? { cacheDir: process.env['HF_CACHE_DIR'] } : {});
  const loadStart = performance.now();
  await embedder.warm();
  const loadSeconds = (performance.now() - loadStart) / 1000;

  const chunks = Array.from({ length: CHUNK_COUNT }, (_, i) => syntheticChunk(i));
  const start = performance.now();
  await embedder.embedPassages(chunks);
  const seconds = (performance.now() - start) / 1000;

  const lines = [
    `model load and warm-up: ${loadSeconds.toFixed(2)} s`,
    `chunks: ${CHUNK_COUNT} (${WORDS_PER_CHUNK} words each)`,
    `elapsed: ${seconds.toFixed(2)} s`,
    `throughput: ${(CHUNK_COUNT / seconds).toFixed(1)} chunks/s`,
    `node: ${process.version}, platform: ${process.platform}/${process.arch}`,
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

await main();
