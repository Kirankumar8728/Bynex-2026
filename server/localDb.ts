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

export interface ReferralEventRecord {
  id: string;
  eventType: 'click' | 'visit' | 'signup';
  referrerId: string;
  referredUserId: string | null;
  source: string;
  landingPath: string;
  userAgentHash: string;
  timestamp: string;
}

export type WithdrawalStatus =
  | 'pending'
  | 'payment_on_hold'
  | 'payment_sent'
  | 'payment_successful'
  | 'payment_canceled';

export const normalizeWithdrawalStatus = (raw: unknown): WithdrawalStatus => {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'paid' || s === 'payment_successful') return 'payment_successful';
  if (s === 'rejected' || s === 'payment_canceled' || s === 'payment_cancelled' || s === 'canceled' || s === 'cancelled') {
    return 'payment_canceled';
  }
  if (s === 'payment_on_hold' || s === 'on_hold' || s === 'hold') return 'payment_on_hold';
  if (s === 'payment_sent' || s === 'sent') return 'payment_sent';
  return 'pending';
};

export interface LocalWithdrawalRecord {
  id: string;
  userId: string;
  amount: number;
  currency?: string;
  method: string;
  details: string;
  walletNickname?: string | null;
  status: WithdrawalStatus;
  timestamp: number;
  rejectionReason?: string | null;
  statusNote?: string | null;
  transactionId?: string | null;
  updatedAt?: string;
}

export interface EmailSubscriberRecord {
  id: string;
  email: string;
  name: string | null;
  userId: string | null;
  consentMarketing: boolean;
  consentAt: string;
  source: string;
  createdAt: string;
}

export interface PushNotificationRecord {
  id: string;
  title: string;
  body: string;
  url: string | null;
  targetSegment: string;
  sentBy: string;
  createdAt: string;
}

export interface PushSubscriberRecord {
  id: string;
  clientToken: string;
  userId: string | null;
  isRealTrader: boolean;
  browserPermission: string;
  subscribedAt: string;
  lastSeenAt: string;
}

export interface EmailBroadcastRecord {
  id: string;
  subject: string;
  body: string;
  recipientCount: number;
  sentCount: number;
  status: 'sent' | 'logged_no_smtp' | 'partial_error';
  errorSummary: string | null;
  sentBy: string;
  createdAt: string;
}

export interface AdminCredentialRecord {
  username: string;
  passwordHash: string;
  updatedAt: string;
}

export interface KycLinksConfig {
  poiUrl: string;
  poaUrl: string;
  updatedAt: string;
  updatedBy?: string | null;
}

export interface CashierLinksConfig {
  depositUsdUrl: string;
  depositP2pUrl: string;
  depositCryptoUrl: string;
  withdrawUsdUrl: string;
  withdrawP2pUrl: string;
  withdrawCryptoUrl: string;
  updatedAt: string;
  updatedBy?: string | null;
}

export interface UserReferralDirectoryItem {
  userId: string;
  balance: number;
  totalCommissionEarned: number;
  clicks: number;
  visits: number;
  signups: number;
  activeReferrals: number;
  conversionRate: number;
  payoutsCount: number;
  payoutsRequestedTotal: number;
  payoutsSuccessfulTotal: number;
  lastActivityAt: string;
}

