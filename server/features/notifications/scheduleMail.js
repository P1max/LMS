const { DateTime } = require('luxon');
const { rows } = require('../academic/store');
const { mailConfigured, sendMail } = require('../../services/mail');
const { scheduleZone } = require('../journal/scheduleTime');

const maxAttempts = 5;
const pollIntervalMs = 2000;

function slotLabel(startsAt, { room, subgroup }) {
  const time = DateTime.fromISO(startsAt, { zone: scheduleZone }).toFormat('dd.MM.yyyy, HH:mm');
  return subgroup === null ? `${time}, ${room}` : `${time}, ${room} · подгруппа ${subgroup}`;
}

async function queueRescheduleMail(previous, next, transaction) {
  const previousStart = previous.startsAt.toISOString();
  if (previous.groupId === null || previous.cancelledAt ||
      (previousStart === next.startsAt && previous.roomId === next.roomId)) return;

  const subject = 'Семестр · Перенос занятия';
  const body = [
    `Изменилось расписание занятия «${next.title}».`,
    `Группа ${previous.groupName}`,
    `Было: ${slotLabel(previousStart, previous)}`,
    `Стало: ${slotLabel(next.startsAt, next)}`,
    `Часовой пояс расписания: ${scheduleZone}`,
  ].join('\n');
  await rows(`
    INSERT INTO "ScheduleMailOutbox" (recipient, subject, body)
    SELECT leader.email, :subject, :body FROM "AcademicGroups" academic_group
    JOIN "Users" leader ON leader.id = academic_group."leaderId"
    WHERE academic_group.id = :groupId AND leader."groupId" = academic_group.id
      AND leader.role = 'student' AND leader."emailVerifiedAt" IS NOT NULL
  `, { groupId: previous.groupId, subject, body }, transaction);
}

async function deliverNext() {
  // A lease lets a restarted process try again if it stopped during SMTP delivery.
  const [job] = await rows(`
    UPDATE "ScheduleMailOutbox" SET attempts = attempts + 1, "availableAt" = now() + interval '90 seconds'
    WHERE id = (
      SELECT id FROM "ScheduleMailOutbox" WHERE "availableAt" <= now() AND attempts < :maxAttempts
      ORDER BY "availableAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, recipient, subject, body, attempts
  `, { maxAttempts });
  if (!job) return false;
  try {
    await sendMail(job.recipient, job.subject, job.body);
  } catch (error) {
    console.error('Ошибка отправки письма о переносе:', job.id, job.attempts, error.code || error.name);
    return true;
  }
  await rows('DELETE FROM "ScheduleMailOutbox" WHERE id = :id AND attempts = :attempts', {
    id: job.id, attempts: job.attempts,
  });
  return true;
}

function startScheduleMailWorker() {
  if (!mailConfigured) return;

  async function poll() {
    try {
      for (let count = 0; count < 10; count++) {
        if (!(await deliverNext())) break;
      }
    } catch (error) {
      console.error('Ошибка очереди писем о переносе:', error.code || error.name);
    } finally {
      setTimeout(poll, pollIntervalMs).unref();
    }
  }

  void poll();
}

module.exports = { queueRescheduleMail, startScheduleMailWorker };
