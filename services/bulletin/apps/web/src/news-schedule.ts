type Schedule = { startsAt: string | null; endsAt: string | null; allDay: boolean };
type ScheduleFields = { start: string; end: string; allDay: boolean };

const seoulTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function scheduleValue(value: string | null, allDay: boolean) {
  if (!value) return '';
  const { year, month, day, hour, minute } = Object.fromEntries(
    seoulTime.formatToParts(new Date(value)).map(({ type, value }) => [type, value]),
  );
  const date = `${year}-${month}-${day}`;
  return allDay ? date : `${date}T${hour}:${minute}`;
}

export function scheduleFields(schedule: Schedule): ScheduleFields {
  return { start: scheduleValue(schedule.startsAt, schedule.allDay),
    end: scheduleValue(schedule.endsAt, schedule.allDay), allDay: schedule.allDay };
}

export function schedulePatch(existing: Schedule, fields: ScheduleFields): Partial<Schedule> {
  const original = scheduleFields(existing);
  const sameMode = fields.allDay === original.allDay;
  const { start, end, allDay } = fields;
  const startsAt = sameMode && start === original.start ? existing.startsAt
    : start ? `${start}${allDay ? 'T00:00:00' : ':00'}+09:00` : null;
  const endsAt = sameMode && end === original.end ? existing.endsAt
    : end ? `${end}${allDay ? 'T23:59:59.999' : ':00'}+09:00` : null;
  if (endsAt && (!startsAt || Date.parse(endsAt) < Date.parse(startsAt))) {
    throw new Error('시작 일정을 입력하고 종료를 시작 이후로 설정해 주세요.');
  }
  return {
    ...(startsAt !== existing.startsAt && { startsAt }),
    ...(endsAt !== existing.endsAt && { endsAt }),
    ...(!sameMode && { allDay }),
  };
}
