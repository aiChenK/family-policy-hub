import { ref } from 'vue';

export function usePolicyNumberCopy() {
  const copiedId = ref(null);

  async function copyText(text, id) {
    if (!navigator.clipboard) {
      window.prompt('请长按复制保单号', text);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      if (error.name !== 'NotAllowedError') throw error;
      window.prompt('请长按复制保单号', text);
      return;
    }
    copiedId.value = id;
    setTimeout(() => { copiedId.value = null; }, 2000);
  }

  return { copiedId, copyText };
}
