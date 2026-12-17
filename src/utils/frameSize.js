export function normalizeFrameSize(value) {
  return value.trim().normalize('NFKC').toLowerCase()
    .replace(/\s*×\s*/g, 'x')
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1x')
    .replace(/\s+/g, ' ');
}

export function compareFrameSizes(first, second) {
  const firstSize = first.trim().normalize('NFKC');
  const secondSize = second.trim().normalize('NFKC');
  const firstIsA4 = firstSize.toLowerCase() === 'a4';
  const secondIsA4 = secondSize.toLowerCase() === 'a4';

  if (firstIsA4 !== secondIsA4) return firstIsA4 ? -1 : 1;

  const firstDimensions = firstSize.match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)$/i);
  const secondDimensions = secondSize.match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)$/i);

  if (firstDimensions && secondDimensions) {
    return Number(firstDimensions[1]) - Number(secondDimensions[1])
      || Number(firstDimensions[2]) - Number(secondDimensions[2]);
  }

  return firstSize.localeCompare(secondSize, undefined, { numeric: true, sensitivity: 'base' });
}
