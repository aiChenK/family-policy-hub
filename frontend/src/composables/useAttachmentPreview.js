import { ref, computed } from 'vue';

const previewState = ref({
  show: false,
  attachments: [],
  currentIndex: 0
});

/**
 * 判断附件是否为 PDF 文件（优先按文件名后缀，其次按 URL 路径）
 */
export function isPdfAttachment(att) {
  if (!att) return false;
  const name = String(att.name || '').toLowerCase().trim();
  const urlPath = String(att.url || '').split('?')[0].toLowerCase().trim();
  return name.endsWith('.pdf') || urlPath.endsWith('.pdf');
}

/**
 * 判断附件是否为常见图片格式
 */
export function isImageAttachment(att) {
  if (!att) return false;
  const name = String(att.name || '').toLowerCase().trim();
  const urlPath = String(att.url || '').split('?')[0].toLowerCase().trim();
  const target = name || urlPath;
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif|avif)$/.test(target);
}

/**
 * 在当前界面打开附件预览弹窗（支持传入同组附件列表以便左右切换）
 */
export function openAttachmentPreview(attachment, attachmentList = null) {
  if (!attachment || !attachment.url) return;

  let list = [];
  let idx = 0;

  if (Array.isArray(attachmentList) && attachmentList.length > 0) {
    list = attachmentList.filter(item => item && item.url);
    const matchedIdx = list.findIndex(item =>
      item === attachment ||
      (attachment.id && item.id === attachment.id) ||
      (attachment.storedName && item.storedName === attachment.storedName) ||
      item.url === attachment.url
    );
    idx = matchedIdx >= 0 ? matchedIdx : 0;
  } else {
    list = [attachment];
    idx = 0;
  }

  previewState.value = {
    show: true,
    attachments: list,
    currentIndex: idx
  };
}

/**
 * 关闭附件预览弹窗
 */
export function closeAttachmentPreview() {
  previewState.value = {
    show: false,
    attachments: [],
    currentIndex: 0
  };
}

/**
 * 切换预览列表中的指定附件
 */
export function selectAttachmentIndex(index) {
  const list = previewState.value.attachments || [];
  if (index < 0 || index >= list.length) return;
  previewState.value = {
    ...previewState.value,
    currentIndex: index
  };
}

export function useAttachmentPreview() {
  const currentAttachment = computed(() => {
    const list = previewState.value.attachments || [];
    return list[previewState.value.currentIndex] || null;
  });

  return {
    previewState,
    currentAttachment,
    openAttachmentPreview,
    closeAttachmentPreview,
    selectAttachmentIndex,
    isPdfAttachment,
    isImageAttachment
  };
}
