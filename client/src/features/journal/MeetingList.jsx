import React from 'react';
import { showDate } from './meetingLabels.js';

export default function MeetingList({ meetings, zone, renderDetails }) {
  return <ul className="meeting-list">{meetings.map((meeting) => (
    <li key={meeting.id} data-cancelled={Boolean(meeting.cancelledAt)}>
      <div><time dateTime={meeting.startsAt}>{showDate(meeting.startsAt, zone)}</time>
        {meeting.cancelledAt && <p className="meeting-cancelled">Отменено</p>}</div>
      <div><h3>{meeting.title}</h3><p>{meeting.courseTitle}{meeting.groupName && ` / ${meeting.groupName}`}{meeting.subgroup && ` · подгруппа ${meeting.subgroup}`}</p>
        <p>{meeting.room} / {meeting.durationMinutes} мин.</p></div>
      {renderDetails(meeting)}
    </li>
  ))}</ul>;
}
