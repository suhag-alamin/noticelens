import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface PromptTemplate {
  task: string;
  version: string;
  schema: string;
  changelog: string | undefined;
  body: string;
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

export function parsePromptFile(source: string): PromptTemplate {
  const match = FRONT_MATTER.exec(source);
  if (!match) {
    throw new Error('Prompt file is missing front matter');
  }
  const fields = new Map<string, string>();
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const separator = line.indexOf(':');
    if (separator > 0) {
      fields.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
    }
  }
  const task = fields.get('task');
  const version = fields.get('version');
  const schema = fields.get('schema');
  if (!task || !version || !schema) {
    throw new Error('Prompt front matter requires task, version and schema');
  }
  return { task, version, schema, changelog: fields.get('changelog'), body: (match[2] ?? '').trim() };
}

export interface PromptRegistry {
  load(task: string, version: string): Promise<PromptTemplate>;
}

export function createPromptRegistry(directory: string): PromptRegistry {
  const cache = new Map<string, PromptTemplate>();
  return {
    async load(task, version) {
      if (!SAFE_SEGMENT.test(task) || !SAFE_SEGMENT.test(version)) {
        throw new Error(`Invalid prompt reference ${task}/${version}`);
      }
      const key = `${task}/${version}`;
      const cached = cache.get(key);
      if (cached) {
        return cached;
      }
      const template = parsePromptFile(await readFile(join(directory, task, `${version}.md`), 'utf8'));
      if (template.task !== task || template.version !== version) {
        throw new Error(`Prompt front matter does not match ${key}`);
      }
      cache.set(key, template);
      return template;
    },
  };
}
