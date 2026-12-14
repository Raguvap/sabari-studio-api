export function normalizeFrameSize(value) {
  return value.trim().normalize('NFKC').toLowerCase()
    .replace(/\s*×\s*/g, 'x')
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1x')
    .replace(/\s+/g, ' ');
}