export function buildUserReferralDirectory(input: {
  balances: Array<{ userId: string; balance: number; referralsCount: number; updatedAt?: string }>;
  referrals: ReferralLinkRecord[];
  trades: TradeReceipt[];
  events: ReferralEventRecord[];
  withdrawals: LocalWithdrawalRecord[];
}): UserReferralDirectoryItem[] {
  const userIds = new Set<string>();
  for (const b of input.balances) if (b.userId?.trim()) userIds.add(b.userId.trim());
  for (const r of input.referrals) if (r.referrerId?.trim()) userIds.add(r.referrerId.trim());
  for (const e of input.events) if (e.referrerId?.trim()) userIds.add(e.referrerId.trim());
  for (const t of input.trades) {
    if (t.referrerId?.trim()) userIds.add(t.referrerId.trim());
    if (t.awardedTo?.trim()) userIds.add(t.awardedTo.trim());
  }
  for (const w of input.withdrawals) if (w.userId?.trim()) userIds.add(w.userId.trim());

  const balMap = new Map(input.balances.map((b) => [b.userId.trim(), b]));
  const items: UserReferralDirectoryItem[] = [];

  for (const userId of userIds) {
    const bal = balMap.get(userId);
    const userEvents = input.events.filter((e) => e.referrerId === userId);
    const userReferrals = input.referrals.filter((r) => r.referrerId === userId);
    const userTrades = input.trades.filter((t) => t.referrerId === userId || t.awardedTo === userId);
    const userWithdrawals = input.withdrawals.filter((w) => w.userId === userId);

    const clicksOnly = userEvents.filter((e) => e.eventType === 'click').length;
    const visits = userEvents.filter((e) => e.eventType === 'visit').length;
    const clicks = clicksOnly + visits;
    const eventSignups = userEvents.filter((e) => e.eventType === 'signup').length;
    const signups = Math.max(eventSignups, userReferrals.length);
    const activeReferrals = Math.max(Number(bal?.referralsCount || 0), userReferrals.length);
    const totalCommissionEarned = Number(
      userTrades.reduce((sum, t) => sum + (Number(t.commission) || 0), 0).toFixed(6)
    );
    const payoutsCount = userWithdrawals.length;
    const payoutsRequestedTotal = Number(
      userWithdrawals
        .filter((w) => normalizeWithdrawalStatus(w.status) !== 'payment_canceled')
        .reduce((sum, w) => sum + (Number(w.amount) || 0), 0)
        .toFixed(2)
    );
    const payoutsSuccessfulTotal = Number(
      userWithdrawals
        .filter((w) => normalizeWithdrawalStatus(w.status) === 'payment_successful')
        .reduce((sum, w) => sum + (Number(w.amount) || 0), 0)
        .toFixed(2)
    );

    const candidateDates = [
      bal?.updatedAt || '',
      ...userEvents.map((e) => e.timestamp),
      ...userTrades.map((t) => t.timestamp),
      ...userReferrals.map((r) => r.firstTradedAt),
      ...userWithdrawals.map((w) => w.updatedAt || new Date(w.timestamp).toISOString()),
    ].filter(Boolean);
    let lastActivityAt = '';
    let maxMs = 0;
    for (const dt of candidateDates) {
      const ms = Date.parse(dt);
      if (Number.isFinite(ms) && ms > maxMs) {
        maxMs = ms;
        lastActivityAt = dt;
      }
    }

    items.push({
      userId,
      balance: Number(bal?.balance || 0),
      totalCommissionEarned,
      clicks,
      visits,
      signups,
      activeReferrals,
      conversionRate: clicks > 0 ? Number(((signups / clicks) * 100).toFixed(2)) : 0,
      payoutsCount,
      payoutsRequestedTotal,
      payoutsSuccessfulTotal,
      lastActivityAt,
    });
  }

  return items.sort(
    (a, b) =>
      b.totalCommissionEarned + b.balance - (a.totalCommissionEarned + a.balance) ||
      b.activeReferrals - a.activeReferrals ||
      b.clicks - a.clicks
  );
}

interface DatabaseSchema {
  version: 2;
  balances: Record<string, BalanceRecord>;
  trades: Record<string, TradeReceipt>;
  referrals: Record<string, ReferralLinkRecord>;
  referralAccountAliases?: Record<string, string>;
  referralEvents: ReferralEventRecord[];
  withdrawals: LocalWithdrawalRecord[];
  subscribers: EmailSubscriberRecord[];
  pushSubscribers?: PushSubscriberRecord[];
  notifications: PushNotificationRecord[];
  emailBroadcasts: EmailBroadcastRecord[];
  adminCredential: AdminCredentialRecord | null;
  kycLinks?: KycLinksConfig | null;
  cashierLinks?: CashierLinksConfig | null;
}

interface SessionEntry {
  sess: session.SessionData;
  expiresAt: number;
}

