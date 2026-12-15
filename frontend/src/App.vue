<template>
  <div class="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
    <div v-if="loadError" class="m-auto p-6 text-center text-slate-700">
      <p>{{ loadError }}</p>
      <button class="mt-4 px-4 py-2 rounded-lg bg-sky-700 text-white" @click="initialize">重新连接</button>
    </div>
    <!-- 0. 访问安全保护遮罩层 (全屏拦截未认证访问) -->
    <AuthLock
      v-else-if="authState?.required && !authState?.authenticated"
      :auth-state="authState"
      @login="handleLogin"
    />

    <!-- 1. 认证通过或免密系统视图主体 -->
    <template v-else-if="isSystemUnlocked && meta">
      <!-- 顶部全局导航栏 -->
      <HeaderNav
        :tabs="tabs"
        :current-tab="currentTab"
        :is-api-connected="isApiConnected"
        :saving="saving || savingPayment"
        :auth-state="authState"
        :member-count="(data.members || []).length"
        :covered-member-count="coveredMembersCount"
        :is-all-covered="isAllCovered"
        :active-policy-count="activePolicies.length"
        :vehicle-count="(data.vehicles || []).length"
        :company-count="(data.companies || []).length"
        :ai-configured="aiSettings?.isConfigured"
        @update:current-tab="currentTab = $event"
        @open-phones="showPhoneModal = true"
        @open-members="(tab) => openMemberModal(tab === 'companies' ? 'companies' : 'members')"
        @open-companies="openMemberModal('companies')"
        @open-cleaner="showCleanerModal = true"
        @open-ai-settings="showAiModal = true"
        @export-json="handleExportJson"
        @export-ics="handleExportIcs"
        @import-json="handleImportJson"
        @logout="lockApp"
      />

      <div v-if="meta.issues.length" class="bg-amber-50 text-amber-900 p-3 text-sm">
        数据只读，请恢复以下文件后重新加载。{{ meta.issues.join('、') }}
      </div>
      <div v-if="queueError || pendingPayments.length" class="bg-amber-50 text-amber-900 p-3 text-sm">
        {{ queueError || `本机有 ${pendingPayments.length} 笔缴费待核对，未自动同步` }}
        <button v-if="!queueError" class="ml-3 underline" @click="syncPayments">核对并同步</button>
        <button class="ml-3 underline" @click="exportQueue">导出暂存副本</button>
        <button class="ml-3 underline" @click="discardQueue">丢弃本机暂存</button>
      </div>

      <!-- 主视图路由容器 -->
      <main class="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8">
        <!-- Tab 1: 保障总览 -->
        <DashboardView
          v-if="currentTab === 'dashboard'"
          :unpaid-count="unpaidCount"
          :unpaid-amount="unpaidAmount"
          :today="getTodayStr(today)"
          :near-due-count="nearDueCount"
          :near-due-amount="nearDueAmount"
          :near-renewals="nearRenewals"
          :upcoming-count="upcomingCount"
          :upcoming-amount="upcomingAmount"
          :active-annual-premium="activeAnnualPremium"
          :total-annual-premium="totalAnnualPremium"
          :life-annual-premium="lifeAnnualPremium"
          :vehicle-annual-premium="vehicleAnnualPremium"
          :active-vehicles-count="activeVehiclesCount"
          :vehicles="data.vehicles || []"
          :vehicles-expiring-count="vehiclesExpiringCount"
          :total-paid-amount="totalPaidAmount"
          :paid-records-count="paidRecordsCount"
          :life-total-paid-amount="lifeTotalPaidAmount"
          :vehicle-total-paid-amount="vehicleTotalPaidAmount"
          :life-paid-records-count="lifePaidRecordsCount"
          :vehicle-paid-records-count="vehiclePaidRecordsCount"
          :active-policies="activePolicies"
          :stopped-policies="stoppedPolicies"
          :members="data.members || []"
          :covered-member-count="coveredMembersCount"
          :is-all-covered="isAllCovered"
          :member-summary="memberSummary"
          :all-payment-schedule="allPaymentSchedule"
          :all-policies="data.policies || []"
          @navigate-to-payments="navigateToPayments"
          @navigate-to-calendar="openNearCalendar"
          @navigate-to-pending-payments="navigateToPayments('upcoming')"
          @navigate-to-vehicles="navigateToVehicles"
          @select-member-filter="selectMemberFilter"
          @open-members="openMemberModal('members')"
        />

        <!-- Tab 2: 保单列表管理 -->
        <PoliciesView
          v-else-if="currentTab === 'policies'"
          :policies="data.policies || []"
          :members="data.members || []"
          :active-count="activePolicies.length"
          :stopped-count="stoppedPolicies.length"
          :initial-member-filter="policyFilterMember"
          @open-add-modal="openAddModal"
          @open-edit-modal="openEditModal"
          @view-policy-detail="viewPolicyDetail"
          @view-policy-payments="viewPolicyPayments"
          @open-members="openMemberModal('members')"
        />

        <!-- Tab 3: 车辆资产与车险专区 -->
        <VehiclesView
          v-else-if="currentTab === 'vehicles'"
          :vehicles="data.vehicles || []"
          :members="data.members || []"
          :companies="data.companies || []"
          :phone-config="phoneConfig"
          :initial-filter-status="vehicleInitialFilterStatus"
          :today="getTodayStr(today)"
          :ai-settings="aiSettings"
          :save-vehicles="handleSaveVehicles"
          @open-companies="openMemberModal('companies')"
          @view-company="openMemberModal('companies', $event)"
          @open-ai-settings="showAiModal = true"
        />

        <!-- Tab 4: 历年缴费台账与支出流水 -->
        <PaymentsView
          v-else-if="currentTab === 'payments'"
          :all-payment-schedule="ledgerRows"
          :pending-count="pendingPayments.length"
          :saving="saving || savingPayment"
          :current-year="today.getFullYear()"
          :members="data.members || []"
          :vehicles="data.vehicles || []"
          :default-filter-status="paymentInitialFilterStatus"
          @sync="syncPayments"
          @toggle-confirm="togglePaymentConfirm"
          @add-record="openPaymentEditor()"
          @renew="confirmRenewal"
          @edit-record="openPaymentEditor"
          @skip-record="skipTarget = $event"
        />

        <!-- Tab 5: 缴费日历 -->
        <CalendarView
          v-else-if="currentTab === 'calendar'"
          :calendar-groups="calendarGroups"
          :near="nearCalendar"
          @show-year="nearCalendar = false"
          @export-ics="handleExportIcs"
        />

        <!-- Tab 6: 就医应急卡 -->
        <EmergencyView
          v-else-if="currentTab === 'emergency'"
          :members="data.members || []"
          :active-policies="activePolicies"
          :default-member="data.members?.[0] || ''"
          :phone-config="phoneConfig"
          @open-phones="showPhoneModal = true"
        />
      </main>

      <!-- 全局浮动操作提示与 Toast -->
      <ToastAlert :toast="toast" @close="toast.show = false" />

      <!-- 保单详情查看模态框 -->
      <PolicyDetailModal
        :policy="activeModalPolicy"
        :phone-config="phoneConfig"
        @close="activeModalPolicy = null"
        @view-payments="viewPolicyPayments"
      />

      <!-- 保单专属缴费流水与排期台账模态框 -->
      <PolicyPaymentsModal
        :policy="activePaymentsPolicy"
        :inert="saving || savingPayment || undefined"
        :all-payment-schedule="allPaymentSchedule"
        :renewal="renewals.find(item => item.policyId === activePaymentsPolicy?.id)"
        @renew="confirmRenewal"
        @close="closePolicyPayments"
        @toggle-confirm="togglePaymentConfirm"
        @add-record="openPaymentEditor(null, false, activePaymentsPolicy)"
        @edit-record="openPaymentEditor"
        @skip-record="skipTarget = $event"
        @navigate-to-ledger="handleNavigateToLedger"
      />

      <PaymentRecordModal
        v-if="paymentEditor"
        v-bind="paymentEditor"
        :saving="saving || savingPayment"
        :policies="data.policies"
        :schedule="ledgerRows"
        @renew="confirmRenewal"
        @close="paymentEditor = null"
        @save="savePaymentRecordDetail"
        @skip="skipTarget = $event"
      />

      <PaymentSkipDialog
        v-if="skipTarget"
        :item="skipTarget"
        :saving="saving || savingPayment"
        @close="skipTarget = null"
        @confirm="skipPaymentRecord"
      />

      <!-- 保单录入与编辑模态框 -->
      <PolicyEditModal
        :show="editForm.show"
        :is-new="editForm.isNew"
        :form-data="editForm.data"
        :members="data.members || []"
        @update:show="editForm.show = $event"
        @save="savePolicyForm"
        @delete="deletePolicy"
      />

      <!-- 孤儿附件智能扫描与清理模态框 -->
      <AttachmentCleanerModal
        :show="showCleanerModal"
        @update:show="showCleanerModal = $event"
        @toast="showToast"
      />

      <!-- 保险机构官方客服专线与报案电话配置模态框 -->
      <InsurancePhoneModal
        :show="showPhoneModal"
        :phone-config="phoneConfig"
        @update:show="showPhoneModal = $event"
        :save-phones="handleSavePhones"
      />

      <!-- 家庭成员与企业主体综合配置模态框 -->
      <MemberManagementModal
        :show="showMemberModal"
        :initial-tab="memberModalTab"
        :initial-focus-company="memberModalFocusCompany"
        :members="data.members || []"
        :family-members="data.familyMembers || []"
        :policies="data.policies || []"
        :vehicles="data.vehicles || []"
        :companies="data.companies || []"
        :member-summary="memberSummary"
        @update:show="showMemberModal = $event"
        :save-members="handleUpdateMembers"
        :save-companies="handleUpdateCompanies"
        @toast="showToast"
      />

      <!-- AI 识单引擎配置模态框 -->
      <AiSettingsModal
        :show="showAiModal"
        @update:show="showAiModal = $event"
        @saved="handleAiSettingsSaved"
      />

      <!-- 附件（PDF / 图片）当前界面预览与下载弹窗 -->
      <AttachmentPreviewModal />

      <!-- 移动端专用吸底 TabBar -->
      <MobileTabBar
        :current-tab="currentTab"
        :unpaid-count="unpaidCount"
        :vehicles-expiring-count="vehiclesExpiringCount"
        @update:current-tab="currentTab = $event"
        @open-phones="showPhoneModal = true"
        @open-members="openMemberModal('members')"
        @open-companies="openMemberModal('companies')"
        @export-ics="handleExportIcs"
      />
    </template>

    <!-- 2. 系统就绪加载中兜底骨架（避免未命中分支导致的空白） -->
    <div v-else class="flex-1 flex flex-col items-center justify-center py-32 text-slate-400">
      <div class="w-9 h-9 border-4 border-sky-500/20 border-t-sky-600 rounded-full animate-spin mb-3"></div>
      <p class="text-xs font-medium text-slate-500">正在载入家庭保险资产...</p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { downloadFile, getTodayStr } from './utils/helpers.js';
