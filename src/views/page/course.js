// Block d: elevation + pace chart and the per-km table.
import { render as renderChart } from './chart.js';
import { render as renderTable } from './km-table.js';

export function render(plan, fuel, data) {
  return `${renderChart(plan, fuel, data)}${renderTable(plan, fuel, data)}`;
}
