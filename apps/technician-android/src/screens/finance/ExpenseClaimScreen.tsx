import React, { useCallback, useEffect, useState } from 'react';
import { ExpenseCategory } from '@lcw/shared';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { CachedJobRow, offlineDb } from '../../database/sqlite';
import { mobileApiFetch } from '../../services/api-client';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

interface MobileExpenseRow {
  _id: string;
  expenseCode: string;
  title: string;
  category: string;
  amount: number;
  approvalStatus?: string;
  expenseDate?: string;
}

const CLAIM_CATEGORIES = [
  ExpenseCategory.TRAVEL,
  ExpenseCategory.MATERIAL_PURCHASE,
  ExpenseCategory.TOOLS_EQUIPMENT,
  ExpenseCategory.OTHER,
];

export function ExpenseClaimScreen() {
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>(ExpenseCategory.TRAVEL);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [claims, setClaims] = useState<MobileExpenseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    try {
      const [cachedJobs, res] = await Promise.all([
        offlineDb.getCachedJobs(),
        mobileApiFetch<{ items: MobileExpenseRow[] }>('/mobile/expenses').catch(() => ({
          items: [] as MobileExpenseRow[],
        })),
      ]);
      setJobs(cachedJobs);
      if (cachedJobs[0]) setSelectedJobId((p) => p || cachedJobs[0].id);
      setClaims(res.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  async function submitClaim(syncNow: boolean) {
    const numAmt = Number(amount || 0);
    if (!title.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      setNotice('Enter an expense description and positive amount.');
      return;
    }
    setNotice(null);
    const matchedJob = jobs.find((j) => j.id === selectedJobId);
    const opId = generateOperationId('exp');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'EXPENSE_CLAIM',
      payload: {
        title: title.trim(),
        category,
        amount: numAmt,
        projectId: matchedJob?.project_id || undefined,
        notes: notes.trim() || undefined,
      },
    });
    let submitted = false;
    if (syncNow) {
      const result = await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => null);
      submitted = result?.synced === 1;
    }
    setTitle('');
    setAmount('');
    setNotes('');
    setNotice(
      submitted
        ? 'Expense claim submitted for Supervisor review.'
        : 'Expense saved as offline draft. Tap Manual Sync when ready.',
    );
  }

  return (
    <LcwScreenContainer>
      {notice && (
        <LcwCard>
          <Text style={styles.notice}>{notice}</Text>
        </LcwCard>
      )}

      <LcwCard>
        <Text style={styles.title}>Submit Site Expense Claim</Text>

        <View style={styles.chipRow}>
          {CLAIM_CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              onPress={() => setCategory(cat)}
              style={[styles.chip, category === cat && styles.chipActive]}
            >
              <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>
                {cat.replace(/_/g, ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {jobs.length > 0 && (
          <View style={styles.chipRow}>
            {jobs.slice(0, 5).map((j) => (
              <TouchableOpacity
                key={j.id}
                onPress={() => setSelectedJobId(j.id)}
                style={[styles.chip, selectedJobId === j.id && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    selectedJobId === j.id && styles.chipTextActive,
                  ]}
                >
                  {j.job_code}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <LcwInput
          label="Expense Title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g., Site Travel / Fasteners Purchase"
        />
        <LcwInput
          label="Amount (INR)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="numeric"
          placeholder="0.00"
        />
        <LcwInput
          label="Notes (Optional)"
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder="Bill reference or remarks..."
        />

        <View style={styles.btnCol}>
          <LcwButton
            title="Save Offline Draft"
            variant="outline"
            onPress={() => submitClaim(false)}
          />
          <LcwButton
            title="Submit Claim Now"
            onPress={() => submitClaim(true)}
          />
        </View>
      </LcwCard>

      <View style={styles.listHeader}>
        <Text style={styles.section}>My Expense Claims ({claims.length})</Text>
        <TouchableOpacity onPress={loadClaims}>
          <Text style={styles.refresh}>{loading ? 'Loading...' : 'Refresh'}</Text>
        </TouchableOpacity>
      </View>

      {claims.map((c) => (
        <LcwCard key={c._id}>
          <View style={styles.rowBetween}>
            <Text style={styles.code}>{c.expenseCode}</Text>
            <LcwBadge text={c.approvalStatus || 'PENDING'} />
          </View>
          <Text style={styles.claimTitle}>{c.title}</Text>
          <Text style={styles.sub}>
            Rs. {Number(c.amount || 0).toLocaleString('en-IN')} • {c.category.replace(/_/g, ' ')}
          </Text>
        </LcwCard>
      ))}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  notice: { color: colors.SECONDARY_BLUE, fontSize: 12, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '700', color: colors.PRIMARY_NAVY, marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.WHITE,
  },
  chipActive: { backgroundColor: colors.SECONDARY_BLUE, borderColor: colors.SECONDARY_BLUE },
  chipText: { fontSize: 11, fontWeight: '600', color: colors.PRIMARY_NAVY },
  chipTextActive: { color: colors.WHITE },
  btnCol: { gap: 8, marginTop: 4 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10 },
  section: { fontSize: 14, fontWeight: '700', color: colors.PRIMARY_NAVY },
  refresh: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  code: { fontWeight: '800', color: colors.SECONDARY_BLUE, fontSize: 12 },
  claimTitle: { fontWeight: '700', color: colors.PRIMARY_NAVY, fontSize: 14 },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 2 },
});
