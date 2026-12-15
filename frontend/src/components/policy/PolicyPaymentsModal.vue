<template>
  <div v-if="policy" class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
    <div
      class="bg-white rounded-3xl max-w-2xl w-full shadow-2xl overflow-y-auto overscroll-contain border border-slate-100 max-h-[92dvh] [&_button]:min-h-10"
    >
      <!-- 弹窗头部 -->
      <div class="p-4 bg-white break-words border-b border-slate-100 flex items-start justify-between">
        <div class="flex items-start space-x-3">
          <div class="w-10 h-10 rounded-2xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center text-lg shrink-0 mt-0.5 border border-emerald-200/60">
            <i class="fa-solid fa-receipt"></i>
          </div>
          <div>
            <div class="flex items-center space-x-2 flex-wrap gap-y-1">
              <span class="text-xs font-bold px-2.5 py-0.5 rounded-full" :class="getTypeBadgeClass(policy.type)">
                {{ policy.type }}
              </span>
              <span class="text-xs font-bold text-slate-800 bg-white/90 px-2 py-0.5 rounded-md border border-slate-200/80">
                {{ policy.member }}
              </span>
              <span v-if="policy.status === 'stopped'" class="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full font-medium">
                已停保
              </span>
              <span v-else class="text-xs bg-emerald-100/90 text-emerald-800 px-2 py-0.5 rounded-full font-medium border border-emerald-200/60">
                正常在保
              </span>
            </div>
            <h3 class="text-base font-bold text-slate-900 mt-1.5 leading-tight flex items-center gap-2">
              <span>{{ policy.name }}</span>
            </h3>
            <div class="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span>承保机构：<strong class="text-slate-700">{{ policy.company }}</strong></span>
              <span v-if="policy.policyNo" class="font-mono text-slate-600">单号：{{ policy.policyNo }}</span>
              <span v-if="policy.paymentAccount" class="text-slate-600">
                <i class="fa-regular fa-credit-card text-sky-600 mr-0.5"></i>{{ policy.paymentAccount }}
              </span>
            </div>
          </div>
        </div>

        <button
          @click="$emit('close')"
          class="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-200/50 transition cursor-pointer"
          title="关闭"
        >
          <i class="fa-solid fa-xmark text-lg"></i>
        </button>
      </div>

      <!-- 核心统计概览横幅 -->
      <div class="p-4 bg-slate-50/80 border-b border-slate-100">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <!-- 累计已缴 -->
          <div class="bg-white p-2.5 rounded-xl border border-emerald-100/80">
            <span class="text-slate-500 text-xs block">累计记账</span>
            <div class="text-base font-semibold text-emerald-700 font-mono mt-0.5">
              ¥{{ formatMoney(totalPaidAmount) }}
            </div>
            <span class="text-xs text-slate-500 mt-0.5 block">共 {{ paidRecords.length }} 期已记账</span>
          </div>

          <!-- 待缴/预测 -->
          <div class="bg-white p-2.5 rounded-xl border border-slate-200/80">
            <span class="text-slate-500 text-xs block">{{ renewal ? '本期待缴' : '待缴保费' }}</span>
            <div class="text-base font-semibold text-slate-700 font-mono mt-0.5">
              ¥{{ formatMoney(totalUpcomingAmount) }}
            </div>
            <span class="text-xs text-slate-500 mt-0.5 block">待缴 {{ upcomingRecords.length }} 笔</span>
          </div>

          <!-- 标保期次 -->
          <div class="bg-white p-2.5 rounded-xl border border-slate-200/80">
            <span class="text-slate-500 text-xs block">{{ premiumLabel(policy) }}</span>
            <div class="text-base font-semibold text-slate-900 font-mono mt-0.5">
              ¥{{ formatMoney(policy.premium) }}
            </div>
            <span class="text-xs text-slate-500 mt-0.5 block">
              首期 {{ policy.paymentMonthDay || policy.startDate?.slice(5) }}
            </span>
          </div>

          <!-- 异常状态 / 进度 -->
          <div
            class="p-2.5 rounded-xl border"
            :class="unpaidRecords.length > 0 ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-white border-slate-200/80 text-slate-600'"
          >
            <span class="text-xs block" :class="unpaidRecords.length > 0 ? 'text-rose-600 font-bold' : 'text-slate-500'">
              {{ unpaidRecords.length > 0 ? '扣费异常警示' : '缴费进度' }}
            </span>
            <div v-if="unpaidRecords.length > 0" class="text-base font-semibold text-rose-700 font-mono mt-0.5">
              {{ unpaidRecords.length }} 笔异常
            </div>
            <div v-else class="text-base font-semibold text-sky-700 font-mono mt-0.5">
              {{ paymentProgress }}%
            </div>
            <span class="text-xs block mt-0.5 truncate" :class="unpaidRecords.length > 0 ? 'text-rose-600 font-medium' : 'text-slate-500'">
              {{ unpaidRecords.length > 0 ? '需核验银行卡余额' : `已完成 ${completedPeriods}/${totalPlanPeriods} 期` }}
            </span>
          </div>
        </div>

        <div v-if="renewal" class="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-sky-900">
          <span><i class="fa-regular fa-calendar mr-1"></i>续保日 {{ renewal.dueDate }} · {{ renewal.diffDays < 0 ? '已到期，待核实' : '未计入待缴' }}</span>
          <button class="rounded-lg px-3 font-medium bg-sky-100 hover:bg-sky-200" @click="$emit('renew', renewal)">登记续保</button>
        </div>

        <!-- 长期险进度条 (期数大于1年时显示) -->
        <div v-if="totalPlanPeriods > 1" class="mt-3 pt-2.5 border-t border-slate-200/60">
          <div class="flex justify-between text-xs text-slate-500 mb-1">
            <span>合同缴费进度</span>
            <span class="font-mono text-slate-700 font-medium">已记账 {{ completedPeriods }} 期 / 共 {{ totalPlanPeriods }} 期 ({{ paymentProgress }}%)</span>
          </div>
          <div class="w-full bg-slate-200/80 h-2 rounded-full overflow-hidden">
            <div
              class="bg-sky-700 h-full rounded-full"
              :style="{ width: `${paymentProgress}%` }"
            ></div>
          </div>
        </div>
      </div>

      <!-- 筛选与操作操作栏 -->
      <div class="px-5 py-2.5 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <!-- 状态筛选胶囊 -->
        <div class="flex flex-wrap bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
          <button
            @click="filterStatus = 'all'"
            :class="filterStatus === 'all' ? 'bg-white text-slate-900 font-semibold' : 'text-slate-500 hover:text-slate-800'"
            class="px-2.5 py-1 rounded-md transition cursor-pointer"
          >
            全部 ({{ policyPayments.length }})
          </button>
          <button
            @click="filterStatus = 'paid'"
            :class="filterStatus === 'paid' ? 'bg-white text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-800'"
            class="px-2.5 py-1 rounded-md transition cursor-pointer"
          >
            已记账 ({{ paidRecords.length }})
          </button>
          <button
            @click="filterStatus = 'upcoming'"
            :class="filterStatus === 'upcoming' ? 'bg-white text-slate-700 font-semibold' : 'text-slate-500 hover:text-slate-800'"
            class="px-2.5 py-1 rounded-md transition cursor-pointer"
          >
            待缴 ({{ upcomingRecords.length }})
          </button>
          <button
            v-if="unpaidRecords.length > 0 || filterStatus === 'unpaid'"
            @click="filterStatus = 'unpaid'"
            :class="filterStatus === 'unpaid' ? 'bg-rose-600 text-white font-bold' : 'text-rose-700 hover:bg-rose-50'"
            class="px-2.5 py-1 rounded-md transition cursor-pointer flex items-center space-x-1"
          >
            <span>扣费异常</span>
            <span class="px-1.5 py-0.5 bg-white text-rose-700 text-xs rounded-full font-bold">{{ unpaidRecords.length }}</span>
          </button>
        </div>

        <!-- 快捷操作：登记续保/补录流水 & 前往台账 -->
        <div class="flex items-center space-x-2">
          <button
            type="button"
            @click="$emit('add-record')"
            class="inline-flex items-center space-x-1 px-2.5 py-1 text-xs font-medium rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
            title="为当前保单补录缴费"
          >
            <i class="fa-solid fa-plus text-xs"></i>
            <span>补录缴费</span>
          </button>
          <button
            type="button"
            @click="navigateToLedger"
            class="inline-flex items-center space-x-1 px-2.5 py-1 text-xs font-medium rounded-lg text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition cursor-pointer"
            title="在家庭缴费台账大盘中查看全部流水"
          >
            <i class="fa-solid fa-arrow-up-right-from-square text-xs"></i>
            <span>前往台账</span>
          </button>
        </div>
      </div>

      <!-- 流水明细列表区域 -->
      <div class="p-3 sm:p-5 space-y-3">
        <div v-if="filteredPayments.length === 0" class="py-12 text-center text-slate-500 text-xs">
          <i class="fa-solid fa-file-circle-question text-3xl text-slate-300 mb-2 block"></i>
          <span>当前筛选分类下暂无缴费记录</span>
        </div>

        <div
          v-for="item in filteredPayments"
          :key="item.key"
          class="bg-white rounded-2xl border transition-colors duration-150 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-sky-300 hover:shadow-sm"
          :class="getCardBorderClass(item)"
        >
          <!-- 左侧：期数、应缴日、状态 -->
          <div class="flex items-start space-x-3 min-w-0">
            <div
              class="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 mt-0.5"
              :class="getStatusIconClass(item)"
            >
              <span v-if="item.periodIndex && policy.paymentYears > 1">#{{ item.periodIndex }}</span>
              <i v-else-if="item.status === 'paid'" class="fa-solid fa-check"></i>
              <i v-else-if="item.status === 'unpaid'" class="fa-solid fa-exclamation"></i>
              <i v-else class="fa-regular fa-clock"></i>
            </div>

            <div class="min-w-0">
              <div class="flex items-center space-x-2 flex-wrap gap-y-1">
                <span class="font-bold text-xs text-slate-900 font-mono">
                  {{ item.year }} 年度
                  <span class="text-slate-500 font-normal">
                    {{ periodLabel(item) }}
                  </span>
                </span>
                <!-- 状态 Badge -->
                <span
                  v-if="item.status === 'paid'"
                  class="text-xs px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800 font-semibold border border-emerald-200/60 inline-flex items-center gap-1"
                >
                  <i class="fa-solid fa-circle-check text-xs text-emerald-600"></i>
                  <span>{{ item.isScheduledPayment ? '按期记账' : '已确认' }}</span>
                </span>
                <span
                  v-else-if="item.status === 'unpaid'"
                  class="text-xs px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold border border-rose-200 inline-flex items-center gap-1"
                >
                  <i class="fa-solid fa-triangle-exclamation text-xs"></i>
                  <span>扣款异常</span>
                </span>
                <span
                  v-else
                  class="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium border border-slate-200/60 inline-flex items-center gap-1"
                >
                  <i class="fa-regular fa-calendar-check text-xs text-slate-500"></i>
                  <span>待缴</span>
                </span>
              </div>

              <!-- 日期与账户 -->
              <div class="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span title="计划应缴日期">
                  <i class="fa-regular fa-calendar text-slate-500 mr-1 text-xs"></i>
                  应缴: <span class="font-mono">{{ item.dueDate }}</span>
                </span>
                <span v-if="item.paidDate && !item.isScheduledPayment && item.status === 'paid'" class="text-emerald-700">
                  <i class="fa-solid fa-receipt text-emerald-500 mr-1 text-xs"></i>
                  实缴: <span class="font-mono">{{ item.paidDate }}</span>
                </span>
                <span v-if="item.note" class="text-slate-500 truncate max-w-[200px]" :title="item.note">
                  · {{ item.note }}
                </span>
              </div>
            </div>
          </div>

          <!-- 右侧：金额与操作按钮 -->
          <div class="flex flex-wrap items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
            <div class="text-right">
              <div class="text-sm font-semibold font-mono" :class="item.status === 'paid' ? 'text-emerald-700' : (item.status === 'unpaid' ? 'text-rose-700' : 'text-slate-800')">
                ¥{{ formatMoney(item.premium) }}
              </div>
              <div v-if="item.hasCustomAmount" class="text-xs text-amber-600 font-medium" :title="'标保参考: ¥' + formatMoney(item.standardPremium)">
                实缴调整
              </div>
            </div>

            <!-- 操作按钮组 -->
            <div class="flex items-center flex-wrap gap-1 text-xs [&>button]:min-w-10">
              <!-- 快速状态切换 -->
              <button
                type="button"
                v-if="item.status === 'paid'"
                @click="$emit('toggle-confirm', item, false)"
                class="px-2 py-1 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 transition text-xs cursor-pointer"
                title="标记为扣款异常/未扣费"
              >
                标记异常
              </button>
              <button
                type="button"
                v-else
                @click="item.status === 'upcoming' ? $emit('edit-record', item, true) : $emit('toggle-confirm', item, true)"
                class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold transition text-xs cursor-pointer"
                title="核对本期缴费"
              >
                确认已缴
              </button>

              <!-- 编辑单期明细 -->
              <button
                type="button"
                @click="$emit('edit-record', item)"
                class="p-1.5 text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition cursor-pointer"
                title="修改该期扣款金额、日期或备注"
              >
                <i class="fa-regular fa-pen-to-square"></i>
              </button>

              <button
                v-if="item.status !== 'paid'"
                type="button"
                @click="$emit('skip-record', item)"
                class="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                title="忽略本期，可在台账的“更多”中恢复"
              >
                忽略本期
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 弹窗底部操作栏 -->
      <div class="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
        <div class="text-slate-500 text-xs">
          共 {{ policyPayments.length }} 期 · 含按期记账
        </div>
        <button
          type="button"
          @click="$emit('close')"
          class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-medium text-xs transition cursor-pointer"
        >
          关闭
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { formatMoney, getTypeBadgeClass } from '../../utils/helpers.js';
import { periodLabel, premiumLabel } from '../../utils/payment-schedule.js';

