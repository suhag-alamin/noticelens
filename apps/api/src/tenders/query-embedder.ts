import { Injectable } from '@nestjs/common';
import { ApiError } from '../errors/api-error';

export interface QueryEmbedder {
  embed(text: string): Promise<number[]>;
}

const CACHE_SIZE = 100;

@Injectable()
export class LazyQueryEmbedder implements QueryEmbedder {
  private readonly cache = new Map<string, number[]>();

  async embed(text: string): Promise<number[]> {
    const cached = this.cache.get(text);
    if (cached) {
      this.cache.delete(text);
      this.cache.set(text, cached);
      return cached;
    }
    let vector: number[];
    try {
      const { embedQuery } = await import('@noticelens/embeddings');
      vector = await embedQuery(text);
    } catch {
      throw new ApiError('LLM_UNAVAILABLE', 'Semantic search is unavailable right now.');
    }
    this.cache.set(text, vector);
    if (this.cache.size > CACHE_SIZE) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    return vector;
  }
}
