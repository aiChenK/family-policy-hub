<template>
  <div class="min-h-dvh w-full flex items-center justify-center bg-slate-950 p-4">
    <div class="w-full max-w-md bg-slate-900 rounded-2xl border border-slate-700 p-6 sm:p-10 text-center">
      <i class="fa-solid fa-shield-halved text-sky-300 text-4xl mb-4"></i>
      <h1 class="text-xl font-semibold text-white">家庭保险资产管理系统</h1>
      <p class="text-sm text-slate-300 leading-relaxed mt-2 mb-6">输入访问密码，查看家庭保单与缴费记录。</p>

      <!-- 密码输入与解锁表单 -->
      <form @submit.prevent="submitForm" class="space-y-5 text-left">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-2 flex items-center justify-between">
            <span>访问密码</span>
            <span v-if="authState.error" class="text-xs text-rose-400 lowercase font-normal flex items-center gap-1">
              <i class="fa-solid fa-circle-exclamation text-xs"></i>
              {{ authState.error }}
            </span>
          </label>
          <div class="relative group">
            <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 group-focus-within:text-sky-400 transition-colors">
              <i class="fa-solid fa-key text-xs"></i>
            </div>
            <input
              ref="inputRef"
              :type="authState.showPassword ? 'text' : 'password'"
              v-model="authState.password"
              placeholder="请输入访问密码"
              autocomplete="current-password"
              autofocus
              class="w-full pl-10 pr-11 py-3.5 text-sm bg-slate-950/60 text-white placeholder-slate-500 rounded-xl border transition-colors duration-200 focus:outline-none"
              :class="[
                authState.error
                  ? 'border-rose-500/80 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                  : 'border-slate-700/80 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 hover:border-slate-600'
              ]"
            />
            <button
              type="button"
              @click="authState.showPassword = !authState.showPassword"
              class="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-200 transition-colors text-sm"
              title="切换密码明暗显示"
              :aria-label="authState.showPassword ? '隐藏密码' : '显示密码'"
            >
              <i :class="authState.showPassword ? 'fa-eye-slash' : 'fa-eye'" class="fa-solid text-xs"></i>
            </button>
          </div>
        </div>

        <!-- 解锁提交按钮 -->
        <button
          type="submit"
          :disabled="authState.loading || !authState.password"
          class="w-full py-3.5 px-5 bg-sky-700 hover:bg-sky-800 text-white font-semibold text-sm rounded-xl transition-colors duration-200 flex items-center justify-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <i v-if="authState.loading" class="fa-solid fa-spinner fa-spin text-sm"></i>
          <span>{{ authState.loading ? '正在验证' : '解锁' }}</span>
          <i v-if="!authState.loading" class="fa-solid fa-arrow-right text-xs"></i>
        </button>
      </form>

    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick } from 'vue';

const props = defineProps({
  authState: { type: Object, required: true }
});

const emit = defineEmits(['login']);

const inputRef = ref(null);

const submitForm = () => {
  if (props.authState.loading || !props.authState.password) return;
  emit('login');
};

watch(
  () => props.authState.error,
  (newVal) => {
    if (newVal) {
      nextTick(() => {
        if (inputRef.value) {
          inputRef.value.focus();
          inputRef.value.select();
        }
      });
    }
  }
);
</script>
