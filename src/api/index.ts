// The app's API surface. Swap these modules for real HTTP calls later;
// the UI only depends on these function signatures and src/types.
export * as auth from './auth'
export * as wallets from './wallets'
export * as rooms from './rooms'
export * as bookings from './bookings'
export * as pantry from './pantry'
export * as manager from './manager'
export * as teacher from './teacher'
export * as student from './student'
export * as centre from './centre'
export * as admin from './admin'
export { ApiError } from './mock/util'