const props = defineProps({
  renewal: Object,
  policy: {
    type: Object,
    default: null
  },
  allPaymentSchedule: {
    type: Array,
    default: () => []
  }
});

const emit = defineEmits(['close', 'toggle-confirm', 'add-record', 'edit-record', 'skip-record', 'navigate-to-ledger', 'renew']);

const filterStatus = ref('all');
watch(() => props.policy, () => { filterStatus.value = 'all'; });

// 提取当前保单的所有缴费排期与历史流水
const policyPayments = computed(() => {
  if (!props.policy) return [];
  const pIdStr = String(props.policy.id);
  return (props.allPaymentSchedule || []).filter(s => {
    return !s.isVehicle && String(s.policyId) === pIdStr;
  });
});

const paidRecords = computed(() => policyPayments.value.filter(s => s.status === 'paid'));
const upcomingRecords = computed(() => policyPayments.value.filter(s => s.status === 'upcoming'));
const unpaidRecords = computed(() => policyPayments.value.filter(s => s.status === 'unpaid'));

const totalPaidAmount = computed(() => paidRecords.value.reduce((sum, s) => sum + (Number(s.premium) || 0), 0));
const totalUpcomingAmount = computed(() => upcomingRecords.value.reduce((sum, s) => sum + (Number(s.premium) || 0), 0));

const plan = computed(() => policyPayments.value.filter(item => !item.isSupplement));
const totalPlanPeriods = computed(() => plan.value.length);
const completedPeriods = computed(() => plan.value.filter(item => item.isPaid).length);
const paymentProgress = computed(() => totalPlanPeriods.value
  ? Math.round(completedPeriods.value / totalPlanPeriods.value * 100) : 0);

const filteredPayments = computed(() => {
  if (filterStatus.value === 'all') return policyPayments.value;
  return policyPayments.value.filter(s => s.status === filterStatus.value);
});

function getCardBorderClass(item) {
  if (item.status === 'unpaid') return 'border-rose-200 bg-rose-50/20';
  if (item.status === 'paid') return 'border-slate-200/80 bg-white';
  return 'border-slate-200/60 bg-slate-50/40';
}

function getStatusIconClass(item) {
  if (item.status === 'paid') return 'bg-emerald-100 text-emerald-700';
  if (item.status === 'unpaid') return 'bg-rose-100 text-rose-700';
  return 'bg-slate-100 text-slate-500';
}

function navigateToLedger() {
  emit('close');
  emit('navigate-to-ledger', props.policy);
}
</script>
