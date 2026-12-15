<template>
  <Teleport to="body">
    <div
      v-if="previewState.show && currentAttachment"
      class="fixed inset-0 z-[90] bg-slate-950 pt-safe pb-safe flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      :aria-label="currentAttachment.name || '附件预览'"
    >
      <!-- 顶部固定工具栏 -->
      <header class="shrink-0 bg-slate-900/95 border-b border-slate-800 px-3 sm:px-5 py-2 grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 text-white">
        <!-- 左侧文件标识与名称 -->
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            :class="detectedType === 'pdf' ? 'bg-rose-500/20 text-rose-400' : 'bg-sky-500/20 text-sky-400'"
          >
            <i class="fa-regular text-base" :class="detectedType === 'pdf' ? 'fa-file-pdf' : 'fa-file-image'"></i>
          </div>
          <div class="min-w-0">
            <h3 class="text-sm font-semibold text-slate-100 truncate" :title="currentAttachment.name">
              {{ currentAttachment.name || '保单附件预览' }}
            </h3>
            <div class="flex items-center gap-2 text-xs text-slate-300 flex-wrap">
              <span v-if="detectedType === 'pdf' && totalPages > 0">共 {{ totalPages }} 页</span>
              <span v-if="currentAttachment.size">{{ formatSize(currentAttachment.size) }}</span>
              <span v-if="previewState.attachments.length > 1" class="text-sky-400 font-medium">
                {{ previewState.currentIndex + 1 }} / {{ previewState.attachments.length }} 份附件
              </span>
            </div>
          </div>
        </div>

        <!-- 右侧缩放、下载与关闭按钮 -->
        <div class="contents">
          <!-- 缩放控制（PDF 或图片加载成功后展示） -->
          <div
            v-if="!loading && !errorMessage && (detectedType === 'pdf' || detectedType === 'image')"
            class="row-start-2 col-span-3 sm:row-auto sm:col-span-1 flex justify-center items-center bg-slate-800 border border-slate-700 rounded-lg p-0.5 text-xs"
          >
            <button
              type="button"
              @click="adjustZoom(-0.25)"
              :disabled="zoom <= 0.5"
              class="size-11 sm:size-9 flex items-center justify-center rounded-md hover:bg-slate-700 disabled:opacity-35 transition cursor-pointer"
              title="缩小"
            >
              <i class="fa-solid fa-minus text-[10px]"></i>
            </button>
            <button
              type="button"
              @click="resetZoom"
              class="px-4 h-11 sm:h-9 flex items-center justify-center font-mono text-[11px] text-slate-200 hover:bg-slate-700 rounded-md transition cursor-pointer"
              title="重置为适合屏幕宽度"
            >
              {{ Math.round(zoom * 100) }}%
            </button>
            <button
              type="button"
              @click="adjustZoom(0.25)"
              :disabled="zoom >= 2.5"
              class="size-11 sm:size-9 flex items-center justify-center rounded-md hover:bg-slate-700 disabled:opacity-35 transition cursor-pointer"
              title="放大"
            >
              <i class="fa-solid fa-plus text-[10px]"></i>
            </button>
          </div>

          <!-- 下载原件按钮 -->
          <a
            :href="imageObjectUrl || undefined"
            :download="currentAttachment.name || 'attachment'"
            class="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 h-11 sm:h-9 rounded-lg bg-sky-700 hover:bg-sky-500 active:bg-sky-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
            title="下载原始文件到本地"
          >
            <i class="fa-solid fa-download text-[11px]"></i>
            <span>下载</span>
          </a>

          <!-- 关闭按钮 -->
          <button
            type="button"
            @click="closeAttachmentPreview"
            class="size-11 sm:size-9 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
            title="关闭预览 (Esc)"
          >
            <i class="fa-solid fa-xmark text-base"></i>
          </button>
        </div>
      </header>

      <!-- 多附件快捷切换条 -->
      <div
        v-if="previewState.attachments.length > 1"
        class="shrink-0 bg-slate-900/80 border-b border-slate-800/80 px-3 sm:px-5 py-1.5 flex items-center gap-1.5 overflow-x-auto custom-scrollbar"
      >
        <button
          v-for="(att, idx) in previewState.attachments"
          :key="att.id || att.storedName || idx"
          type="button"
          @click="selectAttachmentIndex(idx)"
          class="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 border"
          :class="idx === previewState.currentIndex
            ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
            : 'bg-slate-800/70 border-slate-700/70 text-slate-400 hover:text-slate-200 hover:bg-slate-800'"
        >
          <i
            class="fa-regular text-[11px]"
            :class="isPdfAttachment(att) ? 'fa-file-pdf text-rose-400' : 'fa-file-image text-sky-400'"
          ></i>
          <span class="max-w-[160px] truncate">{{ att.name || `附件 ${idx + 1}` }}</span>
        </button>
      </div>

      <!-- 主预览区域 -->
      <div
        ref="scrollContainerRef"
        class="flex-1 overflow-auto relative custom-scrollbar"
        @click.self="handleBackdropClick"
      >
        <!-- 加载中状态 -->
        <div
          v-if="loading"
          class="h-full min-h-[280px] flex flex-col items-center justify-center text-slate-300 gap-3 px-4"
        >
          <div class="w-9 h-9 border-3 border-sky-400/25 border-t-sky-400 rounded-full animate-spin"></div>
          <p class="text-xs sm:text-sm text-slate-300">正在加载附件内容，请稍候...</p>
        </div>

        <!-- 加载失败或不支持格式兜底 -->
        <div
          v-else-if="errorMessage"
          class="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6 py-10 gap-3"
        >
          <div class="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-400">
            <i class="fa-solid fa-file-circle-exclamation text-xl"></i>
          </div>
          <p class="text-sm font-medium text-slate-200 max-w-md">{{ errorMessage }}</p>
          <div class="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <a
              :href="imageObjectUrl || undefined"
              :download="currentAttachment.name || 'attachment'"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition"
            >
              <i class="fa-solid fa-download"></i>
              <span>下载到本地查看</span>
            </a>
            <a
              v-if="imageObjectUrl && detectedType"
              :href="imageObjectUrl"
              target="_blank"
              rel="noopener"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition"
            >
              <i class="fa-solid fa-arrow-up-right-from-square"></i>
              <span>新窗口打开</span>
            </a>
          </div>
        </div>

        <!-- PDF 多页 Canvas 垂直滚动预览 -->
        <div
          v-else-if="detectedType === 'pdf'"
          class="min-h-full py-3 sm:py-5 px-2 sm:px-4 flex flex-col items-center gap-3 sm:gap-4"
          @click.self="handleBackdropClick"
        >
          <div
            v-for="pageMeta in pdfPages"
            :key="pageMeta.pageNum"
            :data-page-num="pageMeta.pageNum"
            :ref="el => setPageWrapperRef(pageMeta.pageNum, el)"
            class="bg-white shadow-2xl rounded-sm overflow-hidden relative flex items-center justify-center shrink-0"
            :style="getPageBoxStyle(pageMeta)"
          >
            <canvas
              :ref="el => setCanvasRef(pageMeta.pageNum, el)"
              class="block w-full h-full"
            ></canvas>
            <!-- 未渲染/渲染中占位提示 -->
            <div
              v-if="!pageMeta.rendered"
              class="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 text-slate-400 gap-1.5"
            >
              <div class="w-5 h-5 border-2 border-slate-300 border-t-sky-500 rounded-full animate-spin"></div>
              <span class="text-[11px] font-mono">第 {{ pageMeta.pageNum }} 页</span>
            </div>
          </div>
        </div>

        <!-- 图片预览 -->
        <div
          v-else-if="detectedType === 'image' && imageObjectUrl"
          class="min-h-full p-3 sm:p-6 flex items-center justify-center"
          @click.self="handleBackdropClick"
        >
          <img
            :src="imageObjectUrl"
            :alt="currentAttachment.name || '附件图片'"
            class="rounded-lg shadow-2xl bg-white/5 transition-[width] duration-150 select-auto"
            :style="imageStyle"
          />
        </div>
      </div>

      <!-- PDF 底部浮动页码指示器 -->
      <div
        v-if="!loading && !errorMessage && detectedType === 'pdf' && totalPages > 1"
        class="pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-slate-900/85 border border-slate-700/80 text-slate-200 text-[11px] font-mono shadow-lg backdrop-blur-xs"
      >
        第 {{ currentPage }} / {{ totalPages }} 页
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { AppApi } from '../api/index.js';
import { useAttachmentPreview, isPdfAttachment, isImageAttachment } from '../composables/useAttachmentPreview.js';

