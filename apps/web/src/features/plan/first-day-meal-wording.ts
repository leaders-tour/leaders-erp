import type { MealCellFields, MealSlot } from './special-meals';

const serving = '(?:아침|점심|저녁)(?:\\s*(?:식사|시간))?|조식|중식|석식';
const mealWord = '(?:' + serving + ')';
const mealOnly = new RegExp('^((?:이동\\s*중|투어\\s*중)\\s*)?(' + mealWord +
  '(?:\\s*(?:[&·,/]|및|와|과)\\s*' + mealWord + ')*)(\\s*\\([^()]+\\))?$');
const mealWords = new RegExp(mealWord, 'g');
const pickupNote = /\(\s*픽업\s*시간에\s*따라\s*생략\s*\)/;
const mealDetail = /^\(\s*(?:픽업\s*시간에\s*따라\s*생략|약?\s*\d+(?:\.\d+)?\s*(?:시간|분)|(?:더불\s*)?샤브샤브|삼겹살(?:파티|뷔페)|캠프식|호텔조식|현지식당|현지식|간편식|허르헉|샤슬릭)\s*\)$/;
const arrivalDetail = new RegExp('^(.+?도착)\\s*\\(\\s*(' + mealWord + ')(?:\\s*(?:및|후|[,·])\\s*(.+?))?\\s*\\)$');
const betweenActivities = new RegExp('^(.+?)(?:\\s+(?:및|후)\\s+|\\s*[,·]\\s*)(' + mealWord + ')(?:\\s+(?:후|및|뒤)\\s+(.+))?$');
const beforeActivity = new RegExp('^(?:(?:호텔|숙소|캠프)\\s+)?(' + mealWord + ')\\s+(?:후|및|뒤)\\s+(.+)$');
const mealAtLodging = new RegExp('^(?:호텔|숙소|캠프|게르|식당|현지\\s*식당)에서\\s+(' + mealWord + ')$');
const atPlace = new RegExp('^(.+?에서)\\s+(' + mealWord + ')\\s+(?:후|및|뒤)\\s+(.+)$');
const dinnerWithCampfire = /^([*※]?\s*캠프파이어)\s*[/&·]\s*삼겹살\s*(?:파티|뷔페)\s*(\(\s*현지\s*상황에\s*따라\s*진행\s*\))?$/;

function mealSlot(word: string): MealSlot {
  if (/^(?:아침|조식)/.test(word)) return 'breakfast';
  if (/^(?:점심|중식)/.test(word)) return 'lunch';
  return 'dinner';
}

/** Remove an offered meal only when its role in the sentence is known. */
function omitMealClause(raw: string, meals: MealCellFields, inDinnerBlock: boolean, pickupKnown: boolean): string | null {
  const text = raw.trim();
  const excluded = (word: string) => meals[mealSlot(word)] === 'X';
  const list = mealOnly.exec(text);
  if (list && (!list[3] || mealDetail.test(list[3].trim()))) {
    const words = list[2]!.match(mealWords)!;
    const kept = words.filter(word => !excluded(word));
    const hidePickupNote = pickupKnown && !!list[3] && pickupNote.test(list[3]);
    if (kept.length === words.length) {
      return hidePickupNote ? raw.slice(0, raw.lastIndexOf('(')).trimEnd() : raw;
    }
    return kept.length ? (list[1] ?? '') + kept.join(' 및 ') + (hidePickupNote ? '' : list[3] ?? '') : null;
  }

  const arrival = arrivalDetail.exec(text);
  if (arrival && excluded(arrival[2]!)) {
    const following = arrival[3]?.split(/\s*,\s*/);
    if (!following) return arrival[1]!;
    const [activity, ...notes] = following;
    return arrival[1] + ' 후 ' + activity + (notes.length ? ' (' + notes.join(', ') + ')' : '');
  }
  const between = betweenActivities.exec(text);
  if (between && excluded(between[2]!)) {
    return between[3] ? between[1] + ' 후 ' + between[3] : between[1]!;
  }
  const start = beforeActivity.exec(text);
  if (start && excluded(start[1]!)) return start[2]!;
  const place = atPlace.exec(text);
  if (place && excluded(place[2]!)) return place[1] + ' ' + place[3];
  const standalone = mealAtLodging.exec(text);
  if (standalone && excluded(standalone[1]!)) return null;

  if (inDinnerBlock && meals.dinner === 'X') {
    const event = dinnerWithCampfire.exec(text);
    if (event) return event[1] + (event[2] ? ' ' + event[2] : '');
  }
  return raw;
}

function isContinuation(time: string): boolean {
  return /^[-–—〃]$/.test(time.trim());
}

export function adjustFirstDayMealWording(schedule: string, time: string, meals: MealCellFields, pickupKnown = false) {
  const original = { scheduleCellText: schedule, timeCellText: time };
  if (!schedule || (!Object.values(meals).includes('X') && !(pickupKnown && pickupNote.test(schedule)))) return original;

  const lines = schedule.split(/\r?\n/);
  const times = time.split(/\r?\n/);
  const paired = times.length === lines.length;
  let dinnerBlock = false;
  const edited = lines.map((line, index) => {
    if (!paired) dinnerBlock = /(?:저녁\s*식사|석식)(?!당)/.test(lines[index - 1] ?? '');
    else if (times[index]?.trim() && !isContinuation(times[index]!)) dinnerBlock = false;
    if (/(?:저녁\s*식사|석식)(?!당)/.test(line)) dinnerBlock = true;
    let remaining: string | null = line;
    while (remaining !== null) {
      const next = omitMealClause(remaining, meals, dinnerBlock, pickupKnown);
      if (next === remaining) break;
      remaining = next;
    }
    return remaining;
  });
  if (edited.every((line, i) => line === lines[i])) return original;

  const scheduleBreak = schedule.includes('\r\n') ? '\r\n' : '\n';
  if (!edited.includes(null)) return { ...original, scheduleCellText: edited.join(scheduleBreak) };
  if (!paired) {
    // Legacy hand-entered columns may have different lengths. Keep their existing visual positions.
    const visible = time.trim() ? edited.map(line => line ?? '-') : edited.filter(line => line !== null);
    return { ...original, scheduleCellText: visible.join(scheduleBreak) };
  }

  const visibleTimes: string[] = [];
  let removedBlockStart: string | undefined;
  edited.forEach((line, index) => {
    const stamp = times[index]!;
    if (!isContinuation(stamp)) removedBlockStart = undefined;
    if (line === null) {
      if (stamp.trim() && !isContinuation(stamp)) removedBlockStart = stamp;
      return;
    }
    visibleTimes.push(removedBlockStart ?? stamp);
    removedBlockStart = undefined;
  });
  return {
    scheduleCellText: edited.filter(line => line !== null).join(scheduleBreak),
    timeCellText: visibleTimes.join(time.includes('\r\n') ? '\r\n' : '\n'),
  };
}
