// Get the default configuration from Expo
const { getDefaultConfig } = require('expo/metro-config');

// Get the default config
const defaultConfig = getDefaultConfig(__dirname);

// Export the modified configuration
module.exports = defaultConfig;