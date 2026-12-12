// The app's API surface. Swap these modules for real HTTP calls later;
// the UI only depends on these function signatures and src/types.
export * as auth from './auth'
export * as wallets from './wallets'
export * as rooms from './rooms'
export * as bookings from './bookings'
export * as pantry from './pantry'
export { ApiError } from './mock/util'
