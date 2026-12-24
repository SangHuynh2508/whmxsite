type S = (key: string) => string;

/** "Tầm thi triển" from the game's SelectRange "min,max" (e.g. "1,5" = 射程5格, Cross "2,3" = 十字3格 with a blind cell). */
export function castRangeText(selRange: string, rangeType: string, isPassive: boolean, s: S): string {
  if (!selRange) return isPassive ? s('rgPassive') : s('rgAuto');
  const [min, max = min] = selRange.split(',').map(Number);
  if (rangeType === 'FullMap' || max === 99) return s('rgFull');
  if (max === 0) return isPassive ? s('rgPassive') : s('rgSelf');
  const cells = s('rgCells').replace('{n}', min > 1 && min !== max ? `${min}–${max}` : String(max));
  return max > 1 && (rangeType === 'Cross' || rangeType === 'Dash') ? `${s('rgCross')} ${cells}` : cells;
}
