import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessFinance,
  validateTransactionInput,
  calculatePartnerLedger,
  reconcileLedger,
  getTransactions,
  recordTransaction,
  reverseTransaction,
  resetFinanceStoreForTesting,
  getFinanceAuditEventsForTesting,
  TransactionInput,
  LedgerTransaction,
} from './finance';
import { AuthSession } from './auth';

const staffSession: AuthSession = {
  user: {
    id: 'usr-nadeem',
    email: 'nadeem@gulistan.pk',
    displayName: 'Rao Nadeem Iqbal',
    role: 'nadeem',
    preferredLanguage: 'ur',
  },
  role: 'nadeem',
  token: 'staff-token',
  expiresAt: Date.now() + 3600000,
  isAuthenticated: true,
};

const customerSession: AuthSession = {
  user: {
    id: 'usr-customer',
    email: 'customer@example.com',
    displayName: 'Candidate Family',
    role: 'customer',
    preferredLanguage: 'en',
  },
  role: 'customer',
  token: 'customer-token',
  expiresAt: Date.now() + 3600000,
  isAuthenticated: true,
};

beforeEach(() => {
  resetFinanceStoreForTesting();
});

test('canAccessFinance and getTransactions strictly enforce role boundaries and fail closed for unauthorized users', () => {
  // 1. Unauthenticated
  assert.equal(canAccessFinance(null), false);
  const noAuthGet = getTransactions(null);
  assert.equal(noAuthGet.success, false);
  assert.equal(noAuthGet.error?.code, 'UNAUTHORIZED');

  // 2. Customer role
  assert.equal(canAccessFinance(customerSession), false);
  const customerGet = getTransactions(customerSession);
  assert.equal(customerGet.success, false);
  assert.equal(customerGet.error?.code, 'UNAUTHORIZED');

  // 3. Staff Nadeem
  assert.equal(canAccessFinance(staffSession), true);
  const staffGet = getTransactions(staffSession);
  assert.equal(staffGet.success, true);
  assert.ok(staffGet.transactions && staffGet.transactions.length > 0);
});

test('validateTransactionInput enforces positive integer precision in PKR and validates types', () => {
  // Negative amount
  const negCheck = validateTransactionInput({
    matchmakerId: 'mm-101',
    matchmakerName: 'Haji Aslam',
    amount: -5000,
    type: 'payable',
    date: '2026-10-24',
    description: 'Commission',
  });
  assert.equal(negCheck.valid, false);
  assert.ok(negCheck.errors.amount);

  // Fractional amount (paisa fractions disallowed in bureau operations)
  const floatCheck = validateTransactionInput({
    matchmakerId: 'mm-101',
    matchmakerName: 'Haji Aslam',
    amount: 1500.5,
    type: 'payable',
    date: '2026-10-24',
    description: 'Commission',
  });
  assert.equal(floatCheck.valid, false);
  assert.ok(floatCheck.errors.amount);

  // Missing description and invalid date
  const missingCheck = validateTransactionInput({
    matchmakerId: 'mm-101',
    matchmakerName: 'Haji Aslam',
    amount: 25000,
    type: 'payable',
    date: 'invalid-date',
  });
  assert.equal(missingCheck.valid, false);
  assert.ok(missingCheck.errors.date);
  assert.ok(missingCheck.errors.description);

  // Valid transaction input
  const validCheck = validateTransactionInput({
    matchmakerId: 'mm-101',
    matchmakerName: 'Haji Aslam',
    amount: 25000,
    type: 'payable',
    date: '2026-10-24',
    description: 'Commission payable for GLS-401 match',
  });
  assert.equal(validCheck.valid, true);
  assert.equal(Object.keys(validCheck.errors).length, 0);
});

