<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
    <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm border-b border-slate-100">
      <div aria-live="polite">
        <span class="text-slate-600">{{ statusNames[filterStatus] }} {{ payments.length }} 笔</span>
        <strong class="ml-2 text-slate-900">¥{{ formatMoney(totalAmount) }}</strong>
      </div>
      <button type="button" @click="showTable = !showTable" class="md:hidden min-h-10 px-2 text-sky-700 rounded-lg bg-sky-50 text-xs font-medium">
        <i :class="showTable ? 'fa-list' : 'fa-table'" class="fa-solid mr-1"></i>
        {{ showTable ? '摘要列表' : '完整表格' }}
      </button>
    </div>
    <p v-if="!payments.length" class="py-12 text-center text-sm text-slate-600">没有符合条件的记录</p>
    <div v-else-if="mobile && !showTable" class="divide-y divide-slate-100">
      <details v-for="item in payments" :key="item.key" class="group">
        <summary class="list-none cursor-pointer flex items-center gap-2 px-4 py-3 group-open:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <span class="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 items-baseline">
            <span class="font-semibold text-sm break-words">{{ item.plateNo || item.member }}
              <span v-if="item.isFamilyPolicy" class="text-xs text-slate-600 font-normal">家庭单</span>
            </span>
            <span class="text-right font-semibold text-base text-slate-950">¥{{ formatMoney(item.premium) }}</span>
            <span class="col-span-2 text-sm text-slate-700 line-clamp-2 break-words group-open:line-clamp-none">{{ item.name }}</span>
            <time class="text-xs text-slate-600">{{ item.dueDate }}</time>
            <span class="text-right text-xs font-medium" :class="statusClass[item.status]">{{ paymentStatusLabel(item) }}</span>
            <span v-if="item.skipReason" class="col-span-2 break-words text-xs text-slate-600">忽略原因　{{ item.skipReason }}</span>
          </span>
          <i class="fa-solid fa-chevron-down text-xs text-slate-500 group-open:rotate-180" aria-hidden="true"></i>
        </summary>
        <div class="px-4 pb-3 bg-slate-50 text-sm text-slate-600 space-y-2 break-words">
          <p>{{ item.company }} · {{ item.type }} · {{ periodLabel(item) }}</p>
          <p v-if="item.hasCustomAmount" class="text-amber-800">{{ adjustment(item) }}</p>
          <p v-if="item.isFamilyPolicy">参保人　{{ item.insuredMembers.join('、') }}</p>
          <p v-if="item.isVehicle">{{ item.member }}　{{ item.amount }}</p>
          <p v-if="item.status === 'paid' && !item.isScheduledPayment && item.paidDate">缴费日期　{{ item.paidDate }}</p>
          <p v-if="item.note" class="whitespace-pre-line">{{ item.note }}</p>
          <PaymentActions :item="item" v-on="actions" />
        </div>
      </details>
    </div>
    <div v-else class="overflow-x-auto custom-scrollbar">
      <table class="min-w-[1180px] w-full divide-y divide-slate-200 text-xs text-left border-separate border-spacing-0">
        <thead class="bg-slate-50 font-semibold text-slate-600">
          <tr>
            <!-- 固定头部首列：应缴日期 -->
            <th class="sticky left-0 z-20 bg-slate-50 py-3 sm:py-3.5 px-2.5 sm:px-4 whitespace-nowrap min-w-[96px] sm:min-w-[140px] shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)] border-r border-slate-200/80">
              <span class="hidden sm:inline">应缴日期</span>
              <span class="sm:hidden inline">扣款日</span>
            </th>
            <th class="py-3.5 px-4 whitespace-nowrap min-w-[130px]">被保人 / 车辆</th>
            <th class="py-3.5 px-4 whitespace-nowrap min-w-[95px]">险种</th>
            <th class="py-3.5 px-4 whitespace-nowrap min-w-[200px]">产品名称</th>
            <th class="py-3.5 px-4 whitespace-nowrap min-w-[110px]">承保机构</th>
            <th class="py-3.5 px-4 whitespace-nowrap min-w-[120px]">期数排期</th>
            <th class="py-3.5 px-4 text-right whitespace-nowrap min-w-[110px]">保费金额</th>
            <th class="py-3.5 px-4 text-center whitespace-nowrap min-w-[160px]">{{ filterStatus === 'skipped' ? '忽略原因' : '扣缴状态' }}</th>
            <!-- 固定尾部操作列 -->
            <th class="sticky right-0 z-20 bg-slate-50 py-3 sm:py-3.5 px-3 sm:px-4 text-right whitespace-nowrap min-w-[120px] sm:min-w-[140px] shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
              操作
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr
            v-for="item in payments"
            :key="item.key"
            class="group transition-colors"
            :class="[item.status === 'unpaid' ? 'bg-rose-50 hover:bg-rose-100' : 'hover:bg-slate-50/80']"
          >
            <!-- 固定日期列 -->
            <td
              class="sticky left-0 z-10 py-2.5 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)] border-r border-slate-200/80 border-b border-slate-100 transition-colors"
              :class="item.status === 'unpaid' ? 'bg-rose-50 group-hover:bg-rose-100' : 'bg-white group-hover:bg-slate-50'"
            >
              <time class="font-medium text-slate-800">{{ item.dueDate }}</time>
            </td>

            <!-- 成员姓名与车牌 -->
            <td class="py-3 px-4 whitespace-nowrap border-b border-slate-100 text-slate-700 min-w-[130px]">
              <div class="flex items-center space-x-1.5">
                <span class="font-semibold text-slate-900">{{ item.member }}</span>
                <span
                  v-if="item.isFamilyPolicy"
                  class="px-1.5 py-0.5 rounded text-xs bg-purple-50 text-purple-700 border border-purple-200/80 font-semibold shrink-0 whitespace-nowrap"
                  :title="'家庭多人单，参保家属：' + (item.insuredMembers || []).join('、')"
                >
                  家庭单 ({{ (item.insuredMembers || []).length }}人)
                </span>
                <span
                  v-if="item.isVehicle"
                  class="px-1.5 py-0.5 rounded text-xs font-mono font-bold shrink-0 whitespace-nowrap"
                  :class="item.plateType === 'green' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'"
                  :title="'车牌：' + item.plateNo"
                >
                  {{ item.plateNo }}
                </span>
              </div>
            </td>

            <!-- 险种 -->
            <td class="py-3 px-4 whitespace-nowrap border-b border-slate-100 min-w-[95px]">
              <span :class="getTypeBadgeClass(item.type)" class="px-2 py-0.5 rounded-full font-medium inline-flex items-center space-x-1 text-xs">
                <i v-if="item.isVehicle" class="fa-solid fa-car text-xs mr-1"></i>
                <span>{{ item.type }}</span>
              </span>
            </td>

            <!-- 产品名称 -->
            <td class="py-3 px-4 min-w-[200px] whitespace-nowrap border-b border-slate-100">
              <div class="font-medium text-slate-800 flex items-center space-x-1">
                <i v-if="item.isVehicle" class="fa-solid fa-shield-cat text-sky-500 mr-1 text-xs shrink-0"></i>
                <span class="truncate max-w-[260px]" :title="item.name">{{ item.name }}</span>
              </div>
              <div v-if="item.isArchive" class="text-xs text-slate-500 mt-0.5">历史已停售归档</div>
              <div v-else-if="item.isVehicle && item.amount" class="text-xs text-slate-500 font-mono mt-0.5">{{ item.amount }}</div>
            </td>

            <!-- 承保机构 -->
            <td class="py-3 px-4 whitespace-nowrap border-b border-slate-100 text-slate-600 min-w-[110px]">
              {{ item.company || '-' }}
            </td>

            <!-- 期数排期 -->
            <td class="py-3 px-4 whitespace-nowrap border-b border-slate-100 min-w-[120px]">
              <span class="text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md text-xs font-medium">
                {{ periodLabel(item) }}
              </span>
            </td>

            <!-- 应缴/实缴保费 -->
            <td class="py-3 px-4 text-right whitespace-nowrap border-b border-slate-100 font-semibold text-slate-900 text-sm min-w-[110px]">
              ¥{{ formatMoney(item.premium) }}
              <div v-if="item.hasCustomAmount" class="mt-1 text-xs font-normal text-amber-800">{{ adjustment(item) }}</div>
            </td>

            <!-- 状态徽章 -->
            <td class="py-3 px-4 text-center whitespace-nowrap border-b border-slate-100 min-w-[160px]">
              <span v-if="item.skipReason" class="block max-w-[240px] truncate text-slate-700" :title="item.skipReason">{{ item.skipReason }}</span>
              <span v-else class="font-medium" :class="statusClass[item.status]">{{ paymentStatusLabel(item) }}</span>
              <div v-if="item.status === 'paid' && !item.isScheduledPayment && item.paidDate" class="mt-1 text-slate-600">{{ item.paidDate }}</div>
            </td>

            <!-- 固定尾部操作按钮 -->
            <td
              class="sticky right-0 z-10 py-2.5 sm:py-3 px-3 sm:px-4 text-right whitespace-nowrap shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-slate-200/80 border-b border-slate-100 transition-colors"
              :class="item.status === 'unpaid' ? 'bg-rose-50 group-hover:bg-rose-100' : 'bg-white group-hover:bg-slate-50'"
            >
              <PaymentActions :item="item" v-on="actions" class="max-sm:w-24 max-sm:flex-col max-sm:gap-0" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="payments.length" class="p-4 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <span>共 {{ payments.length }} 笔</span>
      <strong class="text-slate-900">{{ filterStatus === 'skipped' ? '已忽略金额' : filterStatus === 'unpaid' ? '异常金额' : '合计' }}　¥{{ formatMoney(totalAmount) }}</strong>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted } from 'vue';
