'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const courseFields = ['title', 'description', 'teacher', 'durationHours', 'status'];

async function importCourses(sequelize, transaction) {
  const source = path.join(__dirname, '..', 'data', 'courses.json');
  const savedCourses = JSON.parse(await fs.readFile(source, 'utf8'));
  if (!Array.isArray(savedCourses)) {
    throw new Error('db/data/courses.json must contain an array of courses');
  }

  const [existingCourses] = await sequelize.query('SELECT * FROM "Courses"', { transaction });
  const existingById = new Map(existingCourses.map((course) => [course.id, course]));
  const highestId = Math.max(0, ...existingById.keys(), ...savedCourses.map((course) => course.id));
  let nextId = highestId + 1;
  const courseIds = new Map();

  for (const course of savedCourses) {
    const existing = existingById.get(course.id);
    if (existing && courseFields.every((field) => existing[field] === course[field])) {
      courseIds.set(course.id, existing.id);
      continue;
    }

    const replacements = {
      ...course,
      id: existing ? nextId++ : course.id,
      startDate: course.startDate ?? null,
    };
    await sequelize.query(`
      INSERT INTO "Courses" (id, title, description, teacher, "durationHours",
        status, "createdAt", "updatedAt", "startDate")
      VALUES (:id, :title, :description, :teacher, :durationHours,
        :status, :createdAt, :updatedAt, :startDate)
    `, { replacements, transaction });
    courseIds.set(course.id, replacements.id);
  }

  await sequelize.query(`
    SELECT setval('"Courses_id_seq"',
      GREATEST(COALESCE((SELECT max(id) FROM "Courses"), 1), last_value), true)
    FROM "Courses_id_seq"
  `, { transaction });
  return courseIds;
}

module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`
        ALTER TABLE "Courses"
          ALTER COLUMN "durationHours" TYPE double precision,
          ADD CONSTRAINT courses_duration_range CHECK ("durationHours" BETWEEN 0 AND 10000);

        CREATE TABLE "Students" (
          id serial PRIMARY KEY,
          "fullName" varchar(80) NOT NULL,
          email varchar(254) NOT NULL,
          "group" varchar(30) NOT NULL,
          "createdAt" timestamptz NOT NULL,
          "updatedAt" timestamptz NOT NULL
        );
        CREATE UNIQUE INDEX students_email_key ON "Students" (lower(btrim(email)));

        CREATE TABLE "Lessons" (
          id serial PRIMARY KEY,
          "courseId" integer NOT NULL REFERENCES "Courses"(id) ON DELETE RESTRICT,
          title varchar(100) NOT NULL,
          description varchar(500) NOT NULL,
          "orderNumber" integer NOT NULL CHECK ("orderNumber" BETWEEN 1 AND 10000),
          "durationMinutes" integer NOT NULL CHECK ("durationMinutes" BETWEEN 1 AND 10000),
          "createdAt" timestamptz NOT NULL,
          "updatedAt" timestamptz NOT NULL
        );
        CREATE INDEX lessons_course_id_idx ON "Lessons" ("courseId");
      `, { transaction });

      const courseIds = await importCourses(sequelize, transaction);
      await sequelize.query(`
        INSERT INTO "Students" ("fullName", email, "group", "createdAt", "updatedAt") VALUES
          ('Алексей Смирнов', 'alexey.smirnov@lms.local', 'ИТ-21', '2026-09-10 09:00Z', '2026-09-10 09:00Z'),
          ('Мария Иванова', 'maria.ivanova@lms.local', 'ИТ-22', '2026-09-11 10:30Z', '2026-09-11 10:30Z')
      `, { transaction });

      const examples = [
        [1, 'Введение в HTML', 'Структура HTML-документа и основные элементы', 90, '2026-09-15 09:00Z'],
        [2, 'Первый сервер на Express', 'Создание сервера и обработка маршрутов', 120, '2026-09-16 09:00Z'],
      ];
      for (const [originalId, title, description, durationMinutes, date] of examples) {
        if (!courseIds.has(originalId)) {
          continue;
        }
        await sequelize.query(`
          INSERT INTO "Lessons" ("courseId", title, description, "orderNumber",
            "durationMinutes", "createdAt", "updatedAt")
          VALUES (:courseId, :title, :description, 1, :durationMinutes, :date, :date)
        `, {
          replacements: { courseId: courseIds.get(originalId), title, description, durationMinutes, date },
          transaction,
        });
      }
    });
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      // Retain imported courses and reject a rollback that would round fractional durations.
      await sequelize.query(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM "Courses" WHERE "durationHours" <> trunc("durationHours")) THEN
            RAISE EXCEPTION 'Cannot restore integer durations while courses have fractional hours';
          END IF;
        END $$;
        DROP TABLE "Lessons";
        DROP TABLE "Students";
        ALTER TABLE "Courses"
          DROP CONSTRAINT courses_duration_range,
          ALTER COLUMN "durationHours" TYPE integer;
      `, { transaction });
    });
  },
};
