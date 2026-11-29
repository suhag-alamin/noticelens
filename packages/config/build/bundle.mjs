import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { context } from 'esbuild';
import swc from 'unplugin-swc';

const WORKSPACE_SCOPE = '@tenderlens/';

function externalsFor(cwd) {
  const pkg = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'));
  const names = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });
  return names
    .filter((name) => !name.startsWith(WORKSPACE_SCOPE))
    .flatMap((name) => [name, `${name}/*`]);
}

export async function bundle({
  cwd = process.cwd(),
  entry = 'src/main.ts',
  outfile = 'dist/main.js',
  watch = false,
  run = false,
} = {}) {
  let child = null;
  let restart = Promise.resolve();

  const stopChild = () =>
    new Promise((done) => {
      const current = child;
      child = null;
      if (!current || current.exitCode !== null || current.signalCode !== null) return done();
      current.once('exit', () => done());
      current.kill('SIGTERM');
    });

  const startChild = async () => {
    await stopChild();
    const envFile = resolve(cwd, '../../.env');
    child = spawn(
      process.execPath,
      [`--env-file-if-exists=${envFile}`, '--enable-source-maps', outfile],
      {
        cwd,
        stdio: 'inherit',
      },
    );
  };

  const runPlugin = {
    name: 'run-after-build',
    setup(build) {
      build.onEnd((result) => {
        if (run && result.errors.length === 0) {
          restart = restart.then(startChild).catch(() => undefined);
        }
      });
    },
  };

  const ctx = await context({
    absWorkingDir: cwd,
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node26',
    sourcemap: true,
    external: externalsFor(cwd),
    logLevel: 'info',
    plugins: [swc.esbuild({ tsconfigFile: resolve(cwd, 'tsconfig.json') }), runPlugin],
  });

  if (!watch) {
    await ctx.rebuild();
    await ctx.dispose();
    return;
  }

  await ctx.watch();
  const shutdown = async () => {
    await ctx.dispose();
    await stopChild();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

function valueOf(argv, flag) {
  const index = argv.indexOf(flag);
  return index === -1 ? undefined : argv[index + 1];
}

export function parseArgs(argv) {
  const entry = valueOf(argv, '--entry');
  const outfile = valueOf(argv, '--outfile');
  return {
    watch: argv.includes('--watch'),
    run: argv.includes('--run'),
    ...(entry ? { entry } : {}),
    ...(outfile ? { outfile } : {}),
  };
}
