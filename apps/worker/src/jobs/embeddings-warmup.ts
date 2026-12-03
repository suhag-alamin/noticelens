import { Inject, Injectable, Optional, type OnApplicationBootstrap } from '@nestjs/common';
import type { Logger } from 'pino';
import { LOGGER, WARM_EMBEDDINGS } from '../tokens';

export type WarmEmbeddings = () => Promise<void>;

const loadWarm: WarmEmbeddings = async () => {
  const { warmEmbeddings } = await import('@noticelens/embeddings');
  await warmEmbeddings();
};

@Injectable()
export class EmbeddingsWarmup implements OnApplicationBootstrap {
  private readonly warm: WarmEmbeddings;

  constructor(
    @Inject(LOGGER) private readonly logger: Logger,
    @Optional() @Inject(WARM_EMBEDDINGS) warm?: WarmEmbeddings,
  ) {
    this.warm = warm ?? loadWarm;
  }

  async onApplicationBootstrap(): Promise<void> {
    const started = Date.now();
    try {
      await this.warm();
      this.logger.info({ ms: Date.now() - started }, 'embedding model warmed');
    } catch (err) {
      this.logger.error({ err }, 'embedding model warm-up failed');
    }
  }
}
