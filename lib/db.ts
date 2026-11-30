import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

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
  status: string; // 'self-reported' | 'Acknowledged' | 'Disputed' | 'Corrected - awaiting worker'
  due_date?: string | null;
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
  event_type: 'created' | 'payment_added' | 'acknowledged' | 'disputed' | 'corrected' | 'worker_accepted_correction' | 'worker_disputed_correction' | 'negotiation_offer';
  actor: 'worker' | 'employer';
  details: string | null;
  prev_hash: string | null;
  hash: string | null;
  created_at: string;
}

export interface DiscrepancyComparison {
  hasDiscrepancy: boolean;
  workerClaim: {
    daysWorked: number;
    dailyWage: number;
    amountReceived: number;
    earned: number;
    outstanding: number;
  };
  employerVersion: {
    daysWorked: number;
    dailyWage: number;
    amountReceived: number;
    earned: number;
    outstanding: number;
  };
  difference: {
    daysDiff: number;
    wageDiff: number;
    receivedDiff: number;
    outstandingDiff: number;
  };
  diff?: {
    daysWorked: number;
    dailyWage: number;
    amountReceived: number;
    outstandingRupees: number;
  };
  note: string;
}

type PaymentIdRow = { id: number };
type TableInfoRow = { name: string };
type LastHashRow = { hash: string | null };

let database: InstanceType<typeof Database> | undefined;

export function calculateEventHash(prevHash: string | null, payload: string, timestamp: string): string {
  const content = `${prevHash || 'GENESIS'}|${payload}|${timestamp}`;
  return crypto.createHash('sha256').update(content).digest('hex');
}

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
      due_date        TEXT,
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
      prev_hash       TEXT,
      hash            TEXT,
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const paymentColumns = database.pragma('table_info(payments)') as TableInfoRow[];
  if (!paymentColumns.some((col) => col.name === 'idempotency_key')) {
    database.exec('ALTER TABLE payments ADD COLUMN idempotency_key TEXT');
    database.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency_key ON payments(idempotency_key)');
  }

  const commitmentColumns = database.pragma('table_info(commitments)') as TableInfoRow[];
  if (!commitmentColumns.some((col) => col.name === 'due_date')) {
    database.exec('ALTER TABLE commitments ADD COLUMN due_date TEXT');
  }

  const eventColumns = database.pragma('table_info(commitment_events)') as TableInfoRow[];
  if (!eventColumns.some((col) => col.name === 'prev_hash')) {
    database.exec('ALTER TABLE commitment_events ADD COLUMN prev_hash TEXT');
  }
  if (!eventColumns.some((col) => col.name === 'hash')) {
    database.exec('ALTER TABLE commitment_events ADD COLUMN hash TEXT');
  }

  return database;
}

