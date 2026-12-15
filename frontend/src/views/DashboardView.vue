<template>
  <section class="space-y-4 sm:space-y-6">
    <!-- 顶部状态与警示横幅 -->
    <DashboardAlertBanner
      v-if="unpaidCount || vehiclesExpiringCount || nearDueCount || nearRenewals.length"
      :near-renewals="nearRenewals"
      :unpaid-count="unpaidCount"
      :unpaid-amount="unpaidAmount"
      :vehicles-expiring-count="vehiclesExpiringCount"
      :next-payment="nextPayment"
      :near-due-count="nearDueCount"
      :near-due-amount="nearDueAmount"
      @navigate-to-payments="$emit('navigate-to-payments', $event)"
      @navigate-to-vehicles="$emit('navigate-to-vehicles', $event)"
      @navigate-to-calendar="$emit('navigate-to-calendar')"
    />

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-2xl overflow-hidden text-xs text-slate-600">
      <div class="bg-white p-3 sm:p-5">
        <h3 class="text-sm">家庭年保费</h3>
        <p class="my-2 text-[clamp(1rem,4.6vw,1.375rem)] font-semibold text-slate-950 break-words">¥{{ formatMoney(displayTotalAnnualPremium) }}</p>
        <p class="leading-5">人身险 ¥{{ formatMoney(lifeAnnualPremium) }}</p>
        <p class="leading-5">车险 ¥{{ formatMoney(vehicleAnnualPremium) }}</p>
      </div>
      <div class="bg-white p-3 sm:p-5">
        <h3 class="text-sm">累计记账保费</h3>
        <p class="my-2 text-[clamp(1rem,4.6vw,1.375rem)] font-semibold text-slate-950 break-words">¥{{ formatMoney(totalPaidAmount) }}</p>
        <p class="leading-5">人身险 ¥{{ formatMoney(lifeTotalPaidAmount) }}</p>
        <p class="leading-5">车险 ¥{{ formatMoney(vehicleTotalPaidAmount) }}</p>
      </div>
      <button @click="$emit('navigate-to-payments', 'upcoming')" class="text-left p-3 sm:p-5 bg-white hover:bg-sky-50 focus-visible:-outline-offset-4">
        <span class="block text-sm">{{ nearDueCount ? '30 天内待缴' : '未来待缴' }} · {{ nearDueCount || upcomingCount }} 笔</span>
        <span class="block my-2 text-[clamp(1rem,4.6vw,1.375rem)] font-semibold text-sky-800 break-words">¥{{ formatMoney(nearDueCount ? nearDueAmount : upcomingAmount) }}</span>
        <span class="text-sky-800">查看全部待缴 <i class="fa-solid fa-chevron-right"></i></span>
      </button>
      <div class="bg-white p-3 sm:p-5">
        <h3 class="text-sm">家庭保障</h3>
        <p class="my-2 text-lg font-semibold text-slate-950">{{ coveredMemberCount }} / {{ members.length }} 人参保</p>
        <p class="leading-5">{{ activePolicies.length }} 份在保 · {{ stoppedPolicies.length }} 份停缴</p>
        <p class="leading-5">{{ activeVehiclesCount }} 辆车在保</p>
      </div>
    </div>

    <!-- 核心图表行 -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
      <!-- 历年保费走势柱状图 -->
      <div class="lg:col-span-2 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm">
        <h3 class="font-semibold text-slate-900">历年保费支出</h3>
        <p class="text-xs text-slate-600 mt-1 mb-4">含按期记账 · 人身险 {{ lifePaidRecordsCount }} 笔，车险 {{ vehiclePaidRecordsCount }} 笔</p>
        <div v-if="paidRecordsCount" class="h-56 sm:h-64 relative">
          <canvas ref="trendCanvas" aria-label="历年保费支出柱状图"></canvas>
        </div>
        <p v-else class="py-8 text-center text-sm text-slate-500">暂无保费记录</p>
      </div>

      <!-- 家庭成员保费占比 -->
      <div class="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col">
        <div class="mb-4">
          <h3 class="text-sm sm:text-base font-bold text-slate-900">家庭成员年保费占比</h3>
          <p class="text-xs text-slate-500">按人身险年保费分摊计算</p>
        </div>
        <div v-if="activePolicies.length" class="h-48 sm:h-52 relative flex-1">
          <canvas ref="memberPieCanvas" aria-label="家庭成员年保费占比"></canvas>
        </div>
        <p v-else class="py-8 text-center text-sm text-slate-500">暂无在保人身险</p>
      </div>
    </div>

    <!-- 1. 家庭成员保费汇总卡片 -->
    <div class="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
        <div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900">家庭成员</h3>
          <p class="text-xs text-slate-500 mt-0.5">选择成员查看名下保单</p>
        </div>
        <button
          @click="$emit('open-members')"
          class="inline-flex items-center justify-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-700 rounded-xl text-xs font-medium transition cursor-pointer min-h-10 self-start sm:self-auto"
          title="管理家庭成员档案与社保信息"
        >
          <i class="fa-solid fa-user-gear text-sky-600"></i>
          <span>管理成员档案</span>
        </button>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <button type="button"
          v-for="(val, name) in memberSummary"
          :key="name"
          @click="$emit('select-member-filter', name)"
          class="text-left p-3 sm:p-4 rounded-xl border border-slate-200 hover:border-sky-300 hover:shadow-md transition cursor-pointer bg-slate-50/50 flex flex-col justify-between"
        >
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-900 text-sm">{{ name }}</span>
            <i class="fa-solid fa-chevron-right text-xs text-slate-500"></i>
          </div>
          <div class="mt-2.5 sm:mt-3">
            <div class="text-xs text-slate-500">年度预算</div>
            <div class="text-base sm:text-lg font-semibold text-sky-700">¥{{ formatMoney(val) }}</div>
          </div>
          <div class="mt-2 pt-2 border-t border-slate-200/60 text-xs text-slate-500 flex justify-between">
            <span>保单数</span>
            <span class="font-medium text-slate-800">{{ countPoliciesByMember(name) }} 张</span>
          </div>
        </button>
      </div>
    </div>

    <!-- 2. 家庭爱车与车险资产概览卡片 -->
    <div class="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-sm">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
        <div>
          <div class="flex items-center space-x-2 flex-wrap gap-y-1">
            <h3 class="text-sm sm:text-base font-bold text-slate-900">车辆与车险</h3>
            <span v-if="vehicles.length > 0" class="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
              共 {{ vehicles.length }} 辆 · {{ activeVehiclesCount }} 辆在保
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">查看最新保费和续保状态</p>
        </div>
        <button
          @click="$emit('navigate-to-vehicles')"
          class="inline-flex items-center justify-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-700 rounded-xl text-xs font-medium transition cursor-pointer min-h-10 self-start sm:self-auto"
          title="前往车辆资产与车险专区"
        >
          <i class="fa-solid fa-car-rear text-sky-600"></i>
          <span>管理车辆资产</span>
          <i class="fa-solid fa-angle-right text-xs ml-0.5"></i>
        </button>
      </div>

      <!-- 有车辆时卡片网格 -->
      <div v-if="vehicles.length > 0" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button type="button"
          v-for="{ veh, policy, days, status, renewed, needsRenewal } in vehicleSummaries"
          :key="veh.id"
          @click="$emit('navigate-to-vehicles')"
          class="text-left p-4 rounded-xl border border-slate-200 hover:border-sky-300 hover:shadow-md transition cursor-pointer bg-slate-50/50 flex flex-col justify-between group"
        >
          <div>
            <!-- 车牌与状态胶囊 -->
            <div class="flex items-center justify-between mb-2">
              <div
                v-if="veh.plateType === 'green'"
                class="px-2 py-0.5 rounded bg-gradient-to-b from-white via-emerald-100 to-emerald-300 border border-emerald-600 text-slate-950 font-semibold font-mono text-xs tracking-wider inline-flex items-center space-x-1 shrink-0 whitespace-nowrap select-none"
                title="新能源车牌"
              >
                <i class="fa-solid fa-bolt text-emerald-700 text-xs"></i>
                <span>{{ veh.plateNo }}</span>
              </div>
              <div
                v-else-if="veh.plateType === 'yellow'"
                class="px-2 py-0.5 rounded bg-amber-300 border border-amber-600 text-slate-900 font-semibold font-mono text-xs tracking-wider shrink-0 whitespace-nowrap select-none"
              >
                <span>{{ veh.plateNo }}</span>
              </div>
              <div
                v-else
                class="px-2 py-0.5 rounded bg-blue-600 border border-blue-400 text-white font-semibold font-mono text-xs tracking-wider shrink-0 whitespace-nowrap select-none"
              >
                <span>{{ veh.plateNo }}</span>
              </div>

              <!-- 到期状态胶囊 -->
              <span
                v-if="days !== null && days < 0"
                class="text-xs px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-700 border border-rose-200"
              >
                已脱保
              </span>
              <span
                v-else-if="needsRenewal"
                class="text-xs px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center space-x-1"
              >
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                <span>{{ days === 0 ? '今日到期' : `剩 ${days} 天` }}</span>
              </span>
              <span
                v-else-if="status === '在保'"
                class="text-xs px-2 py-0.5 rounded-full font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200"
              >
                {{ renewed ? '已续保' : '在保中' }}
              </span>
              <span
                v-else
                class="text-xs px-2 py-0.5 rounded-full font-medium bg-slate-200 text-slate-600"
              >
                {{ status }}
              </span>
            </div>

            <!-- 车型与归属所有人 -->
            <div class="font-bold text-slate-800 text-sm truncate group-hover:text-sky-600 transition" :title="veh.model">
              {{ veh.model || '未填写车型' }}
            </div>
            <div class="text-xs text-slate-500 mt-1 flex items-center space-x-1.5">
              <span>所有人:</span>
              <span class="font-medium text-slate-700 truncate max-w-[120px]">{{ veh.companyName || veh.owner || '家庭' }}</span>
              <span v-if="veh.isCompany || veh.companyName" class="text-xs px-1 bg-indigo-50 text-indigo-600 rounded">公户</span>
            </div>
          </div>

          <div class="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs">
            <div>
              <div class="text-slate-500 text-xs">最新年保费</div>
              <div class="text-sm font-semibold text-slate-900">
                ¥{{ formatMoney(policy?.totalPremium || 0) }}
              </div>
            </div>
            <div class="text-right">
              <div class="text-slate-500 text-xs">承保公司</div>
              <div class="text-xs font-semibold text-slate-700 truncate max-w-[90px]">
                {{ policy?.company || '未录入' }}
              </div>
            </div>
          </div>
        </button>
      </div>

      <!-- 暂无车辆引导 -->
      <div v-else class="p-8 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
        <i class="fa-solid fa-car text-3xl text-slate-300 mb-2"></i>
        <p class="text-xs text-slate-500 mb-3">暂未录入家庭车辆资产与车险保单，录入后可在此享受脱保预警与保费汇总</p>
        <button
          @click="$emit('navigate-to-vehicles')"
          class="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer inline-flex items-center space-x-1"
        >
          <i class="fa-solid fa-plus text-xs"></i>
          <span>登记第一辆车</span>
        </button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { formatMoney } from '../utils/helpers.js';