const {
  previewState,
  currentAttachment,
  closeAttachmentPreview,
  selectAttachmentIndex
} = useAttachmentPreview();

const scrollContainerRef = ref(null);
const loading = ref(false);
const errorMessage = ref('');
const detectedType = ref(''); // 'pdf' | 'image' | ''
const zoom = ref(1);
const baseWidth = ref(720);

// 图片状态
const imageObjectUrl = ref('');

// PDF 状态
const totalPages = ref(0);
const currentPage = ref(1);
const pdfPages = ref([]);

// 非响应式运行时句柄
let pdfJsModule = null;
let pdfDoc = null;
let loadRequestId = 0;
let activeFetchController = null;
let pageObserver = null;
let resizeTimer = null;
const pageWrapperRefs = new Map();
const canvasRefs = new Map();
const renderTasks = new Map();
const renderingPages = new Set();
const pageVisibilityMap = new Map();

const imageStyle = computed(() => {
  if (zoom.value === 1) {
    return {
      maxWidth: '100%',
      maxHeight: 'calc(100vh - 9rem)',
      width: 'auto',
      height: 'auto'
    };
  }
  const targetWidth = Math.round(baseWidth.value * zoom.value);
  return {
    width: `${targetWidth}px`,
    maxWidth: 'none',
    height: 'auto'
  };
});

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function setPageWrapperRef(pageNum, el) {
  if (el) {
    pageWrapperRefs.set(pageNum, el);
  } else {
    pageWrapperRefs.delete(pageNum);
  }
}

