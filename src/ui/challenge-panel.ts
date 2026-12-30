import { h } from './dom';
import type { Panel } from './panels';
import type { Ui } from './ui';
export const challengePanel = (_ui: Ui): Panel => ({ title: 'Challenges', body: h('p', null, 'Coming soon.') });
