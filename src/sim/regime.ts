import { chance, rand } from './rng';
import { GOVS, clampPolicies } from './governments';
import { news, type Ctx } from './events';
import { nationEra } from './eras';
import type { GovType } from './types';

const EARLY = ['feudalMonarchy', 'merchantRepublic', 'absoluteMonarchy'];

export function changeGov(c: Ctx, nationId: number, gov: GovType, why: string, soft = false) {
  const s = c.s, n = s.nations[nationId];
  const old = n.gov;
  n.gov = gov;
  n.policies = clampPolicies(gov, { ...GOVS[gov].defaults });
  n.lastGovChange = s.day; n.lastElection = s.day;
  n.lowStabDays = 0; n.lowLoyaltyDays = 0;
  n.stability = soft ? Math.max(n.stability, 45) : 40;
  n.militaryLoyalty = Math.max(n.militaryLoyalty, 45);
  n.mods.push({ label: 'Regime transition', days: soft ? 60 : 150, outputMult: soft ? 0.97 : 0.92, unrest: 0.04 });
  // regimes redistribute class standing
  if (!soft) for (const r of s.regions) if (r.nation === nationId) r.unrest = Math.max(0, r.unrest - 0.25);
  if (old !== gov) { news(c, `${n.name}: ${why} — government becomes ${GOVS[gov].label}`, 'crisis', { nation: nationId }); c.emit({ type: 'regime', nation: nationId, gov }); }
  else news(c, `${n.name}: ${why}`, 'crisis', { nation: nationId });
}

/** Elections, populist takeovers, coups and revolutions — run daily. */
export function stepRegime(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    const g = GOVS[n.gov];
    const era = nationEra(s, n);
    // The Industrial Revolution ends the old orders: early governments reform or fall into one of the modern four.
    if (era >= 3 && EARLY.includes(n.gov) && !n.reformed) {
      n.reformed = true;
      const to: GovType = n.gov === 'merchantRepublic' ? (n.approval[0] > 55 ? 'socialDemocracy' : 'capitalism')
        : n.gov === 'feudalMonarchy' ? (n.unrest > 0.35 || n.approval[0] < 40 ? 'communism' : 'capitalism')
        : n.militaryLoyalty > 55 ? 'dictatorship' : 'socialDemocracy';
      changeGov(c, n.id, to, 'the Industrial Revolution ends the old order', true);
      continue;
    }
    if (era >= 3) n.reformed = true;
    n.lowStabDays = n.stability < 24 ? n.lowStabDays + 1 : Math.max(0, n.lowStabDays - 2);
    n.lowLoyaltyDays = n.militaryLoyalty < 24 ? n.lowLoyaltyDays + 1 : Math.max(0, n.lowLoyaltyDays - 2);

    if (g.democracy) {
      if (s.day - n.lastElection >= 1440) {
        n.lastElection = s.day;
        const won = n.approvalTotal >= 45;
        if (n.gov === 'merchantRepublic' && !won) {
          changeGov(c, n.id, 'merchantRepublic', `a rival merchant house wins the council (${n.approvalTotal.toFixed(0)}% approval)`, true);
        } else if (won) {
          news(c, `${n.name} holds elections: government re-elected with ${n.approvalTotal.toFixed(0)}% approval`, 'good', { nation: n.id });
          for (let i = 0; i < 3; i++) n.approval[i] = Math.min(100, n.approval[i] + 4);
        } else {
          const to: GovType = n.gov === 'capitalism' ? 'socialDemocracy' : 'capitalism';
          changeGov(c, n.id, to, `voters oust the government in a landslide (${n.approvalTotal.toFixed(0)}% approval)`, true);
        }
      }
      if (n.lowStabDays >= 60) {
        const to: GovType = n.gov === 'merchantRepublic' ? 'absoluteMonarchy' : n.approval[2] > n.approval[0] ? 'dictatorship' : 'communism';
        changeGov(c, n.id, to, `a populist movement seizes power amid chaos`);
      }
    } else if (n.gov === 'feudalMonarchy' || n.gov === 'absoluteMonarchy') {
      if (n.lowLoyaltyDays >= 30 || n.lowStabDays >= 90) {
        if (n.approvalTotal < 35 && n.unrest > 0.4) {
          changeGov(c, n.id, 'merchantRepublic', n.gov === 'feudalMonarchy' ? 'a peasant and burgher uprising overthrows the lords' : 'revolt topples the crown');
        } else {
          const p = { ...n.policies }; p.military = Math.min(100, p.military + 12); p.censorship = Math.min(100, p.censorship + 6);
          n.policies = clampPolicies(n.gov, p);
          n.lowLoyaltyDays = 0; n.lowStabDays = 0; n.stability = 40; n.militaryLoyalty = 55;
          news(c, `Palace coup in ${n.name}: a rival claimant seizes the throne`, 'crisis', { nation: n.id });
        }
      }
    } else if (n.gov === 'dictatorship') {
      if (n.lowLoyaltyDays >= 30 || n.lowStabDays >= 90) {
        if (n.approvalTotal < 35 && n.unrest > 0.4) {
          changeGov(c, n.id, n.approval[2] > n.approval[0] ? 'capitalism' : 'socialDemocracy', 'revolution topples the dictator');
        } else {
          const p = { ...n.policies }; p.military = Math.min(100, p.military + 15); p.censorship = Math.min(100, p.censorship + 8);
          n.policies = clampPolicies('dictatorship', p);
          n.lowLoyaltyDays = 0; n.lowStabDays = 0; n.stability = 40; n.militaryLoyalty = 55;
          news(c, `Military coup in ${n.name}: a new junta takes the presidential palace`, 'crisis', { nation: n.id });
        }
      }
    } else if (n.gov === 'communism') {
      if (n.lowStabDays >= 90) changeGov(c, n.id, chance(s, 0.5) ? 'capitalism' : 'dictatorship', 'the Party collapses under public pressure');
    }
  }
  void rand;
}
