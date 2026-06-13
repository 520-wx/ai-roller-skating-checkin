const cloud = require("wx-server-sdk");
const http = require("http");
const https = require("https");
const { URL } = require("url");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const METRIC_TEMPLATE = [
  { key: "balance", name: "\u91cd\u5fc3\u5e73\u8861" },
  { key: "stability", name: "\u52a8\u4f5c\u7a33\u5b9a" },
  { key: "posture", name: "\u59ff\u6001\u63a7\u5236" },
  { key: "legDrive", name: "\u8e6c\u4f38\u53d1\u529b" },
  { key: "rhythm", name: "\u8282\u594f\u8fde\u8d2f" },
];

const METRIC_ADVICE = {
  balance: "\u7ec3\u4e60\u5355\u811a\u6ed1\u884c + \u91cd\u5fc3\u8f6c\u79fb\uff0c\u6bcf\u7ec4 30 \u79d2 x 4 \u7ec4",
  stability: "\u964d\u901f\u77ed\u7ec4\u8fde\u7eed\u6ed1\u884c\uff0c\u53ea\u8ffd\u6c42\u7a33\u5b9a\u4e0d\u8ffd\u6c42\u901f\u5ea6",
  posture: "\u68c0\u67e5\u8eaf\u5e72\u4e0e\u819d\u5173\u8282\u5c48\u4f38\u89d2\u5ea6\uff0c\u4fdd\u6301\u89c6\u7ebf\u524d\u65b9",
  legDrive: "\u52a0\u5165\u4fa7\u5411\u8e6c\u4f38 + \u56de\u6536\u4e13\u9879\uff0c\u5f3a\u5316\u4e0b\u80a2\u53d1\u529b",
  rhythm: "\u914d\u5408\u6bcf\u5206\u949f70-90\u4e0b\u8282\u62cd\u8bad\u7ec3\uff08\u8ddf\u62cd\u7ec3\u4e60\uff09\uff0c\u4f18\u5148\u4fdd\u6301\u8282\u594f\u5747\u5300",
};

const KP = {
  ls: 5,
  rs: 6,
  lh: 11,
  rh: 12,
  lk: 13,
  rk: 14,
  la: 15,
  ra: 16,
};

const clamp = (num, min, max) => Math.max(min, Math.min(max, num));

const toNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
};

const mean = (list) => {
  const data = Array.isArray(list) ? list.filter((v) => Number.isFinite(v)) : [];
  if (!data.length) {
    return 0;
  }
  return data.reduce((s, v) => s + v, 0) / data.length;
};

const stddev = (list) => {
  const data = Array.isArray(list) ? list.filter((v) => Number.isFinite(v)) : [];
  if (data.length <= 1) {
    return 0;
  }
  const avg = mean(data);
  const variance = data.reduce((s, v) => s + ((v - avg) ** 2), 0) / data.length;
  return Math.sqrt(variance);
};

const absMean = (list) => mean((Array.isArray(list) ? list : []).map((v) => Math.abs(v)));

const percentile = (list, p) => {
  const data = Array.isArray(list) ? list.filter((v) => Number.isFinite(v)).sort((a, b) => a - b) : [];
  if (!data.length) {
    return 0;
  }
  const rank = clamp((p / 100) * (data.length - 1), 0, data.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) {
    return data[low];
  }
  const ratio = rank - low;
  return (data[low] * (1 - ratio)) + (data[high] * ratio);
};

const hashText = (value) => {
  const text = String(value || "");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 1000003;
  }
  return hash;
};

const buildNoise = (seed, offset = 0) => {
  const value = (seed + offset * 9973) % 1000;
  return (value / 1000) * 2 - 1;
};

const normalizeStringList = (value, limit = 4) =>
  Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, limit)
    : [];

const computeQualityAdjustment = (videoInfo) => {
  const duration = toNumber(videoInfo && videoInfo.duration);
  const size = toNumber(videoInfo && videoInfo.size);
  let score = 0;
  if (duration < 4) score -= 6;
  else if (duration > 35) score -= 2;
  else if (duration >= 8 && duration <= 20) score += 3;
  if (size > 0 && size < 180 * 1024) score -= 4;
  else if (size > 800 * 1024) score += 2;
  return score;
};

const buildSummary = (overallScore) => {
  if (overallScore >= 85) return "\u8bc4\u4f30\u7ed3\u679c\uff1a\u52a8\u4f5c\u8868\u73b0\u4f18\u79c0\uff0c\u53ef\u8fdb\u5165\u8fdb\u9636\u8bad\u7ec3\u3002";
  if (overallScore >= 75) return "\u8bc4\u4f30\u7ed3\u679c\uff1a\u52a8\u4f5c\u6574\u4f53\u826f\u597d\uff0c\u7ec6\u8282\u8fd8\u53ef\u4f18\u5316\u3002";
  if (overallScore >= 60) return "\u8bc4\u4f30\u7ed3\u679c\uff1a\u6709\u57fa\u7840\uff0c\u5efa\u8bae\u5148\u8865\u9f50\u4f4e\u5206\u9879\u3002";
  return "\u8bc4\u4f30\u7ed3\u679c\uff1a\u5efa\u8bae\u5148\u5f3a\u5316\u91cd\u5fc3\u548c\u7a33\u5b9a\u6027\u57fa\u7840\u7ec3\u4e60\u3002";
};

