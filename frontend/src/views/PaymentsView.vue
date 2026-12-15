<template>
  <section class="space-y-4">
    <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-semibold text-lg">缴费台账</h2>
        <button @click="openAddRecordModal" class="bg-sky-700 hover:bg-sky-800 text-white text-sm font-medium rounded-lg px-4 min-h-11">
          <i class="fa-solid fa-plus mr-1"></i>续保 / 补录
        </button>
      </div>
      <div class="flex flex-col lg:flex-row gap-3 lg:items-center">
        <div class="flex p-1 bg-slate-100 rounded-xl gap-1 text-sm">
          <button v-for="tab in statusTabs" :key="tab.value"
            class="min-h-10 flex-1 lg:flex-none lg:px-4 rounded-lg font-medium"
            :aria-pressed="paymentFilterStatus === tab.value"
            :class="paymentFilterStatus === tab.value ? 'bg-white shadow-sm text-sky-800' : 'text-slate-600'"
            @click="paymentFilterStatus = tab.value">
            {{ tab.label }} <span class="text-xs" :class="{ 'text-rose-700': tab.value === 'unpaid' }">{{ tab.count }}</span>
          </button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-2 flex-1">
          <input v-model="paymentSearchQuery" type="search" placeholder="搜索产品、成员或车牌" aria-label="搜索缴费记录"
            class="col-span-2 sm:col-span-1 min-w-0 border border-slate-200 rounded-lg px-3 h-11 text-sm" />
          <select v-model="paymentFilterYear" aria-label="年份" class="min-w-0 border border-slate-200 rounded-lg px-2 h-11 text-sm">
            <option value="">全部年份</option>
            <option v-for="y in paymentAvailableYears" :key="y" :value="y">{{ y }} 年</option>
          </select>
          <select v-model="paymentFilterType" aria-label="险种" class="min-w-0 border border-slate-200 rounded-lg px-2 h-11 text-sm">
            <option value="">全部险种</option>
            <option value="重疾">重疾/寿险</option>
            <option value="医疗">医疗消费</option>
            <option value="意外">意外险</option>
            <option value="车险">车险</option>
            <option value="社保">社保</option>
          </select>
        </div>
      </div>
      <div class="flex items-center gap-2 text-sm overflow-x-auto custom-scrollbar whitespace-nowrap pb-1 [&_button]:min-h-10">
        <!-- 全部对象胶囊 -->
        <button
          @click="clearTargetFilter"
          :class="!selectedTarget ? 'bg-sky-700 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-800'"
          class="px-2.5 py-1 rounded-lg transition-colors flex items-center space-x-1 cursor-pointer shrink-0"
        >
          <span>全部对象</span>
          <span class="text-xs opacity-80">({{ statusRecords.length }})</span>
        </button>

        <!-- 分组1: 家庭成员 (人，单选) -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            v-for="m in displayMembers"
            :key="'m_' + m"
            @click="selectTarget('member', m)"
            :class="isTargetSelected('member', m) ? 'bg-sky-700 text-white font-semibold' : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/90'"
            class="px-2.5 py-1 rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer border border-transparent shrink-0"
          >
            <i class="fa-solid fa-user text-xs" :class="isTargetSelected('member', m) ? 'text-white' : 'text-sky-600'"></i>
            <span>{{ m }}</span>
            <span class="text-xs opacity-75">({{ countScheduleByTarget('member', m) }})</span>
          </button>
        </div>

        <!-- 纵向分隔线 -->
        <div v-if="displayVehicles.length > 0" class="h-4 w-px bg-slate-200 mx-1 shrink-0"></div>

        <!-- 分组2: 车辆资产 (车，仅展示车牌，单选) -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            v-for="v in displayVehicles"
            :key="'v_' + v.plateNo"
            @click="selectTarget('vehicle', v.plateNo)"
            :class="isTargetSelected('vehicle', v.plateNo) ? 'bg-sky-700 text-white font-semibold' : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/90'"
            class="px-2.5 py-1 rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer border border-transparent shrink-0"
            :title="v.model ? `${v.plateNo} (${v.model})` : v.plateNo"
          >
            <i class="fa-solid fa-car text-xs" :class="isTargetSelected('vehicle', v.plateNo) ? 'text-white' : (v.plateType === 'green' ? 'text-emerald-600' : 'text-blue-600')"></i>
            <span class="font-mono font-medium">{{ v.plateNo }}</span>
            <span class="text-xs opacity-75">({{ countScheduleByTarget('vehicle', v.plateNo) }})</span>
          </button>
        </div>

      </div>
      <button v-if="selectedTarget" @click="clearTargetFilter" class="text-sm text-sky-800 py-2">
        {{ selectedTarget.value }}　清除对象筛选 ×
      </button>
      <p v-if="paymentFilterStatus === 'paid'" class="text-xs leading-relaxed text-slate-600">
        “按期记账”根据到期日推算，未核实扣款。车险按录入记账。
      </p>
    </div>

    <!-- 缴费记录数据列表 -->
    <PaymentTable
      :payments="filteredPayments"
      :filter-status="paymentFilterStatus"
      :total-amount="filteredPaymentsTotalAmount"
      @edit-record="openEditRecordModal"
      @toggle-confirm="(item, status) => $emit('toggle-confirm', item, status)"
      @skip-record="confirmSkipRecord"
    />

    <!-- 单期缴费详情编辑 / 新一期续保登记弹窗 -->
    <PaymentRecordModal
      v-if="isRecordModalOpen"
      :is-open="isRecordModalOpen"
      :record="selectedRecordForEdit"
      :confirm-payment="confirmPayment"
      :policies="policies"
      @close="isRecordModalOpen = false"
      @save="handleSaveRecord"
      @skip="handleSkipRecord"
    />
  </section>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { PaymentScheduleEngine } from '../utils/payment-schedule.js';
