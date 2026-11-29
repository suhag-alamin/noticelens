export interface BundleOptions {
  cwd?: string;
  entry?: string;
  outfile?: string;
  watch?: boolean;
  run?: boolean;
}

export function bundle(options?: BundleOptions): Promise<void>;
export function parseArgs(argv: string[]): BundleOptions;