const buildTips = (metrics) => {
  const map = {};
  (Array.isArray(metrics) ? metrics : []).forEach((item) => { map[item.key] = item.score; });
  const tips = [];
  if ((map.balance || 0) < 70) tips.push("\u91cd\u70b9\u7ec3\u4e60\u91cd\u5fc3\u8f6c\u79fb\uff0c\u6ed1\u884c\u4e2d\u4fdd\u6301\u9acb\u90e8\u7a33\u5b9a\u3002");
  if ((map.stability || 0) < 70) tips.push("\u5148\u964d\u901f\u7ec3\u4e60\uff0c\u8fde\u7eed\u5b8c\u62103\u7ec4\u77ed\u8ddd\u79bb\u7a33\u5b9a\u6ed1\u884c\u3002");
  if ((map.posture || 0) < 70) tips.push("\u4e0a\u8eab\u4fdd\u6301\u5fae\u524d\u503e\uff0c\u89c6\u7ebf\u524d\u65b9\uff0c\u907f\u514d\u542b\u80f8\u4f4e\u5934\u3002");
  if ((map.legDrive || 0) < 70) tips.push("\u8bbe\u7f6e\u4e13\u9879\u7ec3\u4e60\uff1a\u4fa7\u5411\u8e6c\u4f38 + \u5b8c\u6574\u56de\u6536\u3002");
  if ((map.rhythm || 0) < 70) tips.push("\u53ef\u914d\u5408\u8282\u62cd\u5668\u8fdb\u884c\u8fde\u7eed\u6ed1\u884c\u8bad\u7ec3\uff0c\u4f18\u5316\u52a8\u4f5c\u8282\u594f\u3002");
  if (!tips.length) tips.push("\u52a8\u4f5c\u8868\u73b0\u826f\u597d\uff0c\u5efa\u8bae\u63d0\u9ad8\u8fde\u7eed\u53d8\u5411\u548c\u901f\u5ea6\u63a7\u5236\u8bad\u7ec3\u3002");
  return tips.slice(0, 4);
};

const buildPhaseScores = (metrics, seed = Date.now()) => {
  const map = {};
  (Array.isArray(metrics) ? metrics : []).forEach((item) => { map[item.key] = item.score; });
  const warmup = clamp(Math.round((map.posture * 0.45 + map.balance * 0.35 + map.rhythm * 0.2) + buildNoise(seed, 21) * 3), 40, 99);
  const execution = clamp(Math.round((map.legDrive * 0.45 + map.stability * 0.35 + map.balance * 0.2) + buildNoise(seed, 22) * 3), 40, 99);
  const recovery = clamp(Math.round((map.stability * 0.4 + map.posture * 0.35 + map.rhythm * 0.25) + buildNoise(seed, 23) * 3), 40, 99);
  return [
    { key: "warmup", name: "\u8d77\u52bf\u4e0e\u5165\u52a8", score: warmup, comment: warmup >= 75 ? "\u5165\u52a8\u81ea\u7136\uff0c\u91cd\u5fc3\u8f6c\u79fb\u8fde\u8d2f\u3002" : "\u5165\u52a8\u504f\u7d27\uff0c\u5efa\u8bae\u5148\u964d\u901f\u5b8c\u6210\u8d77\u52bf\u7a33\u5b9a\u3002" },
    { key: "execution", name: "\u4e3b\u4f53\u52a8\u4f5c\u6267\u884c", score: execution, comment: execution >= 75 ? "\u4e3b\u4f53\u6267\u884c\u8f83\u7a33\u5b9a\uff0c\u52a8\u4f5c\u6301\u7eed\u6027\u8f83\u597d\u3002" : "\u4e3b\u4f53\u6267\u884c\u671f\u5b58\u5728\u6296\u52a8\u6216\u65ad\u8282\uff0c\u9700\u52a0\u5f3a\u4e13\u9879\u7ec3\u4e60\u3002" },
    { key: "recovery", name: "\u6536\u52bf\u4e0e\u8fde\u8d2f", score: recovery, comment: recovery >= 75 ? "\u6536\u52bf\u5e73\u987a\uff0c\u8282\u594f\u4fdd\u6301\u8f83\u597d\u3002" : "\u6536\u52bf\u6bb5\u8282\u594f\u7565\u4e71\uff0c\u5efa\u8bae\u7528\u6162\u901f\u56de\u6536\u7ec3\u4e60\u5f3a\u5316\u3002" },
  ];
};

const buildStrengthWeakness = (metrics) => {
  const sorted = [...(Array.isArray(metrics) ? metrics : [])].sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, 2);
  const low = sorted.slice(-2).reverse();
  return {
    strengths: top.map((item) => ({ key: item.key, name: item.name, score: item.score, note: `\u5728\u300c${item.name}\u300d\u7ef4\u5ea6\u8868\u73b0\u826f\u597d\uff0c\u53ef\u7ee7\u7eed\u7ec6\u5316\u3002` })),
    weaknesses: low.map((item) => ({ key: item.key, name: item.name, score: item.score, note: METRIC_ADVICE[item.key] || "\u5efa\u8bae\u5206\u89e3\u7ec3\u4e60\u5f31\u9879\u3002" })),
  };
};

