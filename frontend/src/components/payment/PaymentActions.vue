<template>
  <button v-if="item.status === 'skipped'" @click="$emit('skip-record', item)"
    class="min-h-11 px-3 md:min-h-8 md:px-1 rounded-lg text-sky-800 hover:bg-sky-50">
    恢复本期
  </button>
  <div v-else class="inline-flex flex-wrap items-center gap-2 text-sm md:text-xs">
    <button @click="$emit('edit-record', item)" class="min-h-11 px-3 md:min-h-8 md:px-1 rounded-lg bg-white text-sky-800 hover:bg-sky-50">
      编辑
    </button>
    <button v-if="item.status === 'upcoming'" @click="$emit('edit-record', item, true)" class="min-h-11 px-3 md:min-h-8 md:px-1 rounded-lg text-sky-800 hover:bg-sky-50">
      转实缴
    </button>
    <button v-else @click="$emit('toggle-confirm', item, item.status === 'unpaid')" class="min-h-11 px-3 md:min-h-8 md:px-1 rounded-lg hover:bg-slate-100" :class="item.status === 'unpaid' ? 'text-emerald-800' : 'text-slate-700'">
      {{ item.status === 'unpaid' ? '恢复已缴' : '标记异常' }}
    </button>
    <button @click="$emit('skip-record', item)" class="min-h-11 px-3 md:min-h-8 md:px-1 rounded-lg text-slate-600 hover:bg-slate-100" title="忽略本期，可在台账的“更多”中恢复">
      忽略本期
    </button>
  </div>
</template>

<script setup>
defineProps({ item: { type: Object, required: true } });
defineEmits(['edit-record', 'toggle-confirm', 'skip-record']);
</script>