function setCanvasRef(pageNum, el) {
  if (el) {
    canvasRefs.set(pageNum, el);
  } else {
    canvasRefs.delete(pageNum);
  }
}

function computeBaseWidth() {
  const container = scrollContainerRef.value;
  const containerWidth = container ? container.clientWidth : window.innerWidth;
  const horizontalPadding = window.innerWidth < 640 ? 16 : 48;
  return Math.max(260, Math.min(860, containerWidth - horizontalPadding));
}

function getPageBoxStyle(pageMeta) {
  const width = Math.round(baseWidth.value * zoom.value);
  const height = Math.round(width * (pageMeta.aspectRatio || 1.414));
  return {
    width: `${width}px`,
    height: `${height}px`
  };
}

function cleanupResources() {
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }
  if (pageObserver) {
    pageObserver.disconnect();
    pageObserver = null;
  }
  renderTasks.forEach(task => {
    try {
      task.cancel();
    } catch (_) {
      // 忽略已结束任务取消异常
    }
  });
  renderTasks.clear();
  renderingPages.clear();
  pageVisibilityMap.clear();
  pageWrapperRefs.clear();
  canvasRefs.clear();

  if (pdfDoc) {
    try {
      pdfDoc.destroy();
    } catch (_) {
      // ignore
    }
    pdfDoc = null;
  }
  if (imageObjectUrl.value) {
    URL.revokeObjectURL(imageObjectUrl.value);
    imageObjectUrl.value = '';
  }

  totalPages.value = 0;
  currentPage.value = 1;
  pdfPages.value = [];
}

async function ensurePdfJs() {
  if (pdfJsModule) return pdfJsModule;
  const [pdfjs, workerModule] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
  pdfJsModule = pdfjs;
  return pdfJsModule;
}

async function renderPdfPage(pageNum, reqId) {
  if (reqId !== loadRequestId || !pdfDoc) return;
  const pageMeta = pdfPages.value[pageNum - 1];
  if (!pageMeta || pageMeta.rendered || renderingPages.has(pageNum)) return;

  const canvas = canvasRefs.get(pageNum);
  if (!canvas) return;

  renderingPages.add(pageNum);
  try {
    const page = await pdfDoc.getPage(pageNum);
    if (reqId !== loadRequestId || !pdfDoc) return;

    const unscaledViewport = page.getViewport({ scale: 1 });
    pageMeta.aspectRatio = unscaledViewport.height / unscaledViewport.width;

    const targetCssWidth = baseWidth.value * zoom.value;
    const cssScale = targetCssWidth / unscaledViewport.width;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const renderViewport = page.getViewport({ scale: cssScale * dpr });
    canvas.width = Math.floor(renderViewport.width);
    canvas.height = Math.floor(renderViewport.height);

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prevTask = renderTasks.get(pageNum);
    if (prevTask) {
      try {
        prevTask.cancel();
      } catch (_) {}
    }

    const renderTask = page.render({
      canvasContext: ctx,
      viewport: renderViewport
    });
    renderTasks.set(pageNum, renderTask);
    await renderTask.promise;

    if (reqId === loadRequestId) {
      pageMeta.rendered = true;
    }
  } catch (err) {
    if (err?.name !== 'RenderingCancelledException') {
      console.warn(`PDF 第 ${pageNum} 页渲染失败:`, err);
    }
  } finally {
    renderingPages.delete(pageNum);
    renderTasks.delete(pageNum);
  }
}

