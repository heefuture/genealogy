export type MemoryFields = {
  kind: '家训' | '字辈' | '大事记';
  title: string;
  text: string;
  source: string;
  branch: string;
  start: string;
  year: string;
  note: string;
};

export function emptyMemory(kind: MemoryFields['kind']): MemoryFields {
  return { kind, title: '', text: '', source: '', branch: '', start: '', year: '', note: '' };
}

export function validateMemory(f: MemoryFields): string {
  const title = f.title.trim();
  const text = f.text.trim();
  const source = f.source.trim();
  if (!title) return '标题必填';
  if (title.length > 40) return '标题不能超过40字';
  if (text.length > 600) return '正文不能超过600字';
  if (source.length > 40) return '来源不能超过40字';
  if (f.kind === '字辈') {
    if (!text.replace(/[\s、，,。；;]/g, '')) return '字辈必填';
    const start = f.start.trim();
    if (start && (!/^[1-9]\d*$/.test(start) || +start > 999)) return '起始世次应为1至999';
    if (f.branch.trim().length > 24) return '支系不能超过24字';
    if (f.note.trim().length > 100) return '说明不能超过100字';
  }
  if (f.kind === '大事记') {
    if (!text) return '正文必填';
    const year = f.year.trim();
    if (year && (!/^[1-9]\d*$/.test(year) || +year > 9999)) return '年份应为1至9999';
  }
  return '';
}
