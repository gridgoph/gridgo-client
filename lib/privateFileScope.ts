// Capture before awaiting credentials. A later sign-in, even to the same account,
// must not inherit a download or a folder picker left open by the old session.
let generation = 0;

export function invalidatePrivateFiles() {
  generation++;
}

export function privateFileScope(active?: () => boolean): () => boolean {
  const mine = generation;
  return () => mine === generation && (!active || active());
}
