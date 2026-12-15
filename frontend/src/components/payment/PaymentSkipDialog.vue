<template>
  <dialog ref="dialog" aria-labelledby="skip-title" @cancel.prevent="cancel"
    class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/50">
    <form @submit.prevent="submit" class="space-y-4 p-5 text-sm">
      <h2 id="skip-title" class="text-lg font-semibold">{{ restore ? '恢复本期' : '忽略本期' }}</h2>
      <div class="rounded-xl bg-slate-50 p-3">
        <p class="font-medium break-words">{{ item.member }} · {{ item.name }}</p>
        <p class="mt-1 text-slate-600">{{ item.dueDate }}　¥{{ formatMoney(item.premium) }} · {{ periodLabel(item) }}</p>
        <p v-if="restore" class="mt-2 break-words text-slate-700">忽略原因　{{ item.skipReason }}</p>
      </div>
      <p v-if="restore" class="leading-relaxed text-slate-600">
        恢复后将按原记录和保障期重新计算。旧版未保存原状态的记录按应缴日判断。恢复不会自动续保。
      </p>
      <template v-else>
        <p class="leading-relaxed text-slate-600">
          {{ item.isAnnualRecord ? '这笔记录覆盖整个保险年度，忽略后全年' : '忽略后，本期' }}不计入支出和缴费提醒。保单和续保提醒仍保留，可在台账的“更多”中恢复。
        </p>
        <fieldset :disabled="saving">
          <legend class="mb-2 font-medium">选择忽略原因</legend>
          <div class="grid grid-cols-2 gap-2">
            <label v-for="option in reasons" :key="option" class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3"
              :class="choice === option ? 'border-sky-600 bg-sky-50 text-sky-900' : 'border-slate-200 hover:bg-slate-50'">
              <input type="radio" name="reason" v-model="choice" :value="option" required class="accent-sky-700" />
              {{ option }}
            </label>
          </div>
          <input v-if="choice === '其他'" v-model.trim="customReason" required maxlength="60"
            aria-label="其他忽略原因" placeholder="请填写原因，最多 60 字" class="mt-2 min-h-11 w-full rounded-lg border border-slate-200 px-3" />
        </fieldset>
      </template>
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" :disabled="saving" @click="cancel" class="min-h-11 rounded-lg bg-slate-100 px-4 hover:bg-slate-200">取消</button>
        <button type="submit" :disabled="!canSubmit" class="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white hover:bg-sky-800 disabled:opacity-50">
          {{ saving ? '正在保存…' : restore ? '确认恢复' : '确认忽略' }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { formatMoney } from '../../utils/helpers.js';
import { periodLabel } from '../../utils/payment-schedule.js';

const props = defineProps({ item: { type: Object, required: true }, saving: Boolean });
const emit = defineEmits(['close', 'confirm']);
const dialog = ref(null);
const restore = props.item.status === 'skipped';
const reasons = ['本期未参保', '保费豁免', '重复记录', '其他'];
const choice = ref('');
const customReason = ref('');
const reason = computed(() => choice.value === '其他' ? customReason.value : choice.value);
const canSubmit = computed(() => !props.saving && (restore || !!reason.value));

onMounted(() => dialog.value.showModal());
onBeforeUnmount(() => dialog.value.close());

function cancel() {
  if (!props.saving) emit('close');
}

function submit() {
  if (canSubmit.value) emit('confirm', reason.value);
}
</script>
