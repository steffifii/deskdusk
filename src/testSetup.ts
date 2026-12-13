// jsdom doesn't implement scrolling; the app scrolls to the top on every page change.
window.scrollTo = (() => {}) as typeof window.scrollTo
