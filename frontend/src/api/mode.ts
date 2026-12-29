/** true = talk to the real server; false = the prototype's mock. Chosen when the app is built: VITE_API_MODE=mock|http. */
export const SERVER = import.meta.env.VITE_API_MODE === 'http'
