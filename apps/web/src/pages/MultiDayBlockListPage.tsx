import {EditActionLabel} from '../components/EditActionLabel';
import { gql, useMutation, useQuery } from '@apollo/client';
import { Button, Card, Table, Td, Th } from '@tour/ui';
import { Fragment, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatLocationNameInline } from '../features/location/display';
import { MultiDayBlockEditPanel } from '../features/multi-day-block/multi-day-block-edit-panel';
import { formatMultiDayBlockRegionSummary, getMultiDayBlockRegionEntries } from '../features/multi-day-block/region-summary';
import { MultiDayBlockSubNav } from '../features/multi-day-block/sub-nav';

const DELETE_MULTI_DAY_BLOCK_MUTATION = gql`
  mutation DeleteMultiDayBlockFromList($id: ID!) {
    deleteMultiDayBlock(id: $id)
  }
`;

const MULTI_DAY_BLOCKS_QUERY = gql`
  query MultiDayBlockListPage {
    multiDayBlocks {
      id
      name
      title
      locationId
      location {
        id
        name
      }
      isActive
      sortOrder
      days {
        id
        dayOrder
        displayLocation {
          id
          regionId
          regionName
        }
        averageDistanceKm
        averageTravelHours
        timeCellText
        scheduleCellText
      }
      updatedAt
    }
  }
`;

interface MultiDayBlockRow {
  id: string;
  name: string;
  title: string;
  locationId: string;
  location: {
    id: string;
    name: string[];
  };
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
  days: Array<{
    id: string;
    dayOrder: number;
    displayLocation?: {
      id: string;
      regionId: string;
      regionName: string;
    } | null;
    averageDistanceKm: number;
    averageTravelHours: number;
    timeCellText: string;
    scheduleCellText: string;
  }>;
}

function buildScheduleLines(
  timeCellText: string,
  scheduleCellText: string,
): Array<{ time: string; activity: string }> {
  const timeLines = timeCellText.split('\n');
  const scheduleLines = scheduleCellText.split('\n');
  const lineCount = Math.max(timeLines.length, scheduleLines.length);
  const lines: Array<{ time: string; activity: string }> = [];

  for (let index = 0; index < lineCount; index += 1) {
    const time = timeLines[index]?.trim() ?? '';
    const activity = scheduleLines[index]?.trim() ?? '';

    if (!time && !activity) {
      continue;
    }

    lines.push({
      time: time || '-',
      activity: activity || '-',
    });
  }

  return lines;
}

