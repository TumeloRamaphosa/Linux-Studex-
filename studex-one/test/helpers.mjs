import { createStore } from '../lib/store.js';
export const FOUNDER = 'test-founder-token-0123456789';
export const store = (opts = {}) => createStore({ founderToken: FOUNDER, ...opts });
export const DIVISIONS = ['all', 'group', 'meat', 'global-markets', 'super-agents', 'coffee', 'wheat', 'animal-exchange', 'nestvm', 'queen-mother', 'ryde'];
