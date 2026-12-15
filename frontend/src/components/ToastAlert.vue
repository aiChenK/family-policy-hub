<template>
  <transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="transform -translate-y-2 opacity-0"
    enter-to-class="transform translate-y-0 opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="toast.show"
      :class="toast.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : toast.type === 'info' ? 'bg-white border-slate-200 text-slate-800' : 'bg-rose-50 border-rose-200 text-rose-800'"
      class="fixed z-[100] bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-6 inset-x-3 mx-auto max-w-md pl-4 pr-1 py-1 rounded-xl border flex items-center justify-between shadow-md [overflow-wrap:anywhere]"
      :role="toast.type === 'error' ? 'alert' : 'status'"
    >
      <div class="flex items-center space-x-3">
        <i
          :class="toast.type === 'success' ? 'fa-circle-check text-emerald-500' : 'fa-circle-exclamation'"
          class="fa-solid text-lg"
        ></i>
        <span class="text-sm font-medium">{{ toast.message }}</span>
      </div>
      <button @click="$emit('close')" aria-label="关闭提示" class="size-11 shrink-0 text-slate-600 hover:text-slate-900 text-sm">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
  </transition>
</template>

<script setup>
defineProps({
  toast: {
    type: Object,
    required: true
  }
});

defineEmits(['close']);
</script>
