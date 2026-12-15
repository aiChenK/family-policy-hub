<template>
  <section class="space-y-4">
    <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-semibold text-base sm:text-lg">缴费台账</h2>
        <div class="flex items-center gap-2 text-sm font-medium">
          <button :disabled="saving" @click="$emit('add-record')" class="bg-sky-700 hover:bg-sky-800 text-white rounded-lg px-3 sm:px-4 min-h-11">
            <i class="fa-solid fa-plus mr-1"></i>补录缴费
          </button>
          <div ref="moreMenu" class="relative" @keydown.esc="closeMenu">
            <button ref="moreButton" type="button" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen"
              class="min-h-11 rounded-lg border px-2.5 sm:px-3"
              :class="menuOpen || paymentFilterStatus === 'skipped' ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'">
              更多 <i class="fa-solid fa-chevron-down text-xs" aria-hidden="true"></i>
            </button>
            <div v-if="menuOpen" class="absolute right-0 top-full mt-1 z-30 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
              <button type="button" @click="paymentFilterStatus = 'skipped'; closeMenu()"
                class="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-slate-700 hover:bg-slate-50">
                已忽略的记录 <span class="text-xs tabular-nums text-slate-500">{{ statusCounts.skipped }} 笔</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <div v-if="pendingCount" class="flex flex-wrap justify-between items-center gap-2 rounded-xl bg-amber-50 px-3 text-sm text-amber-900">
        <span>本机暂存 {{ pendingCount }} 次修改，尚未同步。锁定前请先同步。</span>
        <button :disabled="saving" @click="$emit('sync')" class="font-semibold min-h-11 px-2">立即同步</button>
      </div>
      <div class="flex flex-col xl:flex-row gap-3 xl:items-center">
        <div class="grid grid-cols-4 sm:flex p-1 bg-slate-100 rounded-xl gap-1 text-sm">
          <button v-for="tab in statusTabs" :key="tab.value"
            class="min-h-10 flex-1 lg:flex-none lg:px-3 rounded-lg font-medium text-xs sm:text-sm"
            :aria-pressed="paymentFilterStatus === tab.value"
            :class="paymentFilterStatus === tab.value ? 'bg-white shadow-sm text-sky-800' : 'text-slate-600'"
            @click="paymentFilterStatus = tab.value">
            {{ tab.label }} <span class="block sm:inline text-xs" :class="{ 'text-rose-700': tab.value === 'unpaid' }">{{ statusCounts[tab.value] }}</span>
          </button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-2 flex-1">
          <input v-model="paymentSearchQuery" type="search" placeholder="搜索产品、成员或车牌" aria-label="搜索缴费记录"
            class="col-span-2 sm:col-span-1 min-w-0 border border-slate-200 rounded-lg px-3 h-11 text-sm" />
          <select v-model="paymentFilterYear" @change="dueRange = 'all'" aria-label="年份" class="min-w-0 border border-slate-200 rounded-lg px-2 h-11 text-sm">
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
      <div v-if="paymentFilterStatus === 'paid'" class="grid grid-cols-3 gap-1.5 sm:gap-3" aria-label="记账方式">
        <button v-for="group in paidGroups" :key="group.value" :aria-pressed="paidMode === group.value"
          @click="paidMode = group.value"
          class="rounded-xl border text-left p-2 sm:p-3 min-w-0"
          :class="paidMode === group.value ? 'bg-sky-50 border-sky-600 text-sky-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'">
          <span class="block text-xs sm:text-sm">{{ group.label }}</span>
          <strong class="block my-1 text-xs sm:text-base tabular-nums [overflow-wrap:anywhere]">¥{{ formatMoney(group.amount) }}</strong>
          <span class="block text-xs">{{ group.count }} 笔</span>
        </button>
      </div>
      <div v-if="paymentFilterStatus === 'upcoming'" class="flex gap-1 flex-wrap text-xs sm:text-sm" aria-label="待缴期限">
        <button v-for="range in ranges" :key="range.value" @click="selectRange(range.value)" :aria-pressed="dueRange === range.value"
          class="min-h-10 rounded-lg px-2 sm:px-4"
          :class="dueRange === range.value ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-700'">{{ range.label }}</button>
      </div>
      <div class="flex items-center gap-2 text-sm overflow-x-auto custom-scrollbar whitespace-nowrap pb-1 [&_button]:min-h-10">
        <!-- 全部对象胶囊 -->
        <button
          @click="clearTargetFilter" :aria-pressed="!selectedTarget"
          :class="!selectedTarget ? 'bg-sky-700 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-800'"
          class="px-2.5 py-1 rounded-lg transition-colors flex items-center space-x-1 cursor-pointer shrink-0"
        >
          <span>全部对象</span>
          <span class="text-xs opacity-80">({{ objectRows.length }})</span>
        </button>

        <!-- 分组1: 家庭成员 (人，单选) -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            v-for="m in displayMembers"
            :key="'m_' + m"
            @click="selectTarget('member', m)" :aria-pressed="isTargetSelected('member', m)"
            :class="isTargetSelected('member', m) ? 'bg-sky-700 text-white font-semibold' : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/90'"
            class="px-2.5 py-1 rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer border border-transparent shrink-0"
          >
            <i class="fa-solid fa-user text-xs" :class="isTargetSelected('member', m) ? 'text-white' : 'text-sky-600'"></i>
            <span>{{ m }}</span>
            <span class="text-xs opacity-75">({{ targetCounts.member.get(m) || 0 }})</span>
          </button>
        </div>

        <!-- 纵向分隔线 -->
        <div v-if="displayVehicles.length > 0" class="h-4 w-px bg-slate-200 mx-1 shrink-0"></div>

        <!-- 分组2: 车辆资产 (车，仅展示车牌，单选) -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            v-for="v in displayVehicles"
            :key="'v_' + v.plateNo"
            @click="selectTarget('vehicle', v.plateNo)" :aria-pressed="isTargetSelected('vehicle', v.plateNo)"
            :class="isTargetSelected('vehicle', v.plateNo) ? 'bg-sky-700 text-white font-semibold' : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/90'"
            class="px-2.5 py-1 rounded-lg transition-colors flex items-center space-x-1.5 cursor-pointer border border-transparent shrink-0"
            :title="v.model ? `${v.plateNo} (${v.model})` : v.plateNo"
          >
            <i class="fa-solid fa-car text-xs" :class="isTargetSelected('vehicle', v.plateNo) ? 'text-white' : (v.plateType === 'green' ? 'text-emerald-600' : 'text-blue-600')"></i>
            <span class="font-mono font-medium">{{ v.plateNo }}</span>
            <span class="text-xs opacity-75">({{ targetCounts.vehicle.get(v.plateNo) || 0 }})</span>
          </button>
        </div>

      </div>
      <button v-if="selectedTarget" @click="clearTargetFilter" class="text-sm text-sky-800 py-2">
        {{ selectedTarget.value }}　清除对象筛选 ×
      </button>
      <p v-if="paymentFilterStatus === 'paid'" class="text-xs leading-relaxed text-slate-600">
        按期记账根据应缴日推算，尚未核实扣款。已确认缴费包含录入的车险及历史归档。
      </p>
      <p v-if="paymentFilterStatus === 'renewal'" class="text-xs text-slate-600">续保提醒不计入待缴。办妥续保后，点击“登记续保”生成下一保险年度的缴费排期。</p>
      <p v-if="paymentFilterStatus === 'skipped'" class="text-xs leading-relaxed text-slate-600">
        <strong class="text-slate-800">已忽略的记录</strong> 不计入支出和缴费提醒。保单和续保提醒仍保留。可在下方恢复本期，或点击上方分类返回台账。
      </p>
    </div>

    <div v-if="paymentFilterStatus === 'renewal'" class="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
      <p v-if="!filteredPayments.length" class="p-8 text-center text-sm text-slate-500">暂无符合条件的续保提醒</p>
      <div v-for="item in filteredPayments" :key="item.key" class="flex flex-wrap items-center gap-3 p-4 text-sm">
        <div class="flex-1 min-w-40">
          <p class="font-semibold text-slate-900">{{ item.member }} · {{ item.name }}</p>
          <p class="mt-1 text-xs text-slate-600">{{ item.company }}</p>
        </div>
        <time :datetime="item.dueDate" class="font-medium tabular-nums" :class="item.diffDays <= 30 ? 'text-amber-800' : 'text-slate-700'">
          {{ item.dueDate }} · {{ item.diffDays < 0 ? '已到期，待核实' : item.diffDays === 0 ? '今日续保' : '待续保' }}
        </time>
        <button :disabled="saving" @click="$emit('renew', item)" class="min-h-11 rounded-lg px-3 bg-sky-50 hover:bg-sky-100 text-sky-800 font-medium">登记续保</button>
      </div>
    </div>
    <!-- 缴费记录数据列表 -->
    <PaymentTable v-else
      :payments="filteredPayments"
      :inert="saving || undefined"
      :filter-status="paymentFilterStatus"
      :total-amount="filteredPaymentsTotalAmount"
      @edit-record="(item, confirm) => $emit('edit-record', item, confirm)"
      @toggle-confirm="(item, status) => $emit('toggle-confirm', item, status)"
      @skip-record="$emit('skip-record', $event)"
    />
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { PaymentScheduleEngine, matchesTarget } from '../utils/payment-schedule.js';
import { formatMoney } from '../utils/helpers.js';
import PaymentTable from '../components/payment/PaymentTable.vue';

