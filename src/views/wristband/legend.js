// The one-paragraph legend under a strip: what its columns and marks mean. Text only, built from the
// configuration the strip was made from, so a preset and the custom band explain themselves the same way.
import { effectiveColumns } from '../../domain/band-config.js';
import { bandOf, markNames } from './band-course.js';

/**
 * @param {object} config the band configuration
 * @param {object} layout the Layout built from it (its gelAs says whether a gel mark is a block or a bar)
 * @param {object} [band] the course band (bandOf(course)): its marks and shaded stretch are named in the legend
 */
export function legendText(config, layout, band = bandOf()) {
  const cols = new Set(effectiveColumns(config));
  const parts = [];
  // Value columns carry a heading (A, B, 配速) when there are two or more of them.
  const values = [
    cols.has('timeA') && ['A', 'A 目標的累計晶片時間'],
    cols.has('timeB') && ['B', 'B 目標的累計晶片時間'],
    cols.has('pace') && ['配速', '從上一列到這一列的手錶平均配速'],
  ].filter(Boolean);
  if (values.length === 1) parts.push(values[0][0] === 'A' ? `時間：${values[0][1]}。` : `${values[0][0]}：${values[0][1]}。`);
  else for (const [name, what] of values) parts.push(`${name}${/^[A-Z]/.test(name) ? ' ' : ''}欄：${what}。`);
  if (cols.has('gel')) {
    parts.push(layout?.gelAs === 'bar' ? '黑條：到下一列之前要吃能量膠。' : '黑底「膠」：到下一列之前要吃能量膠，後面的數字是公里（放不下時只留黑底）。');
  }
  if (cols.has('note')) {
    const places = ['半程', '終點', markNames(band)].filter(Boolean).join('、');
    parts.push(`備註：${places}、檢查點（A、B 目標的核對點）、上坡（到這一列之前的路段有上坡）。`);
  }
  if (band.shade) parts.push(`灰底：${band.shade.label}。`);
  return parts.join('');
}
