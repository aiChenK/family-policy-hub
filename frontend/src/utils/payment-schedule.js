import { getTodayStr } from './helpers.js';

/**
 * 辅助函数：从车辆对象中标准化提取历年车险记录列表（兼容老版本内嵌结构）
 */
export function extractVehicleInsuranceRecords(v) {
  if (!v) return [];
  let list = [];
  if (Array.isArray(v.insuranceRecords)) {
    list = v.insuranceRecords;
  } else {
    // 兼容历史老版本内嵌结构（仅当 insuranceRecords 字段未定义时回退）
    const comm = v.commercialInsurance || {};
    const comp = v.compulsoryInsurance || {};
    const sDate = comm.startDate || comp.startDate;
    if (sDate && (comm.company || comp.company || comm.premium || comp.premium)) {
      const yr = parseInt(sDate.slice(0, 4), 10) || new Date().getFullYear();
      const cPrem = Number(comm.premium || 0);
      const compPrem = Number(comp.premium || 0);
      const tax = Number(comp.tax || 0);
      list = [{
        id: `rec_${v.id}_${yr}`,
        vehicleId: v.id,
        year: yr,
        company: comm.company || comp.company || '',
        commercialPolicyNo: comm.policyNo || '',
        compulsoryPolicyNo: comp.policyNo || '',
        commercialPremium: cPrem,
        compulsoryPremium: compPrem,
        tax: tax,
        totalPremium: cPrem + compPrem + tax,
        startDate: sDate,
        endDate: comm.endDate || comp.endDate || '',
        dueDate: sDate,
        thirdPartyAmount: comm.thirdPartyAmount || '300万',
        hasDamage: comm.hasDamage !== false,
        hasMedicalExcluded: !!comm.hasMedicalExcluded,
        driverAmount: comm.driverAmount || '',
        attachments: v.attachments || [],
        remark: v.remark || ''
      }];
    }
  }

  const ids = new Set();
  return list.map((rec, index) => {
    const cPrem = Number(rec.commercialPremium !== undefined ? rec.commercialPremium : (rec.commercialInsurance?.premium || 0));
    const compPrem = Number(rec.compulsoryPremium !== undefined ? rec.compulsoryPremium : (rec.compulsoryInsurance?.premium || 0));
    const tax = Number(rec.tax !== undefined ? rec.tax : (rec.compulsoryInsurance?.tax || 0));
    const accidentPrem = Number(rec.accidentPremium !== undefined ? rec.accidentPremium : 0);
    const total = Number(rec.totalPremium) || (cPrem + compPrem + tax + accidentPrem);
    const sDate = rec.startDate || rec.commercialInsurance?.startDate || rec.compulsoryInsurance?.startDate || '';
    const yr = Number(rec.year) || (sDate ? parseInt(sDate.slice(0, 4), 10) : new Date().getFullYear());
    const eDate = rec.endDate || rec.commercialInsurance?.endDate || rec.compulsoryInsurance?.endDate || '';
    let id = rec.id || `rec_${v.id}_${yr}`;
    if (ids.has(id)) id = `${id}_${index}`;
    ids.add(id);
    return {
      ...rec,
      id,
      vehicleId: rec.vehicleId || v.id,
      year: yr,
      company: rec.company || rec.commercialInsurance?.company || rec.compulsoryInsurance?.company || '',
      commercialPolicyNo: rec.commercialPolicyNo || rec.commercialInsurance?.policyNo || '',
      compulsoryPolicyNo: rec.compulsoryPolicyNo || rec.compulsoryInsurance?.policyNo || '',
      accidentPolicyNo: rec.accidentPolicyNo || '',
      commercialPremium: cPrem,
      compulsoryPremium: compPrem,
      tax: tax,
      accidentPremium: accidentPrem,
      cashback: Number(rec.cashback || 0),
      totalPremium: total,
      startDate: sDate,
      endDate: eDate,
      dueDate: rec.dueDate || sDate || `${yr}-01-01`,
      thirdPartyAmount: rec.thirdPartyAmount || rec.commercialInsurance?.thirdPartyAmount || '300万',
      hasDamage: rec.hasDamage !== undefined ? rec.hasDamage : (rec.commercialInsurance?.hasDamage !== false),
      hasMedicalExcluded: rec.hasMedicalExcluded !== undefined ? rec.hasMedicalExcluded : !!rec.commercialInsurance?.hasMedicalExcluded,
      driverAmount: rec.driverAmount || rec.commercialInsurance?.driverAmount || '',
      attachments: rec.attachments || [],
      remark: rec.remark || ''
    };
  }).sort((a, b) => (b.year || 0) - (a.year || 0));
}

