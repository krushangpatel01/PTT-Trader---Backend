export { isSupabaseConfigured, getSupabaseClient } from './supabase/supabaseClient.js';
export type { AuthSession, TradingRepository } from './repositories/repository.js';
export { SupabaseRepository } from './repositories/supabaseRepository.js';
export {
  buildDefaultProfile,
  buildDefaultAccount,
  buildDefaultInstruments,
  buildDefaultStrategies,
} from './seed/defaults.js';
