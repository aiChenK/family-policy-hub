import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PaymentScheduleEngine,
  annualPremium,
  installmentPremium,
  insuranceYear
} from './payment-schedule.js';

const today = new Date('2026-06-01T12:00:00');

test('月缴/季缴按年总额按分拆账时各期总和精确等于年保费', () => {
  const monthly = {
    id: 1, name: '月缴医疗', member: '张三', company: '众安', type: '医疗',
    premium: 100, paymentFrequency: '月缴', premiumBasis: 'annual',
    paymentYears: 1, startDate: '2025-03-15', endDate: '2026-03-14',
    paymentMonthDay: '03-15', status: 'active'
  };
  const rows = PaymentScheduleEngine.generateSchedule([monthly], {}, today);
  assert.equal(rows.length, 12);
  // 10000 分 / 12 = 833 余 4，前 4 期（3-6 月）各多 1 分
  assert.equal(installmentPremium(monthly, 3), 8.34);
  assert.equal(installmentPremium(monthly, 6), 8.34);
  assert.equal(installmentPremium(monthly, 7), 8.33);
  const total = Math.round(rows.reduce((sum, r) => sum + r.premium, 0) * 100);
  assert.equal(total, 10000);

  const perPeriod = { ...monthly, premium: 50, premiumBasis: 'period' };
  assert.equal(annualPremium(perPeriod), 600);
  assert.equal(installmentPremium(perPeriod, 3), 50);
});

test('1 年期在保保单在当年续保日前仍通过 renewal 保留在当年预算集合中', () => {
  const policy = {
    id: 2, name: '百万医疗', member: '张三', company: '平安', type: '医疗消费险',
    premium: 1000, paymentFrequency: '年缴', premiumBasis: 'annual',
    paymentYears: 1, startDate: '2025-08-01', endDate: '2026-07-31',
    paymentMonthDay: '08-01', status: 'active'
  };
  const ledgerRows = PaymentScheduleEngine.generateSchedule(
    [policy], {}, today, [], { includeSkipped: true, includeRenewals: true }
  );
  const renewal = ledgerRows.find(r => r.status === 'renewal');
  assert.equal(renewal.year, 2026);
  assert.equal(renewal.dueDate, '2026-08-01');
  assert.equal(renewal.nextEndDate, '2027-07-31');

  // 与 App.vue annualPolicies 一致：包含今年待续保且排除已忽略
  const annualIds = new Set(
    ledgerRows
      .filter(r => r.status !== 'skipped' && r.year === today.getFullYear() && !r.isVehicle && !r.isArchive && !r.isSupplement)
      .map(r => r.policyId)
  );
  assert.equal(annualIds.has(policy.id), true);
});

test('1 年期保单在续保当天为待缴（今日应缴），次日起自动按期记账', () => {
  const policy = {
    id: 3, name: '百万医疗', member: '李四', company: '平安', type: '医疗',
    premium: 800, paymentFrequency: '年缴', paymentYears: 1,
    startDate: '2025-03-15', endDate: '2027-03-14', paymentMonthDay: '03-15', status: 'active'
  };
  const onDay = PaymentScheduleEngine.generateSchedule([policy], {}, new Date('2026-03-15T12:00:00'));
  const current = onDay.find(r => r.key === 'p_3_2026');
  assert.equal(current.status, 'upcoming');
  assert.equal(current.diffDays, 0);

  const nextDay = PaymentScheduleEngine.generateSchedule([policy], {}, new Date('2026-03-16T12:00:00'));
  const settled = nextDay.find(r => r.key === 'p_3_2026');
  assert.equal(settled.status, 'paid');
  assert.equal(settled.isScheduledPayment, true);
});

test('旧保单仅在 coverageDates 写明终身且缺少 endDate 时不误判为 1 年期续保', () => {
  const legacyLifetime = {
    id: 4, name: '旧终身1年缴', member: '张三', company: '人寿', type: '寿险',
    premium: 5000, paymentFrequency: '年缴', paymentYears: 1,
    startDate: '2020-05-01', coverageDates: '2020-05-01~终身', status: 'active'
  };
  const rows = PaymentScheduleEngine.generateSchedule(
    [legacyLifetime], {}, today, [], { includeSkipped: true, includeRenewals: true }
  );
  assert.equal(rows.some(r => r.status === 'renewal'), false);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].key, 'p_4_2020');
});

