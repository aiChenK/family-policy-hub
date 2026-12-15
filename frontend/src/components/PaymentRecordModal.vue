<template>
  <div class="fixed inset-0 !m-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
    <div
      class="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[94dvh] sm:max-h-[90dvh]"
    >
      <!-- 弹窗头部 -->
      <div class="p-4 sm:p-5 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2.5">
          <div
            class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-sm shrink-0"
            :class="isAddMode ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'"
          >
            <i :class="isAddMode ? 'fa-solid fa-plus' : 'fa-solid fa-pen-to-square'"></i>
          </div>
          <div>
            <h3 class="text-base font-semibold text-slate-900">
              {{ isAddMode ? '补录缴费' : '修改台账记录' }}
            </h3>
            <p class="text-sm text-slate-600 break-words line-clamp-2">
              {{ isAddMode ? '按应缴年月选择期次，另填实际扣款日期' : `${record.member} · ${record.name} (${record.dueDate})` }}
            </p>
          </div>
        </div>
        <button
          aria-label="关闭缴费编辑" :disabled="saving" @click="$emit('close')"
          class="size-11 shrink-0 text-slate-600 hover:text-slate-800 rounded-lg transition cursor-pointer"
        >
          <i class="fa-solid fa-xmark text-base"></i>
        </button>
      </div>

      <!-- 核心表单区域 -->
      <form @submit.prevent="handleSubmit" class="p-4 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-sm">
        <!-- 登记模式：选择关联保单与年份 -->
        <div v-if="isAddMode">
          <label class="block font-medium text-slate-700 mb-1.5">
            关联保单 <span class="text-rose-500">*</span>
          </label>
          <select
            v-model="selectedPolicyId"
            :disabled="!!policy"
            required
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-sky-500 transition"
          >
            <option value="" disabled>请选择要补录的保单...</option>
            <option
              v-for="p in policies"
              :key="p.id"
              :value="p.id"
            >
              {{ p.member }} - {{ p.name }} ({{ p.company || '未知机构' }} · {{ premiumLabel(p) }} ¥{{ p.premium }})
            </option>
          </select>
        </div>

        <div v-if="isAddMode || canMove" class="flex gap-3">
          <div class="min-w-0 flex-1">
            <label class="block font-medium text-slate-700 mb-1.5">
              应缴年份 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model.number="formData.year"
              type="number"
              min="1900"
              max="2200"
              required
              placeholder="如 2027"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 font-mono focus:bg-white focus:border-sky-500 transition"
            />
          </div>
          <label v-if="months.length" class="flex-1 font-medium text-slate-700">
            应缴月份
            <select v-model="formData.month" required class="mt-1.5 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <option v-for="m in months" :key="m" :value="m">{{ m }} 月</option>
            </select>
          </label>
        </div>
        <p v-if="record?.isAnnualRecord" class="text-xs text-amber-800">本笔覆盖整个保险年度，按全年金额编辑。</p>
        <p v-if="annualRecord" class="text-sm text-amber-800">所选月份已包含在 {{ annualRecord.dueDate }} 的整年记录中。请在台账中处理该笔记录。</p>
        <div v-else-if="needsRenewal" class="rounded-xl p-3 bg-amber-50 text-amber-900">
          所选期次超出当前保险期，请先登记 {{ renewal.dueDate }} 的续保。
          <button v-if="isAddMode" type="button" :disabled="saving" @click="$emit('renew', renewal)" class="font-semibold underline min-h-11 px-2">登记续保</button>
        </div>
        <p v-if="record?.isScheduledPayment" class="text-sm text-slate-600">
          本期由系统按期记账。请核对金额和日期后再确认。
        </p>

        <!-- 保费金额输入 -->
        <div class="space-y-1">
          <label class="block font-medium text-slate-700">
            当期实缴保费金额 (元) <span class="text-rose-500">*</span>
          </label>
          <div class="relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-500 text-sm">¥</span>
            <input
              v-model.number="formData.paidAmount" @input="amountEdited = true"
              type="number"
              step="0.01"
              min="0"
              required
              placeholder="输入缴费金额"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-7 pr-3 py-2.5 text-sm font-semibold font-mono text-slate-900 focus:bg-white focus:border-sky-500 transition"
            />
          </div>
          <p class="text-xs text-slate-500">
            适用于越惠保、医疗险等每年费率浮动的险种，台账实际支出将以此金额为准。
          </p>
        </div>

        <!-- 实缴扣款日期 -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-medium text-slate-700 mb-1.5">
              实际扣款 / 缴费日期
            </label>
            <input
              v-model="formData.paidDate" @input="dateEdited = true"
              type="date"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 font-mono focus:bg-white focus:border-sky-500 transition"
            />
          </div>
          <div>
            <label class="block font-medium text-slate-700 mb-1.5">
              当期扣费状态
            </label>
            <select required
              v-model="formData.paid"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:bg-white focus:border-sky-500 transition"
              :class="formData.paid === null ? 'text-slate-700' : formData.paid ? 'text-emerald-700 bg-emerald-50/50 border-emerald-200' : 'text-rose-700 bg-rose-50/50 border-rose-200'"
            >
              <option disabled :value="null">请选择缴费状态</option>
              <option :value="true">已确认缴费</option>
              <option :value="false">扣款失败 / 扣费异常</option>
            </select>
          </div>
        </div>

        <!-- 备注信息 -->
        <div>
          <label class="block font-medium text-slate-700 mb-1.5">
            记账备注与核销说明
          </label>
          <input
            v-model="formData.note"
            type="text"
            placeholder="如：2027年度提前续保 / 医保个账代扣 / 微信自费"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-sky-500 transition"
          />
        </div>

        <div v-if="!isAddMode" class="pt-2 border-t border-slate-100">
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-100 flex gap-2 items-center justify-between">
            <span class="text-xs leading-relaxed text-slate-600">忽略后，本期不计入支出和缴费提醒。可在台账的“更多”中恢复。</span>
            <button
              type="button"
              :disabled="saving" @click="$emit('skip', record)"
              class="px-2.5 min-h-11 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer"
            >
              忽略本期
            </button>
          </div>
        </div>

        <!-- 底部提交按钮 -->
        <div class="[&>button]:min-h-11 pt-4 flex items-center justify-end space-x-2 border-t border-slate-100">
          <button
            type="button"
            :disabled="saving" @click="$emit('close')"
            class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit" :disabled="saving || formData.paid === null || !!annualRecord || needsRenewal"
            class="px-5 py-2 bg-sky-700 hover:bg-sky-800 active:bg-sky-900 text-white rounded-xl font-semibold shadow-sm transition flex items-center space-x-1.5 cursor-pointer"
          >
            <i class="fa-solid fa-check text-xs"></i>
            <span>{{ saving ? '正在保存…' : isAddMode ? '保存并记入台账' : '保存修改' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue';
import { getTodayStr } from '../utils/helpers.js';
import {
  annualPremium, installmentDate, installmentPremium, insuranceYear, paymentCutoff, paymentMonthDay,
  periodsPerYear, policyPaymentKey, premiumLabel, policyAtYear
} from '../utils/payment-schedule.js';

const props = defineProps({
  record: Object,
  policy: Object,
  confirmPayment: Boolean,
  saving: Boolean,
  policies: { type: Array, required: true },
  schedule: { type: Array, required: true }
});
const emit = defineEmits(['close', 'save', 'skip', 'renew']);
const record = props.record;
const isAddMode = !record;
const selectedPolicyId = ref(props.policy?.id ?? record?.policyId ?? '');
const selectedPolicy = computed(() => props.policies.find(p => p.id === selectedPolicyId.value));
const canMove = record && !record.isArchive && !record.isVehicle && !record.isAnnualRecord;
const dateEdited = ref(props.confirmPayment || (record?.paidDate && record.paidDate !== record.dueDate));
const amountEdited = ref(false);
const formData = reactive({
  year: record?.year ?? new Date().getFullYear() + 1,
  month: record?.month || 0,
  paidAmount: record?.paidAmount ?? 0,
  paidDate: props.confirmPayment ? getTodayStr() : record?.paidDate || record?.dueDate || '',
  paid: record?.status === 'upcoming' ? (props.confirmPayment ? true : null) : record?.isPaid ?? true,
  note: record?.note ?? ''
});

const months = computed(() => {
  const p = selectedPolicy.value && policyAtYear(selectedPolicy.value, insuranceYear(selectedPolicy.value, formData.year, formData.month));
  if (!p || periodsPerYear(p) === 1) return [];
  const step = 12 / periodsPerYear(p);
  const [anchor] = paymentMonthDay(p);
  return Array.from({ length: periodsPerYear(p) }, (_, i) => (anchor - 1) % step + 1 + i * step);
});
const renewal = computed(() => props.schedule.find(item =>
  item.policyId === selectedPolicyId.value && item.status === 'renewal'
));
const changingPeriod = computed(() => isAddMode || (canMove && (record.year !== formData.year || record.month !== formData.month)));
const targetYear = computed(() => insuranceYear(selectedPolicy.value, formData.year, formData.month));
const needsRenewal = computed(() => changingPeriod.value && !!renewal.value && targetYear.value >= renewal.value.year);
const annualRecord = computed(() => changingPeriod.value && months.value.length && props.schedule.find(item =>
  item.policyId === selectedPolicyId.value && item.year === targetYear.value && item.isAnnualRecord
));

watch(selectedPolicy, policy => {
  if (!isAddMode || !policy) return;
  const next = renewal.value && props.schedule.findLast(item => item.policyId === policy.id && item.status === 'upcoming');
  formData.year = next?.year ?? renewal.value?.year ?? new Date().getFullYear() + 1;
  formData.month = next?.month || (months.value.length ? paymentMonthDay(policy)[0] : 0);
  dateEdited.value = false;
  amountEdited.value = false;
  updateDefaults();
}, { immediate: true });

watch(() => [formData.year, formData.month], updateDefaults);

function updateDefaults() {
  const policy = selectedPolicy.value;
  if (!policy || formData.year < 1900 || formData.year > 2200) return;
  const month = formData.month;
  if (!dateEdited.value) formData.paidDate = installmentDate(policy, formData.year, month);
  if (isAddMode && !amountEdited.value) {
    const terms = policyAtYear(policy, insuranceYear(policy, formData.year, month));
    formData.paidAmount = month ? installmentPremium(terms, month) : annualPremium(terms);
  }
}

function handleSubmit() {
  if (formData.paid === null || annualRecord.value || needsRenewal.value) return;
  const policyId = selectedPolicyId.value;
  let key = record?.key;
  if (isAddMode || canMove) {
    const month = formData.month;
    if (months.value.length ? !months.value.includes(month) : month) {
      alert('目标年度的缴费频次不同，请重新选择对应期次');
      return;
    }
    const cutoff = paymentCutoff(selectedPolicy.value);
    if (cutoff && installmentDate(selectedPolicy.value, formData.year, month) > cutoff) {
      alert('该保单已停缴，请核对缴费期次或保单停缴年份。');
      return;
    }
    key = policyPaymentKey(policyId, formData.year, month);
  }
  emit('save', {
    key,
    oldKey: record?.oldKey || (record && record.key !== key ? record.key : undefined),
    policyId, year: formData.year, paid: formData.paid,
    paidAmount: formData.paidAmount, paidDate: formData.paidDate, note: formData.note
  });
}
</script>
