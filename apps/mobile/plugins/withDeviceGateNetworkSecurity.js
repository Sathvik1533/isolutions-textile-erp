// Expo config plugin: Android Network Security Config for DG1.
//
// - Normal release build (deviceGate !== true): refuses cleartext HTTP everywhere.
// - DG1 gate build (deviceGate === true, set only when DEVICE_GATE=1):
//   keeps base-config and usesCleartextTraffic false, and allows cleartext HTTP
//   solely to 127.0.0.1 and localhost (no subdomains) for USB `adb reverse`.

const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const CONFIG_RESOURCE_NAME = 'network_security_config';

function buildNetworkSecurityConfigXml(deviceGate) {
  if (deviceGate === true) {
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<network-security-config>',
      '  <!-- DG1 device-gate ONLY: allow cleartext solely to USB adb-reverse loopback. -->',
      '  <base-config cleartextTrafficPermitted="false" />',
      '  <domain-config cleartextTrafficPermitted="true">',
      '    <domain includeSubdomains="false">127.0.0.1</domain>',
      '    <domain includeSubdomains="false">localhost</domain>',
      '  </domain-config>',
      '</network-security-config>',
      '',
    ].join('\n');
  }

  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<network-security-config>',
    '  <!-- Normal release build: refuse cleartext HTTP everywhere. -->',
    '  <base-config cleartextTrafficPermitted="false" />',
    '</network-security-config>',
    '',
  ].join('\n');
}

function withDeviceGateNetworkSecurity(config, options = {}) {
  const deviceGate = options.deviceGate === true;

  config = withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (app && app.$) {
      app.$['android:usesCleartextTraffic'] = 'false';
      app.$['android:networkSecurityConfig'] = `@xml/${CONFIG_RESOURCE_NAME}`;
    }
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml',
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      const xmlPath = path.join(xmlDir, `${CONFIG_RESOURCE_NAME}.xml`);
      fs.writeFileSync(xmlPath, buildNetworkSecurityConfigXml(deviceGate), 'utf8');
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withDeviceGateNetworkSecurity;
module.exports.buildNetworkSecurityConfigXml = buildNetworkSecurityConfigXml;
