export const privacyKinds = {
  hide: '申请隐藏姓名或资料',
  delete: '申请删除本人资料',
  appeal: '申诉或纠正',
} as const;

export function privacyError(note: string): string {
  const trimmed = note.trim();
  if (!trimmed) return '请填写申请说明';
  if (trimmed.length > 100) return '申请说明不能超过100字';

  const normalized = trimmed
    .replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/[\s\u2010-\u2015\u2212-]/g, '');
  if (/\d{11}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(normalized)) {
    return '请勿填写联系方式或证件号码';
  }
  return '';
}
