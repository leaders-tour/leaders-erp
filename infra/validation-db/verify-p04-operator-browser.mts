import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { CatalogTelemetryService } from '../../apps/api/src/modules/catalog/catalog-telemetry.service';
export async function verifyP04OperatorBrowser(page: any, db: any, fixture: any, oldId: string, injectFailure: () => void) {
    const app = '.telemetry-operator', artifact = (name: string) => path.resolve(import.meta.dirname, '../../tmp/artifacts/validation-db/' + name);
    const wait = () => page.waitForSelector(app + '[aria-busy="false"]');
    const input = async (label: string, value: string, scope = app) => { await wait(); await page.evaluate((label: string, value: string, scope: string) => { const root = document.querySelector(scope)!; let el = root.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLSelectElement | null; if (!el) {
        const parent = [...root.querySelectorAll('label')].find(l => l.firstChild?.textContent?.trim() === label);
        el = parent?.querySelector('input,select,textarea') as any;
    } if (!el)
        throw Error('Missing ' + label); Object.getOwnPropertyDescriptor(el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }, label, value, scope); };
    const click = async (text: string, scope = app) => { await wait(); await page.evaluate((text: string, scope: string) => { const b = [...document.querySelector(scope)!.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === text || b.textContent?.trim() === text) as HTMLButtonElement; if (!b || b.matches(':disabled'))
        throw Error('Missing/disabled ' + text); b.click(); }, text, scope); };
    const confirm = async (status = 'SUCCEEDED') => { await page.waitForSelector('[aria-labelledby="op-confirm-title"]'); const pending = page.waitForResponse((r: any) => r.url().endsWith('/graphql') && JSON.parse(r.request().postData() ?? '{}').operationName === 'ExecuteCatalogCommand'); await click('확인하고 저장'); const receipt = (await (await pending).json()).data.executeCatalogCommand; assert.equal(receipt.status, status, JSON.stringify(receipt)); if (status !== 'FAILED')
        await page.waitForFunction(() => !document.querySelector('[aria-labelledby="op-confirm-title"]')); await wait(); return receipt; };
    await page.goto(page.url().split('/dataset')[0] + '/dataset/telemetry');
    await wait();
    await input('여행팀', 'synthetic-project');
    await click('조회');
    await page.waitForSelector(`[data-visit-row="${oldId}"]`);
    await page.click(`[data-visit-row="${oldId}"] button`);
    await input('보완 사유', 'P04 UI 검토 보류');
    const beforeCancel=await db.catalogTelemetryDecision.count();await click('검토 보류');await page.waitForSelector('[aria-labelledby="op-confirm-title"]');await page.waitForFunction(()=>!!document.activeElement?.closest('.op-confirm'));await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('.op-confirm')),true);await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.op-confirm'));assert.equal(await db.catalogTelemetryDecision.count(),beforeCancel);await click('검토 보류');
    await confirm();
    const old = await db.catalogTelemetryOccurrence.findUniqueOrThrow({ where: { id: oldId } });
    assert.equal((await db.catalogTelemetryDecision.findUniqueOrThrow({ where: { occurrenceId_number: { occurrenceId: oldId, number: old.latestDecision } } })).content.manual.hold.value, true);
    await input('여행팀', 'ui-project');
    await click('조회');
    await page.waitForSelector(`[data-visit-row="${fixture.a}"]`);
    await page.click(`[data-visit-row="${fixture.a}"] button`);
    await wait();
    assert.ok(await page.$('.op-split .op-map'));
    assert.equal(await page.$eval('.op-candidate-panel', (el: any) => el.textContent.includes('A캠프 차량 출입구')), true);
    assert.equal(await page.$$eval('.op-table', (tables: any[]) => tables[0].textContent.includes('01a')), false, 'UUIDs are not primary table labels');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: artifact('p04-redesign-visits.png'), fullPage: true });
    const before = await db.catalogTelemetryDecision.count();
    await click('판정 기준');
    await input('판정 기준 장소', fixture.placeA);
    await input('판정 반경', '35');
    assert.equal(await db.catalogTelemetryDecision.count(), before);
    assert.ok(await page.$('[aria-label="초안 반경"]'));
    await click('변경 미리 분석');
    await page.waitForSelector(`[data-comparison-id="${fixture.a}"] input:not(:disabled)`);
    assert.equal(await page.$(`[data-comparison-id="${fixture.b}"]`), null, 'unrelated visits stay out of the place comparison');
    if (fixture.returnSegmentId) {
        const returnSegment = await db.catalogTelemetrySegment.findUniqueOrThrow({ where: { id: fixture.returnSegmentId } });
        const protectedRow = `[data-comparison-id="${returnSegment.toOccurrenceId}"]`;
        await page.waitForSelector(`${protectedRow} input:disabled`);
        await page.click(`${protectedRow} td button`);
        await page.waitForSelector(`${protectedRow}.is-selected`);
        assert.match(await page.$eval('.op-rule-map .op-map-toolbar', (el: HTMLElement) => el.textContent ?? ''), /[1-9]\d*개 근거 점/);
    }
    await input('판정 반경', '36');
    await page.waitForSelector('.op-rule-results', { hidden: true });
    assert.equal(await page.$eval('.op-rule-save button:last-child', (button: HTMLButtonElement) => button.disabled), true);
    await input('판정 반경', '35');
    await click('변경 미리 분석');
    await page.waitForSelector(`[data-comparison-id="${fixture.a}"] input:not(:disabled)`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: artifact('p04-redesign-rules.png'), fullPage: true });
    await page.click(`[data-comparison-id="${fixture.a}"] input`);
    await input('기준 변경 사유', '출입 지점 기준과 늦게 수집한 선택 근거를 함께 반영');
    const sourceBefore = await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:fixture.placeA}}});
    const unselectedBefore = await db.catalogTelemetryOccurrence.findUniqueOrThrow({where:{id:fixture.b}});
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({path:artifact('p04-rule-compound.png'),fullPage:true});
    await click('기준 저장·선택 1건 반영');
    await page.screenshot({path:artifact('p04-rule-compound-confirm.png'),fullPage:true});
    assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:fixture.placeA}}})).currentVersionNumber, sourceBefore.currentVersionNumber, 'prepare does not save criterion');
    const adopted = await confirm();
    assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:fixture.placeA}}})).currentVersionNumber, sourceBefore.currentVersionNumber + 1);
    assert.equal((await db.catalogTelemetryOccurrence.findUniqueOrThrow({where:{id:fixture.b}})).latestDecision, unselectedBefore.latestDecision, 'unselected decision remains unchanged');
    assert.equal(await db.catalogFollowup.count({where:{commandId:adopted.id}}), 2, 'both source impact and selected derivation are durable');
    const replayInput = await db.catalogCommandRequest.findUniqueOrThrow({where:{id:adopted.id}});
    const { CatalogCommandService } = await import('../../apps/api/src/modules/catalog/catalog-command.service');
    const replayBus = new CatalogCommandService(db,{employeeId:replayInput.employeeId});
    const replay = await replayBus.execute({requestId:replayInput.requestId, operation:replayInput.operation,payload:replayInput.payload,previewId:replayInput.previewId});
    assert.equal(replay.id,adopted.id);assert.equal(await db.catalogFollowup.count({where:{commandId:adopted.id}}),2);
    const task = await db.catalogFollowup.findFirstOrThrow({ where: { commandId: adopted.id, kind: 'REBUILD_TELEMETRY' } });
    await click('연동 상태 · 다시 집계');
    await page.waitForSelector(`[data-task-id="${task.id}"]`);
    await click('다시 처리', `[data-task-id="${task.id}"]`);
    injectFailure();
    const failed = await confirm('FAILED');
    assert.equal((await db.catalogFollowup.findUniqueOrThrow({ where: { id: task.id } })).status, 'PENDING');
    const retried = await confirm();
    assert.equal((await db.catalogCommandRequest.findUniqueOrThrow({ where: { id: retried.id } })).retryOfId, failed.id);
    assert.equal((await db.catalogFollowup.findUniqueOrThrow({ where: { id: task.id } })).status, 'SUCCEEDED');
    await click('이동 기록');
    await page.waitForSelector('.op-route-search-form');
    assert.match(await page.$eval('.op-route-results h2', (el: HTMLElement) => el.textContent), /어느 구간/);
    assert.equal(await page.$('.op-route-results .op-map'), null);
    const pairOf = async (id: string) => {
        const row = await db.catalogTelemetrySegment.findUniqueOrThrow({ where: { id } });
        const version = await db.catalogTelemetrySegmentVersion.findUniqueOrThrow({ where: { segmentId_number: { segmentId: id, number: row.latestRevision } } });
        return { from: version.content.from.placeId, to: version.content.to.placeId };
    };
    const findPair = async ({ from, to }: { from: string; to: string }) => {
        await input('출발지', from, '.op-route-search-form');
        await input('도착지', to, '.op-route-search-form');
        await click('검색', '.op-route-search-form');
    };
    const routeCard = (id: string) => `[data-route-card="${id}"]`;
    const forwardPair = await pairOf(fixture.segmentId);
    if (fixture.returnSegmentId) {
        await findPair(await pairOf(fixture.returnSegmentId));
        assert.equal(await page.$(routeCard(fixture.returnRouteId)), null);
        assert.match(await page.$eval('.op-route-results details:not(.op-route-search-filter) summary', (el: HTMLElement) => el.textContent), /확인 필요한 기록 1건/);
        assert.match(await page.$eval('.op-route-empty', (el: HTMLElement) => el.textContent), /확인된 이동 기록이 없어요/);
    }
    // The earlier radius update intentionally invalidated the unselected detour.
    // Rejudge that local fixture under the new place facts before comparing two valid tracks.
    const telemetry = new CatalogTelemetryService(db);
    const detour = await db.catalogTelemetrySegment.findUniqueOrThrow({ where: { id: fixture.secondSegmentId } });
    const occurrence = await telemetry.occurrence(detour.fromOccurrenceId);
    const review = await replayBus.execute({ requestId: randomUUID(), operation: 'GPS_DECIDE', payload: {
        id: occurrence.id, expectedEvidence: occurrence.latestEvidence, expectedDecision: occurrence.latestDecision,
        policyVersion: 2, fields: { placeId: occurrence.decision!.placeId }, reset: [], reason: '로컬 우회 표본의 변경된 장소 기준 재확인',
    } });
    assert.equal(review.status, 'SUCCEEDED', JSON.stringify(review));
    const detourTask = await db.catalogFollowup.findFirstOrThrow({ where: { commandId: review.id, kind: 'REBUILD_TELEMETRY' } });
    const rebuilt = await replayBus.execute({ requestId: randomUUID(), operation: 'GPS_FOLLOWUP', payload: { taskId: detourTask.id, reason: '로컬 우회 표본 재집계' } });
    assert.equal(rebuilt.status, 'SUCCEEDED', JSON.stringify(rebuilt));
    await page.goto(new URL('/dataset/telemetry/routes', page.url()).href);
    await wait();
    const chip = await page.$('.op-route-search-form .op-route-chip-list button');
    assert.ok(chip);
    await chip.click();
    assert.ok(await page.$('.op-route-chip-list button[aria-pressed="true"]'));
    assert.match(await page.$eval('.op-route-results h2', (el: HTMLElement) => el.textContent), /어느 구간/);
    await findPair(forwardPair);
    await page.waitForSelector(routeCard(fixture.secondRouteId));
    const writesBeforeSearch = await db.catalogCommandRequest.count();
    assert.equal(await page.$$eval('.op-route-results [data-route-card]', (cards: HTMLElement[]) => cards.length), 2);
    assert.match(await page.$eval(routeCard(fixture.routeId), (el: HTMLElement) => el.innerText), /기록 1건에서 걸린 시간/);
    await page.waitForSelector(`.op-route-map-region line[data-track-id="${fixture.routeId}"]`);
    await page.waitForSelector(`.op-route-map-region line[data-track-id="${fixture.secondRouteId}"]`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: artifact('t01-05-route-comparison.png'), fullPage: true });

    assert.ok(await page.$('.op-route-search-filters .op-route-team-filter select'));
    assert.equal(await page.$eval('.op-route-team-filter select', (el: HTMLSelectElement) => el.value), '');
    assert.equal(await page.$('.op-route-advanced[open]'), null);
    await page.click('.op-route-advanced > summary');
    await input('여행팀', 'ui-project', '.op-route-search-form');
    await click('검색', '.op-route-search-form');
    await page.waitForSelector(routeCard(fixture.secondRouteId));
    assert.equal(await page.$eval('.op-route-team-filter select', (el: HTMLSelectElement) => el.value), 'ui-project');
    await page.click('.op-route-advanced > summary');
    await input('여행팀', '', '.op-route-search-form');
    await click('검색', '.op-route-search-form');
    await page.waitForSelector(routeCard(fixture.secondRouteId));
    await page.click('.op-route-advanced > summary');
    await page.click('.op-route-period summary');
    await input('시작일', '2099-01-01', '.op-route-period');
    await click('검색', '.op-route-search-form');
    await page.waitForFunction(() => document.querySelector('.op-route-empty')?.textContent.includes('선택한 조건의 이동 기록이 없어요'));
    assert.equal(await page.$('.op-route-results [data-route-card]'), null);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: artifact('t01-05-route-empty.png'), fullPage: true });
    await click('전체 기간 보기');
    await page.waitForSelector(routeCard(fixture.secondRouteId));

    await click('이동 기록 보기 1건', routeCard(fixture.secondRouteId));
    assert.equal(await page.$eval('.op-route-record-list button[aria-pressed="true"]', (el: HTMLButtonElement) => el.dataset.recordId), fixture.secondSegmentId);
    await page.waitForSelector('.op-route-results', { hidden: true });
    await page.waitForSelector('#op-route-detail', { visible: true });
    await page.waitForFunction(() => document.activeElement?.id === 'op-route-detail-heading');
    assert.equal(await page.$('#op-route-records-panel .op-evidence-svg'), null);
    await page.click('.op-route-gps summary');
    await page.waitForSelector('.op-route-gps[open] .op-timeline', { visible: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: artifact('t01-05-route-detail.png'), fullPage: true });
    await page.click('.op-route-gps summary');
    await page.waitForSelector('.op-route-gps .op-timeline', { hidden: true });
    await click('경로 목록으로');
    await page.waitForFunction(() => document.activeElement?.matches('[data-route-card] button[aria-expanded="false"]'));
    await page.waitForSelector(routeCard(fixture.routeId));
    assert.equal(await page.$eval('.op-route-search-form select', (el: HTMLSelectElement) => el.value), forwardPair.from);
    await page.setViewport({ width: 375, height: 812 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'route search must fit mobile');
    await click('이동 기록 보기 1건', routeCard(fixture.routeId));
    await page.waitForSelector('.op-route-results', { hidden: true });
    await page.waitForSelector('#op-route-detail', { visible: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'route detail must fit mobile');
    await click('경로 목록으로');
    await page.waitForSelector('.op-route-results', { visible: true });
    await page.setViewport({ width: 1440, height: 1050 });
    await click('이동 기록 보기 1건', routeCard(fixture.routeId));
    await page.waitForSelector('#op-route-records-tab[aria-selected="true"]');
    assert.equal(await db.catalogCommandRequest.count(), writesBeforeSearch);
    assert.equal(await page.$eval('.op-route-record-list button[aria-pressed="true"]', (el: HTMLButtonElement) => el.dataset.recordId), fixture.segmentId);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('.op-route-gps summary');
    await page.waitForSelector('.op-route-gps[open] .op-timeline', { visible: true });
    await page.screenshot({ path: artifact('t01-06-route-records.png'), fullPage: true });
    await click('정차 기록 검토');
    await click('09:10~09:17 정차 후보 추가', '.op-drawer');
    await input('정차 사유', 'MEAL', '.op-drawer');
    await page.click('[aria-label="정차 사유와 구간 확인"]');
    await page.click('[aria-label="정차 별도 분리"]');
    await input('보완 사유', '식사로 확인한 7분 정차를 별도 분리', '.op-drawer');
    await click('정차 확인 저장', '.op-drawer');
    await confirm();
    const segment = await db.catalogTelemetrySegment.findUniqueOrThrow({ where: { id: fixture.segmentId } }), content = (await db.catalogTelemetrySegmentVersion.findUniqueOrThrow({ where: { segmentId_number: { segmentId: fixture.segmentId, number: segment.latestRevision } } })).content;
    assert.deepEqual(content.elapsed, { min: 39, max: 39 });
    assert.deepEqual(content.moving, { min: 32, max: 32 });
    await click('예상시간 설정');
    await page.waitForFunction(() => document.querySelector('.op-estimate')?.textContent.includes('시간 표본 1회'));
    assert.match(await page.$eval('.op-estimate-number', (el: HTMLElement) => el.textContent), /37분/);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: artifact('t01-06-route-estimate.png'), fullPage: true });
    await input('여유시간(분)', '8', '.op-estimate');
    assert.match(await page.$eval('.op-estimate-number', (el: HTMLElement) => el.textContent), /40분/);
    await click('실제 이동 기록');
    assert.equal(await page.$eval('.op-route-record-list button[aria-pressed="true"]', (el: HTMLButtonElement) => el.dataset.recordId), fixture.segmentId);
    await click('예상시간 설정');
    assert.match(await page.$eval('.op-estimate-number', (el: HTMLElement) => el.textContent), /40분/);
    await input('변경 사유', '예상시간 탭에서 여유시간만 조정', '.op-estimate');
    await click('van 예상시간 규칙 저장');
    await confirm();
    const changed = await db.catalogContentSource.findUniqueOrThrow({
        where: { kind_entityId: { kind: 'ROUTE', entityId: fixture.routeId } },
        include: { currentVersion: true },
    });
    assert.equal(changed.currentVersion.content.telemetryProfile.bufferMinutes, 8);
    assert.equal((await db.catalogTelemetrySegment.findUniqueOrThrow({ where: { id: fixture.segmentId } })).latestRevision, segment.latestRevision);
    // Add a distinct synthetic trace after the one-record estimate assertions.
    const extra = await db.catalogTelemetrySegment.create({
        data: { pairKey: randomUUID(), fromOccurrenceId: segment.fromOccurrenceId, toOccurrenceId: segment.toOccurrenceId },
    });
    await (telemetry as any).segmentWrite(extra, {
        ...content, rawPath: content.rawPath.map((point: { lat: number | null }) => ({
            ...point, lat: point.lat == null ? null : point.lat + 0.001,
        })),
    });
    const extraHead = await db.catalogTelemetrySegment.findUniqueOrThrow({ where: { id: extra.id } });
    assert.equal((await telemetry.effective(extraHead)).needsReview, false);
    await page.click('.op-route-advanced > summary');
    await input('여행팀', 'ui-project', '.op-route-search-form');
    await findPair(forwardPair);
    await page.waitForSelector(routeCard(fixture.routeId));
    await click('이동 기록 보기 2건', routeCard(fixture.routeId));
    await page.waitForSelector(`.op-route-map-region line[data-track-id="${fixture.segmentId}"]`);
    await page.waitForSelector(`.op-route-map-region line[data-track-id="${extra.id}"]`);
    await page.waitForSelector('.op-route-representative summary');
    await page.click(`[data-record-id="${fixture.segmentId}"]`);
    await page.click('.op-route-representative summary');
    await input('변경 사유', '비교 기준으로 선택', '.op-route-representative');
    await click('선택 기록을 대표로 지정');
    await confirm();
    const configured = await db.catalogContentSource.findUniqueOrThrow({
        where: { kind_entityId: { kind: 'ROUTE', entityId: fixture.routeId } },
        include: { currentVersion: true },
    });
    assert.equal(configured.currentVersion.content.representativeRecord.id, fixture.segmentId);
    await page.click(`[data-record-id="${extra.id}"]`);
    await page.waitForSelector(`.op-route-map-region line[data-track-id="${fixture.segmentId}"][stroke-dasharray]`);
    await page.screenshot({ path: artifact('t01-06-route-representative.png'), fullPage: true });
    await page.setViewport({ width: 375, height: 812 });
    await click('실제 이동 기록');
    await click('출발 방문 열기', '#op-route-detail');
    await page.waitForSelector(`[data-visit-row="${segment.fromOccurrenceId}"].is-selected`);
    await page.screenshot({ path: artifact('p04-redesign-mobile.png'), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'mobile page must not overflow');
    await page.setViewport({ width: 1440, height: 1050 });
    await page.waitForSelector('.op-visit-movement li');
    const decisionCount = await db.catalogTelemetryDecision.count();
    const segmentCount = await db.catalogTelemetrySegmentVersion.count();
    await input('연결할 장소', '');
    await page.waitForFunction(() => document.querySelector('.op-visit-movement')?.textContent.includes('연결 제외'));
    assert.equal(await db.catalogTelemetryDecision.count(), decisionCount);
    assert.equal(await db.catalogTelemetrySegmentVersion.count(), segmentCount);
    await page.click('.op-count-tabs button:nth-child(3)');
    await page.waitForSelector('#op-visit-unsaved-title');
    await click('계속 편집');
    assert.equal(await page.$eval('select[aria-label="연결할 장소"]', (select: HTMLSelectElement) => select.value), '');
    await page.click('.op-count-tabs button:nth-child(3)');
    await click('초안 버리고 이동');
    await page.waitForSelector('.op-savebar', { hidden: true });
    assert.equal(await page.$('.op-candidate-panel'), null);
    await page.click('.op-count-tabs button:first-child');
    await page.click(`[data-visit-row="${fixture.a}"] button`);
    assert.equal(await page.$eval('select[aria-label="연결 역할"]', (select: HTMLSelectElement) => select.value), '');
    const selectedPlace = await page.$eval('select[aria-label="연결할 장소"]', (select: HTMLSelectElement) => select.value);
    assert.ok(selectedPlace, 'A place must be selected when saving without a role');
    await input('사유 유형', 'FIELD_CONFIRMATION');
    await click('연결 저장 · 재판정');
    await confirm();
    const visitWithoutRole = await db.catalogTelemetryOccurrence.findUniqueOrThrow({ where: { id: fixture.a } });
    const decisionWithoutRole = await db.catalogTelemetryDecision.findUniqueOrThrow({
        where: { occurrenceId_number: { occurrenceId: fixture.a, number: visitWithoutRole.latestDecision } },
    });
    assert.equal(decisionWithoutRole.content.manual.placeId.value, selectedPlace);
    assert.equal(decisionWithoutRole.content.manual.role, undefined);
    await input('연결 역할', 'DEPARTURE');
    await input('사유 유형', 'FIELD_CONFIRMATION');
    await input('보완 사유', '현장에서 차량 출입구 출발 확인');
    await page.click(`[data-visit-row="${fixture.b}"] button`);
    await click('저장 후 이동');
    const visitSave = await confirm();
    await page.waitForSelector(`[data-visit-row="${fixture.b}"].is-selected`);
    const updatedVisit = await db.catalogTelemetryOccurrence.findUniqueOrThrow({ where: { id: fixture.a } });
    const savedVisit = await db.catalogTelemetryDecision.findUniqueOrThrow({
        where: { occurrenceId_number: { occurrenceId: fixture.a, number: updatedVisit.latestDecision } },
    });
    assert.equal(savedVisit.content.manual.role.value, 'DEPARTURE');
    assert.equal(savedVisit.content.manual.reasonCode.value, 'FIELD_CONFIRMATION');
    assert.equal(savedVisit.content.manual.reasonCode.reason, '현장에서 차량 출입구 출발 확인');
    await page.click(`[data-visit-row="${fixture.a}"] button`);
    await page.waitForFunction(() => document.querySelector('.op-visit-movement')?.textContent.includes('이동 재판정 대기'));
    const visitTask = await db.catalogFollowup.findFirstOrThrow({ where: { commandId: visitSave.id, kind: 'REBUILD_TELEMETRY' } });
    await click('연동 상태 · 다시 집계');
    await click('다시 처리', `[data-task-id="${visitTask.id}"]`);
    injectFailure();
    await confirm('FAILED');
    await page.waitForFunction(() => document.querySelector('.op-visit-movement')?.textContent.includes('이동 재판정 실패'));
    await confirm();
    await page.waitForFunction(() => document.querySelector('.op-visit-movement')?.textContent.includes('이동 재판정 완료'));
    await page.screenshot({ path: artifact('t01-07-visit-impact-verified.png'), fullPage: true });
    console.log('PASS T01-07: filtered selection, unsaved draft retention/discard, save then switch, role/reason, read-only adjacency preview and followup status.');
    console.log('PASS P04 operator UI: T01-05/06/07/08 hierarchy; endpoint search, two observed routes, filtered empty state and recovery, route detail and list return; atomic rule+subset save; actual AppLayout; named visit rows without UUID labels; row/map/candidate selection; read-only radius editing; exact subset preview/apply; failed followup retryOf; confirmed stop39/32; actual estimate sample count; mobile375.');
}
