// The app's API surface: the mock or the real server, with the same functions.
// The UI only depends on these function signatures and src/types.
import { server } from './http'
import * as mock from './mock'
import { SERVER } from './mode'

type AsyncOnly<M> = { [K in keyof M as M[K] extends (...args: never[]) => Promise<unknown> ? K : never]: M[K] }
export type Api = { [K in keyof typeof mock]: AsyncOnly<(typeof mock)[K]> }

const api: Api = SERVER ? server : mock
export const { auth, wallets, rooms, bookings, pantry, manager, teacher, student, centre, admin } = api
// only the real server has these; the screens that use them are hidden on the mock
export { setup } from './http'