import { AppApi } from './api/index.js';
import { getActivePolicy, needsRenewal } from './utils/vehicle-helpers.js';
import { PaymentScheduleEngine, annualPremium, coverageStatus, policyAtYear } from './utils/payment-schedule.js';

// 组合式函数引入
import { useAppData, calcMemberSummary } from './composables/useAppData.js';
import { useAuth } from './composables/useAuth.js';
import { usePolicyActions } from './composables/usePolicyActions.js';
import { usePaymentActions } from './composables/usePaymentActions.js';
import { closeAttachmentPreview } from './composables/useAttachmentPreview.js';

// 组件引入
import HeaderNav from './components/HeaderNav.vue';
import MobileTabBar from './components/MobileTabBar.vue';
import AuthLock from './components/AuthLock.vue';
import ToastAlert from './components/ToastAlert.vue';
import PolicyDetailModal from './components/PolicyDetailModal.vue';
import PolicyEditModal from './components/PolicyEditModal.vue';
import PaymentRecordModal from './components/PaymentRecordModal.vue';
import PaymentSkipDialog from './components/payment/PaymentSkipDialog.vue';
import PolicyPaymentsModal from './components/policy/PolicyPaymentsModal.vue';
import AttachmentCleanerModal from './components/AttachmentCleanerModal.vue';
import InsurancePhoneModal from './components/InsurancePhoneModal.vue';
import MemberManagementModal from './components/MemberManagementModal.vue';
import AiSettingsModal from './components/AiSettingsModal.vue';
import AttachmentPreviewModal from './components/AttachmentPreviewModal.vue';