export function MultiDayBlockListPage(): JSX.Element {
  const navigate = useNavigate();
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [rowDeleteError, setRowDeleteError] = useState<{ rowId: string; message: string } | null>(null);
  const { data, loading, refetch } = useQuery<{ multiDayBlocks: MultiDayBlockRow[] }>(
    MULTI_DAY_BLOCKS_QUERY,
  );
  const [deleteMultiDayBlock] = useMutation(DELETE_MULTI_DAY_BLOCK_MUTATION);
  const rows = data?.multiDayBlocks ?? [];

  return (
    <section className="grid gap-6">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            연속 일정 블록 목록
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            블록 정의를 조회하고 상세 화면으로 이동합니다.
          </p>
        </div>
        <Link
          to="/multi-day-blocks/create"
          className="inline-flex shrink-0 items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          + 블록 생성
        </Link>
      </header>

      <MultiDayBlockSubNav pathname="/multi-day-blocks/list" />

      <Card className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        {loading ? (
          <div className="py-8 text-sm text-slate-600">불러오는 중...</div>
        ) : (
          <div className="overflow-auto">
            <Table className="min-w-[1320px] w-full text-sm">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <Th>제목</Th>
                  <Th>목적지</Th>
                  <Th>상태</Th>
                  <Th>블록 일수</Th>
                  <Th>요약</Th>
                  <Th>시간 / 일정</Th>
                  <Th>액션</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const orderedDays = row.days
                    .slice()
                    .sort((left, right) => left.dayOrder - right.dayOrder);
                  const regionEntries = getMultiDayBlockRegionEntries(
                    orderedDays.map((day) => ({
                      dayOrder: day.dayOrder,
                      displayLocation: day.displayLocation
                        ? { regionId: day.displayLocation.regionId, regionName: day.displayLocation.regionName }
                        : null,
                    })),
                  );
                  const deleteErrorForRow = rowDeleteError?.rowId === row.id ? rowDeleteError.message : null;
                  return (
                    <Fragment key={row.id}>
                      <tr
                        role="button"
                        tabIndex={0}
                        className="border-t border-slate-200 align-top cursor-pointer hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300"
                        onClick={() => navigate(`/multi-day-blocks/${row.id}`)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            navigate(`/multi-day-blocks/${row.id}`);
                          }
                        }}
                      >
                        <Td>{row.name}</Td>
                        <Td className="whitespace-pre-line">
                          {formatLocationNameInline(row.location.name)}
                          {regionEntries.length > 0 ? `\n${formatMultiDayBlockRegionSummary(regionEntries)}` : ''}
                        </Td>
                        <Td>{row.isActive ? '활성' : '비활성'}</Td>
                        <Td>{orderedDays.length}일</Td>
                        <Td className="whitespace-pre-line">
                          {orderedDays.length > 0
                            ? orderedDays
                                .map(
                                  (day) =>
                                    `${day.dayOrder}일차 ${day.averageDistanceKm}km / ${day.averageTravelHours}h`,
                                )
                                .join('\n')
                            : '-'}
                        </Td>
                        <Td>
                          {orderedDays.length > 0 ? (
                            <div className="grid gap-3 text-sm">
                              {orderedDays.map((day) => {
                                const scheduleLines = buildScheduleLines(
                                  day.timeCellText,
                                  day.scheduleCellText,
                                );
                                return (
                                  <div key={day.id} className="grid gap-1">
                                    <div className="font-medium text-slate-800">
                                      {day.dayOrder}일차
                                    </div>
                                    {scheduleLines.length > 0 ? (
                                      scheduleLines.map((line, index) => (
                                        <div
                                          key={`${day.id}-${index}`}
                                          className="grid grid-cols-[56px_minmax(0,1fr)] gap-2"
                                        >
                                          <span className="font-medium text-slate-700">
                                            {line.time}
                                          </span>
                                          <span className="whitespace-pre-wrap text-slate-600">
                                            {line.activity}
                                          </span>
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-slate-400">-</div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-sm text-slate-400">-</div>
                          )}
                        </Td>
                        <Td>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              onClick={(event) => {
                                event.stopPropagation();
                                navigate(`/multi-day-blocks/${row.id}`);
                              }}
                            >
                              상세
                            </Button>
                            <Button
                              variant="outline"
                              onClick={(event) => {
                                event.stopPropagation();
                                setEditingBlockId(row.id);
                              }}
                            >
                              <EditActionLabel>수정</EditActionLabel>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={deletingId === row.id}
                              onClick={async (event) => {
                                event.stopPropagation();
                                if (!window.confirm(`'${row.name}' 블록을 삭제할까요?`)) {
                                  return;
                                }
                                setDeletingId(row.id);
                                setRowDeleteError(null);
                                try {
                                  await deleteMultiDayBlock({ variables: { id: row.id } });
                                  if (editingBlockId === row.id) {
                                    setEditingBlockId(null);
                                  }
                                  await refetch();
                                } catch (error) {
                                  setRowDeleteError({
                                    rowId: row.id,
                                    message:
                                      error instanceof Error
                                        ? error.message
                                        : '블록 삭제에 실패했습니다.',
                                  });
                                } finally {
                                  setDeletingId((current) => (current === row.id ? null : current));
                                }
                              }}
                              onKeyDown={(event) => event.stopPropagation()}
                            >
                              {deletingId === row.id ? '삭제 중...' : '삭제'}
                            </Button>
                          </div>
                        </Td>
                      </tr>
                      {deleteErrorForRow ? (
                        <tr className="bg-rose-50/80">
                          <Td
                            colSpan={7}
                            className="border-b border-rose-100 py-2.5 text-sm whitespace-pre-line text-rose-700"
                          >
                            {deleteErrorForRow}
                          </Td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </Card>

      {editingBlockId ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setEditingBlockId(null);
            }
          }}
        >
          <Card
            className="flex max-h-[90vh] w-full max-w-8xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <h2 className="text-lg font-semibold text-slate-900">연속 일정 블록 수정</h2>
              <Button type="button" variant="outline" onClick={() => setEditingBlockId(null)}>
                닫기
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <MultiDayBlockEditPanel
                blockId={editingBlockId}
                onSaved={() => {
                  void refetch();
                  setEditingBlockId(null);
                }}
                onDeleted={() => {
                  void refetch();
                  setEditingBlockId(null);
                }}
                onClose={() => setEditingBlockId(null)}
              />
            </div>
          </Card>
        </div>
      ) : null}
    </section>
  );
}
