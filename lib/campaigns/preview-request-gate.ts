/** Last-selection-wins guard for asynchronous personalized previews. */
export function createPreviewRequestGate() {
  let generation = 0;
  return {
    begin: () => ++generation,
    invalidate: () => { generation += 1; },
    isCurrent: (request: number) => request === generation,
  };
}