// 视图引入
import DashboardView from './views/DashboardView.vue';
import PoliciesView from './views/PoliciesView.vue';
import CalendarView from './views/CalendarView.vue';
import EmergencyView from './views/EmergencyView.vue';
import PaymentsView from './views/PaymentsView.vue';
import VehiclesView from './views/VehiclesView.vue';

// 1. 全局交互与弹窗挂载状态
const currentTab = ref('dashboard');
const nearCalendar = ref(false);
watch(currentTab, tab => { if (tab !== 'calendar') nearCalendar.value = false; });
watch(currentTab, () => window.scrollTo(0, 0), { flush: 'post' });
const showCleanerModal = ref(false);
const showPhoneModal = ref(false);
const showMemberModal = ref(false);
const showAiModal = ref(false);
const memberModalTab = ref('members');
const memberModalFocusCompany = ref('');
const policyFilterMember = ref('');
const paymentInitialFilterStatus = ref('paid');
const vehicleInitialFilterStatus = ref('all');

function navigateToVehicles(status = 'all') {
  vehicleInitialFilterStatus.value = status;
  currentTab.value = 'vehicles';
}

// 2. 核心数据持久化与通用操作
const {
  data,
  isApiConnected,
  saving,
  pendingPayments, meta, loadError, queueError,
  toast,
  phoneConfig,
  aiSettings,
  refreshAiSettings,
  showToast,
  clearSensitiveData,
  loadData,
  saveData,
  handleSavePhones,
  handleSaveVehicles,
  handleUpdateCompanies,
  handleUpdateMembers
} = useAppData();

