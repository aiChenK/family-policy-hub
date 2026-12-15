<template>
  <div class="space-y-2">
    <button v-if="unpaidCount" @click="$emit('navigate-to-payments', 'unpaid')"
      class="flex items-center gap-3 w-full p-4 rounded-xl text-left bg-rose-50 border border-rose-200 text-rose-900 hover:bg-rose-100">
      <i class="fa-solid fa-triangle-exclamation"></i>
      <span class="flex-1 text-sm">
        <strong>{{ unpaidCount }} 笔扣款异常　¥{{ formatMoney(unpaidAmount) }}</strong>
        <span class="block text-xs mt-1">查看记录并核对扣款状态</span>
      </span>
      <i class="fa-solid fa-chevron-right text-xs"></i>
    </button>
    <button v-if="vehiclesExpiringCount" @click="$emit('navigate-to-vehicles', 'expiring')"
      class="flex items-center gap-3 w-full p-4 rounded-xl text-left bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100">
      <i class="fa-solid fa-car"></i>
      <span class="flex-1 text-sm font-semibold">{{ vehiclesExpiringCount }} 辆车已脱保或将在 30 天内到期</span>
      <i class="fa-solid fa-chevron-right text-xs"></i>
    </button>
    <button v-if="nearRenewals.length" @click="$emit('navigate-to-payments', 'renewal')"
      class="flex items-center gap-3 w-full p-4 rounded-xl text-left bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100">
      <i class="fa-regular fa-calendar"></i>
      <span class="flex-1 text-sm">
        <strong>{{ nearRenewals.length }} 份保单已到续保日或将在 30 天内续保</strong>
        <span v-for="item in nearRenewals" :key="item.key" class="block mt-1 text-xs">
          <time :datetime="item.dueDate">{{ item.dueDate }}</time> · {{ item.member }} · {{ item.name }}
        </span>
      </span>
      <span class="text-xs shrink-0">待续保 <i class="fa-solid fa-chevron-right"></i></span>
    </button>
    <button v-if="nearDueCount" @click="$emit('navigate-to-calendar')"
      class="flex items-center gap-3 w-full p-4 rounded-xl text-left bg-sky-50 border border-sky-100 text-sky-900 hover:bg-sky-100">
      <span class="min-w-0 flex-1 text-sm">
        <span v-if="nextPayment" class="flex flex-wrap items-center gap-2 mb-1">
          <time :datetime="nextPayment.dueDate" class="font-semibold text-sky-900">{{ nextPayment.dueDate.slice(5) }}</time>
          <span class="font-semibold break-words line-clamp-2 min-w-0">{{ nextPayment.member }} · {{ nextPayment.name }}</span>
        </span>
        <span class="text-xs">未来 30 天待缴 {{ nearDueCount }} 笔，共 ¥{{ formatMoney(nearDueAmount) }}</span>
      </span>
      <span class="text-xs font-medium shrink-0">日历 <i class="fa-solid fa-chevron-right"></i></span>
    </button>
  </div>
</template>

<script setup>
import { formatMoney } from '../../utils/helpers.js';

defineProps({
  nearRenewals: { type: Array, default: () => [] },
  unpaidCount: { type: Number, default: 0 },
  unpaidAmount: { type: Number, default: 0 },
  vehiclesExpiringCount: { type: Number, default: 0 },
  nextPayment: Object,
  nearDueCount: { type: Number, default: 0 },
  nearDueAmount: { type: Number, default: 0 }
});

defineEmits(['navigate-to-payments', 'navigate-to-vehicles', 'navigate-to-calendar']);
</script>
