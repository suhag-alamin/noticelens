export type Row = Record<string, unknown>;
export type Values = Record<string, unknown>;

export interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Row[]; rowCount: number | null }>;
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

export function idOf(row: Row): string {
  const id = row['id'];
  if (typeof id !== 'string') throw new Error('row has no string id');
  return id;
}

export async function insertRow(db: Queryable, table: string, values: Values): Promise<Row> {
  const result = await runInsert(db, table, values, ' returning *');
  const row = result.rows[0];
  if (!row) throw new Error(`insert into ${table} returned no row`);
  return row;
}

export async function insertRowQuietly(db: Queryable, table: string, values: Values): Promise<void> {
  await runInsert(db, table, values, '');
}

function runInsert(db: Queryable, table: string, values: Values, returning: string) {
  const keys = Object.keys(values).filter((key) => values[key] !== undefined);
  for (const name of [table, ...keys]) {
    if (!IDENTIFIER.test(name)) throw new Error(`unsafe identifier: ${name}`);
  }
  const placeholders = keys.map((_, index) => `$${index + 1}`).join(', ');
  return db.query(
    `insert into ${table} (${keys.join(', ')}) values (${placeholders})${returning}`,
    keys.map((key) => values[key]),
  );
}