function handleAiSettingsSaved() {
  refreshAiSettings();
  showToast('识单设置已保存');
}

// 3. 全局鉴权管理与安全拦截
const {
  authReady,
  authState,
  isSystemUnlocked,
  checkAuth,
  handleLogin,
  handleLogout
} = useAuth({
  onLoginSuccess: loadData,
  onSecurityClear: () => {
    clearSensitiveData();
    closeAttachmentPreview();
    activeModalPolicy.value = null;
    activePaymentsPolicy.value = null;
    paymentEditor.value = null;
    skipTarget.value = null;
    editForm.value = { show: false, isNew: false, data: {} };
    showCleanerModal.value = false;
    showPhoneModal.value = false;
    showMemberModal.value = false;
    showAiModal.value = false;
    memberModalTab.value = 'members';
    memberModalFocusCompany.value = '';
  },
  showToast
});

// 4. 计算属性层
const activePolicies = computed(() => (data.value.policies || []).filter(p => p.status === 'active' && coverageStatus(p, getTodayStr(today.value)) === '在保'));
const stoppedPolicies = computed(() => (data.value.policies || []).filter(p => p.status === 'stopped'));

const coveredMembersCount = computed(() => {
  const set = new Set();
  activePolicies.value.forEach(p => {
    const insured = p.isFamilyPolicy && Array.isArray(p.insuredMembers) && p.insuredMembers.length ? p.insuredMembers : [p.member];
    insured.forEach(name => set.add(name));
  });
  return (data.value.members || []).filter(name => set.has(name)).length;
});

const isAllCovered = computed(() => {
  const total = data.value.members ? data.value.members.length : 0;
  return total > 0 && coveredMembersCount.value >= total;
});

const today = ref(new Date());
let midnightTimer;
function refreshDay() {
  const now = new Date();
  today.value = now;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  midnightTimer = setTimeout(refreshDay, tomorrow - now);
}
onMounted(refreshDay);
onUnmounted(() => clearTimeout(midnightTimer));