import { formatMoney, getTypeBadgeClass } from '../../utils/helpers.js';
import { paymentStatusLabel, periodLabel } from '../../utils/payment-schedule.js';
import PaymentActions from './PaymentActions.vue';

const showTable = ref(false);
const desktop = window.matchMedia('(min-width: 768px)');
const mobile = ref(!desktop.matches);
const updateLayout = () => { mobile.value = !desktop.matches; };
desktop.addEventListener('change', updateLayout);
onUnmounted(() => desktop.removeEventListener('change', updateLayout));
const statusNames = { paid: '已记账', upcoming: '待缴', unpaid: '异常', skipped: '已忽略' };
function adjustment(item) {
  const diff = item.paidAmount - item.standardPremium;
  return `较标保 ${diff > 0 ? '+' : '−'}¥${formatMoney(Math.abs(diff))}`;
}
const statusClass = { skipped: 'text-slate-600', paid: 'text-emerald-800', unpaid: 'text-rose-700', upcoming: 'text-sky-800' };

defineProps({
  payments: { type: Array, default: () => [] },
  filterStatus: { type: String, default: 'paid' },
  totalAmount: { type: Number, default: 0 }
});

const emit = defineEmits(['edit-record', 'toggle-confirm', 'skip-record']);
const actions = {
  'edit-record': (item, confirm) => emit('edit-record', item, confirm),
  'toggle-confirm': (item, paid) => emit('toggle-confirm', item, paid),
  'skip-record': item => emit('skip-record', item)
};
</script>
