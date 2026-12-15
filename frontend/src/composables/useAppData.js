import { ref } from 'vue';
import { annualPremium, extractVehicleInsuranceRecords } from '../utils/payment-schedule.js';
import { AppApi } from '../api/index.js';
import { deepClone, DEFAULT_PHONE_CONFIG } from '../utils/helpers.js';

/**
 * 计算家庭成员的年度在保保费预算（支持单人保单与家庭多人保单分摊模式）
 */
export function calcMemberSummary(members = [], policies = []) {
  const newSummary = {};
  (members || []).forEach(m => {
    let prem = 0;
    (policies || []).filter(p => p && p.status === 'active').forEach(p => {
      if (p.isFamilyPolicy && Array.isArray(p.insuredMembers) && p.insuredMembers.length > 0) {
        if (p.premiumSplitMode === 'equal') {
          // 均摊模式：该成员在被保人列表中则均摊保费
          if (p.insuredMembers.includes(m)) {
            prem += annualPremium(p) / p.insuredMembers.length;
          }
        } else {
          // payer 模式：全额计入主被保人
          if (p.member === m) {
            prem += annualPremium(p);
          }
        }
      } else {
        // 普通单人保单
        if (p.member === m) {
          prem += annualPremium(p);
        }
      }
    });
    newSummary[m] = Math.round(prem * 100) / 100;
  });
  return newSummary;
}

export function createInitialData() {
  return {
    updatedAt: '',
    members: [],
    memberSummary: {},
    familyMembers: [],
    policies: [],
    vehicles: [],
    companies: [],
    paymentRecords: {
      updatedAt: '',
      confirmations: {},
      archiveRecords: []
    }
  };
}

// 模块级单例状态：保证组件 HMR 热重载时内存中保单与爱车数据不丢失
const data = ref(createInitialData());
const isApiConnected = ref(false);
const saving = ref(false);
const meta = ref(null);
const loadError = ref('');
const queueError = ref('');
const pendingPayments = ref([]);
const toast = ref({ show: false, message: '', type: 'success' });
const phoneConfig = ref(deepClone(DEFAULT_PHONE_CONFIG));
const aiSettings = ref({
  enabled: false,
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  apiKey: '',
  model: 'qwen-plus',
  hasApiKey: false,
  isConfigured: false
});

let toastTimer = null;
const showToast = (msg, type = 'success') => {
  toast.value = { show: true, message: msg, type };
  if (toastTimer) clearTimeout(toastTimer);
  if (type === 'error') return;
  toastTimer = setTimeout(() => {
    toast.value.show = false;
  }, 3500);
};

const clearSensitiveData = () => {
  meta.value = null;
  queueError.value = '';
  isApiConnected.value = false;
  data.value = createInitialData();
  pendingPayments.value = [];
  phoneConfig.value = deepClone(DEFAULT_PHONE_CONFIG);
  AppApi.clearLocalCache();
};

export function applyPaymentChange(data, { key, oldKey, record }) {
  const payments = data.paymentRecords ??= { archiveRecords: [] };
  const confirmations = payments.confirmations ??= {};
  if (oldKey && oldKey !== key) delete confirmations[oldKey];
  confirmations[key] = record;
}

