export interface TechDef { id: string; label: string; desc: string; costPct: number; days: number }
export const TECHS: TechDef[] = [
  { id: 'renewables', label: 'Renewable Grid', desc: 'Industrial pollution output is halved; cities glow cleaner.', costPct: 0.05, days: 270 },
  { id: 'rail', label: 'High-Speed Rail', desc: 'Boosts internal trade and output; makes migration easier.', costPct: 0.06, days: 330 },
  { id: 'automation', label: 'AI Automation', desc: 'Spikes GDP but displaces workers: unemployment and unrest rise.', costPct: 0.045, days: 240 },
  { id: 'agritech', label: 'Precision Agriculture', desc: 'Raises food output; deserts become farmable.', costPct: 0.035, days: 200 },
];
export const techDef = (id: string) => TECHS.find((t) => t.id === id)!;
