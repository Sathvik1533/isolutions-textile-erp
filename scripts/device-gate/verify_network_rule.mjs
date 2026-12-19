#!/usr/bin/env node
// Build-time proof for DG1 Android Network Security Config.
//
// Proves BOTH:
//   1. Normal release build (DEVICE_GATE unset or 0) refuses cleartext everywhere.
//   2. Gate build (DEVICE_GATE=1) keeps base-config false and allows cleartext
//      solely to 127.0.0.1 and localhost (includeSubdomains="false").
// Also runs a visible failing control asserting that a permissive XML would fail
// the verifier.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const mobileDir = path.join(repoRoot, 'apps', 'mobile');
const require = createRequire(import.meta.url);
const { buildNetworkSecurityConfigXml } = require(
  path.join(mobileDir, 'plugins', 'withDeviceGateNetworkSecurity.js'),
);

function assertNormalReleaseXml(xml) {
  assert.ok(
    xml.includes('<base-config cleartextTrafficPermitted="false" />'),
    'normal release must set base-config cleartextTrafficPermitted="false"',
  );
  assert.ok(
    !xml.includes('cleartextTrafficPermitted="true"'),
    'normal release must NOT permit cleartext anywhere',
  );
  assert.ok(
    !xml.includes('<domain-config'),
    'normal release must NOT contain any domain-config exception',
  );
}

function assertGateReleaseXml(xml) {
  assert.ok(
    xml.includes('<base-config cleartextTrafficPermitted="false" />'),
    'gate build must keep base-config cleartextTrafficPermitted="false"',
  );
  assert.ok(
    xml.includes('<domain includeSubdomains="false">127.0.0.1</domain>'),
    'gate build must allow 127.0.0.1 without subdomains',
  );
  assert.ok(
    xml.includes('<domain includeSubdomains="false">localhost</domain>'),
    'gate build must allow localhost without subdomains',
  );
  assert.ok(
    !xml.includes('includeSubdomains="true"'),
    'gate build must NOT allow subdomains',
  );
  const domains = [...xml.matchAll(/<domain[^>]*>([^<]+)<\/domain>/g)].map((m) => m[1]);
  assert.deepEqual(domains, ['127.0.0.1', 'localhost'], 'gate build must list only loopback hosts');
}

function readExpoConfig(deviceGateEnv) {
  const env = { ...process.env };
  if (deviceGateEnv === undefined) {
    delete env.DEVICE_GATE;
  } else {
    env.DEVICE_GATE = deviceGateEnv;
  }
  const out = execFileSync('bunx', ['expo', 'config', '--type', 'public', '--json'], {
    cwd: mobileDir,
    env,
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

// 1. Check XML generator for normal release build.
const normalXml = buildNetworkSecurityConfigXml(false);
assertNormalReleaseXml(normalXml);
console.log('PASS [normal release XML]: cleartext refused everywhere');

// 2. Check XML generator for DEVICE_GATE=1 build.
const gateXml = buildNetworkSecurityConfigXml(true);
assertGateReleaseXml(gateXml);
console.log('PASS [DEVICE_GATE=1 XML]: base-config false, loopback only (127.0.0.1, localhost)');

// 3. Visible failing control: prove normal verifier rejects the gate XML (and any permissive XML).
let failingControlCaught = false;
try {
  assertNormalReleaseXml(gateXml);
} catch {
  failingControlCaught = true;
}
assert.ok(failingControlCaught, 'failing control must reject gate XML under normal release rules');
console.log('PASS [failing control]: normal-release verifier rejected DEVICE_GATE=1 XML');

let wildcardControlCaught = false;
try {
  assertGateReleaseXml(
    gateXml.replace('localhost', 'evil.example.com'),
  );
} catch {
  wildcardControlCaught = true;
}
assert.ok(wildcardControlCaught, 'failing control must reject non-loopback host in gate XML');
console.log('PASS [failing control]: gate verifier rejected non-loopback domain');

// 4. Verify resolved Expo config flags for DEVICE_GATE unset vs 1.
const normalConfig = readExpoConfig(undefined);
assert.equal(normalConfig.extra?.deviceGate, false, 'normal config must have extra.deviceGate=false');
console.log('PASS [expo config normal]: extra.deviceGate=false');

const gateConfig = readExpoConfig('1');
assert.equal(gateConfig.extra?.deviceGate, true, 'gate config must have extra.deviceGate=true');
console.log('PASS [expo config gate]: extra.deviceGate=true');

console.log('ALL DG1 NETWORK RULE PROOFS PASSED');
