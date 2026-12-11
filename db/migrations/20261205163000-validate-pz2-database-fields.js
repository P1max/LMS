'use strict';

const emailFormat = "email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'";
const checks = {
  Courses: {
    courses_id_positive: 'id > 0',
    courses_title_not_blank: "title ~ '[^[:space:]]'",
    courses_description_not_blank: "description ~ '[^[:space:]]'",
    courses_teacher_not_blank: "teacher ~ '[^[:space:]]'",
  },
  Students: {
    students_id_positive: 'id > 0',
    students_full_name_not_blank: "\"fullName\" ~ '[^[:space:]]'",
    students_group_not_blank: "\"group\" ~ '[^[:space:]]'",
    students_email_format: emailFormat,
  },
  Lessons: {
    lessons_id_positive: 'id > 0',
    lessons_title_not_blank: "title ~ '[^[:space:]]'",
    lessons_description_not_blank: "description ~ '[^[:space:]]'",
  },
  Users: {
    users_id_positive: 'id > 0',
    users_email_format: emailFormat,
    users_password_hash_not_blank: "\"passwordHash\" ~ '[^[:space:]]'",
    users_role_allowed: "role IN ('student', 'admin')",
  },
};

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      for (const [table, constraints] of Object.entries(checks)) {
        const clauses = Object.entries(constraints).map(
          ([name, condition]) => `ADD CONSTRAINT ${name} CHECK (${condition})`,
        );
        await sequelize.query(`ALTER TABLE "${table}" ${clauses.join(', ')}`, { transaction });
      }
      await sequelize.query(
        'CREATE UNIQUE INDEX users_email_normalized_key ON "Users" (lower(email))',
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('DROP INDEX users_email_normalized_key', { transaction });
      for (const [table, constraints] of Object.entries(checks)) {
        const clauses = Object.keys(constraints).map((name) => `DROP CONSTRAINT ${name}`);
        await sequelize.query(`ALTER TABLE "${table}" ${clauses.join(', ')}`, { transaction });
      }
    });
  },
};