// ============================================================================
// Atomic File Persistence Helpers (Fallback when MySQL is unavailable)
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
  version: 2,
  balances: {},
  trades: {},
  referrals: {},
  referralAccountAliases: {},
  referralEvents: [],
  withdrawals: [],
  subscribers: [],
  pushSubscribers: [],
  notifications: [],
  emailBroadcasts: [],
  adminCredential: null,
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
      version: 2,
      balances: loaded.balances && typeof loaded.balances === 'object' ? loaded.balances : {},
      trades: loaded.trades && typeof loaded.trades === 'object' ? loaded.trades : {},
      referrals: loaded.referrals && typeof loaded.referrals === 'object' ? loaded.referrals : {},
      referralAccountAliases: loaded.referralAccountAliases && typeof loaded.referralAccountAliases === 'object' ? loaded.referralAccountAliases : {},
      referralEvents: Array.isArray(loaded.referralEvents) ? loaded.referralEvents : [],
      withdrawals: Array.isArray(loaded.withdrawals)
        ? loaded.withdrawals.map((w) => ({
            ...w,
            amount: Number(w.amount) || 0,
            currency: w.currency || 'USD',
            walletNickname: w.walletNickname || null,
            transactionId: w.transactionId || null,
            statusNote: w.statusNote || w.rejectionReason || null,
            timestamp: normalizeTimestamp(w.timestamp),
            status: normalizeWithdrawalStatus(w.status),
          }))
        : [],
      subscribers: Array.isArray(loaded.subscribers) ? loaded.subscribers : [],
      pushSubscribers: Array.isArray(loaded.pushSubscribers) ? loaded.pushSubscribers : [],
      notifications: Array.isArray(loaded.notifications) ? loaded.notifications : [],
      emailBroadcasts: Array.isArray(loaded.emailBroadcasts) ? loaded.emailBroadcasts : [],
      adminCredential: loaded.adminCredential && typeof loaded.adminCredential === 'object' ? loaded.adminCredential : null,
      kycLinks: loaded.kycLinks && typeof loaded.kycLinks === 'object' ? loaded.kycLinks : null,
      cashierLinks: loaded.cashierLinks && typeof loaded.cashierLinks === 'object' ? loaded.cashierLinks : null,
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
      .slice(0, Math.max(1, Math.min(500, limit)))
      .map((w) => ({ ...w }));
  }

  getWithdrawalById(id: string): LocalWithdrawalRecord | null {
    const found = this.data.withdrawals.find((w) => w.id === id);
    return found ? { ...found } : null;
  }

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

  private resolveStoredReferrer(candidateIds: string[]): string | null {
    if (candidateIds.length === 0) return null;
    const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));
    const aliases = this.data.referralAccountAliases || {};

    for (const id of candidateIds) {
      const aliased = aliases[id] || aliases[id.toUpperCase()];
      if (aliased && !candidateUpper.has(aliased.toUpperCase())) {
        return aliased;
      }
    }

    const linked = Object.values(this.data.referrals).find(
      (r) =>
        candidateUpper.has(r.referredUserId.toUpperCase()) &&
        !candidateUpper.has(r.referrerId.toUpperCase())
    );
    if (linked) return linked.referrerId;

    const signupEvt = this.data.referralEvents.find(
      (e) =>
        e.eventType === 'signup' &&
        e.referredUserId &&
        candidateUpper.has(e.referredUserId.toUpperCase()) &&
        !candidateUpper.has(e.referrerId.toUpperCase())
    );
    return signupEvt ? signupEvt.referrerId : null;
  }

  private bindAccountAliases(candidateIds: string[], referrerId: string): boolean {
    if (!referrerId || candidateIds.length === 0) return false;
    if (!this.data.referralAccountAliases) {
      this.data.referralAccountAliases = {};
    }
    const refUpper = referrerId.toUpperCase();
    let changed = false;
    for (const id of candidateIds) {
      if (id.toUpperCase() === refUpper) continue;
      if (this.data.referralAccountAliases[id] !== referrerId) {
        this.data.referralAccountAliases[id] = referrerId;
        changed = true;
      }
    }
    return changed;
  }

  async syncReferralAccountAliases(accountIds: string[]): Promise<{ referrerId: string | null }> {
    return this.runExclusive(async () => {
      const candidateIds = this.normalizeCandidateIds(null, accountIds);
      const referrerId = this.resolveStoredReferrer(candidateIds);
      if (!referrerId) {
        return { referrerId: null };
      }

      let dirty = this.bindAccountAliases(candidateIds, referrerId);
      const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));
      const preferredRealId = candidateIds.find((id) => !this.isVirtualAccountId(id)) || candidateIds[0];

      const existingEntries = Object.entries(this.data.referrals).filter(
        ([, r]) => r.referrerId === referrerId && candidateUpper.has(r.referredUserId.toUpperCase())
      );

      if (existingEntries.length > 0 && preferredRealId) {
        const [firstKey, firstRec] = existingEntries[0];
        if (this.isVirtualAccountId(firstRec.referredUserId) && !this.isVirtualAccountId(preferredRealId)) {
          delete this.data.referrals[firstKey];
          this.data.referrals[`${referrerId}:${preferredRealId}`] = {
            referrerId,
            referredUserId: preferredRealId,
            firstTradedAt: firstRec.firstTradedAt,
          };
          dirty = true;
        }
      }

      if (dirty) {
        await this.persist();
      }
      return { referrerId };
    });
  }

  async trackReferralEvent(input: {
    eventType: 'click' | 'visit' | 'signup';
    referrerId: string;
    referredUserId?: string | null;
    relatedAccountIds?: string[];
    source?: string;
    landingPath?: string;
    userAgentHash?: string;
    timestamp?: string;
    id?: string;
  }): Promise<ReferralEventRecord> {
    return this.runExclusive(async () => {
      const nowIso = input.timestamp || new Date().toISOString();
      const record: ReferralEventRecord = {
        id: input.id || `evt_${crypto.randomBytes(8).toString('hex')}`,
        eventType: input.eventType,
        referrerId: input.referrerId.trim(),
        referredUserId: input.referredUserId ? input.referredUserId.trim() : null,
        source: (input.source || 'direct').trim().slice(0, 64),
        landingPath: (input.landingPath || '/').trim().slice(0, 255),
        userAgentHash: (input.userAgentHash || '').trim().slice(0, 64),
        timestamp: nowIso,
      };

      // First-referrer-wins permanent attribution per human user (collapsing Demo + Real sibling IDs)
      if (record.eventType === 'signup' && record.referredUserId) {
        const candidateIds = this.normalizeCandidateIds(record.referredUserId, input.relatedAccountIds);
        const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));

        // Block self-referrals across any owned account ID
        if (candidateUpper.has(record.referrerId.toUpperCase())) {
          return record;
        }

        const storedReferrer = this.resolveStoredReferrer(candidateIds);
        const existingEntries = Object.entries(this.data.referrals).filter(([, r]) =>
          candidateUpper.has(r.referredUserId.toUpperCase())
        );

        const authoritativeReferrer =
          existingEntries[0]?.[1]?.referrerId || storedReferrer || record.referrerId;
        record.referrerId = authoritativeReferrer;

        let aliasOrUpgradeDirty = this.bindAccountAliases(candidateIds, authoritativeReferrer);
        const preferredReferredId =
          candidateIds.find((id) => !this.isVirtualAccountId(id)) || record.referredUserId;
        record.referredUserId = preferredReferredId;

        if (existingEntries.length > 0) {
          const [firstKey, firstRec] = existingEntries[0];
          if (
            this.isVirtualAccountId(firstRec.referredUserId) &&
            !this.isVirtualAccountId(preferredReferredId)
          ) {
            delete this.data.referrals[firstKey];
            this.data.referrals[`${authoritativeReferrer}:${preferredReferredId}`] = {
              referrerId: authoritativeReferrer,
              referredUserId: preferredReferredId,
              firstTradedAt: firstRec.firstTradedAt,
            };
            aliasOrUpgradeDirty = true;
          }
        } else {
          const refKey = `${authoritativeReferrer}:${preferredReferredId}`;
          this.data.referrals[refKey] = {
            referrerId: authoritativeReferrer,
            referredUserId: preferredReferredId,
            firstTradedAt: nowIso,
          };
          const refBal = this.ensureBalanceRecord(authoritativeReferrer);
          refBal.referralsCount += 1;
          refBal.updatedAt = nowIso;
          aliasOrUpgradeDirty = true;
        }

        const exists = this.data.referralEvents.some(
          (e) =>
            e.eventType === 'signup' &&
            e.referredUserId &&
            candidateUpper.has(e.referredUserId.toUpperCase())
        );
        if (exists) {
          if (aliasOrUpgradeDirty) {
            await this.persist();
          }
          return record;
        }
      }

      this.data.referralEvents.unshift(record);
      if (this.data.referralEvents.length > 5000) {
        this.data.referralEvents = this.data.referralEvents.slice(0, 5000);
      }
      await this.persist();
      return { ...record };
    });
  }

  getUserReferralDashboard(userId: string) {
    const cleanId = userId.trim();
    const bal = this.getBalance(cleanId);
    const events = this.data.referralEvents.filter((e) => e.referrerId === cleanId);
    const clicks = events.filter((e) => e.eventType === 'click').length;
    const visits = events.filter((e) => e.eventType === 'visit').length;
    const eventSignups = events.filter((e) => e.eventType === 'signup').length;
    const referrals = Object.values(this.data.referrals).filter((r) => r.referrerId === cleanId);
    const signups = Math.max(eventSignups, referrals.length);
    const trades = Object.values(this.data.trades).filter((t) => t.referrerId === cleanId || t.awardedTo === cleanId);
    const totalCommissionEarned = trades.reduce((sum, t) => sum + (Number(t.commission) || 0), 0);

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
      ...trades.map((t) => ({
        id: `tr_${t.userId}_${t.contractId}`,
        kind: 'commission' as const,
        referrerId: t.referrerId || t.awardedTo,
        referredUserId: t.userId,
        source: 'trade',
        amount: Number(t.commission) || 0,
        contractId: t.contractId,
        timestamp: t.timestamp,
      })),
    ]
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, 150);

    const payoutHistory = this.data.withdrawals
      .filter((w) => w.userId === cleanId)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 100)
      .map((w) => ({ ...w }));

    const totalTraffic = clicks + visits;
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
      referrals: referrals.sort((a, b) => Date.parse(b.firstTradedAt) - Date.parse(a.firstTradedAt)),
      history,
      payoutHistory,
    };
  }

  getSummary() {
    const balanceEntries = Object.entries(this.data.balances);
    const referredUsers = Object.values(this.data.referrals);
    const tradeValues = Object.values(this.data.trades);
    const uniqueClientIds = Array.from(
      new Set([
        ...referredUsers.map((r) => r.referredUserId),
        ...tradeValues.map((t) => t.userId),
      ])
    ).slice(0, 200);

    const totalCommissionPaid = tradeValues.reduce(
      (sum, t) => sum + (Number(t.commission) || 0),
      0
    );

    const pendingWithdrawals = this.data.withdrawals.filter(
      (w) => w.status === 'pending' || w.status === 'payment_on_hold' || w.status === 'payment_sent'
    ).length;
    const clicks = this.data.referralEvents.filter((e) => e.eventType === 'click').length;
    const visits = this.data.referralEvents.filter((e) => e.eventType === 'visit').length;
    const eventSignups = this.data.referralEvents.filter((e) => e.eventType === 'signup').length;
    const totalClicks = clicks + visits;
    const totalSignups = Math.max(eventSignups, referredUsers.length);

    const sourceMap: Record<string, { source: string; clicks: number; signups: number }> = {};
    for (const ev of this.data.referralEvents) {
      const src = ev.source || 'direct';
      if (!sourceMap[src]) sourceMap[src] = { source: src, clicks: 0, signups: 0 };
      if (ev.eventType === 'click' || ev.eventType === 'visit') sourceMap[src].clicks += 1;
      if (ev.eventType === 'signup') sourceMap[src].signups += 1;
    }

    const balancesList = balanceEntries.map(([userId, rec]) => ({ userId, ...rec }));
    const usersDirectory = buildUserReferralDirectory({
      balances: balancesList,
      referrals: referredUsers,
      trades: tradeValues,
      events: this.data.referralEvents,
      withdrawals: this.data.withdrawals,
    });

    return {
      totalUsers: Math.max(balanceEntries.length, usersDirectory.length),
      totalReferrals: referredUsers.length,
      totalClicks,
      totalVisits: visits,
      totalSignups,
      conversionRate: totalClicks > 0 ? Number(((totalSignups / totalClicks) * 100).toFixed(2)) : 0,
      totalTradesTracked: tradeValues.length,
      totalCommissionAccrued: Number(totalCommissionPaid.toFixed(6)),
      pendingWithdrawals,
      clientIds: uniqueClientIds,
      trafficBySource: Object.values(sourceMap).sort((a, b) => b.clicks - a.clicks),
      referrals: referredUsers
        .sort((a, b) => Date.parse(b.firstTradedAt) - Date.parse(a.firstTradedAt))
        .slice(0, 200),
      events: [...this.data.referralEvents]
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 250),
      trades: [...tradeValues]
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 200),
      balances: balancesList,
      withdrawals: [...this.data.withdrawals]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 250)
        .map((w) => ({ ...w })),
      usersDirectory,
    };
  }

  exportReferralData(scopeUserId?: string) {
    if (scopeUserId) {
      const uid = scopeUserId.trim();
      const bal = this.data.balances[uid] ? [{ userId: uid, ...this.data.balances[uid] }] : [];
      const referrals = Object.values(this.data.referrals).filter(
        (r) => r.referrerId === uid || r.referredUserId === uid
      );
      const trades = Object.values(this.data.trades).filter(
        (t) => t.referrerId === uid || t.awardedTo === uid || t.userId === uid
      );
      const events = this.data.referralEvents.filter(
        (e) => e.referrerId === uid || e.referredUserId === uid
      );
      const withdrawals = this.data.withdrawals.filter((w) => w.userId === uid);
      return { balances: bal, referrals, trades, events, withdrawals };
    }

    return {
      balances: Object.entries(this.data.balances).map(([userId, rec]) => ({ userId, ...rec })),
      referrals: Object.values(this.data.referrals),
      trades: Object.values(this.data.trades),
      events: [...this.data.referralEvents],
      withdrawals: [...this.data.withdrawals],
    };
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
    return this.runExclusive(async () => {
      const allowBalances = Boolean(options?.allowBalanceMutation);
      const scopeId = options?.scopeUserId?.trim() || null;
      let balancesImported = 0;
      let referralsImported = 0;
      let tradesImported = 0;
      let eventsImported = 0;
      let withdrawalsImported = 0;

      if (allowBalances && Array.isArray(payload.balances)) {
        for (const b of payload.balances) {
          const uid = String(b.userId || '').trim();
          if (!uid) continue;
          const amount = Number(b.balance);
          const count = Number(b.referralsCount);
          if (!Number.isFinite(amount) || amount < 0) continue;
          this.data.balances[uid] = {
            balance: Number(amount.toFixed(8)),
            referralsCount: Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0,
            updatedAt: b.updatedAt || new Date().toISOString(),
          };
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
          if (!this.data.referrals[refKey] || allowBalances) {
            const isNew = !this.data.referrals[refKey];
            this.data.referrals[refKey] = {
              referrerId,
              referredUserId,
              firstTradedAt: r.firstTradedAt || new Date().toISOString(),
            };
            const bal = this.ensureBalanceRecord(referrerId);
            bal.referralsCount = Math.max(
              bal.referralsCount,
              Object.values(this.data.referrals).filter((item) => item.referrerId === referrerId).length
            );
            if (isNew) referralsImported++;
          }
        }
      }

      if (allowBalances && Array.isArray(payload.trades)) {
        for (const t of payload.trades) {
          const userId = String(t.userId || '').trim();
          const contractId = String(t.contractId || '').trim();
          if (!userId || !contractId) continue;
          const tradeKey = `${userId}:${contractId}`;
          const isNew = !this.data.trades[tradeKey];
          this.data.trades[tradeKey] = {
            userId,
            contractId,
            buyPrice: Number(t.buyPrice || 0),
            profit: Number(t.profit || 0),
            commission: Number(t.commission || 0),
            referrerId: t.referrerId ? String(t.referrerId).trim() : null,
            awardedTo: String(t.awardedTo || t.referrerId || userId).trim(),
            timestamp: t.timestamp || new Date().toISOString(),
          };
          if (isNew) tradesImported++;
        }
      }

      if (Array.isArray(payload.events)) {
        const existingIds = new Set(this.data.referralEvents.map((e) => e.id));
        for (const ev of payload.events) {
          const referrerId = String(ev.referrerId || '').trim();
          if (!referrerId) continue;
          if (scopeId && referrerId !== scopeId) continue;
          const eventType = ev.eventType === 'signup' || ev.eventType === 'visit' ? ev.eventType : 'click';
          const id = String(ev.id || '').trim() || `evt_${crypto.randomBytes(8).toString('hex')}`;
          if (existingIds.has(id)) continue;
          existingIds.add(id);
          this.data.referralEvents.push({
            id,
            eventType,
            referrerId,
            referredUserId: ev.referredUserId ? String(ev.referredUserId).trim() : null,
            source: String(ev.source || 'import').trim().slice(0, 64),
            landingPath: String(ev.landingPath || '/').trim().slice(0, 255),
            userAgentHash: String(ev.userAgentHash || '').trim().slice(0, 64),
            timestamp: ev.timestamp || new Date().toISOString(),
          });
          eventsImported++;
        }
        this.data.referralEvents.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
        if (this.data.referralEvents.length > 5000) {
          this.data.referralEvents = this.data.referralEvents.slice(0, 5000);
        }
      }

      if (allowBalances && Array.isArray(payload.withdrawals)) {
        const existingMap = new Map(this.data.withdrawals.map((w, idx) => [w.id, idx]));
        for (const w of payload.withdrawals) {
          const userId = String(w.userId || '').trim();
          const amount = Number(w.amount);
          if (!userId || !Number.isFinite(amount) || amount <= 0) continue;
          if (scopeId && userId !== scopeId) continue;
          const id = String(w.id || '').trim() || `wd_${crypto.randomBytes(8).toString('hex')}`;
          const rec: LocalWithdrawalRecord = {
            id,
            userId,
            amount: Number(amount.toFixed(8)),
            currency: String(w.currency || 'USD').trim().toUpperCase().slice(0, 16) || 'USD',
            method: String(w.method || 'deriv_wallet').trim() || 'deriv_wallet',
            details: String(w.details || '').trim(),
            walletNickname: w.walletNickname ? String(w.walletNickname).trim().slice(0, 128) : null,
            status: normalizeWithdrawalStatus(w.status),
            timestamp: normalizeTimestamp(w.timestamp),
            rejectionReason: w.rejectionReason ? String(w.rejectionReason) : null,
            statusNote: w.statusNote ? String(w.statusNote) : null,
            transactionId: w.transactionId ? String(w.transactionId) : null,
            updatedAt: w.updatedAt || new Date().toISOString(),
          };
          const existingIdx = existingMap.get(id);
          if (existingIdx !== undefined) {
            this.data.withdrawals[existingIdx] = rec;
          } else {
            this.data.withdrawals.push(rec);
            existingMap.set(id, this.data.withdrawals.length - 1);
            withdrawalsImported++;
          }
        }
        this.data.withdrawals.sort((a, b) => b.timestamp - a.timestamp);
      }

      await this.persist();
      return { balancesImported, referralsImported, tradesImported, eventsImported, withdrawalsImported };
    });
  }

  async createWithdrawal(input: {
    userId: string;
    amount: number;
    currency?: string;
    method: string;
    details: string;
    walletNickname?: string | null;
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
      if (amount + 1e-9 < 10) {
        throw new Error('Minimum referral withdrawal is $10.00 USD');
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
        currency: (input.currency || 'USD').trim().toUpperCase().slice(0, 16),
        method: input.method.trim(),
        details: input.details.trim(),
        walletNickname: input.walletNickname ? input.walletNickname.trim().slice(0, 128) : null,
        status: 'pending',
        timestamp: Date.now(),
        rejectionReason: null,
        statusNote: null,
        transactionId: null,
        updatedAt: new Date().toISOString(),
      };

      this.data.withdrawals.unshift(record);
      await this.persist();
      return { ...record };
    });
  }

  async updateWithdrawalStatus(
    id: string,
    nextStatusRaw: WithdrawalStatus | 'paid' | 'rejected',
    statusNote?: string,
    transactionId?: string | null
  ): Promise<LocalWithdrawalRecord> {
    return this.runExclusive(async () => {
      const target = this.data.withdrawals.find((w) => w.id === id);
      if (!target) {
        const err = new Error('Withdrawal not found') as Error & { statusCode?: number };
        err.statusCode = 404;
        throw err;
      }

      const currentStatus = normalizeWithdrawalStatus(target.status);
      const nextStatus = normalizeWithdrawalStatus(nextStatusRaw);

      if (currentStatus === 'payment_successful' || currentStatus === 'payment_canceled') {
        const err = new Error('Withdrawal already finalized') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      const cleanNote = statusNote?.trim() || null;
      const cleanTx = transactionId?.trim() || target.transactionId || null;

      target.status = nextStatus;
      target.statusNote = cleanNote ?? target.statusNote ?? null;
      target.transactionId = cleanTx;
      target.rejectionReason =
        nextStatus === 'payment_canceled'
          ? (cleanNote || 'Payment canceled by administrator')
          : nextStatus === 'payment_on_hold'
          ? (cleanNote || target.rejectionReason || null)
          : null;
      target.updatedAt = new Date().toISOString();

      if (nextStatus === 'payment_canceled') {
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
    relatedAccountIds?: string[];
  }): Promise<{ commission: number; awardedTo: string }> {
    return this.runExclusive(async () => {
      const tradeKey = `${input.userId}:${input.contractId}`;
      if (this.data.trades[tradeKey]) {
        const err = new Error('Duplicate trade') as Error & { statusCode?: number };
        err.statusCode = 409;
        throw err;
      }

      const candidateIds = this.normalizeCandidateIds(input.userId, input.relatedAccountIds);
      const candidateUpper = new Set(candidateIds.map((id) => id.toUpperCase()));

      // Always prefer permanent server-side attribution (including Demo<->Real sibling accounts)
      let effectiveReferrerId = this.resolveStoredReferrer(candidateIds);
      if (!effectiveReferrerId && input.referrerId && input.referrerId.trim()) {
        const reqRef = input.referrerId.trim();
        if (!candidateUpper.has(reqRef.toUpperCase())) {
          effectiveReferrerId = reqRef;
        }
      }

      const commissionTargetId = effectiveReferrerId || input.userId;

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
        referrerId: effectiveReferrerId,
        awardedTo: commissionTargetId,
        timestamp: nowIso,
      };

      const targetBal = this.ensureBalanceRecord(commissionTargetId);
      targetBal.balance = Number((targetBal.balance + commission).toFixed(8));
      targetBal.updatedAt = nowIso;

      if (effectiveReferrerId && !candidateUpper.has(effectiveReferrerId.toUpperCase())) {
        this.bindAccountAliases(candidateIds, effectiveReferrerId);
        const existingEntries = Object.entries(this.data.referrals).filter(([, r]) =>
          candidateUpper.has(r.referredUserId.toUpperCase())
        );
        if (existingEntries.length === 0) {
          const refKey = `${effectiveReferrerId}:${input.userId}`;
          this.data.referrals[refKey] = {
            referrerId: effectiveReferrerId,
            referredUserId: input.userId,
            firstTradedAt: nowIso,
          };
          targetBal.referralsCount += 1;
        } else {
          const [firstKey, firstRec] = existingEntries[0];
          if (this.isVirtualAccountId(firstRec.referredUserId) && !this.isVirtualAccountId(input.userId)) {
            delete this.data.referrals[firstKey];
            this.data.referrals[`${firstRec.referrerId}:${input.userId}`] = {
              referrerId: firstRec.referrerId,
              referredUserId: input.userId,
              firstTradedAt: firstRec.firstTradedAt,
            };
          }
        }
      }

      await this.persist();
      return { commission, awardedTo: commissionTargetId };
    });
  }

  // Email Subscribers
  async upsertSubscriber(input: {
    email: string;
    name?: string | null;
    userId?: string | null;
    consentMarketing: boolean;
    source: string;
  }): Promise<EmailSubscriberRecord> {
    return this.runExclusive(async () => {
      const normalizedEmail = input.email.trim().toLowerCase();
      const nowIso = new Date().toISOString();
      const existing = this.data.subscribers.find((s) => s.email === normalizedEmail);
      if (existing) {
        existing.name = input.name?.trim() || existing.name;
        existing.userId = input.userId?.trim() || existing.userId;
        existing.consentMarketing = Boolean(input.consentMarketing);
        existing.consentAt = nowIso;
        existing.source = input.source || existing.source;
        await this.persist();
        return { ...existing };
      }

      const record: EmailSubscriberRecord = {
        id: `sub_${crypto.randomBytes(8).toString('hex')}`,
        email: normalizedEmail,
        name: input.name?.trim() || null,
        userId: input.userId?.trim() || null,
        consentMarketing: Boolean(input.consentMarketing),
        consentAt: nowIso,
        source: input.source || 'popup',
        createdAt: nowIso,
      };
      this.data.subscribers.unshift(record);
      await this.persist();
      return { ...record };
    });
  }

  getSubscribers(limit = 500): EmailSubscriberRecord[] {
    return [...this.data.subscribers]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, Math.max(1, Math.min(2000, limit)))
      .map((s) => ({ ...s }));
  }

  async deleteSubscriber(id: string): Promise<boolean> {
    return this.runExclusive(async () => {
      const prevLen = this.data.subscribers.length;
      this.data.subscribers = this.data.subscribers.filter((s) => s.id !== id);
      if (this.data.subscribers.length !== prevLen) {
        await this.persist();
        return true;
      }
      return false;
    });
  }

  // Push Notifications
  async createNotification(input: {
    title: string;
    body: string;
    url?: string | null;
    targetSegment?: string;
    sentBy: string;
  }): Promise<PushNotificationRecord> {
    return this.runExclusive(async () => {
      const record: PushNotificationRecord = {
        id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
        title: input.title.trim(),
        body: input.body.trim(),
        url: input.url?.trim() || null,
        targetSegment: (input.targetSegment || 'all').trim(),
        sentBy: input.sentBy.trim(),
        createdAt: new Date().toISOString(),
      };
      this.data.notifications.unshift(record);
      if (this.data.notifications.length > 200) {
        this.data.notifications = this.data.notifications.slice(0, 200);
      }
      await this.persist();
      return { ...record };
    });
  }

  getNotifications(limit = 30): PushNotificationRecord[] {
    return [...this.data.notifications]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, Math.max(1, Math.min(100, limit)))
      .map((n) => ({ ...n }));
  }

  async deleteNotification(id: string): Promise<boolean> {
    return this.runExclusive(async () => {
      const prevLen = this.data.notifications.length;
      this.data.notifications = this.data.notifications.filter((n) => n.id !== id);
      if (this.data.notifications.length !== prevLen) {
        await this.persist();
        return true;
      }
      return false;
    });
  }

  // Push Alert Subscribers
  async upsertPushSubscriber(input: {
    clientToken: string;
    userId?: string | null;
    isRealTrader?: boolean;
    browserPermission?: string;
  }): Promise<PushSubscriberRecord> {
    return this.runExclusive(async () => {
      const list = Array.isArray(this.data.pushSubscribers) ? this.data.pushSubscribers : [];
      this.data.pushSubscribers = list;
      const now = new Date().toISOString();
      const token = input.clientToken.trim();
      const existing = list.find((s) => s.clientToken === token);
      if (existing) {
        existing.userId = input.userId !== undefined ? (input.userId?.trim() || null) : existing.userId;
        if (input.isRealTrader !== undefined) existing.isRealTrader = Boolean(input.isRealTrader);
        if (input.browserPermission) existing.browserPermission = input.browserPermission.trim();
        existing.lastSeenAt = now;
        await this.persist();
        return { ...existing };
      }
      const record: PushSubscriberRecord = {
        id: `psub_${crypto.randomBytes(8).toString('hex')}`,
        clientToken: token,
        userId: input.userId?.trim() || null,
        isRealTrader: Boolean(input.isRealTrader),
        browserPermission: (input.browserPermission || 'default').trim(),
        subscribedAt: now,
        lastSeenAt: now,
      };
      list.unshift(record);
      await this.persist();
      return { ...record };
    });
  }

  async removePushSubscriber(clientToken: string): Promise<boolean> {
    return this.runExclusive(async () => {
      const list = Array.isArray(this.data.pushSubscribers) ? this.data.pushSubscribers : [];
      const prevLen = list.length;
      this.data.pushSubscribers = list.filter((s) => s.clientToken !== clientToken.trim());
      if (this.data.pushSubscribers.length !== prevLen) {
        await this.persist();
        return true;
      }
      return false;
    });
  }

  getPushSubscribers(limit = 500): PushSubscriberRecord[] {
    const list = Array.isArray(this.data.pushSubscribers) ? this.data.pushSubscribers : [];
    return [...list]
      .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))
      .slice(0, Math.max(1, Math.min(2000, limit)))
      .map((s) => ({ ...s }));
  }

  // Email Broadcast logs
  async recordEmailBroadcast(input: Omit<EmailBroadcastRecord, 'id' | 'createdAt'>): Promise<EmailBroadcastRecord> {
    return this.runExclusive(async () => {
      const record: EmailBroadcastRecord = {
        id: `eml_${crypto.randomBytes(8).toString('hex')}`,
        ...input,
        createdAt: new Date().toISOString(),
      };
      this.data.emailBroadcasts.unshift(record);
      if (this.data.emailBroadcasts.length > 100) {
        this.data.emailBroadcasts = this.data.emailBroadcasts.slice(0, 100);
      }
      await this.persist();
      return { ...record };
    });
  }

  getEmailBroadcasts(limit = 30): EmailBroadcastRecord[] {
    return [...this.data.emailBroadcasts]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, Math.max(1, Math.min(100, limit)))
      .map((e) => ({ ...e }));
  }

  // Admin credential fallback (only used if ADMIN_USERNAME/ADMIN_PASSWORD env vars are unset)
  getAdminCredential(): AdminCredentialRecord | null {
    return this.data.adminCredential ? { ...this.data.adminCredential } : null;
  }

  async setAdminCredential(username: string, passwordHash: string): Promise<void> {
    await this.runExclusive(async () => {
      this.data.adminCredential = {
        username: username.trim(),
        passwordHash,
        updatedAt: new Date().toISOString(),
      };
      await this.persist();
    });
  }

  getKycLinks(): KycLinksConfig | null {
    return this.data.kycLinks ? { ...this.data.kycLinks } : null;
  }

  async setKycLinks(input: { poiUrl: string; poaUrl: string; updatedBy?: string | null }): Promise<KycLinksConfig> {
    return this.runExclusive(async () => {
      const next: KycLinksConfig = {
        poiUrl: input.poiUrl.trim(),
        poaUrl: input.poaUrl.trim(),
        updatedAt: new Date().toISOString(),
        updatedBy: input.updatedBy ? input.updatedBy.trim() : null,
      };
      this.data.kycLinks = next;
      await this.persist();
      return { ...next };
    });
  }

  getCashierLinks(): CashierLinksConfig | null {
    return this.data.cashierLinks ? { ...this.data.cashierLinks } : null;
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
    return this.runExclusive(async () => {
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
      this.data.cashierLinks = next;
      await this.persist();
      return { ...next };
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