test('calculatePartnerLedger enforces double-entry sign convention per OPEN-010', () => {
  const transactions: LedgerTransaction[] = [
    {
      id: 'tx-1',
      matchmakerId: 'mm-test',
      matchmakerName: 'Test Agency',
      type: 'payable',
      amount: 40000, // We owe them 40,000
      status: 'pending',
      currency: 'PKR',
      date: '2026-10-20',
      description: 'Consultation fee share',
      createdAt: '2026-10-20T10:00:00Z',
    },
    {
      id: 'tx-2',
      matchmakerId: 'mm-test',
      matchmakerName: 'Test Agency',
      type: 'receivable',
      amount: 15000, // They owe us 15,000
      status: 'pending',
      currency: 'PKR',
      date: '2026-10-21',
      description: 'Client profile registration split',
      createdAt: '2026-10-21T10:00:00Z',
    },
    {
      id: 'tx-3',
      matchmakerId: 'mm-test',
      matchmakerName: 'Test Agency',
      type: 'paid',
      amount: 20000, // Settled payment
      status: 'settled',
      currency: 'PKR',
      date: '2026-10-22',
      description: 'Partial bank settlement',
      createdAt: '2026-10-22T10:00:00Z',
    },
  ];

  const ledger = calculatePartnerLedger('mm-test', 'Test Agency', transactions);

  // Total Pending Payable = 40,000
  assert.equal(ledger.totalPendingPayable, 40000);
  // Total Pending Receivable = 15,000
  assert.equal(ledger.totalPendingReceivable, 15000);
  // OPEN-010: Net Balance = Total Receivable (15,000) - Total Payable (40,000) = -25,000 (Bureau owes partner 25,000 PKR)
  assert.equal(ledger.netBalance, -25000);
  assert.equal(ledger.currency, 'PKR');
  assert.equal(ledger.totalSettledVolume, 20000);
  assert.equal(ledger.activeTransactionCount, 3);
  assert.equal(ledger.reversedTransactionCount, 0);
});

test('recordTransaction appends new ledger entry and logs minimal audit record', () => {
  const input: TransactionInput = {
    matchmakerId: 'mm-101',
    matchmakerName: 'Haji Aslam Qureshi',
    type: 'payable',
    amount: 30000,
    description: 'Success commission for Dr. Fatima proposal',
    date: '2026-10-24',
  };

  // Unauthorized call fails
  const unauthRes = recordTransaction(input, customerSession);
  assert.equal(unauthRes.success, false);
  assert.equal(unauthRes.error?.code, 'UNAUTHORIZED');

  // Authorized call succeeds
  const result = recordTransaction(input, staffSession);
  assert.equal(result.success, true);
  assert.ok(result.transaction);
  assert.equal(result.transaction.amount, 30000);
  assert.equal(result.transaction.currency, 'PKR');
  assert.equal(result.transaction.status, 'pending');

  // Verify audit event
  const audits = getFinanceAuditEventsForTesting();
  const txAudit = audits.find((a) => a.action === 'financial_transaction_recorded' && a.target_id === result.transaction?.id);
  assert.ok(txAudit);
  assert.equal(txAudit.target_type, 'financial_transaction');

  const details = JSON.parse(txAudit.details);
  assert.equal(details.matchmakerId, 'mm-101');
  assert.equal(details.amount, 30000);
  assert.equal(details.currency, 'PKR');
});

test('reverseTransaction preserves historical entry, appends reversal, and reconciles balances', () => {
  // 1. Record an initial transaction of 50,000 PKR payable
  const recordRes = recordTransaction(
    {
      matchmakerId: 'mm-rev-test',
      matchmakerName: 'Test Agency',
      type: 'payable',
      amount: 50000,
      description: 'Erroneous duplicate entry',
      date: '2026-10-24',
    },
    staffSession
  );
  assert.ok(recordRes.transaction);
  const origId = recordRes.transaction.id;

  // Verify initial ledger balance is -50,000 (Receivable 0 - Payable 50,000 = -50,000)
  const allTxBefore = getTransactions(staffSession).transactions || [];
  const ledgerBefore = calculatePartnerLedger('mm-rev-test', 'Test Agency', allTxBefore);
  assert.equal(ledgerBefore.netBalance, -50000);

  // 2. Reverse the transaction with reason
  const revRes = reverseTransaction(origId, 'Duplicate billing created in error', staffSession);
  assert.equal(revRes.success, true);
  assert.ok(revRes.reversalTransaction);
  assert.equal(revRes.reversalTransaction.type, 'reversal');
  assert.equal(revRes.reversalTransaction.reversalOf, origId);

  // 3. Verify original transaction still exists in store but is marked reversed
  const allTxAfter = getTransactions(staffSession).transactions || [];
  const originalInStore = allTxAfter.find((t) => t.id === origId);
  assert.ok(originalInStore, 'Historical entry must NEVER be deleted');
  assert.equal(originalInStore.status, 'reversed');

  // 4. Verify partner ledger balance reconciles back to 0
  const ledgerAfter = calculatePartnerLedger('mm-rev-test', 'Test Agency', allTxAfter);
  assert.equal(ledgerAfter.netBalance, 0);
  assert.equal(ledgerAfter.reversedTransactionCount, 1);

  // 5. Attempting to reverse again fails (prevents duplicate reversal)
  const duplicateRev = reverseTransaction(origId, 'Second attempt', staffSession);
  assert.equal(duplicateRev.success, false);
  assert.equal(duplicateRev.error?.code, 'ALREADY_REVERSED');
});

