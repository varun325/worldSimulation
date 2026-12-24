import * as THREE from 'three';
import type { GovType } from '../sim/types';

/** Architectural character of each form of rule, as a gentle tint multiplied into the instance colour. */
const GOV_TINT: Record<GovType, string> = {
  capitalism: '#dde5ee', socialDemocracy: '#e6e6df', communism: '#bfc2c6', dictatorship: '#d9cdbd',
  feudalMonarchy: '#e3d6bf', merchantRepublic: '#e8dcc8', absoluteMonarchy: '#ece1cf',
};
export const govTint = (g: GovType) => new THREE.Color(GOV_TINT[g]);