const props = defineProps({
  allPaymentSchedule: { type: Array, required: true },
  members: { type: Array, required: true },
  vehicles: { type: Array, required: true },
  currentYear: { type: Number, required: true },
  defaultFilterStatus: { type: String, default: 'paid' },
  pendingCount: Number,
  saving: Boolean
});
defineEmits(['add-record', 'edit-record', 'toggle-confirm', 'skip-record', 'sync', 'renew']);

const paymentFilterStatus = ref(props.defaultFilterStatus === 'all' ? 'paid' : props.defaultFilterStatus);
const paymentFilterYear = ref('');
const paidMode = ref('all');
const dueRange = ref('all');
const ranges = [
  { label: '全部未来', value: 'all' }, { label: '30 天内', value: 30 },
  { label: '90 天内', value: 90 }, { label: '今年', value: 'year' }
];
const paymentFilterType = ref('');
const paymentSearchQuery = ref('');
const menuOpen = ref(false);
const moreMenu = ref(null);
const moreButton = ref(null);

function closeMenu() {
  menuOpen.value = false;
  moreButton.value.focus();
}

function dismissMenu(event) {
  if (!moreMenu.value.contains(event.target)) menuOpen.value = false;
}

onMounted(() => {
  document.addEventListener('click', dismissMenu);
  document.addEventListener('focusin', dismissMenu);
});
onUnmounted(() => {
  document.removeEventListener('click', dismissMenu);
  document.removeEventListener('focusin', dismissMenu);
});