test('reconcileLedger verifies total global bureau balances and net liabilities', () => {
  const transactions: LedgerTransaction[] = [
    {
      id: 'tx-a',
      matchmakerId: 'mm-1',
      matchmakerName: 'Agent 1',
      type: 'payable',
      amount: 60000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-10-24',
      description: 'Payable',
      createdAt: '2026-10-24T10:00:00Z',
    },
    {
      id: 'tx-b',
      matchmakerId: 'mm-2',
      matchmakerName: 'Agent 2',
      type: 'receivable',
      amount: 25000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-10-24',
      description: 'Receivable',
      createdAt: '2026-10-24T10:00:00Z',
    },
    {
      id: 'tx-c',
      matchmakerId: 'mm-1',
      matchmakerName: 'Agent 1',
      type: 'paid',
      amount: 10000,
      status: 'settled',
      currency: 'PKR',
      date: '2026-10-24',
      description: 'Settled',
      createdAt: '2026-10-24T10:00:00Z',
    },
  ];

  const reconciliation = reconcileLedger(transactions);
  assert.equal(reconciliation.reconciled, true);
  assert.equal(reconciliation.totalPayablePending, 60000);
  assert.equal(reconciliation.totalReceivablePending, 25000);
  // OPEN-010: Net Bureau Asset = Receivable (25,000) - Payable (60,000) = -35,000 PKR
  assert.equal(reconciliation.netBureauAsset, -35000);
  assert.equal(reconciliation.netBureauLiability, 35000);
  assert.equal(reconciliation.totalSettledPaid, 10000);
  assert.equal(reconciliation.totalTransactionsCount, 3);
  assert.equal(reconciliation.discrepancies.length, 0);
});

test('OPEN-010: formula and sign examples pass for positive, negative, and zero balances (FIN-01, Gate E)', () => {
  // Case A: Partner owes Bureau (Receivable > Payable) -> Positive Net Balance (Asset)
  const assetTransactions: LedgerTransaction[] = [
    {
      id: 'tx-asset-1',
      matchmakerId: 'mm-asset',
      matchmakerName: 'Asset Partner',
      type: 'receivable',
      amount: 70000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-11-01',
      description: 'Candidate fee share',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'tx-asset-2',
      matchmakerId: 'mm-asset',
      matchmakerName: 'Asset Partner',
      type: 'payable',
      amount: 20000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-11-02',
      description: 'Referral bonus',
      createdAt: '2026-11-02T10:00:00Z',
    },
  ];
  const assetLedger = calculatePartnerLedger('mm-asset', 'Asset Partner', assetTransactions);
  assert.equal(assetLedger.netBalance, 50000, 'Receivable 70k - Payable 20k = +50k (Asset position)');

  // Case B: Bureau owes Partner (Payable > Receivable) -> Negative Net Balance (Liability)
  const liabilityTransactions: LedgerTransaction[] = [
    {
      id: 'tx-liab-1',
      matchmakerId: 'mm-liab',
      matchmakerName: 'Liability Partner',
      type: 'receivable',
      amount: 10000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-11-01',
      description: 'Candidate fee share',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'tx-liab-2',
      matchmakerId: 'mm-liab',
      matchmakerName: 'Liability Partner',
      type: 'payable',
      amount: 35000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-11-02',
      description: 'Matchmaker success fee',
      createdAt: '2026-11-02T10:00:00Z',
    },
  ];
  const liabLedger = calculatePartnerLedger('mm-liab', 'Liability Partner', liabilityTransactions);
  assert.equal(liabLedger.netBalance, -25000, 'Receivable 10k - Payable 35k = -25k (Liability position)');

  // Case C: Balanced / Settled (Receivable === Payable) -> Zero Net Balance
  const balancedTransactions: LedgerTransaction[] = [
    {
      id: 'tx-bal-1',
      matchmakerId: 'mm-bal',
      matchmakerName: 'Balanced Partner',
      type: 'receivable',
      amount: 30000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-11-01',
      description: 'Share',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'tx-bal-2',
      matchmakerId: 'mm-bal',
      matchmakerName: 'Balanced Partner',
      type: 'payable',
      amount: 30000,
      status: 'pending',
      currency: 'PKR',
      date: '2026-11-02',
      description: 'Share',
      createdAt: '2026-11-02T10:00:00Z',
    },
  ];
  const balLedger = calculatePartnerLedger('mm-bal', 'Balanced Partner', balancedTransactions);
  assert.equal(balLedger.netBalance, 0, 'Receivable 30k - Payable 30k = 0 (Settled position)');
});

