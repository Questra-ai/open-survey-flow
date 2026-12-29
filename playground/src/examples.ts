import grids from '#osl-examples/grids.osl?raw';
import screening from '#osl-examples/screening.osl?raw';
import coffee from './examples/coffee.osl?raw';

/** Made-up surveys to start from. */
export const EXAMPLES: { name: string; source: string }[] = [
  { name: 'Coffee habits', source: coffee },
  { name: 'Screening', source: screening },
  { name: 'Grids', source: grids },
];
