'use strict';
const fs = require('node:fs');
const path = require('node:path');
const project = path.resolve(__dirname, '..');
// The development checkout uses dist/. The standalone published folder keeps
// these exact runtime files next to tests/ so its checks can also run directly.
const runtime = fs.existsSync(path.join(project, 'dist', 'engine.js')) ? path.join(project, 'dist') : project;
module.exports = {runtimeFile: name => path.join(runtime, name)};
