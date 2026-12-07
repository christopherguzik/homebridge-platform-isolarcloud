const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../dist/platform');

test('missing field warnings are grouped, station-specific, and reset on recovery', async () => {
  const warnings = [];
  const errors = [];
  const intervals = [];
  const updates = [];
  const originalSetInterval = global.setInterval;

  const characteristic = {
    setProps() { return this; },
    updateValue(value) { updates.push(value); return this; },
  };
  const service = {
    setCharacteristic() { return this; },
    getCharacteristic() { return characteristic; },
  };
  class Accessory {
    constructor(name, uuid) {
      this.displayName = name;
      this.UUID = uuid;
    }
    getService() { return service; }
  }
  const api = {
    version: 'test',
    hap: {
      uuid: { generate: value => value },
      Service: { AccessoryInformation: 'info', LightSensor: 'light' },
      Characteristic: {
        Name: 'name', Manufacturer: 'manufacturer', SerialNumber: 'serial',
        Model: 'model', FirmwareRevision: 'firmware', CurrentAmbientLightLevel: 'level',
      },
    },
    platformAccessory: Accessory,
    registerPlatform(_plugin, _name, platform) { this.Platform = platform; },
    registerPlatformAccessories() {},
    on() {},
  };
  const log = {
    info() {},
    debug() {},
    warn(message) { warnings.push(message); },
    error(message) { errors.push(message); },
  };
  const config = {
    email: 'test', password: 'test', showSolar: false, showHouse: false,
    fields: { gridImport: 'meter.import', gridExport: 'meter.export' },
  };
  let firstValues = {};
  const first = {
    id: '1', name: 'First',
    async getEnergyFlow() {
      if (firstValues instanceof Error) throw firstValues;
      return firstValues;
    },
  };
  const second = { id: '2', name: 'Second', async getEnergyFlow() { return {}; } };

  try {
    global.setInterval = callback => { intervals.push(callback); };
    register(api);
    const platform = new api.Platform(log, config, api);
    platform.setupPowerStation(first);
    platform.setupPowerStation(second);
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /First: No value found for fields\.gridImport = "meter\.import", fields\.gridExport = "meter\.export"/);
    assert.match(warnings[1], /Second:/);
    await intervals[0]();
    assert.equal(warnings.length, 2);

    firstValues = new Error('offline');
    await intervals[0]();
    assert.deepEqual(errors, ['Energy poll error: offline']);
    firstValues = {};
    await intervals[0]();
    assert.equal(warnings.length, 2);

    firstValues = { gridImport: 0 };
    await intervals[0]();
    assert.equal(updates.at(-1), 0.0001);
    firstValues = {};
    await intervals[0]();
    assert.equal(warnings.length, 3);
    assert.match(warnings[2], /fields\.gridImport = "meter\.import"/);
    assert.doesNotMatch(warnings[2], /gridExport/);
  } finally {
    global.setInterval = originalSetInterval;
  }
});