const ledgerRows = computed(() => PaymentScheduleEngine.generateSchedule(
  data.value.policies, data.value.paymentRecords, today.value, data.value.vehicles, { includeSkipped: true, includeRenewals: true }
));
const renewals = computed(() => ledgerRows.value.filter(row => row.status === 'renewal').reverse());
const nearRenewals = computed(() => renewals.value.filter(row => row.diffDays <= 30));
const allPaymentSchedule = computed(() => ledgerRows.value.filter(row => row.status !== 'skipped' && row.status !== 'renewal'));
function openNearCalendar() {
  nearCalendar.value = true;
  currentTab.value = 'calendar';
}
const calendarGroups = computed(() => nearCalendar.value
  ? PaymentScheduleEngine.groupByMonth(nearDueRecords.value)
  : PaymentScheduleEngine.groupByMonth(allPaymentSchedule.value, today.value.getFullYear()));
// 年度预算按在缴保单的约定年费计算，单期实缴调整只计入台账和支出趋势。
const annualPolicies = computed(() => {
  const ids = new Set(ledgerRows.value
    .filter(row => row.status !== 'skipped' && row.year === today.value.getFullYear() && !row.isVehicle && !row.isArchive && !row.isSupplement)
    .map(row => row.policyId));
  return activePolicies.value.filter(policy => ids.has(policy.id))
    .map(policy => policyAtYear(policy, today.value.getFullYear()));
});
const lifeAnnualPremium = computed(() => annualPolicies.value.reduce((sum, policy) => sum + annualPremium(policy), 0));
const memberSummary = computed(() => calcMemberSummary(data.value.members, annualPolicies.value));

const insuredVehicles = computed(() => (data.value.vehicles || []).map(v => getActivePolicy(v, getTodayStr(today.value))).filter(Boolean));
const vehicleAnnualPremium = computed(() =>
  insuredVehicles.value.reduce((sum, policy) => sum + policy.totalPremium, 0)
);
const activeVehiclesCount = computed(() => insuredVehicles.value.length);

// 全家年度保费总支出（双轨汇总）
const totalAnnualPremium = computed(() => {
  return lifeAnnualPremium.value + vehicleAnnualPremium.value;
});

// 兼容老调用
const activeAnnualPremium = computed(() => totalAnnualPremium.value);

// 1. 扣费异常记录 (用户手动标记扣费失败)
const unpaidRecords = computed(() => allPaymentSchedule.value.filter(s => s.status === 'unpaid'));
const unpaidCount = computed(() => unpaidRecords.value.length);
const unpaidAmount = computed(() => unpaidRecords.value.reduce((sum, s) => sum + s.premium, 0));

// 2. 近30天即将自动代扣保费
const nearDueRecords = computed(() => allPaymentSchedule.value.filter(s => s.isNearUpcoming));
const nearDueCount = computed(() => nearDueRecords.value.length);
const nearDueAmount = computed(() => nearDueRecords.value.reduce((sum, s) => sum + s.premium, 0));

// 3. 已缴流水（包含已到期自动流转与车险实缴）
const paidRecords = computed(() => allPaymentSchedule.value.filter(s => s.status === 'paid'));
const paidRecordsCount = computed(() => paidRecords.value.length);
const totalPaidAmount = computed(() => paidRecords.value.reduce((sum, s) => sum + s.premium, 0));

// 细分人身险与车险实缴
const lifePaidRecords = computed(() => paidRecords.value.filter(s => !s.isVehicle));
const lifeTotalPaidAmount = computed(() => lifePaidRecords.value.reduce((sum, s) => sum + s.premium, 0));
const lifePaidRecordsCount = computed(() => lifePaidRecords.value.length);

const vehiclePaidRecords = computed(() => paidRecords.value.filter(s => s.isVehicle));
const vehicleTotalPaidAmount = computed(() => vehiclePaidRecords.value.reduce((sum, s) => sum + s.premium, 0));
const vehiclePaidRecordsCount = computed(() => vehiclePaidRecords.value.length);

