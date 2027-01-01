/** Where a new traveller wakes up: the clearing in Jade Spirit Valley where its heroes always began. The client and the server read it from here. */
import { walkHeight } from './query.ts';
import { L, VX, VZ } from './valley.ts';

const x = VX + L.spawn[0], z = VZ + L.spawn[1];
export const START = { x, y: walkHeight(x, z), z };
/** the gate nearest to it, where the scroll leads */
export const HOME_GATE = 'LANDMARK_PORTAL_CLIFF_001';
