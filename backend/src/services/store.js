import { env } from '../config/env.js';
import { localStore } from './localStore.js';
import { awsStore } from './awsStore.js';
export const store = env.storageMode === 'aws' ? awsStore : localStore;
export const isLocal = env.storageMode !== 'aws';
