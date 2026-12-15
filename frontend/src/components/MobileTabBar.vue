<template>
  <div class="md:hidden mobile-tab-bar select-none">
    <nav aria-label="主导航" class="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-safe">
      <div class="grid grid-cols-5 h-16 text-xs font-medium">
        <button v-for="tab in tabs" :key="tab.id" type="button" @click="selectTab(tab.id)"
          :aria-current="currentTab === tab.id ? 'page' : undefined"
          class="flex flex-col items-center justify-center gap-1 transition-colors"
          :class="currentTab === tab.id ? 'text-sky-800 bg-sky-50' : 'text-slate-600'">
          <span class="relative">
            <i class="fa-solid text-lg" :class="tab.icon"></i>
            <span v-if="tab.alert" class="absolute top-0 -right-1.5 size-2 rounded-full bg-rose-600" aria-label="有待处理事项"></span>
          </span>
          {{ tab.name }}
        </button>
        <button type="button" @click="toggleMoreSheet" :aria-expanded="showMoreSheet"
          class="flex flex-col items-center justify-center gap-1"
          :class="isEmergencyOrCalendarActive || showMoreSheet ? 'text-sky-800 bg-sky-50' : 'text-slate-600'">
          <i class="fa-solid text-lg" :class="currentTab === 'calendar' ? 'fa-calendar-days' : 'fa-kit-medical'"></i>
          应急·更多
        </button>
      </div>
    </nav>
    <div v-if="showMoreSheet" class="fixed inset-0 z-40 bg-slate-900/30" @click="showMoreSheet = false"></div>

    <!-- 更多功能底部快捷抽屉浮层 -->
    <transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-4"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 translate-y-4"
    >
      <div
        v-if="showMoreSheet"
        class="fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3 max-h-[90dvh] overflow-y-auto overscroll-contain"
      >
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <span class="text-base font-semibold text-slate-800">应急与更多服务</span>
          <button
            @click="showMoreSheet = false"
            aria-label="关闭菜单" class="text-slate-600 size-10 text-lg"
          >
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
          <!-- 就医应急卡 -->
          <button
            @click="selectTab('emergency')"
            class="flex flex-col items-center justify-center p-3 rounded-xl border transition text-center"
            :class="currentTab === 'emergency' ? 'bg-rose-50 border-rose-200 text-rose-700 font-bold' : 'bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-700'"
          >
            <div class="text-rose-700 text-lg mb-1">
              <i class="fa-solid fa-kit-medical"></i>
            </div>
            <span class="text-sm font-semibold">就医应急卡</span>
            <span class="text-xs text-slate-600 mt-0.5">理赔与报案电话</span>
          </button>

          <!-- 缴费日历 -->
          <button
            @click="selectTab('calendar')"
            class="flex flex-col items-center justify-center p-3 rounded-xl border transition text-center"
            :class="currentTab === 'calendar' ? 'bg-sky-50 border-sky-200 text-sky-700 font-bold' : 'bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-700'"
          >
            <div class="text-slate-600 text-lg mb-1">
              <i class="fa-solid fa-calendar-days"></i>
            </div>
            <span class="text-sm font-semibold">缴费日历</span>
            <span class="text-xs text-slate-600 mt-0.5">按月查看缴费</span>
          </button>

          <!-- 保司电话配置 -->
          <button
            @click="triggerAction('open-phones')"
            class="flex flex-col items-center justify-center p-3 rounded-xl border bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-700 transition text-center"
          >
            <div class="text-slate-600 text-lg mb-1">
              <i class="fa-solid fa-phone-volume"></i>
            </div>
            <span class="text-sm font-semibold">保司热线</span>
            <span class="text-xs text-slate-600 mt-0.5">报案电话管理</span>
          </button>

          <!-- 家庭成员档案 -->
          <button
            @click="triggerAction('open-members')"
            class="flex flex-col items-center justify-center p-3 rounded-xl border bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-700 transition text-center"
          >
            <div class="text-slate-600 text-lg mb-1">
              <i class="fa-solid fa-users"></i>
            </div>
            <span class="text-sm font-semibold">成员档案</span>
            <span class="text-xs text-slate-600 mt-0.5">管理家庭资料</span>
          </button>

          <!-- 企业主体资质 -->
          <button
            @click="triggerAction('open-companies')"
            class="flex flex-col items-center justify-center p-3 rounded-xl border bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-700 transition text-center"
          >
            <div class="text-slate-600 text-lg mb-1">
              <i class="fa-solid fa-building"></i>
            </div>
            <span class="text-sm font-semibold">企业资质</span>
            <span class="text-xs text-slate-600 mt-0.5">公户车税号备查</span>
          </button>

          <!-- 导出日历订阅 -->
          <button
            @click="triggerAction('export-ics')"
            class="flex flex-col items-center justify-center p-3 rounded-xl border bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-700 transition text-center"
          >
            <div class="text-slate-600 text-lg mb-1">
              <i class="fa-solid fa-calendar-check"></i>
            </div>
            <span class="text-sm font-semibold">导出日历</span>
            <span class="text-xs text-slate-600 mt-0.5">人身险 .ics 文件</span>
          </button>
        </div>
      </div>
    </transition>

  </div>
</template>

<script setup>
import { ref, computed } from 'vue';

const props = defineProps({
  currentTab: { type: String, required: true },
  unpaidCount: { type: Number, default: 0 },
  vehiclesExpiringCount: { type: Number, default: 0 }
});

const emit = defineEmits([
  'update:currentTab',
  'open-phones',
  'open-members',
  'open-companies',
  'export-ics'
]);

const tabs = computed(() => [
  { id: 'dashboard', name: '概览', icon: 'fa-shield-halved', alert: props.unpaidCount || props.vehiclesExpiringCount },
  { id: 'policies', name: '保单', icon: 'fa-file-shield' },
  { id: 'vehicles', name: '爱车', icon: 'fa-car-rear', alert: props.vehiclesExpiringCount },
  { id: 'payments', name: '台账', icon: 'fa-receipt', alert: props.unpaidCount }
]);
const showMoreSheet = ref(false);

const isEmergencyOrCalendarActive = computed(() => {
  return props.currentTab === 'emergency' || props.currentTab === 'calendar';
});

function selectTab(tabId) {
  emit('update:currentTab', tabId);
  showMoreSheet.value = false;
}

function toggleMoreSheet() {
  showMoreSheet.value = !showMoreSheet.value;
}

function triggerAction(actionName) {
  emit(actionName);
  showMoreSheet.value = false;
}
</script>