const buildRiskAlerts = (metrics) => {
  const map = {};
  (Array.isArray(metrics) ? metrics : []).forEach((item) => { map[item.key] = item.score; });
  const alerts = [];
  if ((map.balance || 0) < 62) alerts.push("\u91cd\u5fc3\u504f\u79fb\u98ce\u9669\u8f83\u9ad8\uff0c\u5efa\u8bae\u5148\u7a33\u5b9a\u57fa\u7840\u3002");
  if ((map.stability || 0) < 62) alerts.push("\u7a33\u5b9a\u6027\u4e0d\u8db3\uff0c\u6682\u4e0d\u5efa\u8bae\u63d0\u5347\u901f\u5ea6\u3002");
  if ((map.posture || 0) < 60) alerts.push("\u59ff\u6001\u63a7\u5236\u4e0d\u8db3\uff0c\u9700\u5173\u6ce8\u5173\u8282\u8d1f\u8377\u3002");
  return alerts.slice(0, 3);
};

const buildTrainingPlan = ({ actionType, metrics }) => {
  const map = {};
  (Array.isArray(metrics) ? metrics : []).forEach((item) => { map[item.key] = item.score; });
  const weak = Object.keys(map).sort((a, b) => (map[a] || 0) - (map[b] || 0))[0] || "balance";
  const weakTip = METRIC_ADVICE[weak] || "\u5206\u89e3\u7ec3\u4e60\u5f31\u9879";
  return [
    { day: "\u7b2c1\u5929", focus: `${actionType}\u57fa\u7840\u7a33\u5b9a`, duration: "20-25\u5206\u949f", tasks: ["\u70ed\u8eab 5 \u5206\u949f", "\u4f4e\u901f\u8fde\u7eed\u52a8\u4f5c\u7ec3\u4e60", "\u6536\u8eab\u62c9\u4f38"] },
    { day: "\u7b2c2\u5929", focus: "\u5f31\u9879\u6280\u672f\u8865\u5f3a", duration: "25-30\u5206\u949f", tasks: [weakTip, "\u6bcf2\u7ec4\u56de\u770b\u89c6\u9891\u590d\u76d8", "\u7ec4\u95f4\u6b47 45 \u79d2"] },
    { day: "\u7b2c3\u5929", focus: "\u8282\u594f\u4e0e\u8fde\u8d2f", duration: "20\u5206\u949f", tasks: ["\u8ddf\u62cd\u8fde\u7eed\u6ed1\u884c", "\u89c2\u5bdf\u5165\u52a8-\u6267\u884c-\u6536\u52bf", "\u8bad\u7ec3\u540e\u518d\u62cd\u590d\u76d8"] },
  ];
};

const buildVideoQualityInsight = (videoInfo = {}) => {
  const duration = toNumber(videoInfo.duration);
  const size = toNumber(videoInfo.size);
  const width = toNumber(videoInfo.width);
  const height = toNumber(videoInfo.height);
  const issues = [];
  if (duration > 0 && duration < 4) issues.push("\u89c6\u9891\u65f6\u957f\u504f\u77ed");
  if (duration > 35) issues.push("\u89c6\u9891\u8fc7\u957f");
  if (size > 0 && size < 180 * 1024) issues.push("\u7801\u7387\u504f\u4f4e");
  if (width > 0 && height > 0 && width < 540 && height < 540) issues.push("\u5206\u8fa8\u7387\u504f\u4f4e");
  let score = 88 - (issues.length * 8);
  score = clamp(score, 55, 96);
  return {
    score,
    issues,
    recommendation: issues.length
      ? "\u5efa\u8bae 8-20 \u79d2\u3001\u56fa\u5b9a\u673a\u4f4d\u3001\u5149\u7ebf\u5145\u8db3\u540e\u91cd\u62cd\u3002"
      : "\u89c6\u9891\u8d28\u91cf\u826f\u597d\uff0c\u53ef\u7ee7\u7eed\u7ec6\u5316\u5206\u6790\u3002",
  };
};

const parseRootPayload = (event) => {
  if (!event || typeof event !== "object") return {};
  if (event.body) {
    if (typeof event.body === "string") {
      try { return JSON.parse(event.body); } catch (e) { return {}; }
    }
    if (typeof event.body === "object") return event.body;
  }
  return event;
};

const getRealConfig = () => {
  const enabledRaw = String(
    process.env.KEYPOINT_REAL_ENABLED
    || process.env.REAL_KEYPOINT_ENABLED
    || ""
  ).trim().toLowerCase();
  const enabled = enabledRaw === "true" || enabledRaw === "1" || enabledRaw === "yes";
  const endpoint = String(
    process.env.KEYPOINT_REAL_ENDPOINT
    || process.env.KEYPOINT_MODEL_ENDPOINT
    || process.env.KEYPOINT_ENDPOINT
    || ""
  ).trim();
  const token = String(
    process.env.KEYPOINT_REAL_TOKEN
    || process.env.KEYPOINT_MODEL_TOKEN
    || process.env.KEYPOINT_TOKEN
    || ""
  ).trim();
  const timeoutMs = Math.max(3000, toNumber(process.env.KEYPOINT_REAL_TIMEOUT_MS || process.env.KEYPOINT_TIMEOUT_MS, 20000));
  return { enabled, endpoint, token, timeoutMs };
};

