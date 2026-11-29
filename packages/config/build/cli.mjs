import { bundle, parseArgs } from './bundle.mjs';

await bundle({ ...parseArgs(process.argv.slice(2)) });
