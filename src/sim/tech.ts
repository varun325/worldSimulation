export interface TechDef {
  id: string; label: string; desc: string;
  era: 1 | 2 | 3 | 4;        // earliest age in which scholars can pursue it
  prereq?: string;
  costPct: number;           // share of GDP paid up front
  days: number;              // research effort (days at the base rate)
  cap?: number;              // multiplier on regional carrying capacity
}
/** Ordered roughly by age. `cap` techs are what let regions outgrow their farmland. */
export const TECHS: TechDef[] = [
  { id: 'threeField', era: 1, label: 'Three-Field Rotation', desc: 'Fallow land shrinks; every acre feeds more people.', costPct: 0.04, days: 1800, cap: 1.7 },
  { id: 'ironPlough', era: 1, prereq: 'threeField', label: 'Iron Plough & Mill', desc: 'Heavy soils open to the plough; mills grind more grain.', costPct: 0.04, days: 2400, cap: 1.6 },
  { id: 'printing', era: 1, label: 'Printing Press', desc: 'Books spread learning: faster research and rising literacy.', costPct: 0.04, days: 2200 },
  { id: 'steam', era: 2, prereq: 'ironPlough', label: 'Steam Power', desc: 'Factories, pumps and steamships. Output rises, so does smoke.', costPct: 0.05, days: 3200, cap: 1.4 },
  { id: 'railways', era: 2, prereq: 'steam', label: 'Railways', desc: 'Iron roads link cities; unlocks avenues, stations and denser districts.', costPct: 0.06, days: 3400, cap: 1.25 },
  { id: 'sanitation', era: 2, prereq: 'printing', label: 'Sanitation & Sewers', desc: 'Clean water and drains slash disease and infant deaths.', costPct: 0.05, days: 3000, cap: 1.45 },
  { id: 'electricity', era: 3, prereq: 'railways', label: 'Electric Grid', desc: 'Lights, trams and motors. Cities glow at night; arterial roads and towers become possible.', costPct: 0.06, days: 3600, cap: 1.35 },
  { id: 'university', era: 3, prereq: 'printing', label: 'Universities', desc: 'Research institutions and a trained middle class.', costPct: 0.05, days: 3000 },
  { id: 'medicine', era: 3, prereq: 'sanitation', label: 'Modern Medicine', desc: 'Hospitals, vaccines and antibiotics. Deaths fall sharply.', costPct: 0.05, days: 3400, cap: 1.3 },
  { id: 'agritech', era: 3, prereq: 'ironPlough', label: 'Precision Agriculture', desc: 'Raises food output; deserts become farmable.', costPct: 0.035, days: 3200, cap: 1.45 },
  { id: 'aviation', era: 4, prereq: 'electricity', label: 'Aviation', desc: 'Airports and international air links.', costPct: 0.06, days: 3600 },
  { id: 'computing', era: 4, prereq: 'university', label: 'Computing', desc: 'IT clusters and finance towers; innovation compounds.', costPct: 0.06, days: 3600, cap: 1.2 },
  { id: 'rail', era: 4, prereq: 'railways', label: 'High-Speed Rail', desc: 'Boosts internal trade and output; makes migration easier.', costPct: 0.06, days: 3600 },
  { id: 'renewables', era: 4, prereq: 'electricity', label: 'Renewable Grid', desc: 'Industrial pollution output is halved; cities glow cleaner.', costPct: 0.05, days: 3200 },
  { id: 'automation', era: 4, prereq: 'computing', label: 'AI Automation', desc: 'Spikes GDP but displaces workers: unemployment and unrest rise.', costPct: 0.045, days: 3400 },
];
export const techDef = (id: string) => TECHS.find((t) => t.id === id)!;
export const capMult = (techs: string[]) => techs.reduce((m, id) => m * (TECHS.find((t) => t.id === id)?.cap ?? 1), 1);
/** Techs a nation of the given era may start now. */
export const availableTechs = (techs: string[], era: number) =>
  TECHS.filter((t) => !techs.includes(t.id) && t.era <= era + 0 && (!t.prereq || techs.includes(t.prereq)));