function setupPageObserver(reqId) {
  if (pageObserver) {
    pageObserver.disconnect();
  }
  const rootEl = scrollContainerRef.value;
  if (!rootEl) return;

  pageObserver = new IntersectionObserver(
    (entries) => {
      if (reqId !== loadRequestId) return;
      entries.forEach(entry => {
        const pageNum = Number(entry.target.getAttribute('data-page-num'));
        if (!pageNum) return;
        if (entry.isIntersecting) {
          pageVisibilityMap.set(pageNum, entry.intersectionRatio);
          renderPdfPage(pageNum, reqId);
        } else {
          pageVisibilityMap.delete(pageNum);
        }
      });

      // 更新底部当前可见页码
      if (pageVisibilityMap.size > 0) {
        let bestPage = currentPage.value;
        let maxRatio = -1;
        pageVisibilityMap.forEach((ratio, pNum) => {
          if (ratio > maxRatio) {
            maxRatio = ratio;
            bestPage = pNum;
          }
        });
        currentPage.value = bestPage;
      }
    },
    {
      root: rootEl,
      rootMargin: '400px 0px',
      threshold: [0, 0.25, 0.5, 0.75]
    }
  );

  pageWrapperRefs.forEach(el => {
    pageObserver.observe(el);
  });
}

async function rerenderVisiblePdfPages() {
  if (!pdfDoc) return;
  const reqId = loadRequestId;
  renderTasks.forEach(task => {
    try {
      task.cancel();
    } catch (_) {}
  });
  renderTasks.clear();
  renderingPages.clear();
  pdfPages.value.forEach(p => {
    p.rendered = false;
  });

  await nextTick();
  setupPageObserver(reqId);
  // 立即重绘当前页及相邻页，避免闪烁
  const cur = currentPage.value || 1;
  renderPdfPage(cur, reqId);
  if (cur + 1 <= totalPages.value) renderPdfPage(cur + 1, reqId);
  if (cur - 1 >= 1) renderPdfPage(cur - 1, reqId);
}

function adjustZoom(delta) {
  const next = Math.min(2.5, Math.max(0.5, Math.round((zoom.value + delta) * 100) / 100));
  if (next === zoom.value) return;
  zoom.value = next;
  if (detectedType.value === 'pdf') {
    rerenderVisiblePdfPages();
  }
}

function resetZoom() {
  if (zoom.value === 1) return;
  zoom.value = 1;
  if (detectedType.value === 'pdf') {
    rerenderVisiblePdfPages();
  }
}

