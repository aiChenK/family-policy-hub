<template>
  <div class="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 text-sm text-slate-600">
    <div class="bg-white p-4">
      家庭车辆
      <p class="my-1 text-xl text-slate-950 font-semibold">{{ vehicleTotalCount }} 辆</p>
      <p class="text-xs">{{ vehiclesWithInsuranceCount }} 辆在保 · {{ vehiclesWithoutInsuranceCount }} 辆待录</p>
    </div>
    <div class="bg-white p-4">
      年度车险保费
      <p class="my-1 text-lg sm:text-xl text-slate-950 font-semibold break-words">¥{{ formatMoney(totalVehiclePremium) }}</p>
      <p class="text-xs">按在保车辆汇总</p>
    </div>
    <button @click="$emit('filter-expiring')" class="p-4 text-left hover:bg-slate-50" :class="expiringSoonCount ? 'text-amber-900 bg-amber-50' : 'bg-white'">
      续保提醒
      <span class="block my-1 text-xl font-semibold">{{ expiringSoonCount }} 辆 <i class="fa-solid fa-chevron-right text-xs"></i></span>
      <span class="block text-xs">30 天内到期或已脱保</span>
    </button>
    <div class="bg-white p-4">
      年检提醒
      <p class="my-1 text-xl text-slate-950 font-semibold">{{ inspectionSoonCount }} 辆</p>
      <p class="text-xs">按初登与年检日期推算</p>
    </div>
  </div>
</template>

<script setup>
import { formatMoney } from '../../utils/helpers.js';

defineProps({
  vehicleTotalCount: { type: Number, default: 0 },
  vehiclesWithInsuranceCount: { type: Number, default: 0 },
  vehiclesWithoutInsuranceCount: { type: Number, default: 0 },
  totalVehiclePremium: { type: Number, default: 0 },
  expiringSoonCount: { type: Number, default: 0 },
  inspectionSoonCount: { type: Number, default: 0 }
});

defineEmits(['filter-expiring']);
</script>