export function paymentStatusLabel(item) {
  if (item.status === 'skipped') return '已忽略';
  if (item.status === 'unpaid') return '扣款异常';
  if (item.status === 'upcoming' && item.diffDays === 0) return '今日应缴';
  if (item.status === 'upcoming') return item.isNearUpcoming ? `${item.diffDays} 天后到期` : '未到期';
  if (item.isScheduledPayment) return '按期记账';
  if (item.isVehicle || item.isArchive) return '已缴';
  return '已确认';
}

export function periodLabel(item) {
  if (item.isArchive) return '历史归档';
  if (item.isVehicle) return '车险年度续保';
  if (item.isAnnualRecord) return '保险年度合并记录';
  if (item.isSupplement) return '单独补录';
  if (item.paymentFrequency === '趸交') return '趸交';
  if (item.isShortTerm) return item.paymentFrequency === '年缴' ? '1 年期续保' : item.paymentFrequency;
  return `${item.paymentFrequency} · 第 ${item.periodIndex} / ${item.totalPeriods} 期`;
}

export function periodsPerYear(policy) {
  if (policy.paymentFrequency === '月缴') return 12;
  if (policy.paymentFrequency === '季缴') return 4;
  return 1;
}

export function premiumLabel(policy) {
  if (periodsPerYear(policy) === 1) return policy.paymentFrequency || '年缴';
  return policy.paymentFrequency + (policy.premiumBasis === 'period' ? ' · 每期' : ' · 年总额');
}

export function annualPremium(policy) {
  const amount = Number(policy.premium) || 0;
  return policy.premiumBasis === 'period' ? amount * periodsPerYear(policy) : amount;
}

export function installmentPremium(policy, month) {
  const count = periodsPerYear(policy);
  if (count === 1 || policy.premiumBasis === 'period') return Number(policy.premium) || 0;
  // 按分拆开，余数分配给保险年度内较早的期次。
  const cents = Math.round(annualPremium(policy) * 100);
  const index = Math.floor(((month - paymentMonthDay(policy)[0] + 12) % 12) * count / 12);
  return (Math.floor(cents / count) + (index < cents % count ? 1 : 0)) / 100;
}

export function paymentMonthDay(policy) {
  const start = policy.startDate || policy.coverageDates?.split('~')[0].trim();
  return (policy.paymentMonthDay || start?.slice(5) || '01-01').split(/[-/]/).map(Number);
}

export function installmentDate(policy, year, month) {
  const [firstMonth, day] = paymentMonthDay(policy);
  return dateInYear(year, month || firstMonth, day);
}

