process.env.DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/semester_test';
process.env.LMS_SCHEDULE_TIMEZONE = 'Europe/Minsk';
delete process.env.APP_ORIGIN;