const requestJson = ({ url, method = "POST", headers = {}, body, timeoutMs = 15000 }) =>
  new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      reject(new Error("invalid_real_endpoint"));
      return;
    }

    const isHttps = parsed.protocol === "https:";
    const client = isHttps ? https : http;
    const payload = typeof body === "string" ? body : JSON.stringify(body || {});
    const req = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname || "/"}${parsed.search || ""}`,
        method,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          ...headers,
        },
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          let data = {};
          try {
            data = raw ? JSON.parse(raw) : {};
          } catch (e) {
            reject(new Error("real_endpoint_invalid_json"));
            return;
          }
          resolve({ statusCode: Number(res.statusCode || 0), data });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("real_endpoint_timeout"));
    });
    req.on("error", (err) => reject(err));
    req.write(payload);
    req.end();
  });

const resolveVideoTempUrl = async (fileID) => {
  const safeFileId = String(fileID || "").trim();
  if (!safeFileId) {
    return "";
  }
  const res = await cloud.getTempFileURL({ fileList: [safeFileId] });
  const list = res && Array.isArray(res.fileList) ? res.fileList : [];
  const item = list[0] || {};
  return String(item.tempFileURL || item.download_url || "").trim();
};

const toPoint = (value) => {
  if (Array.isArray(value)) {
    const x = toNumber(value[0], NaN);
    const y = toNumber(value[1], NaN);
    const score = clamp(toNumber(value[2], 0.8), 0, 1);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y, score };
  }
  if (value && typeof value === "object") {
    const x = toNumber(value.x ?? value.X ?? value.cx, NaN);
    const y = toNumber(value.y ?? value.Y ?? value.cy, NaN);
    const score = clamp(toNumber(value.score ?? value.confidence ?? value.c ?? value.s, 0.8), 0, 1);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y, score };
  }
  return null;
};

const normalizeKeypoints = (value) => {
  if (!Array.isArray(value)) return [];
  if (value.length >= 51 && value.every((item) => Number.isFinite(Number(item)))) {
    const points = [];
    for (let i = 0; i + 2 < value.length; i += 3) {
      const point = toPoint([value[i], value[i + 1], value[i + 2]]);
      if (point) points.push(point);
    }
    return points;
  }
  return value.map((item) => toPoint(item)).filter(Boolean);
};

const normalizeFrame = (item, index) => {
  const safeItem = item && typeof item === "object" ? item : { keypoints: item };
  const person = Array.isArray(safeItem.persons) && safeItem.persons.length ? safeItem.persons[0] : safeItem;
  const keypoints = normalizeKeypoints(
    person.keypoints || person.pose || person.points || person.landmarks || person.skeleton || person
  );
  if (keypoints.length < 17) {
    return null;
  }
  return {
    index,
    timestamp: toNumber(safeItem.timestamp ?? safeItem.time ?? person.timestamp, index),
    keypoints: keypoints.slice(0, 17),
  };
};

const extractFrames = (raw) => {
  const payload = raw && typeof raw === "object"
    ? (raw.data || raw.result || raw.output || raw)
    : {};

  let candidates = [];
  if (Array.isArray(payload.frames)) candidates = payload.frames;
  else if (Array.isArray(payload.items)) candidates = payload.items;
  else if (Array.isArray(payload.keypoints)) candidates = [{ keypoints: payload.keypoints }];
  else if (Array.isArray(payload)) candidates = payload;
  else if (payload && typeof payload === "object") candidates = [payload];

  return candidates.map((item, idx) => normalizeFrame(item, idx)).filter(Boolean);
};

const getPoint = (kps, idx) => {
  const point = Array.isArray(kps) ? kps[idx] : null;
  if (!point || typeof point !== "object") return null;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  if (toNumber(point.score, 0.8) < 0.1) return null;
  return point;
};

const distance = (a, b) => {
  if (!a || !b) return 0;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt((dx * dx) + (dy * dy));
};

const angleAt = (a, b, c) => {
  if (!a || !b || !c) return NaN;
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const dot = (abx * cbx) + (aby * cby);
  const abLen = Math.sqrt((abx * abx) + (aby * aby));
  const cbLen = Math.sqrt((cbx * cbx) + (cby * cby));
  if (!abLen || !cbLen) return NaN;
  const cos = clamp(dot / (abLen * cbLen), -1, 1);
  return Math.acos(cos) * (180 / Math.PI);
};

const METRIC_KEY_ALIAS = {
  balance: "balance",
  center: "balance",
  gravity: "balance",
  stability: "stability",
  steady: "stability",
  posture: "posture",
  form: "posture",
  legdrive: "legDrive",
  drive: "legDrive",
  power: "legDrive",
  rhythm: "rhythm",
  tempo: "rhythm",
};

const normalizeScore = (value, fallback = 0) => clamp(Math.round(toNumber(value, fallback)), 0, 100);

const normalizeMetricKey = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const normalized = raw.toLowerCase().replace(/[\s_-]+/g, "");
  return METRIC_KEY_ALIAS[normalized] || "";
};

const normalizeExternalMetrics = (value) => {
  const map = {};
  if (Array.isArray(value)) {
    value.forEach((item) => {
      if (!item || typeof item !== "object") return;
      const key = normalizeMetricKey(item.key || item.name || item.id);
      if (!key) return;
      map[key] = normalizeScore(item.score, 0);
    });
  } else if (value && typeof value === "object") {
    Object.keys(value).forEach((name) => {
      const key = normalizeMetricKey(name);
      if (!key) return;
      map[key] = normalizeScore(value[name], 0);
    });
  }
  return METRIC_TEMPLATE.map((item) => ({
    key: item.key,
    name: item.name,
    score: typeof map[item.key] === "number" ? map[item.key] : null,
  }));
};

const normalizePhaseScores = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        key: String(item && item.key ? item.key : "").trim(),
        name: String(item && item.name ? item.name : "").trim(),
        score: normalizeScore(item && item.score, 0),
        comment: String(item && item.comment ? item.comment : "").trim(),
      }))
      .filter((item) => item.key && item.name)
      .slice(0, 3)
    : [];

const normalizeNamedDetails = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        key: String(item && item.key ? item.key : "").trim(),
        name: String(item && item.name ? item.name : "").trim(),
        score: normalizeScore(item && item.score, 0),
        note: String(item && item.note ? item.note : "").trim(),
      }))
      .filter((item) => item.name)
      .slice(0, 3)
    : [];

const normalizeTrainingPlan = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        day: String(item && item.day ? item.day : "").trim(),
        focus: String(item && item.focus ? item.focus : "").trim(),
        duration: String(item && item.duration ? item.duration : "").trim(),
        tasks: normalizeStringList(item && item.tasks, 5),
      }))
      .filter((item) => item.day || item.focus || item.tasks.length)
      .slice(0, 5)
    : [];

const normalizeExternalAnalysis = (raw, payload = {}) => {
  const node = raw && typeof raw === "object"
    ? (raw.analysis || raw.result || raw.data || raw.output || raw)
    : null;
  if (!node || typeof node !== "object") {
    return null;
  }

  let metrics = normalizeExternalMetrics(node.metrics || node.subScores || node.dimensionScores);
  const numericMetrics = metrics.filter((item) => typeof item.score === "number");

  let overallScore = toNumber(node.overallScore || node.score || node.totalScore, NaN);
  if (Number.isNaN(overallScore) && numericMetrics.length) {
    overallScore = mean(numericMetrics.map((item) => item.score));
  }
  if (Number.isNaN(overallScore)) {
    return null;
  }
  overallScore = normalizeScore(overallScore, 0);

  metrics = metrics.map((item) => ({
    ...item,
    score: typeof item.score === "number" ? item.score : overallScore,
  }));

  const summary = String(node.summary || node.comment || node.description || "").trim();
  const tips = normalizeStringList(node.tips || node.suggestions || node.advice, 6);
  const confidence = normalizeScore(node.confidence, clamp(overallScore - 3, 55, 99));
  const phaseScores = normalizePhaseScores(node.phaseScores);
  const details = buildStrengthWeakness(metrics);
  const strengths = normalizeNamedDetails(node.strengths);
  const weaknesses = normalizeNamedDetails(node.weaknesses);
  const riskAlerts = normalizeStringList(node.riskAlerts, 5);
  const trainingPlan = normalizeTrainingPlan(node.trainingPlan);
  const rawVideoQuality = node.videoQuality && typeof node.videoQuality === "object"
    ? node.videoQuality
    : {};
  const videoQuality = rawVideoQuality.score
    ? {
      score: normalizeScore(rawVideoQuality.score, 0),
      issues: normalizeStringList(rawVideoQuality.issues, 4),
      recommendation: String(rawVideoQuality.recommendation || "").trim(),
    }
    : buildVideoQualityInsight(payload.videoInfo || {});
  const noteText = String(payload.note || "").trim();
  const noteEcho = String(node.noteEcho || "").trim()
    || (noteText
      ? `\u5df2\u7ed3\u5408\u4f60\u7684\u5907\u6ce8\uff1a\u300c${noteText.slice(0, 30)}${noteText.length > 30 ? "..." : ""}\u300d`
      : "\u672a\u63d0\u4f9b\u8bad\u7ec3\u5907\u6ce8\uff0c\u7cfb\u7edf\u6309\u89c6\u9891\u7279\u5f81\u8bc4\u4f30\u3002");

  return {
    overallScore,
    summary: summary || buildSummary(overallScore),
    metrics,
    tips: tips.length ? tips : buildTips(metrics),
    confidence,
    phaseScores: phaseScores.length ? phaseScores : buildPhaseScores(metrics, hashText(JSON.stringify(metrics))),
    strengths: strengths.length ? strengths : details.strengths,
    weaknesses: weaknesses.length ? weaknesses : details.weaknesses,
    riskAlerts: riskAlerts.length ? riskAlerts : buildRiskAlerts(metrics),
    trainingPlan: trainingPlan.length ? trainingPlan : buildTrainingPlan({ actionType: payload.actionType || "\u7efc\u5408\u52a8\u4f5c", metrics }),
    videoQuality,
    noteEcho,
    generatedAt: new Date().toISOString(),
  };
};

const collectFeatureFromFrame = (frame) => {
  if (!frame || typeof frame !== "object" || !Array.isArray(frame.keypoints)) {
    return null;
  }
  const ls = getPoint(frame.keypoints, KP.ls);
  const rs = getPoint(frame.keypoints, KP.rs);
  const lh = getPoint(frame.keypoints, KP.lh);
  const rh = getPoint(frame.keypoints, KP.rh);
  const lk = getPoint(frame.keypoints, KP.lk);
  const rk = getPoint(frame.keypoints, KP.rk);
  const la = getPoint(frame.keypoints, KP.la);
  const ra = getPoint(frame.keypoints, KP.ra);
  if (!ls || !rs || !lh || !rh || !lk || !rk || !la || !ra) {
    return null;
  }

  const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hipMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const shoulderWidth = distance(ls, rs);
  const hipWidth = distance(lh, rh);
  const torsoLen = distance(shoulderMid, hipMid);
  const bodyScale = mean([shoulderWidth, hipWidth, torsoLen]);
  if (!Number.isFinite(bodyScale) || bodyScale <= 1e-6) {
    return null;
  }

  const hipDx = hipMid.x - shoulderMid.x;
  const hipDy = hipMid.y - shoulderMid.y;
  const trunkLean = Math.abs(Math.atan2(hipDx, Math.abs(hipDy) + 1e-6) * (180 / Math.PI));
  const hipLevelDiff = (lh.y - rh.y) / (hipWidth || 1);
  const centerX = hipMid.x / bodyScale;
  const ankleSpread = distance(la, ra) / (shoulderWidth || 1);
  const strideSignal = (la.x - ra.x) / (shoulderWidth || 1);
  const leftKneeAngle = angleAt(lh, lk, la);
  const rightKneeAngle = angleAt(rh, rk, ra);
  const kneeAngles = [leftKneeAngle, rightKneeAngle].filter((v) => Number.isFinite(v));
  const kneeAngleAvg = kneeAngles.length ? mean(kneeAngles) : NaN;
  const kneeAngleDiff = Number.isFinite(leftKneeAngle) && Number.isFinite(rightKneeAngle)
    ? Math.abs(leftKneeAngle - rightKneeAngle)
    : 0;
  const confidence = mean([ls, rs, lh, rh, lk, rk, la, ra].map((p) => clamp(toNumber(p.score, 0.8), 0, 1)));

  return {
    timestamp: toNumber(frame.timestamp, 0),
    trunkLean,
    hipLevelDiff,
    centerX,
    ankleSpread,
    strideSignal,
    kneeAngleAvg,
    kneeAngleDiff,
    bodyScale,
    confidence,
  };
};

const analyzeCadence = (features) => {
  const list = Array.isArray(features) ? features : [];
  if (list.length < 2) {
    return {
      cycleCount: 0,
      cadencePerMin: 0,
      rhythmCv: 1,
      durationSec: 0,
    };
  }

  const signal = list.map((item) => toNumber(item.strideSignal, 0));
  const threshold = Math.max(0.08, stddev(signal) * 0.35);
  const crossIndexes = [];
  for (let i = 1; i < signal.length; i += 1) {
    const prev = signal[i - 1];
    const curr = signal[i];
    if (Math.abs(prev) < threshold || Math.abs(curr) < threshold) {
      continue;
    }
    const crossed = (prev <= -threshold && curr >= threshold) || (prev >= threshold && curr <= -threshold);
    if (crossed) {
      crossIndexes.push(i);
    }
  }

  const cycles = Math.max(0, crossIndexes.length / 2);
  const dtRaw = toNumber(list[list.length - 1].timestamp, list.length - 1) - toNumber(list[0].timestamp, 0);
  const durationSec = dtRaw > 0 ? dtRaw : (list.length / 12);
  const cadencePerMin = durationSec > 0 ? (cycles / durationSec) * 60 : 0;
  const periods = [];
  for (let i = 1; i < crossIndexes.length; i += 1) {
    periods.push(crossIndexes[i] - crossIndexes[i - 1]);
  }
  const rhythmCv = periods.length >= 2
    ? clamp(stddev(periods) / (mean(periods) || 1), 0, 1.8)
    : 1;

  return {
    cycleCount: cycles,
    cadencePerMin,
    rhythmCv,
    durationSec,
  };
};

const buildRealAnalysisFromFrames = ({ frames, payload }) => {
  const features = (Array.isArray(frames) ? frames : [])
    .map((frame) => collectFeatureFromFrame(frame))
    .filter(Boolean);
  if (features.length < 6) {
    return null;
  }

  const cadence = analyzeCadence(features);
  const qualityAdj = computeQualityAdjustment(payload.videoInfo || {});
  const trunkLeanAvg = mean(features.map((f) => f.trunkLean));
  const trunkLeanStd = stddev(features.map((f) => f.trunkLean));
  const hipLevelAbs = absMean(features.map((f) => f.hipLevelDiff));
  const centerJitter = stddev(features.map((f) => f.centerX));
  const ankleSpreadMean = mean(features.map((f) => f.ankleSpread));
  const ankleSpreadStd = stddev(features.map((f) => f.ankleSpread));
  const kneeAvg = mean(features.map((f) => f.kneeAngleAvg));
  const kneeStd = stddev(features.map((f) => f.kneeAngleAvg));
  const kneeRange = percentile(features.map((f) => f.kneeAngleAvg), 90) - percentile(features.map((f) => f.kneeAngleAvg), 10);
  const kneeSym = absMean(features.map((f) => f.kneeAngleDiff));
  const bodyScaleCv = clamp(stddev(features.map((f) => f.bodyScale)) / (mean(features.map((f) => f.bodyScale)) || 1), 0, 2);
  const validRatio = clamp(features.length / (Array.isArray(frames) ? frames.length : features.length), 0, 1);

  const scoreBalance = clamp(
    Math.round(88 - trunkLeanAvg * 1.1 - trunkLeanStd * 0.9 - hipLevelAbs * 38 - centerJitter * 26 + qualityAdj * 0.3),
    35,
    99
  );
  const scoreStability = clamp(
    Math.round(90 - bodyScaleCv * 120 - ankleSpreadStd * 24 - kneeStd * 0.22 - cadence.rhythmCv * 28 + qualityAdj * 0.2),
    35,
    99
  );
  const scorePosture = clamp(
    Math.round(88 - Math.abs(kneeAvg - 122) * 0.55 - trunkLeanAvg * 0.65 - kneeSym * 0.2 + qualityAdj * 0.15),
    35,
    99
  );
  const scoreLegDrive = clamp(
    Math.round(62 + ankleSpreadMean * 18 + kneeRange * 0.16 - Math.abs(kneeAvg - 118) * 0.2 - ankleSpreadStd * 8 + qualityAdj * 0.2),
    35,
    99
  );
  const scoreRhythm = clamp(
    Math.round(84 - cadence.rhythmCv * 36 - Math.abs(cadence.cadencePerMin - 60) * 0.28 + cadence.cycleCount * 0.3 + qualityAdj * 0.2),
    35,
    99
  );

  const metricScores = {
    balance: scoreBalance,
    stability: scoreStability,
    posture: scorePosture,
    legDrive: scoreLegDrive,
    rhythm: scoreRhythm,
  };
  const metrics = METRIC_TEMPLATE.map((item) => ({
    key: item.key,
    name: item.name,
    score: metricScores[item.key],
  }));

  const overallScore = clamp(
    Math.round(
      scoreBalance * 0.23
      + scoreStability * 0.22
      + scorePosture * 0.2
      + scoreLegDrive * 0.2
      + scoreRhythm * 0.15
    ),
    35,
    99
  );

  const confidence = clamp(
    Math.round(
      mean(features.map((f) => f.confidence)) * 70
      + validRatio * 22
      + (features.length >= 18 ? 6 : features.length * 0.33)
      - cadence.rhythmCv * 8
    ),
    45,
    99
  );

  const seed = hashText(`${payload.fileID || ""}|${payload.actionType || ""}|${features.length}|${Math.round(cadence.cadencePerMin)}`);
  const details = buildStrengthWeakness(metrics);
  const baseRisk = buildRiskAlerts(metrics);
  const extraRisk = [];
  if (cadence.cycleCount < 1.5) {
    extraRisk.push("\u6709\u6548\u8fde\u7eed\u6ed1\u884c\u8282\u6bb5\u504f\u5c11\uff0c\u5efa\u8bae\u8865\u62cd\u66f4\u5b8c\u6574\u7684\u8bad\u7ec3\u7247\u6bb5\u3002");
  }
  if (confidence < 65) {
    extraRisk.push("\u5173\u952e\u70b9\u53ef\u4fe1\u5ea6\u504f\u4f4e\uff0c\u8bf7\u4fdd\u6301\u56fa\u5b9a\u673a\u4f4d\u5e76\u589e\u52a0\u5149\u7167\u3002");
  }
  const noteText = String(payload.note || "").trim();
  const noteEcho = noteText
    ? `\u5df2\u7ed3\u5408\u4f60\u7684\u5907\u6ce8\uff1a\u300c${noteText.slice(0, 30)}${noteText.length > 30 ? "..." : ""}\u300d`
    : "\u672a\u63d0\u4f9b\u8bad\u7ec3\u5907\u6ce8\uff0c\u7cfb\u7edf\u6309\u89c6\u9891\u5173\u952e\u70b9\u8f68\u8ff9\u8bc4\u4f30\u3002";

  return {
    overallScore,
    summary: buildSummary(overallScore),
    metrics,
    tips: buildTips(metrics),
    confidence,
    phaseScores: buildPhaseScores(metrics, seed),
    strengths: details.strengths,
    weaknesses: details.weaknesses,
    riskAlerts: [...baseRisk, ...extraRisk].slice(0, 5),
    trainingPlan: buildTrainingPlan({ actionType: payload.actionType || "\u57fa\u7840\u6ed1\u884c", metrics }),
    videoQuality: buildVideoQualityInsight(payload.videoInfo || {}),
    noteEcho,
    generatedAt: new Date().toISOString(),
  };
};

const getActionProfile = (actionType) => {
  const map = {
    "\u57fa\u7840\u6ed1\u884c": { balance: 74, stability: 75, posture: 73, legDrive: 70, rhythm: 72 },
    "\u86c7\u5f62\u7ed5\u6869": { balance: 70, stability: 68, posture: 72, legDrive: 74, rhythm: 75 },
    "\u5355\u811a\u6ed1\u884c": { balance: 66, stability: 64, posture: 70, legDrive: 72, rhythm: 68 },
    "\u5239\u8f66\u63a7\u5236": { balance: 69, stability: 71, posture: 73, legDrive: 67, rhythm: 70 },
    "\u4ea4\u53c9\u6b65": { balance: 71, stability: 70, posture: 72, legDrive: 76, rhythm: 74 },
  };
  return map[actionType] || map["\u57fa\u7840\u6ed1\u884c"];
};

const buildFallbackAnalysis = ({ fileID, actionType, note, videoInfo }) => {
  const profile = getActionProfile(actionType);
  const qualityAdj = computeQualityAdjustment(videoInfo);
  const seed = hashText(`${fileID}|${actionType}|${note}`);

  const metrics = METRIC_TEMPLATE.map((item, index) => ({
    key: item.key,
    name: item.name,
    score: clamp(
      Math.round((profile[item.key] || 70) + qualityAdj + buildNoise(seed, index) * 6),
      45,
      98
    ),
  }));

  const overallScore = Math.round(mean(metrics.map((item) => item.score)));
  const confidence = clamp(Math.round(72 + qualityAdj * 1.5 + buildNoise(seed, 30) * 8), 56, 94);
  const details = buildStrengthWeakness(metrics);
  const noteText = String(note || "").trim();

  return {
    overallScore,
    summary: buildSummary(overallScore),
    metrics,
    tips: buildTips(metrics),
    confidence,
    phaseScores: buildPhaseScores(metrics, seed),
    strengths: details.strengths,
    weaknesses: details.weaknesses,
    riskAlerts: buildRiskAlerts(metrics),
    trainingPlan: buildTrainingPlan({ actionType, metrics }),
    videoQuality: buildVideoQualityInsight(videoInfo || {}),
    noteEcho: noteText
      ? `\u5df2\u7ed3\u5408\u4f60\u7684\u5907\u6ce8\uff1a\u300c${noteText.slice(0, 30)}${noteText.length > 30 ? "..." : ""}\u300d`
      : "\u672a\u63d0\u4f9b\u8bad\u7ec3\u5907\u6ce8\uff0c\u7cfb\u7edf\u6309\u89c6\u9891\u7279\u5f81\u8bc4\u4f30\u3002",
    generatedAt: new Date().toISOString(),
  };
};

const callRealKeypointService = async (config, payload) => {
  if (!config.endpoint) {
    return { analysis: null, error: "real_endpoint_not_configured", frameCount: 0, validFrameCount: 0 };
  }

  const videoURL = payload.videoURL || await resolveVideoTempUrl(payload.fileID);
  if (!videoURL) {
    return { analysis: null, error: "video_url_missing", frameCount: 0, validFrameCount: 0 };
  }

  const headers = {};
  if (config.token) {
    headers.Authorization = config.token.startsWith("Bearer ") ? config.token : `Bearer ${config.token}`;
  }

  const response = await requestJson({
    url: config.endpoint,
    method: "POST",
    headers,
    timeoutMs: config.timeoutMs,
    body: {
      scene: "inline_skating_action_analysis",
      version: "v1",
      input: {
        fileID: payload.fileID || "",
        videoURL,
        actionType: payload.actionType || "\u57fa\u7840\u6ed1\u884c",
        note: payload.note || "",
        videoInfo: payload.videoInfo || {},
      },
    },
  });

  if (response.statusCode < 200 || response.statusCode >= 300) {
    return {
      analysis: null,
      error: `real_http_${response.statusCode}`,
      frameCount: 0,
      validFrameCount: 0,
    };
  }

  const raw = response.data && typeof response.data === "object" ? response.data : {};
  if (raw.success === false) {
    return {
      analysis: null,
      error: String(raw.error || raw.message || "real_service_failed"),
      frameCount: 0,
      validFrameCount: 0,
    };
  }

  const frames = extractFrames(raw);
  const analysisByFrames = buildRealAnalysisFromFrames({ frames, payload });
  if (analysisByFrames) {
    return {
      analysis: analysisByFrames,
      error: "",
      frameCount: frames.length,
      validFrameCount: frames.length,
    };
  }

  const externalAnalysis = normalizeExternalAnalysis(raw, payload);
  if (externalAnalysis) {
    return {
      analysis: externalAnalysis,
      error: "",
      frameCount: frames.length,
      validFrameCount: 0,
    };
  }

  return {
    analysis: null,
    error: "real_no_frames_or_analysis",
    frameCount: frames.length,
    validFrameCount: 0,
  };
};

exports.main = async (event = {}) => {
  const root = parseRootPayload(event);
  const input = root.input && typeof root.input === "object" ? root.input : root;

  const scene = String(root.scene || input.scene || "inline_skating_action_analysis").trim() || "inline_skating_action_analysis";
  const fileID = String(input.fileID || input.videoFileID || "").trim();
  const actionType = String(input.actionType || input.action || "\u57fa\u7840\u6ed1\u884c").trim() || "\u57fa\u7840\u6ed1\u884c";
  const note = String(input.note || input.remark || "").trim();
  const videoURL = String(input.videoURL || input.url || "").trim();
  const videoInfo = input.videoInfo && typeof input.videoInfo === "object" ? input.videoInfo : {};

  const payload = {
    fileID,
    actionType,
    note,
    videoURL,
    videoInfo,
    scene,
  };

  const config = getRealConfig();
  let provider = "keypointInfer_mock_v1";
  let analysis = null;
  let realError = "";
  let frameCount = 0;
  let validFrameCount = 0;

  if (config.enabled) {
    try {
      const real = await callRealKeypointService(config, payload);
      if (real && real.analysis) {
        analysis = real.analysis;
        provider = "keypointInfer_real_v1";
        frameCount = toNumber(real.frameCount, 0);
        validFrameCount = toNumber(real.validFrameCount, 0);
      } else {
        realError = (real && real.error) || "real_empty_result";
      }
    } catch (err) {
      realError = err && err.message ? String(err.message) : "real_call_failed";
    }
  } else {
    realError = "real_disabled";
  }

  if (!analysis) {
    analysis = buildFallbackAnalysis(payload);
  }

  return {
    success: true,
    scene,
    provider,
    realMode: config.enabled,
    realError,
    frameCount,
    validFrameCount,
    analysis,
  };
};
