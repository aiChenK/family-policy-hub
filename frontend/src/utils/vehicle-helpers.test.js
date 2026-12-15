import test from 'node:test';
import assert from 'node:assert/strict';
import { filterVehicles, needsRenewal, vehicleCoverage } from './vehicle-helpers.js';

test('车险连续续保时保留当期保障，只有未续保或保期有空档才提醒', () => {
  const current = { startDate: '2025-12-28', endDate: '2026-12-27', totalPremium: 1000 };
  const next = { startDate: '2026-12-28', endDate: '2027-12-27', totalPremium: 1200 };
  const vehicle = { insuranceRecords: [current, next] };
  const today = '2026-12-15';
  const coverage = vehicleCoverage(vehicle, today);
  assert.equal(coverage.active.totalPremium, 1000);
  assert.equal(coverage.days, 12);
  assert.equal(coverage.renewed, true);
  assert.deepEqual(filterVehicles([vehicle], { status: 'expiring', today }), []);
  assert.equal(needsRenewal(vehicle, current.endDate), false);
  assert.equal(vehicleCoverage(vehicle, next.startDate).active.totalPremium, 1200);
  assert.equal(needsRenewal(vehicle, '2027-11-27'), true);

  const gap = { insuranceRecords: [current, { ...next, startDate: '2026-12-29' }] };
  assert.equal(needsRenewal(gap, today), true);
  assert.equal(needsRenewal(gap, '2026-12-28'), true);
  assert.equal(needsRenewal(gap, '2026-12-29'), false);
});