import { vehicleCoverage } from '../utils/vehicle-helpers.js';
import { AppCharts } from '../utils/charts.js';
import DashboardAlertBanner from '../components/dashboard/DashboardAlertBanner.vue';

const props = defineProps({
  today: String,
  nearRenewals: { type: Array, default: () => [] },
  unpaidCount: { type: Number, default: 0 },
  unpaidAmount: { type: Number, default: 0 },
  nearDueCount: { type: Number, default: 0 },
  nearDueAmount: { type: Number, default: 0 },
  upcomingCount: { type: Number, default: 0 },
  upcomingAmount: { type: Number, default: 0 },
  pendingDueCount: { type: Number, default: 0 },
  pendingDueAmount: { type: Number, default: 0 },
  activeAnnualPremium: { type: Number, default: 0 },
  totalAnnualPremium: { type: Number, default: 0 },
  lifeAnnualPremium: { type: Number, default: 0 },
  vehicleAnnualPremium: { type: Number, default: 0 },
  activeVehiclesCount: { type: Number, default: 0 },
  vehiclesExpiringCount: { type: Number, default: 0 },
  vehicles: { type: Array, default: () => [] },
  totalPaidAmount: { type: Number, default: 0 },
  paidRecordsCount: { type: Number, default: 0 },
  lifeTotalPaidAmount: { type: Number, default: 0 },
  vehicleTotalPaidAmount: { type: Number, default: 0 },
  lifePaidRecordsCount: { type: Number, default: 0 },
  vehiclePaidRecordsCount: { type: Number, default: 0 },
  activePolicies: { type: Array, default: () => [] },
  stoppedPolicies: { type: Array, default: () => [] },
  members: { type: Array, default: () => [] },
  coveredMemberCount: { type: Number, default: 0 },
  isAllCovered: { type: Boolean, default: false },
  memberSummary: { type: Object, default: () => ({}) },
  allPaymentSchedule: { type: Array, default: () => [] },
  allPolicies: { type: Array, default: () => [] }
});

