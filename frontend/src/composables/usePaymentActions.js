import { ref } from 'vue';
import { getTodayStr } from '../utils/helpers.js';
import { AppApi } from '../api/index.js';
import { exportToJson, importFromJson, exportToICS } from '../utils/export.js';
import { applyPaymentChange, calcMemberSummary } from './useAppData.js';

export function usePaymentActions({ data, meta, queueError, saving, calendarGroups, pendingPayments, isApiConnected, saveData, showToast }) {
  const paymentEditor = ref(null);
  const skipTarget = ref(null);
  const savingPayment = ref(false);

  function openPaymentEditor(record = null, confirmPayment = false, policy = null) {
    paymentEditor.value = { record, confirmPayment, policy };
  }

  async function savePaymentRecordDetail({ key, oldKey, policyId, year, paid, paidAmount, paidDate, note }) {
    const existing = data.value.paymentRecords?.confirmations?.[key];
    if (key !== paymentEditor.value?.record?.key && existing) {
      const detail = existing.skipped || existing.deleted ? '已忽略' : existing.paid === false ? '扣款异常' : '已有记录';
      if (!confirm(`本期${detail}，确认覆盖原有金额、日期和备注吗？`)) return;
    }
    const record = { policyId, year, paid, paidAmount, paidDate, note, skipped: false, deleted: false, skipReason: '', preservedStatus: false };
    const saved = await persist({ key, oldKey, record }, '缴费记录已保存');
    if (saved) paymentEditor.value = null;
  }

  function togglePaymentConfirm(item, paid) {
    const paidDate = paid ? (item.paidDate || getTodayStr()) : '';
    return persist({
      key: item.key,
      oldKey: item.oldKey,
      record: {
        policyId: item.policyId, year: item.year, paid, paidDate,
        paidAmount: item.paidAmount, note: item.note, skipped: false, deleted: false
      }
    }, paid ? '已确认缴费' : '已标记扣款异常');
  }

  async function skipPaymentRecord(reason) {
    const item = skipTarget.value;
    const restore = item.status === 'skipped';
    const existing = data.value.paymentRecords?.confirmations?.[item.oldKey || item.key];
    const record = {
      policyId: item.policyId, year: item.year,
      paid: existing?.paid ?? null, paidDate: existing?.paidDate ?? '',
      paidAmount: existing?.paidAmount ?? null, note: item.note,
      skipped: !restore, deleted: !restore, preservedStatus: !restore,
      skipReason: restore ? '' : reason
    };
    // 旧版忽略时会强制写入未缴，恢复时需要重新判断。
    if (restore && existing?.paid === false && !existing.preservedStatus) {
      record.paid = null;
    }
    const message = restore ? '已恢复本期记录' : '已忽略本期，可在台账的“更多”中恢复';
    if (await persist({ key: item.key, oldKey: item.oldKey, record }, message)) {
      skipTarget.value = null;
      paymentEditor.value = null;
    }
  }

  async function persist(change, message) {
    if (savingPayment.value || saving.value) return false;
    if (queueError.value || meta.value?.issues.length || !meta.value) {
      showToast('请先核对本机暂存和数据读取状态', 'error');
      return false;
    }
    if (pendingPayments.value.length && isApiConnected.value) {
      showToast('请先核对并同步上次暂存的记录', 'error');
      return false;
    }
    savingPayment.value = true;
    try {
      change.record.confirmedAt = new Date().toLocaleString();
      const records = data.value.paymentRecords.confirmations;
      change.expected = { [change.key]: records[change.key] ?? null };
      if (change.oldKey) change.expected[change.oldKey] = records[change.oldKey] ?? null;
      change.record = { ...records[change.oldKey || change.key], ...change.record };
      const saved = !pendingPayments.value.length && await sendChange(change);
      if (!saved) {
        const pending = [...pendingPayments.value, change];
        await AppApi.storePendingPayments(pending);
        pendingPayments.value = pending;
      }
      applyPaymentChange(data.value, saved ? { ...change, record: saved } : change);
      showToast(saved ? message : '连接中断，缴费变更已暂存本机，请联网后同步', saved ? 'success' : 'info');
      return true;
    } catch (error) {
      if (error.status !== 401) showToast(`缴费保存失败，请重试（${error.message}）`, 'error');
      return false;
    } finally {
      savingPayment.value = false;
    }
  }

  async function sendChange(change) {
    const base = meta.value;
    const result = await AppApi.confirmPaymentRecord(change, base);
    if (meta.value !== base) throw new Error('访问状态已变更，请重新登录核对');
    isApiConnected.value = !!result;
    if (!result) return null;
    Object.assign(base.versions, result.versions);
    return result.record;
  }

  async function syncPayments() {
    if (savingPayment.value || saving.value || !pendingPayments.value.length) return;
    const summary = pendingPayments.value.map(({ key, record }) =>
      `${key} · ${record.skipped ? '忽略' : record.paid ? '已缴' : '未缴或待核实'} · ${record.paidAmount ?? '按保单'}`
    ).join('\n');
    if (!confirm(`确认向当前资料库同步以下缴费记录？\n${summary}`)) return;
    savingPayment.value = true;
    try {
      while (pendingPayments.value.length) {
        const change = pendingPayments.value[0];
        const record = await sendChange(change);
        if (!record) {
          showToast('连接中断，未确认的记录仍保存在本机', 'info');
          return;
        }
        const remaining = pendingPayments.value.slice(1);
        await AppApi.storePendingPayments(remaining);
        pendingPayments.value = remaining;
        applyPaymentChange(data.value, { ...change, record });
      }
      showToast('暂存的缴费记录已同步');
    } catch (error) {
      if (error.status !== 401) showToast(`同步暂停，剩余记录已保留。${error.message}`, 'error');
    } finally {
      savingPayment.value = false;
    }
  }

  const handleExportJson = () => {
    try {
      exportToJson(data.value);
      showToast('JSON 数据备份导出成功！');
    } catch (e) {
      showToast('导出 JSON 失败: ' + e.message, 'error');
    }
  };

  const handleImportJson = async (file) => {
    try {
      if (pendingPayments.value.length || savingPayment.value || queueError.value) {
        throw new Error('请先处理本机待同步记录');
      }
      const { data: imported, partial } = await importFromJson(file);
      const { members, familyMembers, insurancePhones } = data.value;
      if (partial) {
        if (!confirm(`仅替换保单列表（${imported.policies.length} 份），保留成员和其他分表。确认继续？`)) return;
        await saveData({ policies: imported.policies, members, familyMembers,
          memberSummary: calcMemberSummary(members, imported.policies) });
        return;
      }
      const changes = { ...imported };
      delete changes.updatedAt;
      delete changes._meta;
      if (!Object.hasOwn(changes, 'insurancePhones')) changes.insurancePhones = insurancePhones;
      const rows = { 成员: changes.members, 成员档案: changes.familyMembers, 保单: changes.policies,
        企业: changes.companies, 车辆: changes.vehicles, 历史: changes.historicalPayments,
        电话: changes.insurancePhones?.phones, 缴费确认: Object.keys(changes.paymentRecords?.confirmations || {}),
        归档: changes.paymentRecords?.archiveRecords };
      const summary = Object.entries(rows).map(([label, items]) =>
        `${label} · ${items?.length || '将清空'}`).join('\n');
      if (confirm(`恢复将覆盖当前资料。请先单独备份附件。\n${summary}\n确认继续？`)) {
        await saveData(changes, true);
      }
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const handleExportIcs = () => {
    try {
      exportToICS(calendarGroups.value.flatMap(group => group.items).filter(item => !item.isVehicle));
      showToast('已导出人身险日历，请在日历应用中导入');
    } catch (e) {
      showToast('导出日历失败: ' + e.message, 'error');
    }
  };

  return {
    paymentEditor, openPaymentEditor, skipTarget, savingPayment, syncPayments,
    togglePaymentConfirm, savePaymentRecordDetail, skipPaymentRecord,
    handleExportJson, handleImportJson, handleExportIcs
  };
}
