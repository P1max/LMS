const { app, startServer } = require('./server/app');

if (require.main === module) startServer();

module.exports = app;
