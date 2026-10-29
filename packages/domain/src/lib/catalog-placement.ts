/** Identity of one occurrence in a persisted root use, independent of display date.
 * Every nesting edge is required: the same set used twice has distinct paths.
 * Root use ownership/authorization is provided by P02.10; this is an identity codec.
 */
export function catalogPlacementExecutionKey(rootUseId: string, placementPath: readonly string[]): string {
  const valid = (value: string) => typeof value === 'string' && value.length > 0 && value.length <= 191;
  if (!valid(rootUseId) || placementPath.length === 0 || placementPath.length > 32 || !placementPath.every(valid)) {
    throw new Error('루트 사용본 ID와 전체 배치 경로가 필요합니다.');
  }
  return `catalog-execution:v1:${JSON.stringify([rootUseId, placementPath])}`;
}