const emit = defineEmits([
  'navigate-to-payments',
  'navigate-to-calendar',
  'navigate-to-pending-payments',
  'navigate-to-vehicles',
  'select-member-filter',
  'open-members'
]);

const trendCanvas = ref(null);
const memberPieCanvas = ref(null);

const displayTotalAnnualPremium = computed(() => {
  if (props.totalAnnualPremium) return props.totalAnnualPremium;
  if (props.lifeAnnualPremium || props.vehicleAnnualPremium) {
    return (props.lifeAnnualPremium || 0) + (props.vehicleAnnualPremium || 0);
  }
  return props.activeAnnualPremium || 0;
});

function countPoliciesByMember(name) {
  return (props.allPolicies || []).filter(p => {
    if (p.isFamilyPolicy && Array.isArray(p.insuredMembers) && p.insuredMembers.length > 0) {
      return p.insuredMembers.includes(name);
    }
    return p.member === name;
  }).length;
}

// 台账按应缴日倒序排列，最后一笔待缴记录最接近今天。
const nextPayment = computed(() => props.allPaymentSchedule.filter(item => item.isNearUpcoming).at(-1));

const vehicleSummaries = computed(() => props.vehicles.map(veh => {
  const { target, days, status, renewed, needsRenewal } = vehicleCoverage(veh, props.today);
  return { veh, policy: target, days, status, renewed, needsRenewal };
}));

function updateCharts() {
  nextTick(() => {
    if (trendCanvas.value) {
      AppCharts.renderTrendChart(trendCanvas.value, props.allPaymentSchedule);
    }
    if (memberPieCanvas.value) {
      AppCharts.renderMemberPieChart(memberPieCanvas.value, props.memberSummary);
    }
  });
}

onMounted(() => {
  updateCharts();
});

watch(
  () => [props.allPaymentSchedule, props.memberSummary],
  () => {
    updateCharts();
  },
  { deep: true }
);

onBeforeUnmount(() => {
  AppCharts.destroyAll();
});
</script>
