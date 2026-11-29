import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BID_CHOICES,
  MATCH_STATUSES,
  MEMBER_ROLES,
  DB_PIPELINE_STAGES,
  PIPELINE_STATES,
  RUN_STATUSES,
  SUB_STATUSES,
} from './enums';

const schemaPath = fileURLToPath(new URL('../../../db/schema.sql', import.meta.url));
const schema = readFileSync(schemaPath, 'utf8');

function dbEnum(name: string): string[] {
  const match = new RegExp(`create type ${name} as enum \\(([^)]*)\\)`).exec(schema);
  if (!match?.[1]) throw new Error(`enum ${name} not found in schema.sql`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

describe('enums mirror db/schema.sql', () => {
  it.each([
    ['member_role', MEMBER_ROLES],
    ['sub_status', SUB_STATUSES],
    ['run_status', RUN_STATUSES],
    ['pipeline_state', PIPELINE_STATES],
    ['match_status', MATCH_STATUSES],
    ['pipeline_stage', DB_PIPELINE_STAGES],
    ['bid_choice', BID_CHOICES],
  ])('%s', (name, values) => {
    expect([...values]).toEqual(dbEnum(name));
  });
});
