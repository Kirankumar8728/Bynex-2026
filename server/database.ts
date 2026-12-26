import crypto from 'crypto';
import mysql, { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  AdminCredentialRecord,
  BalanceRecord,
  buildUserReferralDirectory,
  CashierLinksConfig,
  EmailBroadcastRecord,
  EmailSubscriberRecord,
  KycLinksConfig,
  LocalDatabase,
  LocalWithdrawalRecord,
  normalizeWithdrawalStatus,
  PushNotificationRecord,
  PushSubscriberRecord,
  ReferralEventRecord,
  ReferralLinkRecord,
  TradeReceipt,
  WithdrawalStatus,
} from './localDb.js';

export type StorageEngineType = 'mysql' | 'local';

/**
 * Dual-mode Persistence Service:
 * Uses Hostinger MySQL (`mysql2/promise`) when MYSQL_HOST, MYSQL_USER, and MYSQL_DATABASE
 * are configured and reachable, and falls back transparently to LocalDatabase on local disk.
 * All MySQL queries strictly use parameterized prepared placeholders (`?`).
 */
export class UnifiedDatabase {
  private pool: Pool | null = null;
  private engine: StorageEngineType = 'local';
  private mysqlConfigured = false;
  private lastError: string | null = null;

  constructor(private readonly localDb: LocalDatabase) {}

  async init(): Promise<void> {
    const host = (process.env.MYSQL_HOST || '').trim();
    const user = (process.env.MYSQL_USER || '').trim();
    const database = (process.env.MYSQL_DATABASE || '').trim();
    const password = process.env.MYSQL_PASSWORD || '';
    const port = Number(process.env.MYSQL_PORT || '3306') || 3306;

    this.mysqlConfigured = Boolean(host && user && database);

    if (!this.mysqlConfigured) {
      this.engine = 'local';
      this.lastError = null;
      console.log('[DB] MySQL env vars not set — using local server storage fallback.');
      return;
    }

    try {
      const pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        connectTimeout: 6000,
      });

      const conn = await pool.getConnection();
      try {
        await this.ensureSchema(conn);
      } finally {
        conn.release();
      }