async function loadCurrentAttachment() {
  const att = currentAttachment.value;
  cleanupResources();
  if (!previewState.value.show || !att?.url) return;

  const myReqId = ++loadRequestId;
  loading.value = true;
  errorMessage.value = '';
  zoom.value = 1;
  detectedType.value = isPdfAttachment(att) ? 'pdf' : (isImageAttachment(att) ? 'image' : '');

  activeFetchController = new AbortController();

  try {
    const url = new URL(att.url, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/attachments/')) {
      throw new Error('仅支持本站附件，请核对原件地址');
    }
    const safeUrl = url.pathname;
    const res = await AppApi.fetchWithAuth(safeUrl, {
      signal: activeFetchController.signal
    });
    if (myReqId !== loadRequestId) return;

    if (!res.ok) {
      throw new Error(res.status === 404 ? '附件文件不存在或已被移除' : `附件加载失败 (${res.status})`);
    }

    const contentType = (res.headers.get('Content-Type') || '').toLowerCase();
    if (!detectedType.value) {
      if (contentType.includes('pdf')) {
        detectedType.value = 'pdf';
      } else if (contentType.startsWith('image/')) {
        detectedType.value = 'image';
      }
    } else if (contentType.includes('pdf')) {
      detectedType.value = 'pdf';
    }

    const blob = await res.blob();
    if (myReqId !== loadRequestId) return;
    imageObjectUrl.value = URL.createObjectURL(blob);
    if (contentType.includes('application/octet-stream')) detectedType.value = '';
    if (detectedType.value === 'pdf') {
      const buffer = await blob.arrayBuffer();
      if (myReqId !== loadRequestId) return;

      const pdfjs = await ensurePdfJs();
      if (myReqId !== loadRequestId) return;

      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(buffer),
        cMapUrl: '/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/pdfjs/standard_fonts/',
        wasmUrl: '/pdfjs/wasm/',
        iccUrl: '/pdfjs/iccs/'
      });
      pdfDoc = await loadingTask.promise;
      if (myReqId !== loadRequestId) {
        pdfDoc.destroy();
        pdfDoc = null;
        return;
      }

      totalPages.value = pdfDoc.numPages;
      const firstPage = await pdfDoc.getPage(1);
      if (myReqId !== loadRequestId) return;

      const vp1 = firstPage.getViewport({ scale: 1 });
      const firstRatio = vp1.height / vp1.width;

      baseWidth.value = computeBaseWidth();
      pdfPages.value = Array.from({ length: pdfDoc.numPages }, (_, i) => ({
        pageNum: i + 1,
        rendered: false,
        aspectRatio: firstRatio
      }));

      loading.value = false;
      await nextTick();
      if (myReqId !== loadRequestId) return;

      baseWidth.value = computeBaseWidth();
      setupPageObserver(myReqId);
      // 优先渲染前两页，确保首屏秒开
      await renderPdfPage(1, myReqId);
      if (pdfDoc.numPages > 1) {
        renderPdfPage(2, myReqId);
      }
    } else if (detectedType.value === 'image') {
      baseWidth.value = computeBaseWidth();
      loading.value = false;
    } else {
      loading.value = false;
      errorMessage.value = '该附件格式暂不支持在线预览，请直接下载查看原文件。';
    }
  } catch (err) {
    if (err?.name === 'AbortError' || myReqId !== loadRequestId) return;
    console.error('预览附件异常:', err);
    loading.value = false;
    errorMessage.value = err?.message || '附件加载失败，请尝试直接下载原文件。';
  }
}

function handleBackdropClick() {
  if (!loading.value && detectedType.value !== 'pdf') {
    closeAttachmentPreview();
  }
}

function handleKeydown(e) {
  if (!previewState.value.show) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeAttachmentPreview();
  } else if (e.key === 'ArrowLeft' && previewState.value.attachments.length > 1) {
    if (previewState.value.currentIndex > 0) {
      selectAttachmentIndex(previewState.value.currentIndex - 1);
    }
  } else if (e.key === 'ArrowRight' && previewState.value.attachments.length > 1) {
    if (previewState.value.currentIndex < previewState.value.attachments.length - 1) {
      selectAttachmentIndex(previewState.value.currentIndex + 1);
    }
  }
}

function handleResize() {
  if (!previewState.value.show) return;
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const nextWidth = computeBaseWidth();
    if (Math.abs(nextWidth - baseWidth.value) > 12) {
      baseWidth.value = nextWidth;
      if (detectedType.value === 'pdf') {
        rerenderVisiblePdfPages();
      }
    }
  }, 180);
}

watch(
  () => [previewState.value.show, currentAttachment.value?.url, previewState.value.currentIndex],
  ([show]) => {
    if (show) {
      document.body.style.overflow = 'hidden';
      loadCurrentAttachment();
    } else {
      document.body.style.overflow = '';
      loadRequestId++;
      cleanupResources();
      loading.value = false;
      errorMessage.value = '';
      detectedType.value = '';
    }
  },
  { immediate: true }
);

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('resize', handleResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('resize', handleResize);
  if (resizeTimer) clearTimeout(resizeTimer);
  document.body.style.overflow = '';
  loadRequestId++;
  cleanupResources();
});
</script>
