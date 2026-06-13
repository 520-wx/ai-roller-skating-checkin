module.exports = {
  cloudEnv: "cloud1-1g0419td698cd252",

  predictApi: {
    url: "http://82.156.18.205:5002/predict-json",
    timeoutMs: 60000,
  },

  ble: {
    notifyServiceUUID: "0000ffe0-0000-1000-8000-00805f9b34fb",
    notifyCharacteristicUUID: "0000ffe1-0000-1000-8000-00805f9b34fb",
    preferredDeviceIdPrefix: "a0:f2:62:f0:52:e0",
    requestMtu: false,
    connectTimeoutMs: 30000,
    discoveryTimeoutMs: 8000,
  },
};
