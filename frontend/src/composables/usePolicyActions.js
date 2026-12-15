import { ref } from 'vue';
import { getTodayStr, deepClone } from '../utils/helpers.js';
import { insuranceYear } from '../utils/payment-schedule.js';
import { calcMemberSummary } from './useAppData.js';

export function usePolicyActions({ data, saveData, showToast }) {
  const activeModalPolicy = ref(null);
  const activePaymentsPolicy = ref(null);
  const editForm = ref({
    show: false,
    isNew: false,
    data: {}
  });

  const viewPolicyDetail = (pol) => {
    activeModalPolicy.value = pol;
  };

  const viewPolicyPayments = (pol) => {
    activePaymentsPolicy.value = pol;
  };

  const closePolicyPayments = () => {
    activePaymentsPolicy.value = null;
  };

  async function confirmRenewal({ policyId, dueDate, nextEndDate }) {
    const policy = { ...data.value.policies.find(p => p.id === policyId) };
    const message = `确认已为${policy.member}的《${policy.name}》办理续保？\n新保险期为 ${dueDate} 至 ${nextEndDate}。\n沿用现有保费和缴费频次。已过应缴日的期次会按期记账，实际扣款需另行确认。`;
    if (!confirm(message)) return;
    policy.endDate = nextEndDate;
    const start = policy.startDate || policy.coverageDates.split('~')[0].trim();
    policy.coverageDates = `${start}~${nextEndDate}`;
    await savePolicies(data.value.policies.map(p => p.id === policyId ? policy : p));
  }

  const openAddModal = () => {
    const todayStr = getTodayStr();
    const defaultMember = data.value.members?.[0] || '成员';
    editForm.value = {
      show: true,
      isNew: true,
      data: {
        id: Date.now(),
        policyNo: '',
        member: defaultMember,
        applicant: defaultMember,
        isFamilyPolicy: false,
        insuredMembers: [defaultMember],
        premiumSplitMode: 'payer',
        beneficiary: '法定受益人',
        paymentFrequency: '年缴',
        premiumBasis: 'period',
        paymentAccount: '',
        exclusions: '',
        waitingPeriod: '',
        gracePeriod: '60天',
        salesChannel: '',
        attachments: [],
        type: '重疾险+寿险',
        name: '',
        company: '',
        amount: '',
        startDate: todayStr,
        endDate: '终身',
        coveragePeriod: '终身',
        paymentYears: 20,
        paymentMonthDay: todayStr.slice(5),
        premium: 0,
        premiumDetail: '',
        description: '',
        extra: '',
        status: 'active',
        stopYear: null
      }
    };
  };

  const openEditModal = (pol) => {
    const copy = deepClone(pol);
    if (copy.status === 'stopped' && copy.stopYear && !copy.stopDate) copy.stopDate = String(copy.stopYear) + '-12-31';
    if (!copy.startDate && copy.coverageDates) {
      copy.startDate = copy.coverageDates.split('~')[0].trim();
      copy.endDate = copy.coverageDates.split('~')[1]?.trim() || '终身';
    }
    if (!copy.paymentYears) {
      copy.paymentYears = 20;
    }
    if (!copy.coveragePeriod) {
      copy.coveragePeriod = copy.endDate === '终身' ? '终身' : `${copy.paymentYears}年`;
    }
    if (!copy.paymentMonthDay) {
      copy.paymentMonthDay = copy.startDate ? copy.startDate.slice(5) : '01-01';
    }
    if (!copy.applicant) {
      copy.applicant = copy.member;
    }
    if (!copy.beneficiary) {
      copy.beneficiary = '法定受益人';
    }
    if (!copy.paymentFrequency) {
      copy.paymentFrequency = '年缴';
    }
    copy.premiumBasis ??= 'annual';
    if (!copy.attachments) {
      copy.attachments = [];
    }

    // 家庭多人保单字段兼容回填
    copy.isFamilyPolicy = !!copy.isFamilyPolicy;
    copy.insuredMembers = Array.isArray(copy.insuredMembers) && copy.insuredMembers.length > 0
      ? copy.insuredMembers
      : (copy.member ? [copy.member] : []);
    copy.premiumSplitMode = copy.premiumSplitMode || 'payer';

    editForm.value = {
      show: true,
      isNew: false,
      data: copy
    };
  };

  function savePolicies(policies) {
    const { members, familyMembers } = data.value;
    return saveData({ members, familyMembers, policies, memberSummary: calcMemberSummary(members, policies) });
  }

  const savePolicyForm = async () => {
    const p = editForm.value.data;
    if (!p.name) {
      alert('请输入产品名称');
      return;
    }

    // 家庭多人单校验
    if (p.isFamilyPolicy) {
      if (!Array.isArray(p.insuredMembers) || p.insuredMembers.length === 0) {
        alert('家庭多人保单请至少勾选一位参保家属');
        return;
      }
      if (!p.member || !p.insuredMembers.includes(p.member)) {
        p.member = p.insuredMembers[0];
      }
    } else {
      p.insuredMembers = p.member ? [p.member] : [];
    }

    if (!p.startDate) {
      p.startDate = getTodayStr();
    }
    if (!p.endDate) {
      p.endDate = '终身';
    }
    if (!p.paymentMonthDay) {
      p.paymentMonthDay = p.startDate.slice(5);
    }
    const [month, day] = p.paymentMonthDay.split('-').map(Number);
    if (!/^\d{1,2}-\d{1,2}$/.test(p.paymentMonthDay) || month < 1 || month > 12 || day < 1 || day > new Date(2000, month, 0).getDate()) {
      alert('请填写有效的缴费月日，例如 03-29');
      return;
    }
    p.paymentMonthDay = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    p.paymentYears = p.paymentFrequency === '趸交' ? 1 : Number(p.paymentYears);
    if (!Number.isInteger(p.paymentYears) || p.paymentYears < 1 || p.paymentYears > 50) {
      alert('缴费年数须为 1 到 50 的整数');
      return;
    }
    p.period = p.paymentYears > 1 ? `${p.coveragePeriod || '终身'}/${p.paymentYears}年` : `${p.coveragePeriod || '1年'}/1年`;
    p.coverageDates = `${p.startDate}~${p.endDate}`;

    const previous = data.value.policies.find(item => item.id === p.id);
    if (p.status === 'stopped') {
      if (!p.stopDate) {
        if (!confirm('未指定停缴日期，确认以今天为最后缴费日？')) return;
        p.stopDate = getTodayStr();
      }
      p.stopYear = Number(p.stopDate.slice(0, 4));
    } else {
      delete p.stopDate;
      p.stopYear = null;
    }
    if (previous && (previous.paymentFrequency || '年缴') !== p.paymentFrequency) {
      const prefix = `p_${p.id}_`;
      const keys = Object.keys(data.value.paymentRecords.confirmations).filter(key => key.startsWith(prefix));
      if (keys.length) {
        const year = Math.max(...keys.map(k => {
          const [year, month] = k.slice(prefix.length).split('-').map(Number);
          return insuranceYear(previous, year, month);
        })) + 1;
        if (!confirm(`已存在 ${keys.length} 笔确认。新频次将从 ${year} 保单年度生效，之前保留原频次和保费。是否继续？`)) return;
        const history = previous.frequencyHistory || [];
        p.frequencyHistory = history.filter(h => h.before < year);
        p.frequencyHistory.push(history.find(h => h.before === year) || {
          before: year, paymentFrequency: previous.paymentFrequency || '年缴',
          premium: previous.premium, premiumBasis: previous.premiumBasis || 'annual'
        });
      }
    }
    const policies = editForm.value.isNew ? [...data.value.policies, p] :
      data.value.policies.map(item => item.id === p.id ? p : item);
    if (await savePolicies(policies)) editForm.value.show = false;
  };

  const deletePolicy = async (id) => {
    const targetPolicy = (data.value.policies || []).find(p => p.id === id);
    if (!targetPolicy) return;

    if (confirm(`确认删除保单【${targetPolicy.name || '未命名'}】吗？原件将保留，可稍后在附件清理中核对。`)) {
      if (await savePolicies(data.value.policies.filter(p => p.id !== id))) {
        editForm.value.show = false;
        activeModalPolicy.value = null;
      }
    }
  };

  return {
    activeModalPolicy,
    activePaymentsPolicy,
    editForm,
    viewPolicyDetail,
    viewPolicyPayments,
    closePolicyPayments,
    confirmRenewal,
    openAddModal,
    openEditModal,
    savePolicyForm,
    deletePolicy
  };
}