test('reconcileLedger detects imbalances, broken reversal integrity, and non-PKR entries (FIN-05, Gate E)', () => {
  // 1. Transaction marked 'reversed' but missing any corresponding reversal transaction
  const brokenReversalTransactions: LedgerTransaction[] = [
    {
      id: 'tx-unbalanced-1',
      matchmakerId: 'mm-err',
      matchmakerName: 'Error Agency',
      type: 'payable',
      amount: 50000,
      status: 'reversed', // Marked reversed without reversal row!
      currency: 'PKR',
      date: '2026-11-01',
      description: 'Phantom reversal target',
      createdAt: '2026-11-01T10:00:00Z',
    },
  ];
  const unbalRecon = reconcileLedger(brokenReversalTransactions);
  assert.equal(unbalRecon.reconciled, false, 'Must fail reconciliation when reversed row lacks reversal partner');
  assert.ok(unbalRecon.discrepancies.length > 0);
  assert.ok(unbalRecon.discrepancies[0].includes('no corresponding reversal transaction'));

  // 2. Reversal transaction amount mismatch
  const mismatchTransactions: LedgerTransaction[] = [
    {
      id: 'tx-orig',
      matchmakerId: 'mm-err',
      matchmakerName: 'Error Agency',
      type: 'payable',
      amount: 40000,
      status: 'reversed',
      currency: 'PKR',
      date: '2026-11-01',
      description: 'Original 40k',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'tx-rev-mismatch',
      matchmakerId: 'mm-err',
      matchmakerName: 'Error Agency',
      type: 'reversal',
      amount: 35000, // Amount mismatch (35k vs 40k)
      status: 'settled',
      currency: 'PKR',
      date: '2026-11-02',
      description: 'Partial reversal',
      reversalOf: 'tx-orig',
      createdAt: '2026-11-02T10:00:00Z',
    },
  ];
  const mismatchRecon = reconcileLedger(mismatchTransactions);
  assert.equal(mismatchRecon.reconciled, false, 'Must fail reconciliation when reversal amount mismatches original');
  assert.ok(mismatchRecon.discrepancies.some((d) => d.includes('mismatch')));

  // 3. Foreign currency error
  const foreignCurrencyTx: LedgerTransaction[] = [
    {
      id: 'tx-usd',
      matchmakerId: 'mm-err',
      matchmakerName: 'Error Agency',
      type: 'payable',
      amount: 1000,
      status: 'pending',
      currency: 'USD' as any, // Disallowed currency
      date: '2026-11-01',
      description: 'Foreign currency entry',
      createdAt: '2026-11-01T10:00:00Z',
    },
  ];
  const currRecon = reconcileLedger(foreignCurrencyTx);
  assert.equal(currRecon.reconciled, false);
  assert.ok(currRecon.discrepancies.some((d) => d.includes('invalid currency')));
});