function dateInYear(year, m, day) {
  const lastDay = new Date(year, m, 0).getDate();
  return `${year}-${String(m).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

export function insuranceYear(policy, year, month) {
  return month && month < paymentMonthDay(policy)[0] ? year - 1 : year;
}

export function policyPaymentKey(id, year, month) {
  return `p_${id}_${year}` + (month ? `-${String(month).padStart(2, '0')}` : '');
}

export function paymentCutoff(policy) {
  if (policy.status !== 'stopped') return null;
  // 缺少历史截止日时只保留明确记录，等待用户核对。
  return policy.stopDate || (policy.stopYear ? String(policy.stopYear) + '-12-31' : '0000-01-01');
}

export function coverageStatus(policy, today = getTodayStr()) {
  const dates = policy.coverageDates?.split('~') || [];
  const start = (policy.startDate || dates[0]?.trim() || '').replaceAll('/', '-');
  const end = (policy.endDate || dates[1]?.trim() || '').replaceAll('/', '-');
  if (policy.status === 'stopped') return '已停保';
  const valid = day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day;
  if (!valid(start) || (end !== '终身' && (!valid(end) || end < start))) return '日期待核对';
  if (start > today) return '待生效';
  if (end !== '终身' && end < today) return '已过期';
  return '在保';
}

export function policyAtYear(policy, year) {
  const previous = policy.frequencyHistory?.find(h => h.before > year);
  return previous ? { ...policy, ...previous } : policy;
}

export const PaymentScheduleEngine = {
  generateSchedule(policies, paymentRecords, today = new Date(), vehicles = [], { includeSkipped = false, includeRenewals = false } = {}) {
    const todayStr = getTodayStr(today);
    const confirmations = paymentRecords?.confirmations || {};
    const schedule = [];
    const policyKeys = new Map();
    for (const key of Object.keys(confirmations)) {
      const match = /^p_(.+)_(\d{4})(?:-(\d{2}))?$/.exec(key);
      if (!match) continue;
      const [, id, year, month] = match;
      if (!policyKeys.has(id)) policyKeys.set(id, []);
      const conf = confirmations[key];
      policyKeys.get(id).push({
        key, year: Number(year), month: Number(month || 0),
        paid: conf?.paid, skipped: conf?.skipped || conf?.deleted, preservedStatus: conf?.preservedStatus
      });
    }

    for (const policy of policies || []) {
      const entries = policyKeys.get(String(policy.id)) || [];
      const { periods, renewal } = policyPeriods(policy, entries);
      const details = {
        policyId: policy.id, policyStatus: policy.status,
        member: policy.member, isFamilyPolicy: !!policy.isFamilyPolicy,
        insuredMembers: Array.isArray(policy.insuredMembers) ? policy.insuredMembers : [policy.member],
        type: policy.type, name: policy.name, company: policy.company,
        isVehicle: false, isArchive: false
      };
      if (includeRenewals && renewal) {
        schedule.push({
          ...details, ...renewal, key: `renewal_${policy.id}`, status: 'renewal',
          diffDays: (Date.parse(renewal.dueDate) - Date.parse(todayStr)) / 86400000
        });
      }
      for (const period of periods) {
        const { key, year, month } = period;
        const terms = policyAtYear(policy, insuranceYear(policy, year, month));
        add({
          ...details, ...period,
          dueDate: installmentDate(policy, year, month),
          paymentFrequency: terms.paymentFrequency || '年缴',
          paymentYears: policy.paymentYears, coveragePeriod: policy.coveragePeriod,
          premiumSplitMode: policy.premiumSplitMode || 'payer',
          amount: policy.amount,
          standardPremium: month ? installmentPremium(terms, month) : annualPremium(terms)
        }, confirmations[key]);
      }
    }

    for (const vehicle of vehicles || []) {
      const records = extractVehicleInsuranceRecords(vehicle);
      // 旧版只按车辆和年份存一条确认。新保单从头插入，旧确认只归到同年最早录入的一笔。
      const originals = new Map(records.map(rec => [rec.year, rec.id]));
      for (const rec of records) {
        const key = `v_${vehicle.id}_rec_${rec.id}`;
        const legacy = `v_${vehicle.id}_${rec.year}`;
        const oldKey = !confirmations[key] && confirmations[legacy] && originals.get(rec.year) === rec.id ? legacy : undefined;
        add({
          key, oldKey, policyId: `v_${vehicle.id}`, vehicleId: vehicle.id,
          isVehicle: true, isArchive: false, policyStatus: 'active',
          plateNo: vehicle.plateNo, plateType: vehicle.plateType || 'blue',
          year: rec.year, dueDate: rec.dueDate, member: vehicle.owner,
          type: '车险', name: `${vehicle.plateNo} 车险 (${vehicle.model || ''})`,
          company: rec.company, amount: rec.thirdPartyAmount ? `三者${rec.thirdPartyAmount}` : '机动车综合险',
          standardPremium: rec.totalPremium, note: rec.remark
        }, confirmations[oldKey || key]);
      }
    }

    for (const arch of paymentRecords?.archiveRecords || []) {
      const conf = confirmations[arch.id];
      add({
        key: arch.id, policyId: 0, year: Number(conf?.year || arch.year),
        dueDate: conf?.paidDate || arch.paymentDate, member: arch.member,
        type: arch.type, name: arch.name, company: arch.company, amount: arch.amount,
        standardPremium: Number(arch.premium) || 0, note: arch.note,
        policyStatus: 'stopped', isVehicle: false, isArchive: true
      }, conf, arch.paid !== false);
    }

    return schedule.sort((a, b) => b.dueDate.localeCompare(a.dueDate));

    function add(row, conf, archivePaid) {
      const skipped = conf?.skipped || conf?.deleted;
      if (skipped && !includeSkipped) return;
      // 一年期保单在续保当天仍可确认本期扣款，次日起沿用按期记账。
      const firstInstallment = row.isShortTerm && row.periodIndex === 1;
      const scheduled = firstInstallment ? row.dueDate < todayStr : row.dueDate <= todayStr;
      const paid = conf?.paid ?? (row.isArchive ? archivePaid : row.isVehicle || scheduled);
      let status = 'upcoming';
      if (skipped) status = 'skipped';
      else if (paid) status = 'paid';
      else if (conf?.paid === false || row.isArchive) status = 'unpaid';
      const isPaid = status === 'paid';
      const diffDays = status === 'upcoming' ? (Date.parse(row.dueDate) - Date.parse(todayStr)) / 86400000 : 0;
      const paidAmount = conf?.paidAmount == null || conf.paidAmount === '' ? row.standardPremium : Number(conf.paidAmount);
      // 旧版会把统一提示写入备注，无法据此判断用户实际忽略的原因。
      const legacyNote = skipped && !conf.preservedStatus &&
        (conf.note === '历史归档记录已从台账剔除' || conf.note === '中途断缴/未参保 (已从台账剔除)');
      schedule.push({
        ...row, status, isPaid, paidAmount,
        isScheduledPayment: isPaid && !row.isVehicle && !row.isArchive && conf?.paid !== true,
        isExplicitUnpaid: conf?.paid === false && !skipped,
        isNearUpcoming: status === 'upcoming' && diffDays <= 30, diffDays,
        premium: status === 'upcoming' ? row.standardPremium : paidAmount,
        hasCustomAmount: Math.abs(paidAmount - row.standardPremium) > 0.001,
        paidDate: conf?.paidDate || (isPaid ? row.dueDate : ''),
        skipReason: skipped ? conf.skipReason || '旧版未注明原因' : '',
        note: (legacyNote ? row.note : conf?.note ?? row.note) ?? '', confirmedAt: conf?.confirmedAt || ''
      });
    }
  },

  groupByMonth(schedule, year) {
    const groups = new Map();
    for (const item of schedule) {
      if (item.status === 'skipped' || item.status === 'renewal' || item.isArchive || (year != null && item.year !== year)) continue;
      const month = Number(item.dueDate.slice(5, 7));
      const groupKey = item.year * 100 + month;
      if (!groups.has(groupKey)) groups.set(groupKey, { year: item.year, month, total: 0, items: [] });
      const group = groups.get(groupKey);
      group.items.push({
        ...item, paymentMonth: month, paymentDay: Number(item.dueDate.slice(8, 10))
      });
      group.total += item.premium;
    }
    for (const group of groups.values()) group.items.sort((a, b) => a.paymentDay - b.paymentDay);
    return Array.from(groups.values()).sort((a, b) => a.year - b.year || a.month - b.month);
  },

  filterSchedule(schedule, { year, type, search } = {}) {
    const q = search?.trim().toLowerCase();
    return schedule.filter(item => {
      if (year && item.year !== Number(year)) return false;
      if (type === '重疾' ? !/重疾|寿险/.test(item.type) : type && !item.type?.includes(type)) return false;
      if (!q) return true;
      const terms = [item.name, item.member, item.company, item.plateNo];
      if (item.isFamilyPolicy) terms.push(...item.insuredMembers);
      return terms.some(term => term?.toLowerCase().includes(q));
    });
  }
};

export function matchesTarget(item, target) {
  if (target.type === 'vehicle') return item.isVehicle && item.plateNo === target.value;
  return !item.isVehicle && (item.member === target.value || (item.isFamilyPolicy && item.insuredMembers.includes(target.value)));
}

function policyPeriods(policy, entries) {
  const start = policy.startDate || policy.coverageDates?.split('~')[0].trim();
  const end = policy.endDate || policy.coverageDates?.split('~')[1]?.trim() || '';
  const startYear = Number(start?.slice(0, 4) || 2020);
  const years = Number(policy.paymentYears) || 1;
  const single = policy.paymentFrequency === '趸交';
  const isShortTerm = !single && years === 1 && end !== '终身';
  const [firstMonth] = paymentMonthDay(policy);
  const term = isShortTerm && start ? renewableTerm(policy, start, end, entries) : null;
  const endYear = term?.nextYear ?? startYear + (single ? 1 : years);
  const cutoff = paymentCutoff(policy);
  const periods = new Map();
  const annualYears = new Set(entries.filter(entry => !entry.month).map(entry => entry.year));
  const splitYears = new Set(entries.filter(e => e.month).map(e => insuranceYear(policy, e.year, e.month)));
  let offsetIndex = 0;
  for (let policyYear = startYear; policyYear < endYear; policyYear++) {
    const count = periodsPerYear(policyAtYear(policy, policyYear));
    for (let i = 0; i < count; i++) {
      const offset = firstMonth - 1 + i * 12 / count;
      const year = policyYear + Math.floor(offset / 12);
      const month = count > 1 ? offset % 12 + 1 : 0;
      const date = installmentDate(policy, year, month);
      if ((cutoff && date > cutoff) || (term?.endDate && date > term.endDate)) break;
      if (month ? annualYears.has(policyYear) : splitYears.has(policyYear)) continue;
      const key = policyPaymentKey(policy.id, year, month);
      const periodIndex = (isShortTerm ? 0 : offsetIndex) + i + 1;
      periods.set(key, { key, year, month, periodIndex, totalPeriods: isShortTerm ? count : 0, isShortTerm });
    }
    offsetIndex += count;
  }
  if (!isShortTerm) for (const row of periods.values()) row.totalPeriods = offsetIndex;

  // 合同外补录只追加该期，不能改变合同起点、期数或填满中间年份。
  for (const { key, year, month, paid, skipped } of entries) {
    if (periods.has(key)) continue;
    if (cutoff && installmentDate(policy, year, month) > cutoff && paid == null && !skipped) continue;
    // 恢复旧版剔除的预测期次，并不代表已经续保。
    if (term && !skipped && paid == null && insuranceYear(policy, year, month) >= term.nextYear) continue;
    const isAnnualRecord = !month && periodsPerYear(policyAtYear(policy, year)) > 1;
    const inTerm = isShortTerm && !month && paid === true && !skipped && year >= startYear;
    periods.set(key, { key, year, month, isAnnualRecord, isSupplement: !isAnnualRecord && !inTerm, isShortTerm });
  }
  return { periods: periods.values(), renewal: term?.renewal };
}

function renewableTerm(policy, start, end, entries) {
  const [startYear, month, day] = start.split(/[-/]/).map(Number);
  const anniversary = year => dateInYear(year, month, day);
  const endDate = /^\d{4}[-/]\d{2}[-/]\d{2}$/.test(end) ? end.replaceAll('/', '-') : null;
  let nextYear = startYear + 1;
  if (endDate) {
    const endYear = Number(endDate.slice(0, 4));
    // 旧保单既有截止到周年日前一天，也有直接填写周年日的情况。
    nextYear = Math.max(nextYear, endDate <= anniversary(endYear) ? endYear : endYear + 1);
  }
  if (policy.status !== 'active') return { nextYear, endDate };

  // 忽略缴费只影响台账，已确认过的保险年度仍用于推算续保日。
  let year = nextYear;
  for (const entry of entries) {
    if (entry.month || entry.paid !== true || (entry.skipped && !entry.preservedStatus)) continue;
    year = Math.max(year, entry.year + 1);
  }
  const nextEnd = new Date(anniversary(year + 1) + 'T00:00:00');
  nextEnd.setDate(nextEnd.getDate() - 1);
  return { nextYear, endDate, renewal: { year, dueDate: anniversary(year), nextEndDate: getTodayStr(nextEnd) } };
}
