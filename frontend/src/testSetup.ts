if (typeof window !== 'undefined') {
  // jsdom doesn't implement scrolling; the app scrolls to the top on every page change.
  window.scrollTo = (() => {}) as typeof window.scrollTo
  // jsdom has no canvas/WebGL; the liquid logo falls back to the static mark.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext
}
