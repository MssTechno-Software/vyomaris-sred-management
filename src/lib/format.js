export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const initials = (name) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
export const fileExtension = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');
export const toOptions = (list, label = 'label') => list.map((item) => ({ value: item.id, label: item[label] }));
