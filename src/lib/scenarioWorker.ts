/// <reference lib="webworker" />
// Runs the scenario tables off the main thread so typing in inputs stays responsive.
import { policyScenarios, techScenarios, type Inputs, type Scenario } from './engine';

export interface WorkerRequest {
  id: number;
  inputs: Inputs;
  years: { year: number; label: string; spot: Float64Array }[];
}

export interface WorkerResponse {
  id: number;
  techRows: Scenario[];
  policyRows: Scenario[];
  yearRows: { year: number; label: string; rows: Scenario[] }[];
}

// Hourly flows are large and not needed by the tables
const slim = (rows: Scenario[]): Scenario[] => rows.map((s) => ({ ...s, r: { ...s.r, flows: undefined as never } }));

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, inputs, years } = e.data;
  const techRows = slim(techScenarios(inputs));
  const policyRows = slim(policyScenarios(inputs));
  (self as unknown as Worker).postMessage({ id, techRows, policyRows, yearRows: [] } satisfies WorkerResponse);
  const yearRows = years.map((y) => ({ year: y.year, label: y.label, rows: slim(techScenarios({ ...inputs, spot: y.spot })) }));
  (self as unknown as Worker).postMessage({ id, techRows, policyRows, yearRows } satisfies WorkerResponse);
};