      this.pool = pool;
      this.engine = 'mysql';
      this.lastError = null;
      console.log(`[DB] Connected to Hostinger MySQL (${host}:${port}/${database}).`);
    } catch (err: unknown) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.pool = null;
      this.engine = 'local';
      console.warn(
        `[DB] Hostinger MySQL unreachable (${this.lastError}). Falling back to local server storage.`
      );
    }
  }

  private async ensureSchema(conn: PoolConnection): Promise<void> {
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS referral_balances (
        user_id VARCHAR(128) NOT NULL PRIMARY KEY,
        balance DECIMAL(18, 8) NOT NULL DEFAULT 0,
        referrals_count INT NOT NULL DEFAULT 0,
        updated_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS referral_trades (
        trade_key VARCHAR(191) NOT NULL PRIMARY KEY,
        user_id VARCHAR(128) NOT NULL,
        contract_id VARCHAR(128) NOT NULL,
        buy_price DECIMAL(18, 8) NOT NULL DEFAULT 0,
        profit DECIMAL(18, 8) NOT NULL DEFAULT 0,
        commission DECIMAL(18, 8) NOT NULL DEFAULT 0,
        referrer_id VARCHAR(128) NULL,
        awarded_to VARCHAR(128) NOT NULL,
        created_at VARCHAR(64) NOT NULL,
        INDEX idx_rt_user (user_id),
        INDEX idx_rt_ref (referrer_id),
        INDEX idx_rt_award (awarded_to)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS referral_links (
        ref_key VARCHAR(191) NOT NULL PRIMARY KEY,
        referrer_id VARCHAR(128) NOT NULL,
        referred_user_id VARCHAR(128) NOT NULL,
        first_traded_at VARCHAR(64) NOT NULL,
        INDEX idx_rl_referrer (referrer_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS referral_account_aliases (
        account_id VARCHAR(128) NOT NULL PRIMARY KEY,
        referrer_id VARCHAR(128) NOT NULL,
        canonical_user_id VARCHAR(128) NULL,
        updated_at VARCHAR(64) NOT NULL,
        INDEX idx_raa_referrer (referrer_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS referral_events (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        event_type VARCHAR(16) NOT NULL,
        referrer_id VARCHAR(128) NOT NULL,
        referred_user_id VARCHAR(128) NULL,
        source VARCHAR(64) NOT NULL DEFAULT 'direct',
        landing_path VARCHAR(255) NOT NULL DEFAULT '/',
        user_agent_hash VARCHAR(64) NOT NULL DEFAULT '',
        created_at VARCHAR(64) NOT NULL,
        INDEX idx_re_referrer (referrer_id),
        INDEX idx_re_type (event_type),
        INDEX idx_re_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS withdrawal_requests (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        user_id VARCHAR(128) NOT NULL,
        amount DECIMAL(18, 8) NOT NULL,
        currency VARCHAR(16) NOT NULL DEFAULT 'USD',
        method VARCHAR(64) NOT NULL,
        details TEXT NOT NULL,
        wallet_nickname VARCHAR(128) NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        timestamp_ms BIGINT NOT NULL,
        rejection_reason TEXT NULL,
        status_note TEXT NULL,
        transaction_id VARCHAR(191) NULL,
        updated_at VARCHAR(64) NOT NULL,
        INDEX idx_wr_user (user_id),
        INDEX idx_wr_ts (timestamp_ms)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    const withdrawalAlterStatements = [
      `ALTER TABLE withdrawal_requests MODIFY COLUMN status VARCHAR(32) NOT NULL DEFAULT 'pending'`,
      `ALTER TABLE withdrawal_requests ADD COLUMN currency VARCHAR(16) NOT NULL DEFAULT 'USD'`,
      `ALTER TABLE withdrawal_requests ADD COLUMN wallet_nickname VARCHAR(128) NULL`,
      `ALTER TABLE withdrawal_requests ADD COLUMN status_note TEXT NULL`,
      `ALTER TABLE withdrawal_requests ADD COLUMN transaction_id VARCHAR(191) NULL`,
    ];
    for (const stmt of withdrawalAlterStatements) {
      try {
        await conn.execute(stmt);
      } catch {
        // Ignore if column already exists or already altered
      }
    }

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS email_subscribers (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        email VARCHAR(191) NOT NULL UNIQUE,
        name VARCHAR(128) NULL,
        user_id VARCHAR(128) NULL,
        consent_marketing TINYINT(1) NOT NULL DEFAULT 1,
        consent_at VARCHAR(64) NOT NULL,
        source VARCHAR(64) NOT NULL DEFAULT 'popup',
        created_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS push_notifications (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        title VARCHAR(191) NOT NULL,
        body TEXT NOT NULL,
        url VARCHAR(512) NULL,
        target_segment VARCHAR(64) NOT NULL DEFAULT 'all',
        sent_by VARCHAR(128) NOT NULL,
        created_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS push_subscribers (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        client_token VARCHAR(128) NOT NULL UNIQUE,
        user_id VARCHAR(128) NULL,
        is_real_trader TINYINT(1) NOT NULL DEFAULT 0,
        browser_permission VARCHAR(32) NOT NULL DEFAULT 'default',
        subscribed_at VARCHAR(64) NOT NULL,
        last_seen_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS email_broadcasts (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        subject VARCHAR(255) NOT NULL,
        body TEXT NOT NULL,
        recipient_count INT NOT NULL DEFAULT 0,
        sent_count INT NOT NULL DEFAULT 0,
        status VARCHAR(32) NOT NULL,
        error_summary TEXT NULL,
        sent_by VARCHAR(128) NOT NULL,
        created_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS admin_credentials (
        id VARCHAR(32) NOT NULL PRIMARY KEY,
        username VARCHAR(128) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        updated_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS app_settings (
        setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at VARCHAR(64) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  private fallbackToLocal(err: unknown): void {
    this.lastError = err instanceof Error ? err.message : String(err);
    console.warn(`[DB] MySQL operation failed (${this.lastError}); using local storage fallback.`);
    this.engine = 'local';
  }

  getStorageInfo() {
    return {
      engine: this.engine,
      mysqlConfigured: this.mysqlConfigured,
      fallbackActive: this.engine === 'local',
      lastError: this.lastError,
    };
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end().catch(() => undefined);
      this.pool = null;
    }
  }

  // --------------------------------------------------------------------------
  // Balances & Withdrawals
  // --------------------------------------------------------------------------

  async getBalance(userId: string): Promise<BalanceRecord> {
    const cleanId = userId.trim();
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getBalance(cleanId);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT balance, referrals_count, updated_at FROM referral_balances WHERE user_id = ? LIMIT 1',
        [cleanId]
      );
      if (rows.length === 0) {
        return { balance: 0, referralsCount: 0, updatedAt: '' };
      }
      return {
        balance: Number(rows[0].balance || 0),
        referralsCount: Number(rows[0].referrals_count || 0),
        updatedAt: String(rows[0].updated_at || ''),
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getBalance(cleanId);
    }
  }

  private mapWithdrawalRow(r: RowDataPacket): LocalWithdrawalRecord {
    const status = normalizeWithdrawalStatus(r.status);
    const statusNote = r.status_note
      ? String(r.status_note)
      : r.rejection_reason
      ? String(r.rejection_reason)
      : null;
    return {
      id: String(r.id),
      userId: String(r.user_id),
      amount: Number(r.amount || 0),
      currency: r.currency ? String(r.currency) : 'USD',
      method: String(r.method || ''),
      details: String(r.details || ''),
      walletNickname: r.wallet_nickname ? String(r.wallet_nickname) : null,
      status,
      timestamp: Number(r.timestamp_ms || Date.now()),
      rejectionReason: r.rejection_reason ? String(r.rejection_reason) : null,
      statusNote,
      transactionId: r.transaction_id ? String(r.transaction_id) : null,
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
    };
  }

  async getWithdrawals(limit = 50): Promise<LocalWithdrawalRecord[]> {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getWithdrawals(safeLimit);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT id, user_id, amount, currency, method, details, wallet_nickname, status, timestamp_ms, rejection_reason, status_note, transaction_id, updated_at
         FROM withdrawal_requests ORDER BY timestamp_ms DESC LIMIT ${safeLimit}`
      );
      return rows.map((r) => this.mapWithdrawalRow(r));
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getWithdrawals(safeLimit);
    }
  }

  async getWithdrawalById(id: string): Promise<LocalWithdrawalRecord | null> {
    const cleanId = id.trim();
    if (!cleanId) return null;
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getWithdrawalById(cleanId);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT id, user_id, amount, currency, method, details, wallet_nickname, status, timestamp_ms, rejection_reason, status_note, transaction_id, updated_at
         FROM withdrawal_requests WHERE id = ? LIMIT 1`,
        [cleanId]
      );
      return rows.length > 0 ? this.mapWithdrawalRow(rows[0]) : null;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getWithdrawalById(cleanId);
    }
  }

  async createWithdrawal(input: {
    userId: string;
    amount: number;
    currency?: string;
    method: string;
    details: string;
    walletNickname?: string | null;
  }): Promise<LocalWithdrawalRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.createWithdrawal(input);
    }
    const userId = input.userId.trim();
    const amount = Number(input.amount);
    if (!userId) throw new Error('User ID is required');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Withdrawal amount must be a positive number');
    if (amount + 1e-9 < 10) throw new Error('Minimum referral withdrawal is $10.00 USD');

    let conn: PoolConnection | null = null;
    try {
      conn = await this.pool.getConnection();
      await conn.beginTransaction();

      const [balRows] = await conn.execute<RowDataPacket[]>(
        'SELECT balance FROM referral_balances WHERE user_id = ? FOR UPDATE',
        [userId]
      );
      const currentBalance = balRows.length > 0 ? Number(balRows[0].balance || 0) : 0;
      if (currentBalance + 1e-9 < amount) {
        await conn.rollback();
        throw new Error('Insufficient balance');
      }

      const nextBalance = Math.max(0, Number((currentBalance - amount).toFixed(8)));
      const nowIso = new Date().toISOString();

      await conn.execute(
        'UPDATE referral_balances SET balance = ?, updated_at = ? WHERE user_id = ?',
        [nextBalance, nowIso, userId]
      );

      const record: LocalWithdrawalRecord = {
        id: `wd_${crypto.randomBytes(8).toString('hex')}`,
        userId,
        amount,
        currency: (input.currency || 'USD').trim().toUpperCase().slice(0, 16),
        method: input.method.trim(),
        details: input.details.trim(),
        walletNickname: input.walletNickname ? input.walletNickname.trim().slice(0, 128) : null,
        status: 'pending',
        timestamp: Date.now(),
        rejectionReason: null,
        statusNote: null,
        transactionId: null,
        updatedAt: nowIso,
      };

      await conn.execute(
        `INSERT INTO withdrawal_requests
         (id, user_id, amount, currency, method, details, wallet_nickname, status, timestamp_ms, rejection_reason, status_note, transaction_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.userId,
          record.amount,
          record.currency || 'USD',
          record.method,
          record.details,
          record.walletNickname || null,
          record.status,
          record.timestamp,
          null,
          null,
          null,
          nowIso,
        ]
      );

      await conn.commit();
      return record;
    } catch (err: unknown) {
      if (conn) await conn.rollback().catch(() => undefined);
      if (err instanceof Error && (err.message === 'Insufficient balance' || err.message.includes('required'))) {
        throw err;
      }
      this.fallbackToLocal(err);
      return this.localDb.createWithdrawal(input);
    } finally {
      conn?.release();
    }
  }

  async updateWithdrawalStatus(
    id: string,
    nextStatusRaw: WithdrawalStatus | 'paid' | 'rejected',
    statusNote?: string,
    transactionId?: string | null
  ): Promise<LocalWithdrawalRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.updateWithdrawalStatus(id, nextStatusRaw, statusNote, transactionId);
    }

    let conn: PoolConnection | null = null;
    try {
      conn = await this.pool.getConnection();
      await conn.beginTransaction();

      const [rows] = await conn.execute<RowDataPacket[]>(
        'SELECT * FROM withdrawal_requests WHERE id = ? FOR UPDATE',
        [id]
      );
      if (rows.length === 0) {
        await conn.rollback();
        const err = new Error('Withdrawal not found') as Error & { statusCode?: number };
        err.statusCode = 404;
        throw err;
      }
      const row = rows[0];
      const currentStatus = normalizeWithdrawalStatus(row.status);
      const nextStatus = normalizeWithdrawalStatus(nextStatusRaw);

      if (currentStatus === 'payment_successful' || currentStatus === 'payment_canceled') {
        await conn.rollback();
        const err = new Error('Withdrawal already finalized') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const cleanNote = statusNote?.trim() || null;
      const resolvedNote = cleanNote ?? (row.status_note ? String(row.status_note) : null);
      const cleanTx = transactionId?.trim() || (row.transaction_id ? String(row.transaction_id) : null);
      const rejectionReason =
        nextStatus === 'payment_canceled'
          ? (cleanNote || 'Payment canceled by administrator')
          : nextStatus === 'payment_on_hold'
          ? (cleanNote || (row.rejection_reason ? String(row.rejection_reason) : null))
          : null;

      await conn.execute(
        'UPDATE withdrawal_requests SET status = ?, rejection_reason = ?, status_note = ?, transaction_id = ?, updated_at = ? WHERE id = ?',
        [nextStatus, rejectionReason, resolvedNote, cleanTx, nowIso, id]
      );

      if (nextStatus === 'payment_canceled') {
        await conn.execute(
          `INSERT INTO referral_balances (user_id, balance, referrals_count, updated_at)
           VALUES (?, ?, 0, ?)
           ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance), updated_at = VALUES(updated_at)`,
          [String(row.user_id), Number(row.amount || 0), nowIso]
        );
      }

      await conn.commit();
      return {
        id: String(row.id),
        userId: String(row.user_id),
        amount: Number(row.amount || 0),
        currency: row.currency ? String(row.currency) : 'USD',
        method: String(row.method || ''),
        details: String(row.details || ''),
        walletNickname: row.wallet_nickname ? String(row.wallet_nickname) : null,
        status: nextStatus,
        timestamp: Number(row.timestamp_ms || Date.now()),
        rejectionReason,
        statusNote: resolvedNote,
        transactionId: cleanTx,
        updatedAt: nowIso,
      };
    } catch (err: unknown) {
      if (conn) await conn.rollback().catch(() => undefined);
      const code = (err as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 409) throw err;
      this.fallbackToLocal(err);
      return this.localDb.updateWithdrawalStatus(id, nextStatusRaw, statusNote, transactionId);
    } finally {
      conn?.release();
    }
  }

  // --------------------------------------------------------------------------
  // Referral Trades, Traffic, Clicks, Signups & Analytics
  // --------------------------------------------------------------------------

  private isVirtualAccountId(loginId: string): boolean {
    const upper = loginId.trim().toUpperCase();
    return upper.startsWith('VRTC') || upper.startsWith('VR') || upper.startsWith('DOT');
  }

  private normalizeCandidateIds(primaryId?: string | null, relatedIds?: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    const add = (raw?: string | null) => {
      if (typeof raw !== 'string') return;
      const trimmed = raw.trim().slice(0, 128);
      if (!trimmed) return;
      const key = trimmed.toUpperCase();
      if (seen.has(key)) return;
      seen.add(key);
      result.push(trimmed);
    };
    add(primaryId);
    if (Array.isArray(relatedIds)) {
      for (const id of relatedIds.slice(0, 20)) add(id);
    }
    return result;
  }

  private async resolveStoredReferrerMysql(
    conn: PoolConnection | Pool,
    candidateIds: string[]
  ): Promise<string | null> {
    if (candidateIds.length === 0) return null;
    const placeholders = candidateIds.map(() => '?').join(',');
    const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));

    const [aliasRows] = await conn.execute<RowDataPacket[]>(
      `SELECT referrer_id FROM referral_account_aliases WHERE account_id IN (${placeholders}) LIMIT 5`,
      candidateIds
    );
    for (const row of aliasRows) {
      const refId = String(row.referrer_id || '').trim();
      if (refId && !candidateUpper.has(refId.toUpperCase())) {
        return refId;
      }
    }

    const [linkedRows] = await conn.execute<RowDataPacket[]>(
      `SELECT referrer_id FROM referral_links WHERE referred_user_id IN (${placeholders}) LIMIT 5`,
      candidateIds
    );
    for (const row of linkedRows) {
      const refId = String(row.referrer_id || '').trim();
      if (refId && !candidateUpper.has(refId.toUpperCase())) {
        return refId;
      }
    }

    const [evtRows] = await conn.execute<RowDataPacket[]>(
      `SELECT referrer_id FROM referral_events WHERE event_type = 'signup' AND referred_user_id IN (${placeholders}) ORDER BY created_at ASC LIMIT 5`,
      candidateIds
    );
    for (const row of evtRows) {
      const refId = String(row.referrer_id || '').trim();
      if (refId && !candidateUpper.has(refId.toUpperCase())) {
        return refId;
      }
    }
    return null;
  }

  private async bindAccountAliasesMysql(
    conn: PoolConnection | Pool,
    candidateIds: string[],
    referrerId: string,
    canonicalUserId: string,
    nowIso: string
  ): Promise<void> {
    const refUpper = referrerId.toUpperCase();
    for (const id of candidateIds) {
      if (id.toUpperCase() === refUpper) continue;
      await conn.execute(
        `INSERT INTO referral_account_aliases (account_id, referrer_id, canonical_user_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           canonical_user_id = COALESCE(VALUES(canonical_user_id), canonical_user_id),
           updated_at = VALUES(updated_at)`,
        [id, referrerId, canonicalUserId, nowIso]
      );
    }
  }

  async syncReferralAccountAliases(accountIds: string[]): Promise<{ referrerId: string | null }> {
    const candidateIds = this.normalizeCandidateIds(null, accountIds);
    if (candidateIds.length === 0) return { referrerId: null };
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.syncReferralAccountAliases(candidateIds);
    }

    try {
      const referrerId = await this.resolveStoredReferrerMysql(this.pool, candidateIds);
      if (!referrerId) {
        return { referrerId: null };
      }

      const nowIso = new Date().toISOString();
      const preferredRealId = candidateIds.find((id) => !this.isVirtualAccountId(id)) || candidateIds[0];
      await this.bindAccountAliasesMysql(this.pool, candidateIds, referrerId, preferredRealId, nowIso);

      const placeholders = candidateIds.map(() => '?').join(',');
      const [refRows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT ref_key, referrer_id, referred_user_id, first_traded_at
         FROM referral_links
         WHERE referrer_id = ? AND referred_user_id IN (${placeholders})
         LIMIT 1`,
        [referrerId, ...candidateIds]
      );
      if (refRows.length > 0 && preferredRealId) {
        const currentReferred = String(refRows[0].referred_user_id);
        if (this.isVirtualAccountId(currentReferred) && !this.isVirtualAccountId(preferredRealId)) {
          await this.pool.execute(
            'UPDATE referral_links SET ref_key = ?, referred_user_id = ? WHERE ref_key = ?',
            [`${referrerId}:${preferredRealId}`, preferredRealId, String(refRows[0].ref_key)]
          );
        }
      }

      return { referrerId };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.syncReferralAccountAliases(candidateIds);
    }
  }

  async processTradeCommission(input: {
    userId: string;
    contractId: string;
    buyPrice: number;
    profit: number;
    referrerId: string | null;
    relatedAccountIds?: string[];
  }): Promise<{ commission: number; awardedTo: string }> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.processTradeCommission(input);
    }

    const tradeKey = `${input.userId}:${input.contractId}`;
    const stakeAmount = Number(input.buyPrice || Math.abs(Number(input.profit)) || 0);
    if (!Number.isFinite(stakeAmount) || stakeAmount <= 0) {
      throw new Error('Invalid trade stake amount');
    }
    const commission = Number((stakeAmount * 0.02).toFixed(8));
    const nowIso = new Date().toISOString();
    const candidateIds = this.normalizeCandidateIds(input.userId, input.relatedAccountIds);
    const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));

    let conn: PoolConnection | null = null;
    try {
      conn = await this.pool.getConnection();
      await conn.beginTransaction();

      const [existing] = await conn.execute<RowDataPacket[]>(
        'SELECT trade_key FROM referral_trades WHERE trade_key = ? LIMIT 1',
        [tradeKey]
      );
      if (existing.length > 0) {
        await conn.rollback();
        const err = new Error('Duplicate trade') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      // Always prefer permanent server-side attribution across all sibling IDs
      let effectiveReferrerId = await this.resolveStoredReferrerMysql(conn, candidateIds);
      if (!effectiveReferrerId && input.referrerId && input.referrerId.trim()) {
        const reqRef = input.referrerId.trim();
        if (!candidateUpper.has(reqRef.toUpperCase())) {
          effectiveReferrerId = reqRef;
        }
      }

      const commissionTargetId = effectiveReferrerId || input.userId;

      await conn.execute(
        `INSERT INTO referral_trades
         (trade_key, user_id, contract_id, buy_price, profit, commission, referrer_id, awarded_to, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tradeKey,
          input.userId,
          input.contractId,
          Number(input.buyPrice || 0),
          Number(input.profit || 0),
          commission,
          effectiveReferrerId,
          commissionTargetId,
          nowIso,
        ]
      );

      let addedReferral = 0;
      if (effectiveReferrerId && !candidateUpper.has(effectiveReferrerId.toUpperCase())) {
        await this.bindAccountAliasesMysql(conn, candidateIds, effectiveReferrerId, input.userId, nowIso);
        const placeholders = candidateIds.map(() => '?').join(',');
        const [refRows] = await conn.execute<RowDataPacket[]>(
          `SELECT ref_key, referrer_id, referred_user_id FROM referral_links WHERE referred_user_id IN (${placeholders}) LIMIT 1`,
          candidateIds
        );
        if (refRows.length === 0) {
          const refKey = `${effectiveReferrerId}:${input.userId}`;
          await conn.execute(
            'INSERT INTO referral_links (ref_key, referrer_id, referred_user_id, first_traded_at) VALUES (?, ?, ?, ?)',
            [refKey, effectiveReferrerId, input.userId, nowIso]
          );
          addedReferral = 1;
        } else {
          const existingReferred = String(refRows[0].referred_user_id);
          const existingReferrer = String(refRows[0].referrer_id);
          if (this.isVirtualAccountId(existingReferred) && !this.isVirtualAccountId(input.userId)) {
            await conn.execute(
              'UPDATE referral_links SET ref_key = ?, referred_user_id = ? WHERE ref_key = ?',
              [`${existingReferrer}:${input.userId}`, input.userId, String(refRows[0].ref_key)]
            );
          }
        }
      }

      await conn.execute(
        `INSERT INTO referral_balances (user_id, balance, referrals_count, updated_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           balance = balance + VALUES(balance),
           referrals_count = referrals_count + VALUES(referrals_count),
           updated_at = VALUES(updated_at)`,
        [commissionTargetId, commission, addedReferral, nowIso]
      );

      await conn.commit();
      return { commission, awardedTo: commissionTargetId };
    } catch (err: unknown) {
      if (conn) await conn.rollback().catch(() => undefined);
      const code = (err as { statusCode?: number })?.statusCode;
      if (code === 409) throw err;
      this.fallbackToLocal(err);
      return this.localDb.processTradeCommission(input);
    } finally {
      conn?.release();
    }
  }

  async trackReferralEvent(input: {
    eventType: 'click' | 'visit' | 'signup';
    referrerId: string;
    referredUserId?: string | null;
    relatedAccountIds?: string[];
    source?: string;
    landingPath?: string;
    userAgentHash?: string;
  }): Promise<ReferralEventRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.trackReferralEvent(input);
    }

    const nowIso = new Date().toISOString();
    const record: ReferralEventRecord = {
      id: `evt_${crypto.randomBytes(8).toString('hex')}`,
      eventType: input.eventType,
      referrerId: input.referrerId.trim(),
      referredUserId: input.referredUserId ? input.referredUserId.trim() : null,
      source: (input.source || 'direct').trim().slice(0, 64),
      landingPath: (input.landingPath || '/').trim().slice(0, 255),
      userAgentHash: (input.userAgentHash || '').trim().slice(0, 64),
      timestamp: nowIso,
    };

    try {
      if (record.eventType === 'signup' && record.referredUserId) {
        const candidateIds = this.normalizeCandidateIds(record.referredUserId, input.relatedAccountIds);
        const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));
        if (candidateUpper.has(record.referrerId.toUpperCase())) {
          return record;
        }

        const storedReferrer = await this.resolveStoredReferrerMysql(this.pool, candidateIds);
        const placeholders = candidateIds.map(() => '?').join(',');
        const [refRows] = await this.pool.execute<RowDataPacket[]>(
          `SELECT ref_key, referrer_id, referred_user_id FROM referral_links WHERE referred_user_id IN (${placeholders}) LIMIT 1`,
          candidateIds
        );

        const authoritativeReferrer =
          (refRows.length > 0 ? String(refRows[0].referrer_id) : null) || storedReferrer || record.referrerId;
        record.referrerId = authoritativeReferrer;

        const preferredReferredId =
          candidateIds.find((id) => !this.isVirtualAccountId(id)) || record.referredUserId;
        record.referredUserId = preferredReferredId;

        await this.bindAccountAliasesMysql(
          this.pool,
          candidateIds,
          authoritativeReferrer,
          preferredReferredId,
          nowIso
        );

        if (refRows.length === 0) {
          const refKey = `${authoritativeReferrer}:${preferredReferredId}`;
          await this.pool.execute(
            'INSERT INTO referral_links (ref_key, referrer_id, referred_user_id, first_traded_at) VALUES (?, ?, ?, ?)',
            [refKey, authoritativeReferrer, preferredReferredId, nowIso]
          );
          await this.pool.execute(
            `INSERT INTO referral_balances (user_id, balance, referrals_count, updated_at)
             VALUES (?, 0, 1, ?)
             ON DUPLICATE KEY UPDATE referrals_count = referrals_count + 1, updated_at = VALUES(updated_at)`,
            [authoritativeReferrer, nowIso]
          );
        } else {
          const currentReferred = String(refRows[0].referred_user_id);
          if (this.isVirtualAccountId(currentReferred) && !this.isVirtualAccountId(preferredReferredId)) {
            await this.pool.execute(
              'UPDATE referral_links SET ref_key = ?, referred_user_id = ? WHERE ref_key = ?',
              [`${authoritativeReferrer}:${preferredReferredId}`, preferredReferredId, String(refRows[0].ref_key)]
            );
          }
        }

        const [existingEvt] = await this.pool.execute<RowDataPacket[]>(
          `SELECT id FROM referral_events WHERE event_type = 'signup' AND referred_user_id IN (${placeholders}) LIMIT 1`,
          candidateIds
        );
        if (existingEvt.length > 0) {
          return record;
        }
      }

      await this.pool.execute(
        `INSERT INTO referral_events
         (id, event_type, referrer_id, referred_user_id, source, landing_path, user_agent_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.eventType,
          record.referrerId,
          record.referredUserId,
          record.source,
          record.landingPath,
          record.userAgentHash,
          record.timestamp,
        ]
      );

      return record;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.trackReferralEvent(input);
    }
  }

  async getUserReferralDashboard(userId: string) {
    const cleanId = userId.trim();
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getUserReferralDashboard(cleanId);
    }

    try {
      const bal = await this.getBalance(cleanId);
      const [eventRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT * FROM referral_events WHERE referrer_id = ? ORDER BY created_at DESC LIMIT 250',
        [cleanId]
      );
      const [refRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT referrer_id, referred_user_id, first_traded_at FROM referral_links WHERE referrer_id = ? ORDER BY first_traded_at DESC LIMIT 250',
        [cleanId]
      );
      const [tradeRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT * FROM referral_trades WHERE referrer_id = ? OR awarded_to = ? ORDER BY created_at DESC LIMIT 250',
        [cleanId, cleanId]
      );

      const events: ReferralEventRecord[] = eventRows.map((e) => ({
        id: String(e.id),
        eventType: (e.event_type === 'signup' || e.event_type === 'visit') ? e.event_type : 'click',
        referrerId: String(e.referrer_id),
        referredUserId: e.referred_user_id ? String(e.referred_user_id) : null,
        source: String(e.source || 'direct'),
        landingPath: String(e.landing_path || '/'),
        userAgentHash: String(e.user_agent_hash || ''),
        timestamp: String(e.created_at),
      }));

      const referrals: ReferralLinkRecord[] = refRows.map((r) => ({
        referrerId: String(r.referrer_id),
        referredUserId: String(r.referred_user_id),
        firstTradedAt: String(r.first_traded_at),
      }));

      const clicks = events.filter((e) => e.eventType === 'click').length;
      const visits = events.filter((e) => e.eventType === 'visit').length;
      const totalTraffic = clicks + visits;
      const eventSignups = events.filter((e) => e.eventType === 'signup').length;
      const signups = Math.max(eventSignups, referrals.length);
      const totalCommissionEarned = tradeRows.reduce((sum, t) => sum + Number(t.commission || 0), 0);

      const sourceMap: Record<string, { source: string; clicks: number; signups: number }> = {};
      for (const ev of events) {
        const src = ev.source || 'direct';
        if (!sourceMap[src]) sourceMap[src] = { source: src, clicks: 0, signups: 0 };
        if (ev.eventType === 'click' || ev.eventType === 'visit') sourceMap[src].clicks += 1;
        if (ev.eventType === 'signup') sourceMap[src].signups += 1;
      }

      const history = [
        ...events.map((e) => ({
          id: e.id,
          kind: e.eventType as 'click' | 'visit' | 'signup' | 'commission',
          referrerId: e.referrerId,
          referredUserId: e.referredUserId,
          source: e.source,
          amount: 0,
          contractId: null as string | null,
          timestamp: e.timestamp,
        })),
        ...tradeRows.map((t) => ({
          id: `tr_${String(t.user_id)}_${String(t.contract_id)}`,
          kind: 'commission' as const,
          referrerId: String(t.referrer_id || t.awarded_to),
          referredUserId: String(t.user_id),
          source: 'trade',
          amount: Number(t.commission || 0),
          contractId: String(t.contract_id),
          timestamp: String(t.created_at),
        })),
      ]
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 150);

      const [wdRows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT id, user_id, amount, currency, method, details, wallet_nickname, status, timestamp_ms, rejection_reason, status_note, transaction_id, updated_at
         FROM withdrawal_requests WHERE user_id = ? ORDER BY timestamp_ms DESC LIMIT 100`,
        [cleanId]
      );
      const payoutHistory = wdRows.map((w) => this.mapWithdrawalRow(w));

      return {
        userId: cleanId,
        balance: bal.balance,
        totalReferrals: Math.max(bal.referralsCount, referrals.length),
        clicks: totalTraffic,
        visits,
        signups,
        conversionRate: totalTraffic > 0 ? Number(((signups / totalTraffic) * 100).toFixed(2)) : 0,
        totalCommissionEarned: Number(totalCommissionEarned.toFixed(6)),
        trafficBySource: Object.values(sourceMap).sort((a, b) => b.clicks - a.clicks),
        referrals,
        history,
        payoutHistory,
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getUserReferralDashboard(cleanId);
    }
  }

  async getSummary() {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getSummary();
    }

    try {
      const [balRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT user_id, balance, referrals_count, updated_at FROM referral_balances'
      );
      const [refRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT referrer_id, referred_user_id, first_traded_at FROM referral_links ORDER BY first_traded_at DESC LIMIT 200'
      );
      const [tradeRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT * FROM referral_trades ORDER BY created_at DESC LIMIT 200'
      );
      const [eventRows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT * FROM referral_events ORDER BY created_at DESC LIMIT 250'
      );
      const [wdCountRows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT COUNT(*) AS cnt FROM withdrawal_requests WHERE status IN ('pending', 'payment_on_hold', 'payment_sent')`
      );
      const [wdRows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT id, user_id, amount, currency, method, details, wallet_nickname, status, timestamp_ms, rejection_reason, status_note, transaction_id, updated_at
         FROM withdrawal_requests ORDER BY timestamp_ms DESC LIMIT 250`
      );

      const withdrawalsList = wdRows.map((w) => this.mapWithdrawalRow(w));

      const events: ReferralEventRecord[] = eventRows.map((e) => ({
        id: String(e.id),
        eventType: (e.event_type === 'signup' || e.event_type === 'visit') ? e.event_type : 'click',
        referrerId: String(e.referrer_id),
        referredUserId: e.referred_user_id ? String(e.referred_user_id) : null,
        source: String(e.source || 'direct'),
        landingPath: String(e.landing_path || '/'),
        userAgentHash: String(e.user_agent_hash || ''),
        timestamp: String(e.created_at),
      }));

      const referrals: ReferralLinkRecord[] = refRows.map((r) => ({
        referrerId: String(r.referrer_id),
        referredUserId: String(r.referred_user_id),
        firstTradedAt: String(r.first_traded_at),
      }));

      const trades: TradeReceipt[] = tradeRows.map((t) => ({
        userId: String(t.user_id),
        contractId: String(t.contract_id),
        buyPrice: Number(t.buy_price || 0),
        profit: Number(t.profit || 0),
        commission: Number(t.commission || 0),
        referrerId: t.referrer_id ? String(t.referrer_id) : null,
        awardedTo: String(t.awarded_to),
        timestamp: String(t.created_at),
      }));

      const uniqueClientIds = Array.from(
        new Set([...referrals.map((r) => r.referredUserId), ...trades.map((t) => t.userId)])
      ).slice(0, 200);

      const totalCommissionAccrued = trades.reduce((sum, t) => sum + t.commission, 0);
      const clicks = events.filter((e) => e.eventType === 'click').length;
      const visits = events.filter((e) => e.eventType === 'visit').length;
      const eventSignups = events.filter((e) => e.eventType === 'signup').length;
      const totalClicks = clicks + visits;
      const totalSignups = Math.max(eventSignups, referrals.length);

      const sourceMap: Record<string, { source: string; clicks: number; signups: number }> = {};
      for (const ev of events) {
        const src = ev.source || 'direct';
        if (!sourceMap[src]) sourceMap[src] = { source: src, clicks: 0, signups: 0 };
        if (ev.eventType === 'click' || ev.eventType === 'visit') sourceMap[src].clicks += 1;
        if (ev.eventType === 'signup') sourceMap[src].signups += 1;
      }

      const balancesList = balRows.map((b) => ({
        userId: String(b.user_id),
        balance: Number(b.balance || 0),
        referralsCount: Number(b.referrals_count || 0),
        updatedAt: String(b.updated_at || ''),
      }));

      const usersDirectory = buildUserReferralDirectory({
        balances: balancesList,
        referrals,
        trades,
        events,
        withdrawals: withdrawalsList,
      });

      return {
        totalUsers: Math.max(balRows.length, usersDirectory.length),
        totalReferrals: referrals.length,
        totalClicks,
        totalVisits: visits,
        totalSignups,
        conversionRate: totalClicks > 0 ? Number(((totalSignups / totalClicks) * 100).toFixed(2)) : 0,
        totalTradesTracked: trades.length,
        totalCommissionAccrued: Number(totalCommissionAccrued.toFixed(6)),
        pendingWithdrawals: Number(wdCountRows[0]?.cnt || 0),
        clientIds: uniqueClientIds,
        trafficBySource: Object.values(sourceMap).sort((a, b) => b.clicks - a.clicks),
        referrals,
        events,
        trades,
        balances: balancesList,
        withdrawals: withdrawalsList,
        usersDirectory,
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getSummary();
    }
  }

  async exportReferralData(scopeUserId?: string) {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.exportReferralData(scopeUserId);
    }

    try {
      const uid = scopeUserId?.trim() || null;
      const [balRows] = uid
        ? await this.pool.execute<RowDataPacket[]>('SELECT * FROM referral_balances WHERE user_id = ?', [uid])
        : await this.pool.execute<RowDataPacket[]>('SELECT * FROM referral_balances');
      const [refRows] = uid
        ? await this.pool.execute<RowDataPacket[]>(
            'SELECT * FROM referral_links WHERE referrer_id = ? OR referred_user_id = ?',
            [uid, uid]
          )
        : await this.pool.execute<RowDataPacket[]>('SELECT * FROM referral_links');
      const [tradeRows] = uid
        ? await this.pool.execute<RowDataPacket[]>(
            'SELECT * FROM referral_trades WHERE referrer_id = ? OR awarded_to = ? OR user_id = ?',
            [uid, uid, uid]
          )
        : await this.pool.execute<RowDataPacket[]>('SELECT * FROM referral_trades');
      const [eventRows] = uid
        ? await this.pool.execute<RowDataPacket[]>(
            'SELECT * FROM referral_events WHERE referrer_id = ? OR referred_user_id = ?',
            [uid, uid]
          )
        : await this.pool.execute<RowDataPacket[]>('SELECT * FROM referral_events');
      const [wdRows] = uid
        ? await this.pool.execute<RowDataPacket[]>('SELECT * FROM withdrawal_requests WHERE user_id = ?', [uid])
        : await this.pool.execute<RowDataPacket[]>('SELECT * FROM withdrawal_requests');

      return {
        balances: balRows.map((b) => ({
          userId: String(b.user_id),
          balance: Number(b.balance || 0),
          referralsCount: Number(b.referrals_count || 0),
          updatedAt: String(b.updated_at || ''),
        })),
        referrals: refRows.map((r) => ({
          referrerId: String(r.referrer_id),
          referredUserId: String(r.referred_user_id),
          firstTradedAt: String(r.first_traded_at),
        })),
        trades: tradeRows.map((t) => ({
          userId: String(t.user_id),
          contractId: String(t.contract_id),
          buyPrice: Number(t.buy_price || 0),
          profit: Number(t.profit || 0),
          commission: Number(t.commission || 0),
          referrerId: t.referrer_id ? String(t.referrer_id) : null,
          awardedTo: String(t.awarded_to),
          timestamp: String(t.created_at),
        })),
        events: eventRows.map((e) => ({
          id: String(e.id),
          eventType: (e.event_type === 'signup' || e.event_type === 'visit') ? e.event_type : 'click',
          referrerId: String(e.referrer_id),
          referredUserId: e.referred_user_id ? String(e.referred_user_id) : null,
          source: String(e.source || 'direct'),
          landingPath: String(e.landing_path || '/'),
          userAgentHash: String(e.user_agent_hash || ''),
          timestamp: String(e.created_at),
        })),
        withdrawals: wdRows.map((w) => this.mapWithdrawalRow(w)),
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.exportReferralData(scopeUserId);
    }
  }

  async importReferralData(
    payload: {
      balances?: Array<{ userId: string; balance: number; referralsCount: number; updatedAt?: string }>;
      referrals?: ReferralLinkRecord[];
      trades?: TradeReceipt[];
      events?: ReferralEventRecord[];
      withdrawals?: Array<Partial<LocalWithdrawalRecord>>;
    },
    options?: { allowBalanceMutation?: boolean; scopeUserId?: string }
  ) {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.importReferralData(payload, options);
    }

    const allowBalances = Boolean(options?.allowBalanceMutation);
    const scopeId = options?.scopeUserId?.trim() || null;
    let balancesImported = 0;
    let referralsImported = 0;
    let tradesImported = 0;
    let eventsImported = 0;
    let withdrawalsImported = 0;

    let conn: PoolConnection | null = null;
    try {
      conn = await this.pool.getConnection();
      await conn.beginTransaction();

      if (allowBalances && Array.isArray(payload.balances)) {
        for (const b of payload.balances) {
          const uid = String(b.userId || '').trim();
          const amount = Number(b.balance);
          const count = Number(b.referralsCount);
          if (!uid || !Number.isFinite(amount) || amount < 0) continue;
          await conn.execute(
            `INSERT INTO referral_balances (user_id, balance, referrals_count, updated_at)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               balance = VALUES(balance),
               referrals_count = VALUES(referrals_count),
               updated_at = VALUES(updated_at)`,
            [
              uid,
              Number(amount.toFixed(8)),
              Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0,
              b.updatedAt || new Date().toISOString(),
            ]
          );
          balancesImported++;
        }
      }

      if (Array.isArray(payload.referrals)) {
        for (const r of payload.referrals) {
          const referrerId = String(r.referrerId || '').trim();
          const referredUserId = String(r.referredUserId || '').trim();
          if (!referrerId || !referredUserId || referrerId === referredUserId) continue;
          if (scopeId && referrerId !== scopeId) continue;
          const refKey = `${referrerId}:${referredUserId}`;
          const [res] = await conn.execute(
            `INSERT IGNORE INTO referral_links (ref_key, referrer_id, referred_user_id, first_traded_at)
             VALUES (?, ?, ?, ?)`,
            [refKey, referrerId, referredUserId, r.firstTradedAt || new Date().toISOString()]
          );
          if ((res as { affectedRows?: number }).affectedRows) {
            referralsImported++;
          }
        }
      }

      if (allowBalances && Array.isArray(payload.trades)) {
        for (const t of payload.trades) {
          const userId = String(t.userId || '').trim();
          const contractId = String(t.contractId || '').trim();
          if (!userId || !contractId) continue;
          const tradeKey = `${userId}:${contractId}`;
          const [res] = await conn.execute(
            `INSERT INTO referral_trades
             (trade_key, user_id, contract_id, buy_price, profit, commission, referrer_id, awarded_to, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               buy_price = VALUES(buy_price),
               profit = VALUES(profit),
               commission = VALUES(commission),
               referrer_id = VALUES(referrer_id),
               awarded_to = VALUES(awarded_to),
               created_at = VALUES(created_at)`,
            [
              tradeKey,
              userId,
              contractId,
              Number(t.buyPrice || 0),
              Number(t.profit || 0),
              Number(t.commission || 0),
              t.referrerId ? String(t.referrerId).trim() : null,
              String(t.awardedTo || t.referrerId || userId).trim(),
              t.timestamp || new Date().toISOString(),
            ]
          );
          if ((res as { affectedRows?: number }).affectedRows) {
            tradesImported++;
          }
        }
      }

      if (Array.isArray(payload.events)) {
        for (const ev of payload.events) {
          const referrerId = String(ev.referrerId || '').trim();
          if (!referrerId) continue;
          if (scopeId && referrerId !== scopeId) continue;
          const eventType = ev.eventType === 'signup' || ev.eventType === 'visit' ? ev.eventType : 'click';
          const id = String(ev.id || '').trim() || `evt_${crypto.randomBytes(8).toString('hex')}`;
          const [res] = await conn.execute(
            `INSERT IGNORE INTO referral_events
             (id, event_type, referrer_id, referred_user_id, source, landing_path, user_agent_hash, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              eventType,
              referrerId,
              ev.referredUserId ? String(ev.referredUserId).trim() : null,
              String(ev.source || 'import').trim().slice(0, 64),
              String(ev.landingPath || '/').trim().slice(0, 255),
              String(ev.userAgentHash || '').trim().slice(0, 64),
              ev.timestamp || new Date().toISOString(),
            ]
          );
          if ((res as { affectedRows?: number }).affectedRows) {
            eventsImported++;
          }
        }
      }

      if (allowBalances && Array.isArray(payload.withdrawals)) {
        for (const w of payload.withdrawals) {
          const userId = String(w.userId || '').trim();
          const amount = Number(w.amount);
          if (!userId || !Number.isFinite(amount) || amount <= 0) continue;
          if (scopeId && userId !== scopeId) continue;
          const id = String(w.id || '').trim() || `wd_${crypto.randomBytes(8).toString('hex')}`;
          const tsMs = typeof w.timestamp === 'number' && Number.isFinite(w.timestamp)
            ? w.timestamp
            : Date.parse(String(w.timestamp || '')) || Date.now();
          const status = normalizeWithdrawalStatus(w.status);
          const nowIso = w.updatedAt || new Date().toISOString();
          const [res] = await conn.execute(
            `INSERT INTO withdrawal_requests
             (id, user_id, amount, currency, method, details, wallet_nickname, status, timestamp_ms, rejection_reason, status_note, transaction_id, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               amount = VALUES(amount),
               currency = VALUES(currency),
               method = VALUES(method),
               details = VALUES(details),
               wallet_nickname = VALUES(wallet_nickname),
               status = VALUES(status),
               rejection_reason = VALUES(rejection_reason),
               status_note = VALUES(status_note),
               transaction_id = VALUES(transaction_id),
               updated_at = VALUES(updated_at)`,
            [
              id,
              userId,
              Number(amount.toFixed(8)),
              String(w.currency || 'USD').trim().toUpperCase().slice(0, 16) || 'USD',
              String(w.method || 'deriv_wallet').trim() || 'deriv_wallet',
              String(w.details || '').trim(),
              w.walletNickname ? String(w.walletNickname).trim().slice(0, 128) : null,
              status,
              tsMs,
              w.rejectionReason ? String(w.rejectionReason) : null,
              w.statusNote ? String(w.statusNote) : null,
              w.transactionId ? String(w.transactionId) : null,
              nowIso,
            ]
          );
          if ((res as { affectedRows?: number }).affectedRows) {
            withdrawalsImported++;
          }
        }
      }

      await conn.commit();
      return { balancesImported, referralsImported, tradesImported, eventsImported, withdrawalsImported };
    } catch (err) {
      if (conn) await conn.rollback().catch(() => undefined);
      this.fallbackToLocal(err);
      return this.localDb.importReferralData(payload, options);
    } finally {
      conn?.release();
    }
  }

  // --------------------------------------------------------------------------
  // Email Subscribers & Broadcasts
  // --------------------------------------------------------------------------

  async upsertSubscriber(input: {
    email: string;
    name?: string | null;
    userId?: string | null;
    consentMarketing: boolean;
    source: string;
  }): Promise<EmailSubscriberRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.upsertSubscriber(input);
    }
    const email = input.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const id = `sub_${crypto.randomBytes(8).toString('hex')}`;
    try {
      await this.pool.execute(
        `INSERT INTO email_subscribers (id, email, name, user_id, consent_marketing, consent_at, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name = COALESCE(VALUES(name), name),
           user_id = COALESCE(VALUES(user_id), user_id),
           consent_marketing = VALUES(consent_marketing),
           consent_at = VALUES(consent_at),
           source = VALUES(source)`,
        [
          id,
          email,
          input.name?.trim() || null,
          input.userId?.trim() || null,
          input.consentMarketing ? 1 : 0,
          nowIso,
          input.source || 'popup',
          nowIso,
        ]
      );
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT * FROM email_subscribers WHERE email = ? LIMIT 1',
        [email]
      );
      const r = rows[0];
      return {
        id: String(r?.id || id),
        email,
        name: r?.name ? String(r.name) : null,
        userId: r?.user_id ? String(r.user_id) : null,
        consentMarketing: Boolean(r?.consent_marketing),
        consentAt: String(r?.consent_at || nowIso),
        source: String(r?.source || input.source),
        createdAt: String(r?.created_at || nowIso),
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.upsertSubscriber(input);
    }
  }

  async getSubscribers(limit = 500): Promise<EmailSubscriberRecord[]> {
    const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit)));
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getSubscribers(safeLimit);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT * FROM email_subscribers ORDER BY created_at DESC LIMIT ${safeLimit}`
      );
      return rows.map((r) => ({
        id: String(r.id),
        email: String(r.email),
        name: r.name ? String(r.name) : null,
        userId: r.user_id ? String(r.user_id) : null,
        consentMarketing: Boolean(r.consent_marketing),
        consentAt: String(r.consent_at),
        source: String(r.source || 'popup'),
        createdAt: String(r.created_at),
      }));
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getSubscribers(safeLimit);
    }
  }

  async deleteSubscriber(id: string): Promise<boolean> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.deleteSubscriber(id);
    }
    try {
      const [res] = await this.pool.execute('DELETE FROM email_subscribers WHERE id = ?', [id]);
      return Boolean((res as { affectedRows?: number }).affectedRows);
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.deleteSubscriber(id);
    }
  }

  async recordEmailBroadcast(
    input: Omit<EmailBroadcastRecord, 'id' | 'createdAt'>
  ): Promise<EmailBroadcastRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.recordEmailBroadcast(input);
    }
    const record: EmailBroadcastRecord = {
      id: `eml_${crypto.randomBytes(8).toString('hex')}`,
      ...input,
      createdAt: new Date().toISOString(),
    };
    try {
      await this.pool.execute(
        `INSERT INTO email_broadcasts
         (id, subject, body, recipient_count, sent_count, status, error_summary, sent_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.subject,
          record.body,
          record.recipientCount,
          record.sentCount,
          record.status,
          record.errorSummary,
          record.sentBy,
          record.createdAt,
        ]
      );
      return record;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.recordEmailBroadcast(input);
    }
  }

  async getEmailBroadcasts(limit = 30): Promise<EmailBroadcastRecord[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getEmailBroadcasts(safeLimit);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT * FROM email_broadcasts ORDER BY created_at DESC LIMIT ${safeLimit}`
      );
      return rows.map((r) => ({
        id: String(r.id),
        subject: String(r.subject),
        body: String(r.body),
        recipientCount: Number(r.recipient_count || 0),
        sentCount: Number(r.sent_count || 0),
        status: (r.status === 'sent' || r.status === 'partial_error') ? r.status : 'logged_no_smtp',
        errorSummary: r.error_summary ? String(r.error_summary) : null,
        sentBy: String(r.sent_by),
        createdAt: String(r.created_at),
      }));
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getEmailBroadcasts(safeLimit);
    }
  }

  // --------------------------------------------------------------------------
  // Push Notifications
  // --------------------------------------------------------------------------

  async createNotification(input: {
    title: string;
    body: string;
    url?: string | null;
    targetSegment?: string;
    sentBy: string;
  }): Promise<PushNotificationRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.createNotification(input);
    }
    const record: PushNotificationRecord = {
      id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
      title: input.title.trim(),
      body: input.body.trim(),
      url: input.url?.trim() || null,
      targetSegment: (input.targetSegment || 'all').trim(),
      sentBy: input.sentBy.trim(),
      createdAt: new Date().toISOString(),
    };
    try {
      await this.pool.execute(
        `INSERT INTO push_notifications (id, title, body, url, target_segment, sent_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.title,
          record.body,
          record.url,
          record.targetSegment,
          record.sentBy,
          record.createdAt,
        ]
      );
      return record;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.createNotification(input);
    }
  }

  async getNotifications(limit = 30): Promise<PushNotificationRecord[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getNotifications(safeLimit);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT * FROM push_notifications ORDER BY created_at DESC LIMIT ${safeLimit}`
      );
      return rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        body: String(r.body),
        url: r.url ? String(r.url) : null,
        targetSegment: String(r.target_segment || 'all'),
        sentBy: String(r.sent_by),
        createdAt: String(r.created_at),
      }));
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getNotifications(safeLimit);
    }
  }

  async deleteNotification(id: string): Promise<boolean> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.deleteNotification(id);
    }
    try {
      const [res] = await this.pool.execute('DELETE FROM push_notifications WHERE id = ?', [id]);
      return Boolean((res as { affectedRows?: number }).affectedRows);
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.deleteNotification(id);
    }
  }

  // --------------------------------------------------------------------------
  // Push Alert Subscribers
  // --------------------------------------------------------------------------

  async upsertPushSubscriber(input: {
    clientToken: string;
    userId?: string | null;
    isRealTrader?: boolean;
    browserPermission?: string;
  }): Promise<PushSubscriberRecord> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.upsertPushSubscriber(input);
    }
    const now = new Date().toISOString();
    const record: PushSubscriberRecord = {
      id: `psub_${crypto.randomBytes(8).toString('hex')}`,
      clientToken: input.clientToken.trim(),
      userId: input.userId?.trim() || null,
      isRealTrader: Boolean(input.isRealTrader),
      browserPermission: (input.browserPermission || 'default').trim(),
      subscribedAt: now,
      lastSeenAt: now,
    };
    try {
      await this.pool.execute(
        `INSERT INTO push_subscribers (id, client_token, user_id, is_real_trader, browser_permission, subscribed_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           user_id = COALESCE(VALUES(user_id), user_id),
           is_real_trader = VALUES(is_real_trader),
           browser_permission = VALUES(browser_permission),
           last_seen_at = VALUES(last_seen_at)`,
        [
          record.id,
          record.clientToken,
          record.userId,
          record.isRealTrader ? 1 : 0,
          record.browserPermission,
          record.subscribedAt,
          record.lastSeenAt,
        ]
      );
      return record;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.upsertPushSubscriber(input);
    }
  }

  async removePushSubscriber(clientToken: string): Promise<boolean> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.removePushSubscriber(clientToken);
    }
    try {
      const [res] = await this.pool.execute('DELETE FROM push_subscribers WHERE client_token = ?', [clientToken.trim()]);
      return Boolean((res as { affectedRows?: number }).affectedRows);
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.removePushSubscriber(clientToken);
    }
  }

  async getPushSubscribers(limit = 500): Promise<PushSubscriberRecord[]> {
    const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit)));
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getPushSubscribers(safeLimit);
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        `SELECT * FROM push_subscribers ORDER BY last_seen_at DESC LIMIT ${safeLimit}`
      );
      return rows.map((r) => ({
        id: String(r.id),
        clientToken: String(r.client_token),
        userId: r.user_id ? String(r.user_id) : null,
        isRealTrader: Boolean(r.is_real_trader),
        browserPermission: String(r.browser_permission || 'default'),
        subscribedAt: String(r.subscribed_at),
        lastSeenAt: String(r.last_seen_at),
      }));
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getPushSubscribers(safeLimit);
    }
  }

  // --------------------------------------------------------------------------
  // Admin Credential Fallback (when env ADMIN_USERNAME/ADMIN_PASSWORD not set)
  // --------------------------------------------------------------------------

  async getAdminCredential(): Promise<AdminCredentialRecord | null> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getAdminCredential();
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT username, password_hash, updated_at FROM admin_credentials WHERE id = ? LIMIT 1',
        ['primary']
      );
      if (rows.length === 0) return null;
      return {
        username: String(rows[0].username),
        passwordHash: String(rows[0].password_hash),
        updatedAt: String(rows[0].updated_at),
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getAdminCredential();
    }
  }

  async setAdminCredential(username: string, passwordHash: string): Promise<void> {
    if (this.engine !== 'mysql' || !this.pool) {
      await this.localDb.setAdminCredential(username, passwordHash);
      return;
    }
    try {
      await this.pool.execute(
        `INSERT INTO admin_credentials (id, username, password_hash, updated_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           username = VALUES(username),
           password_hash = VALUES(password_hash),
           updated_at = VALUES(updated_at)`,
        ['primary', username.trim(), passwordHash, new Date().toISOString()]
      );
    } catch (err) {
      this.fallbackToLocal(err);
      await this.localDb.setAdminCredential(username, passwordHash);
    }
  }

  // --------------------------------------------------------------------------
  // Custom KYC Verification Links (POI & POA)
  // --------------------------------------------------------------------------

  async getKycLinks(): Promise<KycLinksConfig | null> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getKycLinks();
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT setting_value, updated_at FROM app_settings WHERE setting_key = ? LIMIT 1',
        ['kyc_links']
      );
      if (rows.length === 0) return null;
      const parsed = JSON.parse(String(rows[0].setting_value || '{}')) as Partial<KycLinksConfig>;
      if (!parsed.poiUrl && !parsed.poaUrl) return null;
      return {
        poiUrl: String(parsed.poiUrl || ''),
        poaUrl: String(parsed.poaUrl || ''),
        updatedAt: String(rows[0].updated_at || parsed.updatedAt || ''),
        updatedBy: parsed.updatedBy ? String(parsed.updatedBy) : null,
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getKycLinks();
    }
  }

  async setKycLinks(input: { poiUrl: string; poaUrl: string; updatedBy?: string | null }): Promise<KycLinksConfig> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.setKycLinks(input);
    }
    const next: KycLinksConfig = {
      poiUrl: input.poiUrl.trim(),
      poaUrl: input.poaUrl.trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: input.updatedBy ? input.updatedBy.trim() : null,
    };
    try {
      await this.pool.execute(
        `INSERT INTO app_settings (setting_key, setting_value, updated_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           setting_value = VALUES(setting_value),
           updated_at = VALUES(updated_at)`,
        ['kyc_links', JSON.stringify(next), next.updatedAt]
      );
      return next;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.setKycLinks(input);
    }
  }

  // --------------------------------------------------------------------------
  // Custom Cashier & Withdrawal Redirect URLs
  // --------------------------------------------------------------------------

  async getCashierLinks(): Promise<CashierLinksConfig | null> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.getCashierLinks();
    }
    try {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        'SELECT setting_value, updated_at FROM app_settings WHERE setting_key = ? LIMIT 1',
        ['cashier_links']
      );
      if (rows.length === 0) return null;
      const parsed = JSON.parse(String(rows[0].setting_value || '{}')) as Partial<CashierLinksConfig>;
      if (
        !parsed.depositUsdUrl &&
        !parsed.depositP2pUrl &&
        !parsed.depositCryptoUrl &&
        !parsed.withdrawUsdUrl &&
        !parsed.withdrawP2pUrl &&
        !parsed.withdrawCryptoUrl
      ) {
        return null;
      }
      return {
        depositUsdUrl: String(parsed.depositUsdUrl || ''),
        depositP2pUrl: String(parsed.depositP2pUrl || ''),
        depositCryptoUrl: String(parsed.depositCryptoUrl || ''),
        withdrawUsdUrl: String(parsed.withdrawUsdUrl || ''),
        withdrawP2pUrl: String(parsed.withdrawP2pUrl || ''),
        withdrawCryptoUrl: String(parsed.withdrawCryptoUrl || ''),
        updatedAt: String(rows[0].updated_at || parsed.updatedAt || ''),
        updatedBy: parsed.updatedBy ? String(parsed.updatedBy) : null,
      };
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.getCashierLinks();
    }
  }

  async setCashierLinks(input: {
    depositUsdUrl: string;
    depositP2pUrl: string;
    depositCryptoUrl: string;
    withdrawUsdUrl: string;
    withdrawP2pUrl: string;
    withdrawCryptoUrl: string;
    updatedBy?: string | null;
  }): Promise<CashierLinksConfig> {
    if (this.engine !== 'mysql' || !this.pool) {
      return this.localDb.setCashierLinks(input);
    }
    const next: CashierLinksConfig = {
      depositUsdUrl: input.depositUsdUrl.trim(),
      depositP2pUrl: input.depositP2pUrl.trim(),
      depositCryptoUrl: input.depositCryptoUrl.trim(),
      withdrawUsdUrl: input.withdrawUsdUrl.trim(),
      withdrawP2pUrl: input.withdrawP2pUrl.trim(),
      withdrawCryptoUrl: input.withdrawCryptoUrl.trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: input.updatedBy ? input.updatedBy.trim() : null,
    };
    try {
      await this.pool.execute(
        `INSERT INTO app_settings (setting_key, setting_value, updated_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           setting_value = VALUES(setting_value),
           updated_at = VALUES(updated_at)`,
        ['cashier_links', JSON.stringify(next), next.updatedAt]
      );
      return next;
    } catch (err) {
      this.fallbackToLocal(err);
      return this.localDb.setCashierLinks(input);
    }
  }
}
