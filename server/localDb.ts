import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import session from 'express-session';

// ============================================================================
// Types
// ============================================================================

export interface BalanceRecord {
  balance: number;
  referralsCount: number;
  updatedAt: string;
}

export interface TradeReceipt {
  userId: string;
  contractId: string;
  buyPrice: number;
  profit: number;
  commission: number;
  referrerId: string | null;
  awardedTo: string;
  timestamp: string;
}

export interface ReferralLinkRecord {
  referrerId: string;
  referredUserId: string;
  firstTradedAt: string;
}

export interface LocalWithdrawalRecord {
  id: string;
  userId: string;
  amount: number;
  method: string;
  details: string;
  status: 'pending' | 'paid' | 'rejected';
  timestamp: number;
  rejectionReason?: string | null;
  updatedAt?: string;
}

interface DatabaseSchema {
  version: 1;
  balances: Record<string, BalanceRecord>;
  trades: Record<string, TradeReceipt>;
  referrals: Record<string, ReferralLinkRecord>;
  withdrawals: LocalWithdrawalRecord[];
}

interface SessionEntry {
  sess: session.SessionData;
  expiresAt: number;
}

// ============================================================================
// Atomic File Persistence Helpers (Zero native dependencies for Hostinger)
// ============================================================================

const ensureDir = (dir: string) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

const atomicWriteJson = async (filePath: string, data: unknown): Promise<void> => {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  await fs.promises.writeFile(tmpPath, payload, 'utf8');
  await fs.promises.rename(tmpPath, filePath);
};

const readJsonSafe = <T>(filePath: string, fallback: T): T => {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error(`[LocalDB] Failed to read ${filePath}, starting with fallback:`, err);
    return fallback;
  }
};

const createEmptyDb = (): DatabaseSchema => ({
  version: 1,
  balances: {},
  trades: {},
  referrals: {},
  withdrawals: [],
});

const normalizeTimestamp = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
  }
  return Date.now();
};

// ============================================================================
// Local File-Backed Database
// ============================================================================

export class LocalDatabase {
  private readonly filePath: string;
  private data: DatabaseSchema;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(dataDir: string) {
    ensureDir(dataDir);
    this.filePath = path.join(dataDir, 'bynex-db.json');
    const loaded = readJsonSafe<Partial<DatabaseSchema>>(this.filePath, createEmptyDb());
    this.data = {
      version: 1,
      balances: loaded.balances && typeof loaded.balances === 'object' ? loaded.balances : {},
      trades: loaded.trades && typeof loaded.trades === 'object' ? loaded.trades : {},
      referrals: loaded.referrals && typeof loaded.referrals === 'object' ? loaded.referrals : {},
      withdrawals: Array.isArray(loaded.withdrawals)
        ? loaded.withdrawals.map((w) => ({
            ...w,
            amount: Number(w.amount) || 0,
            timestamp: normalizeTimestamp(w.timestamp),
            status: (w.status === 'paid' || w.status === 'rejected') ? w.status : 'pending',
          }))
        : [],
    };
  }

  private runExclusive<T>(fn: () => Promise<T> | T): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async persist(): Promise<void> {
    await atomicWriteJson(this.filePath, this.data);
  }

  private ensureBalanceRecord(userId: string): BalanceRecord {
    if (!this.data.balances[userId]) {
      this.data.balances[userId] = {
        balance: 0,
        referralsCount: 0,
        updatedAt: new Date().toISOString(),
      };
    }
    return this.data.balances[userId];
  }

  getBalance(userId: string): BalanceRecord {
    const rec = this.data.balances[userId];
    if (!rec) {
      return { balance: 0, referralsCount: 0, updatedAt: '' };
    }
    return { ...rec };
  }

