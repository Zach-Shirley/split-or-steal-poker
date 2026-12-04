import { STANDARD_RULES } from '../engine/rules';
import type { Variant } from './types';

/** Plain No-Limit Texas Hold'em: the starter itself. */
export const holdem: Variant = {
  rules: STANDARD_RULES,
  name: "Texas Hold'em",
  tagline: 'No-Limit. Two to six seats. Bots or friends on one screen.',
  howToPlay: [],
  feltLabel: "NO-LIMIT HOLD'EM",
  seats: { min: 2, max: 6 },
};
