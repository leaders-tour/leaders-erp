import { DomainError } from '../../lib/errors';
/** PostgREST can cap rows below a requested limit. Count and page explicitly; never infer completeness from limit(). */
export async function readBoundedSourceRows(makeQuery: () => any, maximum: number): Promise<Record<string, unknown>[]> {
    const first = await makeQuery().range(0, Math.min(999, maximum - 1));
    if (first.error) throw new DomainError('EXTERNAL_SERVICE_ERROR', '원천 읽기에 실패했습니다.');
    const rows: Record<string, unknown>[] = first.data ?? [];
    const count = first.count;
    if (count == null) throw new DomainError('SOURCE_COUNT_UNAVAILABLE', '원천 전체 건수를 확인할 수 없어 자료를 생략하지 않고 중단했습니다.');
    if (!Number.isSafeInteger(count) || count < rows.length || count > maximum) throw new DomainError('LIMIT_EXCEEDED', '기간/프로젝트 범위를 더 작게 나눠주세요.');
    while (rows.length < count) {
        const page = await makeQuery().range(rows.length, Math.min(count - 1, rows.length + 999));
        if (page.error || page.count !== count || !page.data?.length || rows.length + page.data.length > count) throw new DomainError('SOURCE_CHANGED', '조회 중 원천 자료가 바뀌었습니다. 다시 읽어주세요.');
        rows.push(...page.data);
    }
    return rows;
}