// 4. 未来全部未到期预测
const upcomingRecords = computed(() => allPaymentSchedule.value.filter(s => s.status === 'upcoming'));
const upcomingCount = computed(() => upcomingRecords.value.length);
const upcomingAmount = computed(() => upcomingRecords.value.reduce((sum, s) => sum + s.premium, 0));

// 兼容老字段
const pendingDueCount = unpaidCount;
const pendingDueAmount = unpaidAmount;

const vehiclesExpiringCount = computed(() => (data.value.vehicles || []).filter(v => needsRenewal(v, getTodayStr(today.value))).length);

const tabs = computed(() => [
  { id: 'dashboard', name: '保障总览', icon: 'fa-solid fa-chart-pie' },
  { id: 'policies', name: '保单管理', icon: 'fa-solid fa-file-shield' },
  {
    id: 'vehicles',
    name: '爱车与车险',
    icon: 'fa-solid fa-car',
    badge: vehiclesExpiringCount.value > 0
      ? `${vehiclesExpiringCount.value} 辆需续保`
      : (data.value.vehicles && data.value.vehicles.length > 0 ? `${data.value.vehicles.length} 辆` : null),
    badgeClass: vehiclesExpiringCount.value > 0
      ? 'bg-amber-500 text-white font-bold'
      : 'bg-slate-100 text-slate-600'
  },
  {
    id: 'payments',
    name: '缴费台账',
    icon: 'fa-solid fa-receipt',
    badge: unpaidCount.value > 0 ? `${unpaidCount.value} 笔异常` : null,
    badgeClass: 'bg-rose-500 text-white font-bold'
  },
  { id: 'calendar', name: '缴费日历', icon: 'fa-solid fa-calendar-days' },
  { id: 'emergency', name: '就医应急卡', icon: 'fa-solid fa-kit-medical' }
]);

// 5. 保单行为管理
const {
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
} = usePolicyActions({ data, saveData, showToast });

// 6. 缴费核销与备份导入导出
const {
  togglePaymentConfirm,
  paymentEditor, openPaymentEditor, savingPayment, syncPayments,
  savePaymentRecordDetail,
  skipTarget, skipPaymentRecord,
  handleExportJson,
  handleImportJson,
  handleExportIcs
} = usePaymentActions({ data, meta, queueError, saving, calendarGroups, pendingPayments, isApiConnected, saveData, showToast });

function lockApp() {
  handleLogout();
}

function exportQueue() {
  const copy = pendingPayments.value.length ? JSON.stringify(pendingPayments.value, null, 2) : AppApi.queuedCopy();
  if (copy) downloadFile(copy, 'pending-payments.json', 'application/json');
}

function discardQueue() {
  const copy = AppApi.queuedCopy();
  if (savingPayment.value || !confirm('确认永久丢弃本机尚未同步的缴费记录？建议先导出副本。')) return;
  try {
    AppApi.discardQueue(copy);
    void loadData();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// 页面导航与筛选交互
const selectMemberFilter = (m) => {
  policyFilterMember.value = m;
  currentTab.value = 'policies';
};

const navigateToPayments = (status = 'paid') => {
  currentTab.value = 'payments';
  paymentInitialFilterStatus.value = status;
};

const handleNavigateToLedger = (pol) => {
  navigateToPayments('all');
};

const navigateToPendingPayments = () => {
  navigateToPayments('upcoming');
};

const openMemberModal = (tab = 'members', focusCompany = '') => {
  memberModalTab.value = tab;
  memberModalFocusCompany.value = focusCompany;
  showMemberModal.value = true;
};

// 7. 初始化生命周期
onMounted(initialize);
async function initialize() {
  authReady.value = false;
  clearSensitiveData();
  loadError.value = '';
  try {
    const auth = await checkAuth();
    if (!auth.authRequired || auth.authenticated) {
      await loadData();
    } else {
      clearSensitiveData();
    }
  } catch (e) {
    loadError.value = '无法确认访问权限，家庭资料已隐藏。请检查网络或服务状态。';
  } finally {
    authReady.value = true;
  }
}
</script>