export function useAppData() {

  async function loadData() {
    clearSensitiveData();
    loadError.value = '';
    try {
      const { _meta, ...loaded } = await AppApi.loadData();
      if (!_meta?.dataset || !_meta.versions) throw new Error('需要新版后端，请升级服务并刷新');
      if (!loaded.familyMembers?.length) {
        loaded.familyMembers = loaded.members.map((name, i) => ({
          id: `m_${Date.now()}_${i}`, name, relation: i ? '家庭成员' : '本人',
          hasSocialSecurity: true
        }));
      }
      const phones = loaded.insurancePhones || await AppApi.loadInsurancePhones();
      phoneConfig.value = phones;
      data.value = loaded;
      meta.value = _meta;
      isApiConnected.value = true;
    } catch (error) {
      if (error.status !== 401) loadError.value = `读取资料失败，已暂停写入。${error.message}`;
      return;
    }
    if (meta.value.issues.length) {
      showToast(`以下文件读取失败，仅可查看，请先恢复备份。${meta.value.issues.join('、')}`, 'error');
      return;
    }
    void refreshAiSettings();
    const current = meta.value;
    try {
      const pending = await AppApi.openQueue(current.dataset);
      if (current !== meta.value) return;
      pendingPayments.value = pending;
      if (pending.length) showToast(`本机有 ${pending.length} 笔待同步缴费，请在台账核对后手动同步`, 'info');
    } catch (error) {
      if (current === meta.value) queueError.value = error.message;
    }
  }

  async function saveData(changes, restore = false) {
    const base = meta.value;
    if (!base || base.issues.length || saving.value) {
      showToast('正在保存或资料不可写，请核对后重试', 'error');
      return false;
    }
    if ((restore || changes.paymentRecords) && (queueError.value || pendingPayments.value.length)) {
      showToast('请先处理本机待同步记录，再变更缴费表或恢复数据', 'error');
      return false;
    }
    saving.value = true;
    try {
      const snapshot = deepClone(changes);
      const result = await AppApi.saveData(snapshot, base, restore);
      if (base !== meta.value) return false;
      if (restore) {
        await loadData();
        if (!meta.value) return false;
      } else {
        Object.assign(base.versions, result.versions);
        Object.assign(data.value, snapshot);
        if (snapshot.insurancePhones) phoneConfig.value = snapshot.insurancePhones;
      }
      showToast(restore ? '备份已恢复' : '已保存');
      isApiConnected.value = true;
      return true;
    } catch (error) {
      if (error.status !== 401) {
        showToast(error instanceof TypeError ? '未收到保存确认，请保留草稿并联网核对' : error.message, 'error');
      }
      return false;
    } finally {
      saving.value = false;
    }
  }

  function handleSavePhones(insurancePhones) {
    return saveData({ insurancePhones });
  }

  function handleSaveVehicles(vehicles) {
    const changes = { vehicles };
    const old = data.value.paymentRecords;
    const confirmations = { ...old.confirmations };
    for (const previous of data.value.vehicles) {
      const next = vehicles.find(v => v.id === previous.id);
      if (next && JSON.stringify(next) === JSON.stringify(previous)) continue;
      const records = extractVehicleInsuranceRecords(previous);
      for (const year of new Set(records.map(r => r.year))) {
        const legacy = `v_${previous.id}_${year}`;
        if (!confirmations[legacy]) continue;
        const options = records.filter(r => r.year === year);
        let target = options[0];
        if (options.length > 1) {
          const choices = options.map((r, i) => `${i + 1}. ${r.startDate} ${r.company} ¥${r.totalPremium}`);
          const selected = prompt(`请确认 ${previous.plateNo} ${year} 年旧缴费对应的原保单序号。取消将停止保存。\n${choices.join('\n')}`);
          target = options[Number(selected) - 1];
          if (!target) return false;
        }
        const key = `v_${previous.id}_rec_${target.id}`;
        if (confirmations[key]) {
          showToast('同一车险已有新旧两笔确认，请先核对记录', 'error');
          return false;
        }
        confirmations[key] = { ...confirmations[legacy], sourceRecordId: target.id };
        delete confirmations[legacy];
        changes.paymentRecords = { ...old, confirmations };
      }
    }
    return saveData(changes);
  }

  function handleUpdateCompanies(companies) {
    const vehicles = deepClone(data.value.vehicles);
    for (const v of vehicles) {
      if (!v.isCompany && !v.companyName && v.companyId == null) continue;
      const matches = data.value.companies.filter(c => v.companyId != null ? c.id === v.companyId : c.name === (v.companyName || v.owner));
      if (matches.length > 1 || (matches.length && matches[0].id == null)) {
        showToast('车辆关联企业重名或缺少 ID，请先核对归属', 'error');
        return false;
      }
      if (!matches.length) continue;
      const company = companies.find(c => c.id === matches[0].id);
      if (!company) {
        showToast('请先转移企业关联车辆', 'error');
        return false;
      }
      v.companyId = company.id;
      v.companyName = company.name;
      if (v.isCompany) v.owner = company.name;
    }
    return saveData({ companies, vehicles });
  }

  function handleUpdateMembers(familyMembers, rename) {
    const members = familyMembers.map(m => m.name);
    const policies = deepClone(data.value.policies);
    const changes = { familyMembers, members, policies };
    if (rename) {
      const replace = name => name === rename.oldName ? rename.newName : name;
      for (const p of policies) {
        p.member = replace(p.member);
        p.applicant = replace(p.applicant);
        if (p.insuredMembers) p.insuredMembers = p.insuredMembers.map(replace);
      }
      changes.vehicles = data.value.vehicles.map(v => ({
        ...v, owner: v.isCompany ? v.owner : replace(v.owner), driver: replace(v.driver)
      }));
    }
    changes.memberSummary = calcMemberSummary(members, policies);
    return saveData(changes);
  }

  async function refreshAiSettings() {
    try {
      const settings = await AppApi.getAiSettings();
      if (meta.value) aiSettings.value = settings;
    } catch (error) {
      if (error.status !== 401) showToast('无法读取识单设置', 'error');
    }
  }

  return {
    data, meta, loadError, queueError, isApiConnected, saving, pendingPayments, toast,
    phoneConfig, aiSettings, refreshAiSettings, showToast, clearSensitiveData, loadData, saveData,
    handleSavePhones, handleSaveVehicles, handleUpdateCompanies, handleUpdateMembers
  };
}