test('Accounting & Ledger Integrity: duplicate reversal prevention, reversal-of-reversal block, and status defaults (P1-35, P1-36, P1-37, P1-38)', () => {
  // 1. Transaction status defaults (P1-37)
  const paidTx = recordTransaction(
    {
      matchmakerId: 'mm-101',
      matchmakerName: 'Haji Aslam Qureshi',
      type: 'paid',
      amount: 20000,
      description: 'Settlement disbursement',
      date: '2026-11-20',
    },
    staffSession
  );
  assert.equal(paidTx.success, true);
  assert.equal(paidTx.transaction?.status, 'settled', 'Paid transactions must default to settled');

  const receivedTx = recordTransaction(
    {
      matchmakerId: 'mm-101',
      matchmakerName: 'Haji Aslam Qureshi',
      type: 'received',
      amount: 15000,
      description: 'Inbound client fee',
      date: '2026-11-20',
    },
    staffSession
  );
  assert.equal(receivedTx.success, true);
  assert.equal(receivedTx.transaction?.status, 'settled', 'Received transactions must default to settled');

  const payableTx = recordTransaction(
    {
      matchmakerId: 'mm-101',
      matchmakerName: 'Haji Aslam Qureshi',
      type: 'payable',
      amount: 30000,
      description: 'Partner commission fee',
      date: '2026-11-20',
    },
    staffSession
  );
  assert.equal(payableTx.success, true);
  assert.equal(payableTx.transaction?.status, 'pending', 'Payable transactions must default to pending');

  // 2. Successful Reversal & Atomic Anti-Duplicate Check (P1-36)
  const origId = payableTx.transaction!.id;
  const firstRev = reverseTransaction(origId, 'Duplicate commission entry entered in error', staffSession);
  assert.equal(firstRev.success, true);
  assert.equal(firstRev.reversalTransaction?.type, 'reversal');
  assert.equal(firstRev.reversalTransaction?.status, 'settled');
  assert.equal(firstRev.reversalTransaction?.reversalOf, origId);

  // Attempting second reversal must fail atomically
  const secondRev = reverseTransaction(origId, 'Attempting duplicate reversal', staffSession);
  assert.equal(secondRev.success, false);
  assert.equal(secondRev.error?.code, 'ALREADY_REVERSED', 'Must block duplicate reversal of same transaction');

  // Attempting to reverse a reversal transaction must fail
  const revOfRev = reverseTransaction(firstRev.reversalTransaction!.id, 'Trying to reverse a reversal', staffSession);
  assert.equal(revOfRev.success, false);
  assert.equal(revOfRev.error?.code, 'CANNOT_REVERSE_REVERSAL', 'Must block reversing a reversal');

  // 3. Reconcile ledger handles UUID & reference code lookups and detects duplicate reversals (P1-35, P1-36, P1-38)
  const canonicalUuid = 'c8f10200-0000-4000-8000-000000000001';
  const humanRef = 'TXN-9999';
  const sampleTransactions: LedgerTransaction[] = [
    {
      id: canonicalUuid,
      referenceCode: humanRef,
      matchmakerId: 'mm-101',
      matchmakerName: 'Haji Aslam',
      type: 'receivable',
      amount: 50000,
      status: 'reversed',
      currency: 'PKR',
      date: '2026-11-01',
      description: 'Registration fee',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'rev-uuid-001',
      referenceCode: 'REV-0001',
      matchmakerId: 'mm-101',
      matchmakerName: 'Haji Aslam',
      type: 'reversal',
      amount: 50000,
      status: 'settled',
      currency: 'PKR',
      date: '2026-11-02',
      description: 'Reversal by UUID',
      reversalOf: canonicalUuid, // Refers by canonical UUID
      createdAt: '2026-11-02T10:00:00Z',
    },
  ];

  const reconByUuid = reconcileLedger(sampleTransactions);
  assert.equal(reconByUuid.reconciled, true, 'Reconciliation must succeed when reversal targets canonical UUID');
  assert.equal(reconByUuid.reversedTransactionsCount, 2);

  // Reversal refers by human reference code
  const sampleTransactionsByRef: LedgerTransaction[] = [
    sampleTransactions[0],
    {
      ...sampleTransactions[1],
      reversalOf: humanRef, // Refers by reference code
    },
  ];
  const reconByRef = reconcileLedger(sampleTransactionsByRef);
  assert.equal(reconByRef.reconciled, true, 'Reconciliation must succeed when reversal targets human reference code');

  // Duplicate reversal detection
  const duplicateReversalList: LedgerTransaction[] = [
    sampleTransactions[0],
    sampleTransactions[1],
    {
      id: 'rev-uuid-002',
      referenceCode: 'REV-0002',
      matchmakerId: 'mm-101',
      matchmakerName: 'Haji Aslam',
      type: 'reversal',
      amount: 50000,
      status: 'settled',
      currency: 'PKR',
      date: '2026-11-02',
      description: 'Duplicate reversal',
      reversalOf: canonicalUuid,
      createdAt: '2026-11-02T10:05:00Z',
    },
  ];
  const reconDup = reconcileLedger(duplicateReversalList);
  assert.equal(reconDup.reconciled, false, 'Must fail reconciliation on duplicate reversals');
  assert.ok(reconDup.discrepancies.some((d) => d.includes('Duplicate reversals detected')));
});