import PaymentRecordModal from '../components/PaymentRecordModal.vue';
import PaymentTable from '../components/payment/PaymentTable.vue';

const props = defineProps({
  allPaymentSchedule: { type: Array, default: () => [] },
  policies: { type: Array, default: () => [] },
  members: { type: Array, default: () => [] },
  vehicles: { type: Array, default: () => [] },
  paidRecordsCount: { type: Number, default: 0 },
  upcomingCount: { type: Number, default: 0 },
  unpaidRecordsCount: { type: Number, default: 0 },
  defaultFilterStatus: { type: String, default: 'paid' }
});

const emit = defineEmits(['toggle-confirm', 'save-record', 'skip-record']);

const paymentFilterStatus = ref(props.defaultFilterStatus === 'all' ? 'paid' : props.defaultFilterStatus);
const statusTabs = computed(() => {
  const tabs = [
    { value: 'paid', label: '已记账', count: props.paidRecordsCount },
    { value: 'upcoming', label: '待缴', count: props.upcomingCount }
  ];
  if (props.unpaidRecordsCount || paymentFilterStatus.value === 'unpaid') {
    tabs.push({ value: 'unpaid', label: '异常', count: props.unpaidRecordsCount });
  }
  return tabs;
});
const paymentFilterYear = ref('');
watch(paymentFilterStatus, () => { paymentFilterYear.value = ''; });
const paymentFilterType = ref('');
const paymentSearchQuery = ref('');

// 缴费对象单选状态管理 (对象格式为 { type: 'member'|'vehicle', value: 'xxx' }，null 代表全部)
const selectedTarget = ref(null);

const isTargetSelected = (type, val) => {
  return selectedTarget.value?.type === type && selectedTarget.value?.value === val;
};

const selectTarget = (type, val) => {
  if (selectedTarget.value?.type === type && selectedTarget.value?.value === val) {
    selectedTarget.value = null; // 再次点击取消选中恢复全部
  } else {
    selectedTarget.value = { type, value: val };
  }
};

const clearTargetFilter = () => {
  selectedTarget.value = null;
};

// 动态提取家庭成员对象 (结合 props.members 与实际台账去重，绝不硬编码)
const displayMembers = computed(() => {
  const set = new Set(props.members || []);
  (props.allPaymentSchedule || []).forEach(p => {
    if (!p.isVehicle && p.member) set.add(p.member);
  });
  return Array.from(set);
});

// 动态提取爱车对象 (结合 props.vehicles 与实际台账去重，仅展示车牌号，绝不硬编码)
const displayVehicles = computed(() => {
  const map = new Map();
  (props.vehicles || []).forEach(v => {
    if (v.plateNo) {
      map.set(v.plateNo, {
        plateNo: v.plateNo,
        plateType: v.plateType || 'blue',
        model: v.model || ''
      });
    }
  });
  (props.allPaymentSchedule || []).forEach(p => {
    if (p.isVehicle && p.plateNo && !map.has(p.plateNo)) {
      map.set(p.plateNo, {
        plateNo: p.plateNo,
        plateType: p.plateType || 'blue',
        model: p.name || ''
      });
    }
  });
  return Array.from(map.values());
});

const statusRecords = computed(() => props.allPaymentSchedule.filter(item => item.status === paymentFilterStatus.value));

function countScheduleByTarget(type, val) {
  return statusRecords.value.filter(item => {
    if (type === 'vehicle') return item.isVehicle && item.plateNo === val;
    return !item.isVehicle && (item.member === val || (item.isFamilyPolicy && item.insuredMembers.includes(val)));
  }).length;
}

// 弹窗状态管理
const isRecordModalOpen = ref(false);
const selectedRecordForEdit = ref(null);
const confirmPayment = ref(false);

const openAddRecordModal = () => {
  selectedRecordForEdit.value = null;
  confirmPayment.value = false;
  isRecordModalOpen.value = true;
};

const openEditRecordModal = (item, confirm = false) => {
  selectedRecordForEdit.value = item;
  confirmPayment.value = confirm;
  isRecordModalOpen.value = true;
};

const handleSaveRecord = (formData) => {
  emit('save-record', formData);
};

const handleSkipRecord = (item) => {
  emit('skip-record', item);
};

const confirmSkipRecord = (item) => {
  if (!item) return;
  if (confirm(`确认将《${item.name}》(${item.year}年) 标记为断缴并从台账中彻底剔除吗？\n\n剔除后该年份将不再计入家庭保费支出统计，亦不会产生扣款异常提示。`)) {
    emit('skip-record', item);
  }
};

// 年份列表：在预测模式下按正序排列（2026, 2027, 2028...），在已缴模式下按倒序排列（2026, 2025...）
const paymentAvailableYears = computed(() => {
  const list = [...new Set(statusRecords.value.map(item => item.year))];
  if (paymentFilterStatus.value === 'upcoming') {
    return list.sort((a, b) => a - b);
  }
  return list.sort((a, b) => b - a);
});

const filteredPayments = computed(() => {
  return PaymentScheduleEngine.filterSchedule(props.allPaymentSchedule, {
    status: paymentFilterStatus.value,
    year: paymentFilterYear.value,
    type: paymentFilterType.value,
    search: paymentSearchQuery.value,
    selectedTargets: selectedTarget.value ? [selectedTarget.value] : []
  });
});

const filteredPaymentsTotalAmount = computed(() => {
  return filteredPayments.value.reduce((acc, curr) => acc + (Number(curr.premium) || 0), 0);
});
</script>
