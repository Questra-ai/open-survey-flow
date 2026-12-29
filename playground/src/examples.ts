import grids from '#osl-examples/grids.osl?raw';
import screening from '#osl-examples/screening.osl?raw';
import coffee from './examples/coffee.osl?raw';
import edited from './examples/coffee-edited.osl?raw';

/** Made-up surveys to start from. One with an `earlier` version opens as a comparison. */
export const EXAMPLES: { name: string; source: string; earlier?: string }[] = [
  { name: 'Coffee habits', source: coffee },
  { name: 'Coffee habits, edited', source: edited, earlier: coffee },
  { name: 'Screening', source: screening },
  { name: 'Grids', source: grids },
];
