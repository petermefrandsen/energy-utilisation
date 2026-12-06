const dkk = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 });
const num1 = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 });
const num2 = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 2 });

export const fmtDkk = (v: number) => `${dkk.format(Math.round(v))} kr.`;
export const fmtKWh = (v: number) => `${dkk.format(Math.round(v))} kWh`;
export const fmtPct = (v: number) => `${num1.format(v * 100)} %`;
export const fmtYears = (v: number | null) => (v === null ? 'Not within lifetime' : `${num1.format(v)} years`);
export const fmtNum = (v: number, digits = 1) => (digits === 2 ? num2 : num1).format(v);
export const fmtInt = (v: number) => dkk.format(Math.round(v));
