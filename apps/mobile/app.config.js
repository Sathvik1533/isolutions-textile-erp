// Dynamic wrapper around app.json so DG1 can attach the gate-only Android
// Network Security Config plugin without mutating the static app.json read by
// existing unit tests (__tests__/platform.test.ts).
//
// DEVICE_GATE=1 MUST be set explicitly at build time to allow cleartext HTTP
// to 127.0.0.1 and localhost (for USB `adb reverse` during DG1 only).
// Normal release builds (DEVICE_GATE unset or != '1') refuse cleartext everywhere.

const withDeviceGateNetworkSecurity = require('./plugins/withDeviceGateNetworkSecurity');

module.exports = ({ config }) => {
  const isDeviceGate = process.env.DEVICE_GATE === '1';
  const existingPlugins = Array.isArray(config.plugins) ? config.plugins : [];

  return {
    ...config,
    extra: {
      ...config.extra,
      deviceGate: isDeviceGate,
    },
    plugins: [...existingPlugins, [withDeviceGateNetworkSecurity, { deviceGate: isDeviceGate }]],
  };
};
