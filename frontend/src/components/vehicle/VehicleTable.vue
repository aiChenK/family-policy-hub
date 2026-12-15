<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
    <div class="overflow-x-auto custom-scrollbar">
      <table class="min-w-[1260px] w-full text-xs text-left border-separate border-spacing-0">
        <thead class="bg-slate-50 font-semibold text-slate-600">
          <tr>
            <!-- 固定头部首列：车牌号 (移动端紧凑化) -->
            <th class="sticky left-0 z-20 bg-slate-50 py-3 px-2.5 sm:px-4 whitespace-nowrap min-w-[92px] sm:min-w-[110px] shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)] border-r border-slate-200/80">
              车牌号
            </th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[140px]">车型</th>
            <!-- 所有人列加宽，尽量不换行 -->
            <th class="py-3 px-4 whitespace-nowrap min-w-[240px]">所有人</th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[90px]">最新保司</th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[80px]">三者保额</th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[105px]">商业险保费</th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[110px]">交强+车船税</th>
            <!-- 新增：总保费列（方案C：双行直观并列 应付 与 实付/返现） -->
            <th class="py-3 px-4 whitespace-nowrap min-w-[140px]">总保费</th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[110px]">商业险到期日</th>
            <th class="py-3 px-4 whitespace-nowrap min-w-[140px]">保险状态</th>
            <th class="sticky right-0 z-20 bg-slate-50 py-3 px-3 sm:px-4 text-right whitespace-nowrap min-w-[110px] sm:min-w-[120px] shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
              操作
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="{ veh, records, active, status, next, badge, total, cashback } in rows"
            :key="veh.id"
            class="group hover:bg-slate-50/80 transition-colors"
          >
            <!-- 固定头部首列：车牌号（稍微放大、加粗等宽、跟随整行hover底色） -->
            <td class="border-b border-b-slate-100 sticky left-0 z-10 bg-white group-hover:bg-slate-50 transition-colors py-3 px-2.5 sm:px-4 whitespace-nowrap min-w-[92px] shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)] border-r border-slate-200/80">
              <span class="font-mono font-bold text-xs sm:text-sm text-slate-900 tracking-wide select-all">
                {{ veh.plateNo }}
              </span>
            </td>

            <!-- 车型 -->
            <td class="border-b border-slate-100 py-3 px-4 font-medium text-slate-800 whitespace-nowrap min-w-[140px]">
              {{ veh.model }}
            </td>

            <!-- 所有人：加宽不折行 -->
            <td class="border-b border-slate-100 py-3 px-4 min-w-[240px] whitespace-nowrap text-slate-700">
              <div class="flex items-center space-x-1.5 flex-nowrap">
                <span
                  v-if="veh.isCompany || veh.companyName"
                  class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold shrink-0"
                >
                  公户
                </span>
                <span class="font-medium text-slate-800" :title="veh.companyName || veh.owner">
                  {{ veh.companyName || veh.owner }}
                </span>
                <!-- 行驶证快速查看按钮 (如有) -->
                <button
                  v-if="veh.attachments && veh.attachments.length > 0"
                  type="button"
                  @click.stop="openAttachmentPreview(veh.attachments[0], veh.attachments)"
                  class="text-[10px] text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 px-1.5 py-0.5 rounded-md border border-sky-200 inline-flex items-center space-x-0.5 shrink-0 transition cursor-pointer"
                  :title="'查看行驶证原件：' + veh.attachments[0].name"
                >
                  <i class="fa-solid fa-id-card text-[9px] text-sky-600"></i>
                  <span>行驶证</span>
                  <i class="fa-regular fa-eye text-[9px] text-sky-500"></i>
                </button>
              </div>
              <div v-if="veh.isCompany || veh.companyName" class="flex items-center space-x-2 text-[11px] text-slate-400 mt-0.5 whitespace-nowrap">
                <span v-if="veh.driver">使用人: {{ veh.driver }}</span>
                <button
                  type="button"
                  @click.stop="$emit('view-company', veh.companyName || veh.owner)"
                  class="text-[10px] text-indigo-600 hover:text-indigo-800 underline flex items-center space-x-0.5 cursor-pointer"
                  title="查看营业执照与开票代码"
                >
                  <i class="fa-regular fa-file-lines text-[9px]"></i>
                  <span>执照/开票</span>
                </button>
              </div>
            </td>

            <!-- 最新保司 -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[90px] text-slate-600">
              {{ active ? (active.company || '-') : (records.length > 0 ? status : '未录保单') }}
            </td>

            <!-- 三者保额 -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[80px] text-slate-700">
              {{ active?.thirdPartyAmount || '-' }}
            </td>

            <!-- 商业险保费 -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[105px] font-bold text-slate-900">
              <template v-if="active">
                <span v-if="active.commercialPremium">
                  ¥{{ formatMoney(active.commercialPremium) }}
                </span>
                <span v-else-if="active.totalPremium" class="text-indigo-700">
                  总¥{{ formatMoney(active.totalPremium) }}
                </span>
                <span v-else>-</span>
              </template>
              <template v-else-if="records.length > 0">
                <span class="text-rose-500 text-[11px] font-normal">{{ status }}</span>
              </template>
              <template v-else>-</template>
            </td>

            <!-- 交强+车船税：驾乘险换行展示 -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[110px] font-medium text-slate-700">
              <template v-if="active">
                <div
                  v-if="(Number(active.compulsoryPremium) || 0) + (Number(active.tax) || 0) > 0"
                  class="flex flex-col items-start leading-tight"
                >
                  <span class="text-slate-800">
                    ¥{{ formatMoney((Number(active.compulsoryPremium) || 0) + (Number(active.tax) || 0)) }}
                  </span>
                  <span
                    v-if="active.accidentPremium"
                    class="text-[10px] text-purple-600 font-medium mt-0.5"
                  >
                    驾乘 ¥{{ formatMoney(active.accidentPremium) }}
                  </span>
                </div>
                <div
                  v-else-if="active.accidentPremium"
                  class="flex flex-col items-start leading-tight"
                >
                  <span class="text-slate-400">-</span>
                  <span class="text-[10px] text-purple-600 font-medium mt-0.5">
                    驾乘 ¥{{ formatMoney(active.accidentPremium) }}
                  </span>
                </div>
                <span v-else class="text-slate-400">-</span>
              </template>
              <template v-else-if="records.length > 0">
                <span class="text-rose-500 text-[11px] font-normal">{{ status }}</span>
              </template>
              <template v-else><span class="text-slate-400">-</span></template>
            </td>

            <!-- 总保费列（方案C：双行直观并列 应付 与 实付/返现） -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[140px]">
              <template v-if="active">
                <div v-if="total !== null" class="flex flex-col items-start leading-tight">
                  <!-- 有返现时：第一行应付，第二行实付与返现 -->
                  <template v-if="cashback > 0">
                    <span class="text-[11px] text-slate-500 font-mono">
                      应付 ¥{{ formatMoney(total) }}
                    </span>
                    <span class="text-xs font-bold text-emerald-700 font-mono mt-0.5">
                      实付 ¥{{ formatMoney(Math.max(0, total - cashback)) }}
                      <span class="text-[10px] font-medium text-emerald-600 ml-0.5">(返¥{{ formatMoney(cashback) }})</span>
                    </span>
                  </template>
                  <!-- 无返现时：直接醒目展示总保费 -->
                  <template v-else>
                    <span class="font-bold text-sm text-slate-900 font-mono">
                      ¥{{ formatMoney(total) }}
                    </span>
                  </template>
                </div>
                <span v-else class="text-slate-400">-</span>
              </template>
              <template v-else-if="records.length > 0">
                <span class="text-rose-500 text-[11px] font-normal">{{ status }}</span>
              </template>
              <template v-else>
                <span class="text-slate-400">-</span>
              </template>
            </td>

            <!-- 商业险到期日 -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[110px] font-mono text-slate-600">
              <span v-if="active">{{ active.endDate }}</span>
              <span v-else-if="records.length" class="text-slate-500">{{ status }}</span>
              <span v-else>-</span>
            </td>

            <!-- 保险状态：精致徽标、圆点指示灯、防折行 -->
            <td class="border-b border-slate-100 py-3 px-4 whitespace-nowrap min-w-[140px]">
              <div
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border shadow-2xs"
                :class="badge.badgeClass"
              >
                <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="badge.dotClass"></span>
                <span>{{ badge.label }}</span>
                <span
                  v-if="badge.subText"
                  class="text-xs font-mono"
                >
                  ({{ badge.subText }})
                </span>
              </div>
            </td>

            <td class="border-b border-b-slate-100 sticky right-0 z-10 bg-white group-hover:bg-slate-50 transition-colors py-2.5 px-3 sm:px-4 text-right whitespace-nowrap min-w-[110px] shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
              <div class="inline-flex flex-col items-end justify-center gap-1.5 max-md:[&_button]:min-h-10">
                <!-- 第一行：核心保单业务操作 -->
                <div class="flex items-center gap-2">
                  <button
                    v-if="records.length > 0 && !next"
                    @click="$emit('renew', veh)"
                    class="text-sky-600 hover:text-sky-800 font-semibold inline-flex items-center gap-1 cursor-pointer transition text-xs"
                    title="录入新一期续保单"
                  >
                    <i class="fa-solid fa-arrows-rotate text-[10px]"></i>
                    <span>续保</span>
                  </button>
                  <button
                    v-else-if="!records.length"
                    @click="$emit('add-policy', veh.id)"
                    class="text-sky-600 hover:text-sky-800 font-semibold inline-flex items-center gap-1 cursor-pointer transition text-xs"
                    title="录入首期车险保单"
                  >
                    <i class="fa-solid fa-plus text-[10px]"></i>
                    <span>录保单</span>
                  </button>
                  <span v-if="!next" class="text-slate-200 text-xs">|</span>
                  <button
                    type="button"
                    @click="$emit('open-history', veh)"
                    class="text-slate-600 hover:text-slate-900 font-medium cursor-pointer transition text-xs"
                    title="打开历年车险投保档案与凭证弹窗"
                  >
                    历年({{ records.length }})
                  </button>
                </div>
                <!-- 第二行：车辆基础信息与管理操作 -->
                <div class="flex items-center gap-2 text-[11px]">
                  <button
                    @click="$emit('edit-vehicle', veh)"
                    class="text-slate-400 hover:text-slate-700 cursor-pointer transition"
                    title="修改车辆与所有人档案"
                  >
                    编辑车辆
                  </button>
                  <span class="text-slate-200">|</span>
                  <button
                    @click="$emit('delete-vehicle', veh.id)"
                    class="text-rose-400 hover:text-rose-600 cursor-pointer transition"
                    title="删除该车辆档案"
                  >
                    删除
                  </button>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { formatMoney } from '../../utils/helpers.js';
