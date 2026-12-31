/** The places in the centre of the city, in the order of loading: the ones that show from far away come first. */
import { guildhall } from './guildhall';
import { gunwharf } from './gunwharf';
import type { Place } from './place';
import { precinct } from './precinct';
import { warrior } from './warrior';

export const centre: readonly Place[] = [warrior, gunwharf, precinct, guildhall];
