// Общая сводка по отметкам: одна и та же формула для студента и для ведомости преподавателя.
export function summarize(records) {
  let sum = 0, graded = 0, marked = 0, attended = 0, absent = 0, excused = 0;
  for (const { grade, attendance } of records) {
    if (grade !== null && grade !== undefined) { sum += grade; graded += 1; }
    if (!attendance) continue;
    marked += 1;
    if (attendance === 'present' || attendance === 'late') attended += 1;
    if (attendance === 'absent') absent += 1;
    if (attendance === 'excused') excused += 1;
  }
  return {
    average: graded ? Math.round((sum / graded) * 10) / 10 : null,
    graded,
    // Уважительные пропуски не снижают посещаемость.
    attendance: marked - excused ? Math.round((attended / (marked - excused)) * 100) : null,
    absent,
    excused,
  };
}

export const shortMarks = { present: '', late: 'оп', absent: 'Н', excused: 'У' };

export function shortDay(value, timeZone) {
  return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', timeZone }).format(new Date(value));
}

export function gradeTone(grade) {
  if (grade === null || grade === undefined) return '';
  return grade >= 8 ? 'grade-high' : grade >= 4 ? 'grade-mid' : 'grade-low';
}