test('已按年确认的月缴记录跨年合并该保险年度全部分期，不重复计费', () => {
  const policy = {
    id: 5, name: '月缴医疗', member: '张三', company: '众安', type: '医疗',
    premium: 1200, paymentFrequency: '月缴', premiumBasis: 'annual',
    paymentYears: 2, startDate: '2025-03-15', endDate: '2027-03-14',
    paymentMonthDay: '03-15', status: 'active'
  };
  assert.equal(insuranceYear(policy, 2026, 2), 2025);
  assert.equal(insuranceYear(policy, 2026, 3), 2026);

  const records = { confirmations: { p_5_2025: { policyId: 5, year: 2025, paid: true, paidAmount: 1200 } } };
  const rows = PaymentScheduleEngine.generateSchedule([policy], records, today);
  // 2025 保险年度合并为 1 条，2026 保险年度拆分为 12 期，共 13 条
  assert.equal(rows.length, 13);
  assert.equal(rows.some(r => r.key === 'p_5_2026-02'), false);
  assert.equal(rows.some(r => r.key === 'p_5_2026-03'), true);
  assert.equal(rows.find(r => r.key === 'p_5_2025').isAnnualRecord, true);
});

test('忽略已确认年度不影响续保日，且恢复旧版剔除的未续保期次不自动续保', () => {
  const policy = {
    id: 6, name: '短险', member: '张三', company: '平安', type: '医疗',
    premium: 500, paymentFrequency: '年缴', paymentYears: 1,
    startDate: '2024-05-01', endDate: '2025-04-30', paymentMonthDay: '05-01', status: 'active'
  };
  const skippedPaid = {
    confirmations: {
      p_6_2025: { policyId: 6, year: 2025, paid: true, skipped: true, deleted: true, preservedStatus: true, skipReason: '保费豁免' }
    }
  };
  const rowsSkipped = PaymentScheduleEngine.generateSchedule([policy], skippedPaid, today, [], { includeSkipped: true, includeRenewals: true });
  assert.equal(rowsSkipped.find(r => r.status === 'renewal').dueDate, '2026-05-01');

  const restoredLegacyFuture = {
    confirmations: {
      p_6_2026: { policyId: 6, year: 2026, paid: null, skipped: false, deleted: false, preservedStatus: false, skipReason: '' }
    }
  };
  const rowsRestored = PaymentScheduleEngine.generateSchedule([policy], restoredLegacyFuture, today, [], { includeSkipped: true, includeRenewals: true });
  assert.equal(rowsRestored.some(r => r.key === 'p_6_2026'), false);
  assert.equal(rowsRestored.find(r => r.status === 'renewal').dueDate, '2025-05-01');
});

test('同年多笔车险仅最早录入的一笔继承旧版按年确认 key', () => {
  const vehicle = {
    id: 'v1', plateNo: '浙D12345', owner: '张三', model: 'Model Y',
    insuranceRecords: [
      { id: 'rec_new', year: 2025, totalPremium: 4000, startDate: '2025-06-01', endDate: '2026-05-31' },
      { id: 'rec_old', year: 2025, totalPremium: 3500, startDate: '2025-01-01', endDate: '2025-12-31' }
    ]
  };
  const records = { confirmations: { v_v1_2025: { policyId: 'v_v1', year: 2025, paid: false, note: '旧确认' } } };
  const rows = PaymentScheduleEngine.generateSchedule([], records, today, [vehicle]);
  const newest = rows.find(r => r.key === 'v_v1_rec_rec_new');
  const oldest = rows.find(r => r.key === 'v_v1_rec_rec_old');
  assert.equal(newest.oldKey, undefined);
  assert.equal(newest.status, 'paid');
  assert.equal(oldest.oldKey, 'v_v1_2025');
  assert.equal(oldest.status, 'unpaid');
  assert.equal(oldest.note, '旧确认');
});