// 缴费对象单选状态管理 (对象格式为 { type: 'member'|'vehicle', value: 'xxx' }，null 代表全部)
const selectedTarget = ref(null);

const isTargetSelected = (type, val) => {
  return selectedTarget.value?.type === type && selectedTarget.value?.value === val;
};

const selectTarget = (type, val) => {
  if (isTargetSelected(type, val)) {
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
    if (p.isFamilyPolicy) p.insuredMembers.forEach(name => set.add(name));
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

const ascending = computed(() => ['upcoming', 'renewal'].includes(paymentFilterStatus.value));
const paymentAvailableYears = computed(() => {
  const years = new Set(props.allPaymentSchedule.filter(row => row.status === paymentFilterStatus.value).map(row => row.year));
  return Array.from(years).sort((a, b) => ascending.value ? a - b : b - a);
});
watch(paymentAvailableYears, years => {
  if (!years.includes(paymentFilterYear.value)) paymentFilterYear.value = '';
});
watch(paymentFilterStatus, () => {
  dueRange.value = 'all';
  paidMode.value = 'all';
});

function selectRange(range) {
  paymentFilterYear.value = '';
  dueRange.value = range;
}

const searched = computed(() => PaymentScheduleEngine.filterSchedule(props.allPaymentSchedule, {
  year: paymentFilterYear.value, type: paymentFilterType.value, search: paymentSearchQuery.value
}));

function forTarget(item) {
  return !selectedTarget.value || matchesTarget(item, selectedTarget.value);
}

const statusTabs = [
  { value: 'paid', label: '已记账' }, { value: 'upcoming', label: '待缴' },
  { value: 'renewal', label: '待续保' }, { value: 'unpaid', label: '异常' }
];
const statusCounts = computed(() => {
  const counts = { paid: 0, upcoming: 0, renewal: 0, unpaid: 0, skipped: 0 };
  for (const row of searched.value) {
    if (forTarget(row)) counts[row.status]++;
  }
  return counts;
});

function sumAmount(rows) {
  return rows.reduce((sum, row) => sum + row.premium, 0);
}

const paidGroups = computed(() => {
  const paid = searched.value.filter(item => item.isPaid && forTarget(item));
  return [
    { value: 'all', label: '全部记账', rows: paid },
    { value: 'confirmed', label: '已确认缴费', rows: paid.filter(row => !row.isScheduledPayment) },
    { value: 'scheduled', label: '按期记账', rows: paid.filter(row => row.isScheduledPayment) }
  ].map(({ value, label, rows }) => ({ value, label, amount: sumAmount(rows), count: rows.length }));
});

const objectRows = computed(() => searched.value.filter(row => {
  if (row.status !== paymentFilterStatus.value) return false;
  if (row.isPaid && paidMode.value !== 'all') return row.isScheduledPayment === (paidMode.value === 'scheduled');
  if (row.status !== 'upcoming' || dueRange.value === 'all') return true;
  return dueRange.value === 'year' ? row.year === props.currentYear : row.diffDays <= dueRange.value;
}));

const targetCounts = computed(() => {
  const member = new Map();
  const vehicle = new Map();
  for (const row of objectRows.value) {
    if (row.isVehicle) {
      vehicle.set(row.plateNo, (vehicle.get(row.plateNo) || 0) + 1);
    } else {
      const names = row.isFamilyPolicy ? new Set([row.member, ...row.insuredMembers]) : [row.member];
      for (const name of names) member.set(name, (member.get(name) || 0) + 1);
    }
  }
  return { member, vehicle };
});

const filteredPayments = computed(() => {
  const rows = objectRows.value.filter(forTarget);
  return ascending.value ? rows.reverse() : rows;
});
const filteredPaymentsTotalAmount = computed(() => sumAmount(filteredPayments.value));
</script>
