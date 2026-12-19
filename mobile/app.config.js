const fs = require('node:fs')

// Adds Firebase (push notifications) once google-services.json has been placed in this folder.
module.exports = ({ config }) => (fs.existsSync(`${__dirname}/google-services.json`)
  ? { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } }
  : config)
