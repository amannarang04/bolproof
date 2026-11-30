import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

function getDbPath(): string {
  if (process.env.DATABASE_PATH) {
    return path.resolve(process.env.DATABASE_PATH);
  }
  return path.resolve(process.cwd(), 'data', 'bolproof.db');
}

export interface Commitment {
  id: number;
  counterparty: string;
  days_worked: number;
  daily_wage: number;
  amount_received: number;
  earned: number;
  outstanding: number;
  raw_text: string;
  status: string; // 'self-reported' | 'Acknowledged' | 'Disputed'
  created_at: string;
}

export interface Payment {
  id: number;
  commitment_id: number;
  amount: number;
  note: string | null;
  idempotency_key?: string | null;
  created_at: string;
}

export interface CommitmentEvent {
  id: number;
  commitment_id: number;
  event_type: 'created' | 'payment_added' | 'acknowledged' | 'disputed' | 'corrected';
  actor: 'worker' | 'employer';
  details: string | null;
  created_at: string;
}

type PaymentIdRow = { id: number };
type TableInfoRow = { name: string };

let database: InstanceType<typeof Database> | undefined;

export function getDb(): InstanceType<typeof Database> {
  if (database) return database;

  const dbPath = getDbPath();
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  database = new Database(dbPath);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');

  database.exec(`
    CREATE TABLE IF NOT EXISTS commitments (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      counterparty    TEXT    NOT NULL,
      days_worked     INTEGER NOT NULL,
      daily_wage      INTEGER NOT NULL,
      amount_received INTEGER NOT NULL DEFAULT 0,
      earned          INTEGER NOT NULL,
      outstanding     INTEGER NOT NULL,
      raw_text        TEXT    NOT NULL,
      status          TEXT    NOT NULL DEFAULT 'self-reported',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      commitment_id   INTEGER NOT NULL REFERENCES commitments(id),
      amount          INTEGER NOT NULL,
      note            TEXT,
      idempotency_key TEXT UNIQUE,
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS commitment_events (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      commitment_id   INTEGER NOT NULL REFERENCES commitments(id),
      event_type      TEXT NOT NULL,
      actor           TEXT NOT NULL,
      details         TEXT,
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const paymentColumns = database
    .pragma('table_info(payments)') as TableInfoRow[];
  if (!paymentColumns.some((column) => column.name === 'idempotency_key')) {
    database.exec('ALTER TABLE payments ADD COLUMN idempotency_key TEXT');
    database.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency_key ON payments(idempotency_key)'
    );
  }

  return database;
}

export async function listCommitments(): Promise<Commitment[]> {
  return getDb()
    .prepare<[], Commitment>(
      'SELECT * FROM commitments ORDER BY created_at DESC, id DESC'
    )
    .all();
}

export async function getCommitment(id: number): Promise<Commitment | null> {
  return (
    getDb()
      .prepare<[number], Commitment>('SELECT * FROM commitments WHERE id = ?')
      .get(id) ?? null
  );
}

export async function createCommitment(data: {
  counterparty: string;
  days_worked: number;
  daily_wage: number;
  amount_received: number;
  earned: number;
  outstanding: number;
  raw_text: string;
}): Promise<number> {
  const db = getDb();
  const insert = db.prepare(`
    INSERT INTO commitments
      (counterparty, days_worked, daily_wage, amount_received, earned, outstanding, raw_text, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'self-reported')
  `);
  const insertEvent = db.prepare(`
    INSERT INTO commitment_events (commitment_id, event_type, actor, details)
    VALUES (?, 'created', 'worker', ?)
  `);

  const createTx = db.transaction(() => {
    const result = insert.run(
      data.counterparty,
      data.days_worked,
      data.daily_wage,
      data.amount_received,
      data.earned,
      data.outstanding,
      data.raw_text
    );
    const commitmentId = Number(result.lastInsertRowid);
    insertEvent.run(
      commitmentId,
      JSON.stringify({
        counterparty: data.counterparty,
        days_worked: data.days_worked,
        daily_wage: data.daily_wage,
        amount_received: data.amount_received,
        earned: data.earned,
        outstanding: data.outstanding,
      })
    );
    return commitmentId;
  });

  return createTx();
}

export async function addPayment(data: {
  commitment_id: number;
  amount: number;
  note?: string;
  idempotency_key: string;
}): Promise<number> {
  const db = getDb();
  const insertPayment = db.prepare(`
    INSERT INTO payments (commitment_id, amount, note, idempotency_key)
    VALUES (?, ?, ?, ?)
  `);
  const existingPayment = db.prepare<[string], PaymentIdRow>(
    'SELECT id FROM payments WHERE idempotency_key = ?'
  );
  const updateCommitment = db.prepare(`
    UPDATE commitments
    SET amount_received = amount_received + ?,
        outstanding = MAX(0, outstanding - ?)
    WHERE id = ?
  `);
  const insertEvent = db.prepare(`
    INSERT INTO commitment_events (commitment_id, event_type, actor, details)
    VALUES (?, 'payment_added', 'worker', ?)
  `);

  const recordPayment = db.transaction(() => {
    const existing = existingPayment.get(data.idempotency_key);
    if (existing) return existing.id;

    const result = insertPayment.run(
      data.commitment_id,
      data.amount,
      data.note ?? null,
      data.idempotency_key
    );
    if (updateCommitment.run(data.amount, data.amount, data.commitment_id).changes !== 1) {
      throw new Error('Commitment not found');
    }

    insertEvent.run(
      data.commitment_id,
      JSON.stringify({
        amount: data.amount,
        note: data.note ?? null,
        idempotency_key: data.idempotency_key,
      })
    );

    return Number(result.lastInsertRowid);
  });

  return recordPayment();
}

export async function updateCommitmentStatus(data: {
  id: number;
  action: 'accept' | 'dispute' | 'correct';
  reason?: string;
  correction?: {
    daysWorked?: number;
    dailyWage?: number;
    amountReceived?: number;
  };
}): Promise<Commitment> {
  const db = getDb();
  const current = await getCommitment(data.id);
  if (!current) throw new Error('Commitment not found');

  const updateStatus = db.prepare(`
    UPDATE commitments
    SET status = ?
    WHERE id = ?
  `);

  const updateAll = db.prepare(`
    UPDATE commitments
    SET days_worked = ?,
        daily_wage = ?,
        amount_received = ?,
        earned = ?,
        outstanding = ?,
        status = ?
    WHERE id = ?
  `);

  const insertEvent = db.prepare(`
    INSERT INTO commitment_events (commitment_id, event_type, actor, details)
    VALUES (?, ?, 'employer', ?)
  `);

  const tx = db.transaction(() => {
    if (data.action === 'accept') {
      updateStatus.run('Acknowledged', data.id);
      insertEvent.run(
        data.id,
        'acknowledged',
        JSON.stringify({ previousStatus: current.status, note: 'Employer accepted verbal agreement' })
      );
    } else if (data.action === 'dispute') {
      updateStatus.run('Disputed', data.id);
      insertEvent.run(
        data.id,
        'disputed',
        JSON.stringify({ reason: data.reason || 'Disputed by employer' })
      );
    } else if (data.action === 'correct') {
      const daysWorked = data.correction?.daysWorked ?? current.days_worked;
      const dailyWage = data.correction?.dailyWage ?? current.daily_wage;
      const amountReceived = data.correction?.amountReceived ?? current.amount_received;
      const earned = daysWorked * dailyWage;
      const outstanding = Math.max(0, earned - amountReceived);

      updateAll.run(
        daysWorked,
        dailyWage,
        amountReceived,
        earned,
        outstanding,
        'Acknowledged',
        data.id
      );

      insertEvent.run(
        data.id,
        'corrected',
        JSON.stringify({
          before: {
            days_worked: current.days_worked,
            daily_wage: current.daily_wage,
            amount_received: current.amount_received,
            outstanding: current.outstanding,
          },
          after: {
            days_worked: daysWorked,
            daily_wage: dailyWage,
            amount_received: amountReceived,
            outstanding,
          },
          reason: data.reason || 'Employer corrected terms and acknowledged',
        })
      );
    }
  });

  tx();
  const updated = await getCommitment(data.id);
  if (!updated) throw new Error('Failed to retrieve updated commitment');
  return updated;
}

export async function getEventsForCommitment(
  id: number
): Promise<CommitmentEvent[]> {
  return getDb()
    .prepare<[number], CommitmentEvent>(
      'SELECT id, commitment_id, event_type, actor, details, created_at FROM commitment_events WHERE commitment_id = ? ORDER BY created_at ASC, id ASC'
    )
    .all(id);
}

export async function getTotalOutstanding(): Promise<number> {
  const result = getDb()
    .prepare<[], { total: number }>(
      'SELECT COALESCE(SUM(outstanding), 0) AS total FROM commitments WHERE outstanding > 0'
    )
    .get();
  return result?.total ?? 0;
}

export async function getCommitmentsByCounterparty(
  name: string
): Promise<Commitment[]> {
  return getDb()
    .prepare<[string], Commitment>(
      'SELECT * FROM commitments WHERE LOWER(counterparty) LIKE LOWER(?) ORDER BY created_at DESC, id DESC'
    )
    .all(`%${name}%`);
}

export async function getPaymentsForCommitment(
  id: number
): Promise<Payment[]> {
  return getDb()
    .prepare<[number], Payment>(
      'SELECT id, commitment_id, amount, note, created_at FROM payments WHERE commitment_id = ? ORDER BY created_at DESC, id DESC'
    )
    .all(id);
}
