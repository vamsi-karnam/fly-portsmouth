/**
 * Unpacks one city file ("FPB2") to the plain container ("FPB1"), so that the Python scripts can read it. The build of an
 * area beside Portsmouth starts from the heights that the game already shows there, so there is no step in the ground.
 *
 *     node tools/citydata/seam.ts <packed file> <plain file>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { argv } from 'node:process';
import { unsqueeze } from '../../src/core/squeeze/file.ts';

const [from, to] = argv.slice(2);
if (!from || !to) throw new Error('usage: node tools/citydata/seam.ts <packed file> <plain file>');
mkdirSync(dirname(to), { recursive: true });
writeFileSync(to, new Uint8Array(unsqueeze(new Uint8Array(readFileSync(from)))));