function appendEventWithHash(
  db: InstanceType<typeof Database>,
  commitmentId: number,
  eventType: CommitmentEvent['event_type'],
  actor: 'worker' | 'employer',
  detailsObj: Record<string, unknown>
): void {
  const lastRow = db
    .prepare<[number], LastHashRow>(
      'SELECT hash FROM commitment_events WHERE commitment_id = ? ORDER BY id DESC LIMIT 1'
    )
    .get(commitmentId);

  const prevHash = lastRow?.hash ?? null;
  const now = new Date().toISOString();
  const payload = JSON.stringify(detailsObj);
  const hash = calculateEventHash(prevHash, payload, now);

  db.prepare(`
    INSERT INTO commitment_events (commitment_id, event_type, actor, details, prev_hash, hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(commitmentId, eventType, actor, payload, prevHash, hash, now);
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
  due_date?: string | null;
  negotiationOffers?: number[];
}): Promise<number> {
  const db = getDb();
  const insert = db.prepare(`
    INSERT INTO commitments
      (counterparty, days_worked, daily_wage, amount_received, earned, outstanding, raw_text, due_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'self-reported')
  `);

  const createTx = db.transaction(() => {
    const result = insert.run(
      data.counterparty,
      data.days_worked,
      data.daily_wage,
      data.amount_received,
      data.earned,
      data.outstanding,
      data.raw_text,
      data.due_date ?? null
    );
    const commitmentId = Number(result.lastInsertRowid);

    appendEventWithHash(db, commitmentId, 'created', 'worker', {
      counterparty: data.counterparty,
      days_worked: data.days_worked,
      daily_wage: data.daily_wage,
      amount_received: data.amount_received,
      earned: data.earned,
      outstanding: data.outstanding,
      due_date: data.due_date ?? null,
    });

    if (data.negotiationOffers && data.negotiationOffers.length > 1) {
      appendEventWithHash(db, commitmentId, 'negotiation_offer', 'worker', {
        offers: data.negotiationOffers,
        agreedRate: data.daily_wage,
        note: `Rate negotiated: ${data.negotiationOffers.join(' -> ')}`,
      });
    }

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

    appendEventWithHash(db, data.commitment_id, 'payment_added', 'worker', {
      amount: data.amount,
      note: data.note ?? null,
      idempotency_key: data.idempotency_key,
    });

    return Number(result.lastInsertRowid);
  });

  return recordPayment();
}

export async function updateCommitmentStatus(data: {
  id: number;
  action: 'accept' | 'dispute' | 'correct' | 'worker_accept_correction' | 'worker_dispute_correction';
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

  const tx = db.transaction(() => {
    if (data.action === 'accept') {
      updateStatus.run('Acknowledged', data.id);
      appendEventWithHash(db, data.id, 'acknowledged', 'employer', {
        previousStatus: current.status,
        note: 'Employer accepted verbal agreement',
      });
    } else if (data.action === 'dispute') {
      updateStatus.run('Disputed', data.id);
      appendEventWithHash(db, data.id, 'disputed', 'employer', {
        reason: data.reason || 'Disputed by employer',
      });
    } else if (data.action === 'correct') {
      const daysWorked = data.correction?.daysWorked ?? current.days_worked;
      const dailyWage = data.correction?.dailyWage ?? current.daily_wage;
      const amountReceived = data.correction?.amountReceived ?? current.amount_received;
      const earned = daysWorked * dailyWage;
      const outstanding = Math.max(0, earned - amountReceived);

      // Status becomes "Corrected - awaiting worker" per requirement 1
      updateStatus.run('Corrected - awaiting worker', data.id);

      appendEventWithHash(db, data.id, 'corrected', 'employer', {
        before: {
          days_worked: current.days_worked,
          daily_wage: current.daily_wage,
          amount_received: current.amount_received,
          earned: current.earned,
          outstanding: current.outstanding,
        },
        after: {
          days_worked: daysWorked,
          daily_wage: dailyWage,
          amount_received: amountReceived,
          earned,
          outstanding,
        },
        reason: data.reason || 'Employer corrected terms',
      });
    } else if (data.action === 'worker_accept_correction') {
      // Find the last corrected event to apply employer values
      const lastCorrectEvent = db
        .prepare<[number], CommitmentEvent>(
          "SELECT * FROM commitment_events WHERE commitment_id = ? AND event_type = 'corrected' ORDER BY id DESC LIMIT 1"
        )
        .get(data.id);

      if (lastCorrectEvent?.details) {
        try {
          const parsed = JSON.parse(lastCorrectEvent.details);
          const after = parsed.after;
          if (after) {
            updateAll.run(
              after.days_worked,
              after.daily_wage,
              after.amount_received,
              after.earned,
              after.outstanding,
              'Acknowledged',
              data.id
            );
          } else {
            updateStatus.run('Acknowledged', data.id);
          }
        } catch {
          updateStatus.run('Acknowledged', data.id);
        }
      } else {
        updateStatus.run('Acknowledged', data.id);
      }

      appendEventWithHash(db, data.id, 'worker_accepted_correction', 'worker', {
        note: 'Worker accepted employer correction',
      });
    } else if (data.action === 'worker_dispute_correction') {
      updateStatus.run('Disputed', data.id);
      appendEventWithHash(db, data.id, 'worker_disputed_correction', 'worker', {
        reason: data.reason || 'Worker rejected employer correction',
      });
    }
  });

  tx();
  const updated = await getCommitment(data.id);
  if (!updated) throw new Error('Failed to retrieve updated commitment');
  return updated;
}

export async function getEventsForCommitment(id: number): Promise<CommitmentEvent[]> {
  return getDb()
    .prepare<[number], CommitmentEvent>(
      'SELECT id, commitment_id, event_type, actor, details, prev_hash, hash, created_at FROM commitment_events WHERE commitment_id = ? ORDER BY id ASC'
    )
    .all(id);
}

export function verifyEventChain(events: CommitmentEvent[]): { valid: boolean; brokenAtIndex?: number } {
  let expectedPrevHash: string | null = null;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.prev_hash !== expectedPrevHash) {
      return { valid: false, brokenAtIndex: i };
    }
    const computedHash = calculateEventHash(ev.prev_hash, ev.details || '{}', ev.created_at);
    if (ev.hash && ev.hash !== computedHash) {
      return { valid: false, brokenAtIndex: i };
    }
    expectedPrevHash = ev.hash;
  }
  return { valid: true };
}

export async function getDiscrepancyComparison(id: number): Promise<DiscrepancyComparison | null> {
  const commitment = await getCommitment(id);
  if (!commitment) return null;

  const events = await getEventsForCommitment(id);
  const createdEvent = events.find((e) => e.event_type === 'created');
  const correctedEvent = [...events].reverse().find((e) => e.event_type === 'corrected');

  if (!createdEvent?.details || !correctedEvent?.details) {
    return null;
  }

  try {
    const createdData = JSON.parse(createdEvent.details);
    const correctedData = JSON.parse(correctedEvent.details).after;

    if (!correctedData) return null;

    const workerDays = Number(createdData.days_worked);
    const workerWage = Number(createdData.daily_wage);
    const workerReceived = Number(createdData.amount_received);
    const workerEarned = workerDays * workerWage;
    const workerOutstanding = Math.max(0, workerEarned - workerReceived);

    const empDays = Number(correctedData.days_worked);
    const empWage = Number(correctedData.daily_wage);
    const empReceived = Number(correctedData.amount_received);
    const empEarned = empDays * empWage;
    const empOutstanding = Math.max(0, empEarned - empReceived);

    return {
      hasDiscrepancy:
        workerDays !== empDays ||
        workerWage !== empWage ||
        workerReceived !== empReceived ||
        workerOutstanding !== empOutstanding,
      workerClaim: {
        daysWorked: workerDays,
        dailyWage: workerWage,
        amountReceived: workerReceived,
        earned: workerEarned,
        outstanding: workerOutstanding,
      },
      employerVersion: {
        daysWorked: empDays,
        dailyWage: empWage,
        amountReceived: empReceived,
        earned: empEarned,
        outstanding: empOutstanding,
      },
      difference: {
        daysDiff: workerDays - empDays,
        wageDiff: workerWage - empWage,
        receivedDiff: workerReceived - empReceived,
        outstandingDiff: workerOutstanding - empOutstanding,
      },
      diff: {
        daysWorked: workerDays - empDays,
        dailyWage: workerWage - empWage,
        amountReceived: workerReceived - empReceived,
        outstandingRupees: workerOutstanding - empOutstanding,
      },
      note: 'BolProof does not decide who is right',
    };
  } catch {
    return null;
  }
}

export async function getTotalOutstanding(): Promise<number> {
  const result = getDb()
    .prepare<[], { total: number }>(
      'SELECT COALESCE(SUM(outstanding), 0) AS total FROM commitments WHERE outstanding > 0'
    )
    .get();
  return result?.total ?? 0;
}

export async function getCommitmentsByCounterparty(name: string): Promise<Commitment[]> {
  return getDb()
    .prepare<[string], Commitment>(
      'SELECT * FROM commitments WHERE LOWER(counterparty) LIKE LOWER(?) ORDER BY created_at DESC, id DESC'
    )
    .all(`%${name}%`);
}

export async function getPaymentsForCommitment(id: number): Promise<Payment[]> {
  return getDb()
    .prepare<[number], Payment>(
      'SELECT id, commitment_id, amount, note, created_at FROM payments WHERE commitment_id = ? ORDER BY created_at DESC, id DESC'
    )
    .all(id);
}

export async function getDueCommitments(targetDateIso: string): Promise<Commitment[]> {
  return getDb()
    .prepare<[string], Commitment>(
      'SELECT * FROM commitments WHERE due_date = ? AND outstanding > 0 ORDER BY id ASC'
    )
    .all(targetDateIso);
}

export async function getWeeklySummary(): Promise<{
  totalDays: number;
  totalReceived: number;
  totalOutstanding: number;
  byCounterparty: Record<string, { days: number; received: number; outstanding: number }>;
}> {
  const commitments = await listCommitments();
  let totalDays = 0;
  let totalReceived = 0;
  let totalOutstanding = 0;
  const byCounterparty: Record<string, { days: number; received: number; outstanding: number }> = {};

  for (const c of commitments) {
    totalDays += c.days_worked;
    totalReceived += c.amount_received;
    totalOutstanding += c.outstanding;

    if (!byCounterparty[c.counterparty]) {
      byCounterparty[c.counterparty] = { days: 0, received: 0, outstanding: 0 };
    }
    byCounterparty[c.counterparty].days += c.days_worked;
    byCounterparty[c.counterparty].received += c.amount_received;
    byCounterparty[c.counterparty].outstanding += c.outstanding;
  }

  return {
    totalDays,
    totalReceived,
    totalOutstanding,
    byCounterparty,
  };
}
