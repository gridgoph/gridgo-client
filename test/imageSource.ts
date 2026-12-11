/**
 * The source an image node was given, as `{ uri, cacheKey? }`.
 *
 * Under Jest, expo-image's host node carries `source` as an array; React
 * Native's `Image` carries one object. Screen tests read photos through this so
 * they do not depend on which of the two draws a given photo.
 */
export function imageSource(node: { props: Record<string, unknown> }): { uri?: string; cacheKey?: string } | null {
  const source = node.props.source as unknown;
  const first = Array.isArray(source) ? source[0] : source;
  return (first ?? null) as { uri?: string; cacheKey?: string } | null;
}
