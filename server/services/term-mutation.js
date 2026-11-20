const termMutations = new Map();

// Coordinates offering and advising writes in this process; database guards still apply.
export const withTermMutation = async (termId, operation) => {
  const key = String(termId).toLowerCase();
  const previous = termMutations.get(key) ?? Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  termMutations.set(key, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (termMutations.get(key) === current) termMutations.delete(key);
  }
};