  getWithdrawals(limit = 50): LocalWithdrawalRecord[] {
    return [...this.data.withdrawals]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, Math.max(1, Math.min(200, limit)))
      .map((w) => ({ ...w }));
  }

  getSummary() {
    const balanceEntries = Object.entries(this.data.balances);
    const referredUsers = Object.values(this.data.referrals);
    const uniqueClientIds = Array.from(
      new Set([
        ...referredUsers.map((r) => r.referredUserId),
        ...Object.values(this.data.trades).map((t) => t.userId),
      ])
    ).slice(0, 100);

    const totalCommissionPaid = Object.values(this.data.trades).reduce(
      (sum, t) => sum + (Number(t.commission) || 0),
      0
    );

    const pendingWithdrawals = this.data.withdrawals.filter((w) => w.status === 'pending').length;

    return {
      totalUsers: balanceEntries.length,
      totalReferrals: referredUsers.length,
      totalTradesTracked: Object.keys(this.data.trades).length,
      totalCommissionAccrued: Number(totalCommissionPaid.toFixed(6)),
      pendingWithdrawals,
      clientIds: uniqueClientIds,
      referrals: referredUsers
        .sort((a, b) => Date.parse(b.firstTradedAt) - Date.parse(a.firstTradedAt))
        .slice(0, 100),
    };
  }

  async createWithdrawal(input: {
    userId: string;
    amount: number;
    method: string;
    details: string;
  }): Promise<LocalWithdrawalRecord> {
    return this.runExclusive(async () => {
      const userId = input.userId.trim();
      const amount = Number(input.amount);
      if (!userId) {
        throw new Error('User ID is required');
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Withdrawal amount must be a positive number');
      }

      const bal = this.ensureBalanceRecord(userId);
      if (bal.balance + 1e-9 < amount) {
        throw new Error('Insufficient balance');
      }

      bal.balance = Math.max(0, Number((bal.balance - amount).toFixed(8)));
      bal.updatedAt = new Date().toISOString();

      const record: LocalWithdrawalRecord = {
        id: `wd_${crypto.randomBytes(8).toString('hex')}`,
        userId,
        amount,
        method: input.method.trim(),
        details: input.details.trim(),
        status: 'pending',
        timestamp: Date.now(),
        rejectionReason: null,
        updatedAt: new Date().toISOString(),
      };

      this.data.withdrawals.unshift(record);
      await this.persist();
      return { ...record };
    });
  }

  async updateWithdrawalStatus(
    id: string,
    status: 'paid' | 'rejected',
    rejectionReason?: string
  ): Promise<LocalWithdrawalRecord> {
    return this.runExclusive(async () => {
      const target = this.data.withdrawals.find((w) => w.id === id);
      if (!target) {
        const err = new Error('Withdrawal not found') as Error & { statusCode?: number };
        err.statusCode = 404;
        throw err;
      }
      if (target.status !== 'pending') {
        const err = new Error('Withdrawal already processed') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      target.status = status;
      target.rejectionReason = status === 'rejected' ? (rejectionReason?.trim() || null) : null;
      target.updatedAt = new Date().toISOString();

      if (status === 'rejected') {
        const bal = this.ensureBalanceRecord(target.userId);
        bal.balance = Number((bal.balance + target.amount).toFixed(8));
        bal.updatedAt = new Date().toISOString();
      }

      await this.persist();
      return { ...target };
    });
  }

  async processTradeCommission(input: {
    userId: string;
    contractId: string;
    buyPrice: number;
    profit: number;
    referrerId: string | null;
  }): Promise<{ commission: number; awardedTo: string }> {
    return this.runExclusive(async () => {
      const tradeKey = `${input.userId}:${input.contractId}`;
      if (this.data.trades[tradeKey]) {
        const err = new Error('Duplicate trade') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      const commissionTargetId =
        input.referrerId && input.referrerId !== input.userId
          ? input.referrerId
          : input.userId;

      const stakeAmount = Number(input.buyPrice || Math.abs(Number(input.profit)) || 0);
      if (!Number.isFinite(stakeAmount) || stakeAmount <= 0) {
        throw new Error('Invalid trade stake amount');
      }

      const commission = Number((stakeAmount * 0.02).toFixed(8));
      const nowIso = new Date().toISOString();

      this.data.trades[tradeKey] = {
        userId: input.userId,
        contractId: input.contractId,
        buyPrice: Number(input.buyPrice || 0),
        profit: Number(input.profit || 0),
        commission,
        referrerId: input.referrerId,
        awardedTo: commissionTargetId,
        timestamp: nowIso,
      };

      const targetBal = this.ensureBalanceRecord(commissionTargetId);
      targetBal.balance = Number((targetBal.balance + commission).toFixed(8));
      targetBal.updatedAt = nowIso;

      if (input.referrerId && input.referrerId !== input.userId) {
        const refKey = `${input.referrerId}:${input.userId}`;
        if (!this.data.referrals[refKey]) {
          this.data.referrals[refKey] = {
            referrerId: input.referrerId,
            referredUserId: input.userId,
            firstTradedAt: nowIso,
          };
          targetBal.referralsCount += 1;
        }
      }

      await this.persist();
      return { commission, awardedTo: commissionTargetId };
    });
  }
}

// ============================================================================
// Persistent Express Session Store (Survives Hostinger restarts)
// ============================================================================

export class LocalSessionStore extends session.Store {
  private readonly filePath: string;
  private sessions: Record<string, SessionEntry>;
  private writeQueue: Promise<unknown> = Promise.resolve();
  private pruneTimer: ReturnType<typeof setInterval>;

  constructor(dataDir: string, private readonly defaultTtlMs = 24 * 60 * 60 * 1000) {
    super();
    ensureDir(dataDir);
    this.filePath = path.join(dataDir, 'sessions.json');
    this.sessions = readJsonSafe<Record<string, SessionEntry>>(this.filePath, {});
    this.pruneExpiredSync();

    this.pruneTimer = setInterval(() => {
      void this.pruneExpired();
    }, 15 * 60 * 1000);
    if (typeof this.pruneTimer.unref === 'function') {
      this.pruneTimer.unref();
    }
  }

  private getExpiry(sess: session.SessionData): number {
    const cookieExp = sess?.cookie?.expires;
    if (cookieExp) {
      const ts = cookieExp instanceof Date ? cookieExp.getTime() : Date.parse(String(cookieExp));
      if (Number.isFinite(ts) && ts > 0) return ts;
    }
    const maxAge = sess?.cookie?.maxAge;
    if (typeof maxAge === 'number' && Number.isFinite(maxAge) && maxAge > 0) {
      return Date.now() + maxAge;
    }
    return Date.now() + this.defaultTtlMs;
  }

  private schedulePersist(): void {
    const snapshot = this.sessions;
    const task = this.writeQueue.then(
      () => atomicWriteJson(this.filePath, snapshot),
      () => atomicWriteJson(this.filePath, snapshot)
    );
    this.writeQueue = task.then(
      () => undefined,
      (err) => {
        console.error('[LocalSessionStore] Persist error:', err);
      }
    );
  }

  private pruneExpiredSync(): void {
    const now = Date.now();
    let changed = false;
    for (const [sid, entry] of Object.entries(this.sessions)) {
      if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= now) {
        delete this.sessions[sid];
        changed = true;
      }
    }
    if (changed) {
      this.schedulePersist();
    }
  }

  private async pruneExpired(): Promise<void> {
    this.pruneExpiredSync();
    await this.writeQueue;
  }

  override get(
    sid: string,
    callback: (err: unknown, session?: session.SessionData | null) => void
  ): void {
    const entry = this.sessions[sid];
    if (!entry) {
      callback(null, null);
      return;
    }
    if (entry.expiresAt <= Date.now()) {
      delete this.sessions[sid];
      this.schedulePersist();
      callback(null, null);
      return;
    }
    callback(null, entry.sess);
  }

  override set(
    sid: string,
    sess: session.SessionData,
    callback?: (err?: unknown) => void
  ): void {
    this.sessions[sid] = {
      sess,
      expiresAt: this.getExpiry(sess),
    };
    this.schedulePersist();
    callback?.();
  }

  override destroy(sid: string, callback?: (err?: unknown) => void): void {
    if (this.sessions[sid]) {
      delete this.sessions[sid];
      this.schedulePersist();
    }
    callback?.();
  }

  override touch(
    sid: string,
    sess: session.SessionData,
    callback?: () => void
  ): void {
    if (this.sessions[sid]) {
      this.sessions[sid].expiresAt = this.getExpiry(sess);
      this.sessions[sid].sess = sess;
      this.schedulePersist();
    }
    callback?.();
  }

  stop(): void {
    clearInterval(this.pruneTimer);
  }
}
