const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const designTokensRoot = path.resolve(projectRoot, '../../packages/design-tokens');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [designTokensRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(designTokensRoot, 'node_modules'),
];

module.exports = config;
