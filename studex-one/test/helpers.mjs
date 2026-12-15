import { createStore } from '../lib/store.js';
export const FOUNDER = 'test-founder-token-0123456789';
export const OPENCLAW = 'test-openclaw-token-9876543210';
export const FEED = 'test-feed-token-abcdefghij';
export const store = (opts = {}) => createStore({ founderToken: FOUNDER, openclawToken: OPENCLAW, feedToken: FEED, ...opts });
export const DIVISIONS = ['all', 'group', 'meat', 'global-markets', 'super-agents', 'coffee', 'wheat', 'animal-exchange', 'nestvm', 'queen-mother', 'ryde'];
