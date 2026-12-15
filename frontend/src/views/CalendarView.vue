<template>
  <section class="space-y-4 sm:space-y-6">
    <div class="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 text-slate-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5">
      <div>
        <h3 class="text-base sm:text-lg font-bold">家庭缴费日历 · {{ near ? '未来 30 天' : '本年度' }}</h3>
        <button v-if="near" class="text-xs text-sky-700 underline" @click="$emit('show-year')">查看全年</button>
        <p class="text-slate-600 text-sm mt-1 leading-relaxed">按月查看缴费安排。按期记账的保单尚未核实扣款。</p>
      </div>
      <button
        @click="$emit('export-ics')"
        class="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-sky-50 text-sky-800 hover:bg-sky-100 min-h-11 rounded-lg text-sm font-medium transition shadow-sm flex items-center justify-center space-x-2 shrink-0 cursor-pointer"
      >
        <i class="fa-solid fa-calendar-plus text-sky-600"></i>
        <span>导出{{ near ? '未来 30 天' : '本年度' }}人身险日历（.ics）</span>
      </button>
    </div>

    <p v-if="!calendarGroups.length" class="text-center p-8 text-slate-600 text-sm">暂无缴费安排</p>
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-6">
      <div
        v-for="group in calendarGroups"
        :key="group.year * 100 + group.month"
        class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col"
      >
        <div class="p-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
          <div class="flex items-center space-x-2">
            <span class="w-8 h-8 rounded-lg bg-sky-800 text-white font-bold text-xs flex items-center justify-center shadow-sm">
              {{ group.month }}月
            </span>
            <span class="font-bold text-slate-800 text-sm">{{ group.year }} 年缴费安排</span>
          </div>
          <span class="text-xs font-bold text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200/80">
            当月合计 ¥{{ formatMoney(group.total) }}
          </span>
        </div>

        <div class="p-4 space-y-3 flex-1">
          <div
            v-for="item in group.items"
            :key="item.key"
            class="p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-sky-200 hover:shadow-sm transition"
          >
            <div class="flex justify-between items-start gap-2">
              <div class="flex items-center flex-wrap gap-1">
                <span class="text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-100 mr-1">
                  {{ String(group.month).padStart(2, '0') }}-{{ String(item.paymentDay).padStart(2, '0') }}
                </span>
                <span class="font-bold text-slate-900 text-xs">{{ item.member }}</span>
                <!-- 缴费状态标签 -->
                <span
                  v-if="item.status === 'unpaid'"
                  class="text-xs text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded font-bold inline-flex items-center"
                >
                  <i class="fa-solid fa-triangle-exclamation mr-0.5 text-xs"></i>扣款异常
                </span>
                <span
                  v-else-if="item.isPaid"
                  class="text-xs text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded font-medium inline-flex items-center"
                >
                  <i class="fa-solid fa-check mr-0.5 text-xs"></i>{{ paymentStatusLabel(item) }}
                </span>
                <span v-else class="text-xs text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">待缴</span>
              </div>
              <span class="font-semibold text-slate-900 text-sm whitespace-nowrap">¥{{ formatMoney(item.premium) }}</span>
            </div>
            <div class="mt-1 text-sm text-slate-800 font-medium">{{ item.name }}</div>
            <div class="mt-0.5 text-xs text-slate-600 flex flex-wrap gap-1 justify-between">
              <span>{{ item.company }} · {{ item.type }}</span>
              <span v-if="item.isVehicle">{{ item.amount }}</span>
              <span v-else>{{ periodLabel(item) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { periodLabel, paymentStatusLabel } from '../utils/payment-schedule.js';
import { formatMoney } from '../utils/helpers.js';

defineProps({
  near: Boolean,
  calendarGroups: { type: Array, default: () => [] }
});

defineEmits(['export-ics', 'show-year']);
</script>