import { computed } from 'vue';
import { vehicleCoverage } from '../../utils/vehicle-helpers.js';
import { openAttachmentPreview } from '../../composables/useAttachmentPreview.js';

const props = defineProps({
  today: String,
  filteredVehicles: { type: Array, default: () => [] }
});

defineEmits([
  'view-company',
  'renew',
  'add-policy',
  'open-history',
  'edit-vehicle',
  'delete-vehicle'
]);

const rows = computed(() => props.filteredVehicles.map(veh => {
  const coverage = vehicleCoverage(veh, props.today);
  const { records, active, status, next } = coverage;
  return { veh, records, active, status, next, badge: getInsuranceStatusInfo(coverage),
    total: getTotalPremium(active), cashback: Number(active?.cashback) || 0 };
}));

function getTotalPremium(p) {
  if (!p) return null;
  if (p.totalPremium !== null && p.totalPremium !== undefined && p.totalPremium !== '' && !isNaN(Number(p.totalPremium))) {
    return Number(p.totalPremium);
  }
  const c = Number(p.commercialPremium) || 0;
  const comp = Number(p.compulsoryPremium) || 0;
  const t = Number(p.tax) || 0;
  const acc = Number(p.accidentPremium) || 0;
  const total = c + comp + t + acc;
  return total > 0 ? total : null;
}

function getInsuranceStatusInfo({ status, days, renewed, needsRenewal, next }) {
  if (days === null) {
    return {
      label: status,
      subText: '',
      dotClass: 'bg-slate-400',
      badgeClass: 'bg-slate-50 text-slate-600 border-slate-200/80',
    };
  }
  if (days < 0) {
    return {
      label: '已脱保',
      subText: next ? `下期 ${next.startDate} 生效` : `脱保${Math.abs(days)}天`,
      dotClass: 'bg-rose-500',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
    };
  }
  if (needsRenewal) {
    return {
      label: days === 0 ? '今日到期' : '即将到期',
      subText: next ? '保障有空档' : days === 0 ? '请续保' : `剩${days}天`,
      dotClass: 'bg-amber-500',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
    };
  }
  return {
    label: renewed ? '已续保' : '在保中',
    subText: renewed ? `下期 ${next.startDate} 生效` : `剩${days}天`,
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  };
}
</script>
