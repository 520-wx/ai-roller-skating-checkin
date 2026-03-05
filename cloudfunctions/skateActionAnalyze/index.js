const cloud = require("wx-server-sdk");
const http = require("http");
const https = require("https");
const { URL } = require("url");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const RECORD_COLLECTION = "skate_action_analysis_records";
const METRIC_TEMPLATE = [
  { key: "balance", name: "\u91cd\u5fc3\u5e73\u8861" },
  { key: "stability", name: "\u52a8\u4f5c\u7a33\u5b9a" },
  { key: "posture", name: "\u59ff\u6001\u63a7\u5236" },
  { key: "legDrive", name: "\u8e6c\u4f38\u53d1\u529b" },
  { key: "rhythm", name: "\u8282\u594f\u8fde\u8d2f" },
];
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
const METRIC_ADVICE = {
  balance: "\u7ec3\u4e60\u5355\u811a\u6ed1\u884c + \u91cd\u5fc3\u8f6c\u79fb\uff0c\u6bcf\u7ec4 30 \u79d2 x 4 \u7ec4",
  stability: "\u964d\u901f\u77ed\u7ec4\u8fde\u7eed\u6ed1\u884c\uff0c\u53ea\u8ffd\u6c42\u7a33\u5b9a\u4e0d\u8ffd\u6c42\u901f\u5ea6",
  posture: "\u68c0\u67e5\u8eaf\u5e72\u4e0e\u819d\u5173\u8282\u5c48\u4f38\u89d2\u5ea6\uff0c\u4fdd\u6301\u89c6\u7ebf\u524d\u65b9",
  legDrive: "\u52a0\u5165\u4fa7\u5411\u8e6c\u4f38 + \u56de\u6536\u4e13\u9879\uff0c\u5f3a\u5316\u4e0b\u80a2\u53d1\u529b",
  rhythm: "\u914d\u5408 70-90 BPM \u8282\u62cd\u8bad\u7ec3\uff0c\u4f18\u5148\u4fdd\u6301\u8282\u594f\u5747\u5300",
};

const clamp = (num, min, max) => Math.max(min, Math.min(max, num));

const toNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isNaN(num) ? fallback : num;
};

const getRemoteConfig = () => {
  const enabledFlag = String(process.env.KEYPOINT_API_ENABLED || "").trim().toLowerCase();
  const enabled = enabledFlag !== "false";
  const url = String(process.env.KEYPOINT_API_URL || "").trim();
  const token = String(process.env.KEYPOINT_API_TOKEN || "").trim();
  const functionName = String(process.env.KEYPOINT_API_FUNCTION || "keypointInfer").trim();
  const timeoutMs = Math.max(3000, toNumber(process.env.KEYPOINT_API_TIMEOUT_MS, 15000));
  return { enabled, url, token, functionName, timeoutMs };
};

const requestJson = ({ url, method = "POST", headers = {}, body, timeoutMs = 15000 }) =>
  new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      reject(new Error("invalid_api_url"));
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
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          let data = {};
          try {
            data = raw ? JSON.parse(raw) : {};
          } catch (e) {
            reject(new Error("api_invalid_json"));
            return;
          }
          resolve({
            statusCode: Number(res.statusCode || 0),
            data,
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("api_timeout"));
    });
    req.on("error", (err) => {
      reject(err);
    });
    req.write(payload);
    req.end();
  });

const normalizeMetricKey = (value) => {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  const normalized = raw.toLowerCase().replace(/[\s_-]+/g, "");
  return METRIC_KEY_ALIAS[normalized] || "";
};

const normalizeApiMetrics = (value) => {
  const map = {};

  if (Array.isArray(value)) {
    value.forEach((item) => {
      if (!item || typeof item !== "object") {
        return;
      }
      const key = normalizeMetricKey(item.key || item.name || item.id);
      if (!key) {
        return;
      }
      map[key] = clamp(Math.round(toNumber(item.score, 0)), 0, 100);
    });
  } else if (value && typeof value === "object") {
    Object.keys(value).forEach((name) => {
      const key = normalizeMetricKey(name);
      if (!key) {
        return;
      }
      map[key] = clamp(Math.round(toNumber(value[name], 0)), 0, 100);
    });
  }

  const result = METRIC_TEMPLATE.map((item) => ({
    key: item.key,
    name: item.name,
    score: typeof map[item.key] === "number" ? map[item.key] : null,
  }));

  return result.some((item) => typeof item.score === "number") ? result : [];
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

const computeQualityAdjustment = (videoInfo) => {
  const duration = toNumber(videoInfo && videoInfo.duration);
  const size = toNumber(videoInfo && videoInfo.size);
  let score = 0;

  if (duration < 4) {
    score -= 6;
  } else if (duration > 35) {
    score -= 2;
  } else if (duration >= 8 && duration <= 20) {
    score += 3;
  }

  if (size > 0 && size < 180 * 1024) {
    score -= 4;
  } else if (size > 800 * 1024) {
    score += 2;
  }

  return score;
};

const buildTips = (metrics) => {
  const tips = [];
  const byKey = {};
  metrics.forEach((item) => {
    byKey[item.key] = item.score;
  });

  if ((byKey.balance || 0) < 70) {
    tips.push("\u91cd\u5fc3\u63a7\u5236\u504f\u5f31\uff0c\u7ec3\u4e60\u53cc\u81c2\u5e73\u4e3e\u6ed1\u884c\uff0c\u4fdd\u6301\u9acb\u90e8\u7a33\u5b9a\u3002");
  }
  if ((byKey.stability || 0) < 70) {
    tips.push("\u7a33\u5b9a\u6027\u4e0d\u8db3\uff0c\u5efa\u8bae\u964d\u4f4e\u901f\u5ea6\uff0c\u5148\u505a\u77ed\u8ddd\u79bb\u91cd\u590d\u6ed1\u884c\u3002");
  }
  if ((byKey.posture || 0) < 70) {
    tips.push("\u4e0a\u8eab\u59ff\u6001\u9700\u8981\u8c03\u6574\uff0c\u4fdd\u6301\u76ee\u89c6\u524d\u65b9\u3001\u8eaf\u5e72\u5fae\u524d\u503e\u3002");
  }
  if ((byKey.legDrive || 0) < 70) {
    tips.push("\u8e6c\u4f38\u53d1\u529b\u4e0d\u8db3\uff0c\u91cd\u70b9\u7ec3\u4e60\u4fa7\u5411\u8e6c\u4f38\u540e\u7684\u5b8c\u6574\u56de\u6536\u52a8\u4f5c\u3002");
  }
  if ((byKey.rhythm || 0) < 70) {
    tips.push("\u8282\u594f\u4e0d\u7a33\u5b9a\uff0c\u53ef\u8ddf\u62cd\u8282\u62cd\u5668\u8fdb\u884c\u52a8\u4f5c\u5206\u89e3\u7ec3\u4e60\u3002");
  }

  if (!tips.length) {
    tips.push("\u52a8\u4f5c\u6574\u4f53\u826f\u597d\uff0c\u5efa\u8bae\u7ee7\u7eed\u63d0\u5347\u901f\u5ea6\u63a7\u5236\u4e0e\u52a8\u4f5c\u6d41\u7545\u5ea6\u3002");
    tips.push("\u4e0b\u4e00\u9636\u6bb5\u53ef\u52a0\u5165\u8fde\u7eed\u53d8\u5411\u548c\u9ad8\u5f3a\u5ea6\u7ec4\u5408\u52a8\u4f5c\u8bad\u7ec3\u3002");
  }

  return tips.slice(0, 4);
};

const buildSummary = (overallScore) => {
  if (overallScore >= 85) {
    return "\u52a8\u4f5c\u8868\u73b0\u4f18\u79c0\uff0c\u6280\u672f\u7a33\u5b9a\u6027\u8f83\u9ad8\uff0c\u53ef\u8fdb\u5165\u8fdb\u9636\u7ec4\u5408\u8bad\u7ec3\u3002";
  }
  if (overallScore >= 75) {
    return "\u52a8\u4f5c\u8868\u73b0\u826f\u597d\uff0c\u4e2a\u522b\u7ec6\u8282\u4ecd\u6709\u4f18\u5316\u7a7a\u95f4\u3002";
  }
  if (overallScore >= 60) {
    return "\u52a8\u4f5c\u57fa\u7840\u5df2\u5177\u5907\uff0c\u5efa\u8bae\u4f18\u5148\u4fee\u6b63\u4f4e\u5206\u9879\u518d\u63d0\u5347\u901f\u5ea6\u3002";
  }
  return "\u52a8\u4f5c\u63a7\u5236\u504f\u5f31\uff0c\u5efa\u8bae\u5148\u8fdb\u884c\u57fa\u7840\u7a33\u5b9a\u6027\u4e0e\u91cd\u5fc3\u8bad\u7ec3\u3002";
};

const scoreLevel = (score) => {
  if (score >= 85) {
    return "\u4f18\u79c0";
  }
  if (score >= 75) {
    return "\u826f\u597d";
  }
  if (score >= 60) {
    return "\u8fbe\u6807";
  }
  return "\u5f85\u63d0\u5347";
};

const normalizeStringList = (value, limit = 4) =>
  Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, limit)
    : [];

const buildVideoQualityInsight = (videoInfo = {}) => {
  const duration = toNumber(videoInfo.duration);
  const size = toNumber(videoInfo.size);
  const width = toNumber(videoInfo.width);
  const height = toNumber(videoInfo.height);

  const issues = [];
  if (duration > 0 && duration < 4) {
    issues.push("\u89c6\u9891\u65f6\u957f\u504f\u77ed");
  }
  if (duration > 35) {
    issues.push("\u89c6\u9891\u8fc7\u957f\uff0c\u53ef\u80fd\u7a00\u91ca\u5173\u952e\u7247\u6bb5");
  }
  if (size > 0 && size < 180 * 1024) {
    issues.push("\u89c6\u9891\u7801\u7387\u504f\u4f4e");
  }
  if (width > 0 && height > 0 && width < 540 && height < 540) {
    issues.push("\u5206\u8fa8\u7387\u8f83\u4f4e");
  }

  let qualityScore = 88;
  qualityScore -= issues.length * 8;
  qualityScore = clamp(qualityScore, 55, 96);

  return {
    score: qualityScore,
    issues,
    recommendation: issues.length
      ? "\u5efa\u8bae\u4fdd\u6301 8-20 \u79d2\u3001\u6b63\u4fa7\u65b9\u56fa\u5b9a\u89c6\u89d2\u3001\u5145\u8db3\u5149\u7ebf\u540e\u91cd\u62cd\u3002"
      : "\u89c6\u9891\u8d28\u91cf\u826f\u597d\uff0c\u9002\u5408\u7ee7\u7eed\u7ec6\u5316\u8bc4\u4f30\u3002",
  };
};

const buildPhaseScores = (metrics, seed = Date.now()) => {
  const map = {};
  metrics.forEach((item) => {
    map[item.key] = item.score;
  });

  const warmupScore = clamp(
    Math.round((map.posture * 0.45 + map.balance * 0.35 + map.rhythm * 0.2) + buildNoise(seed, 21) * 3),
    40,
    99
  );
  const executionScore = clamp(
    Math.round((map.legDrive * 0.45 + map.stability * 0.35 + map.balance * 0.2) + buildNoise(seed, 22) * 3),
    40,
    99
  );
  const recoveryScore = clamp(
    Math.round((map.stability * 0.4 + map.posture * 0.35 + map.rhythm * 0.25) + buildNoise(seed, 23) * 3),
    40,
    99
  );

  return [
    {
      key: "warmup",
      name: "\u8d77\u52bf\u4e0e\u5165\u52a8",
      score: warmupScore,
      comment: warmupScore >= 75
        ? "\u5165\u52a8\u81ea\u7136\uff0c\u91cd\u5fc3\u8f6c\u79fb\u8fde\u8d2f\u3002"
        : "\u5165\u52a8\u504f\u7d27\uff0c\u5efa\u8bae\u5148\u964d\u901f\u5b8c\u6210\u8d77\u52bf\u7a33\u5b9a\u3002",
    },
    {
      key: "execution",
      name: "\u4e3b\u4f53\u52a8\u4f5c\u6267\u884c",
      score: executionScore,
      comment: executionScore >= 75
        ? "\u4e3b\u4f53\u6267\u884c\u8f83\u7a33\u5b9a\uff0c\u52a8\u4f5c\u6301\u7eed\u6027\u8f83\u597d\u3002"
        : "\u4e3b\u4f53\u6267\u884c\u671f\u5b58\u5728\u6296\u52a8\u6216\u65ad\u8282\uff0c\u9700\u52a0\u5f3a\u4e13\u9879\u7ec3\u4e60\u3002",
    },
    {
      key: "recovery",
      name: "\u6536\u52bf\u4e0e\u8fde\u8d2f",
      score: recoveryScore,
      comment: recoveryScore >= 75
        ? "\u6536\u52bf\u5e73\u987a\uff0c\u8282\u594f\u4fdd\u6301\u8f83\u597d\u3002"
        : "\u6536\u52bf\u6bb5\u8282\u594f\u7565\u4e71\uff0c\u5efa\u8bae\u7528\u6162\u901f\u56de\u6536\u7ec3\u4e60\u5f3a\u5316\u3002",
    },
  ];
};

const buildStrengthWeakness = (metrics) => {
  const sorted = [...metrics].sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, 2);
  const low = sorted.slice(-2).reverse();

  return {
    strengths: top.map((item) => ({
      key: item.key,
      name: item.name,
      score: item.score,
      note: `\u5728\u300c${item.name}\u300d\u7ef4\u5ea6\u8868\u73b0${scoreLevel(item.score)}\uff0c\u53ef\u4f5c\u4e3a\u6280\u672f\u7ec6\u5316\u57fa\u7840\u3002`,
    })),
    weaknesses: low.map((item) => ({
      key: item.key,
      name: item.name,
      score: item.score,
      note: METRIC_ADVICE[item.key] || "\u5efa\u8bae\u8fdb\u884c\u9488\u5bf9\u6027\u5206\u89e3\u7ec3\u4e60\u3002",
    })),
  };
};

const buildRiskAlerts = (metrics) => {
  const map = {};
  metrics.forEach((item) => {
    map[item.key] = item.score;
  });
  const alerts = [];

  if ((map.balance || 0) < 62) {
    alerts.push("\u91cd\u5fc3\u504f\u79fb\u98ce\u9669\u8f83\u9ad8\uff0c\u8fd0\u52a8\u4e2d\u5bb9\u6613\u51fa\u73b0\u8eaf\u5e72\u6447\u6643\u3002");
  }
  if ((map.stability || 0) < 62) {
    alerts.push("\u7a33\u5b9a\u6027\u4e0d\u8db3\uff0c\u5efa\u8bae\u6682\u4e0d\u63d0\u5347\u901f\u5ea6\u6216\u96be\u5ea6\u3002");
  }
  if ((map.posture || 0) < 60) {
    alerts.push("\u59ff\u6001\u63a7\u5236\u4e0d\u8db3\uff0c\u957f\u65f6\u95f4\u8bad\u7ec3\u53ef\u80fd\u589e\u52a0\u5173\u8282\u538b\u529b\u3002");
  }

  return alerts.slice(0, 3);
};

const buildTrainingPlan = ({ actionType, metrics }) => {
  const map = {};
  metrics.forEach((item) => {
    map[item.key] = item.score;
  });
  const weakestKey = Object.keys(map).sort((a, b) => (map[a] || 0) - (map[b] || 0))[0] || "balance";
  const weakestAdvice = METRIC_ADVICE[weakestKey] || "\u5206\u89e3\u7ec3\u4e60\u5f31\u9879\u6280\u672f";

  return [
    {
      day: "\u7b2c1\u5929",
      focus: `${actionType}\u57fa\u7840\u7a33\u5b9a`,
      duration: "20-25\u5206\u949f",
      tasks: [
        "\u70ed\u8eab 5 \u5206\u949f\uff1a\u8e1d\u5730\u6ed1\u884c + \u5f00\u5408\u80ef",
        "\u4e3b\u7ec3 12 \u5206\u949f\uff1a\u4f4e\u901f\u8fde\u7eed\u52a8\u4f5c\u5faa\u73af",
        "\u6536\u8eab 5 \u5206\u949f\uff1a\u4e0b\u80a2\u62c9\u4f38",
      ],
    },
    {
      day: "\u7b2c2\u5929",
      focus: "\u5f31\u9879\u6280\u672f\u8865\u5f3a",
      duration: "25-30\u5206\u949f",
      tasks: [
        weakestAdvice,
        "\u624b\u673a\u56fa\u5b9a\u4fa7\u62cd\uff0c\u6bcf 2 \u7ec4\u56de\u770b\u4e00\u6b21\u52a8\u4f5c",
        "\u6bcf\u7ec4\u95f4\u6b47 45 \u79d2\uff0c\u4fdd\u8bc1\u52a8\u4f5c\u8d28\u91cf",
      ],
    },
    {
      day: "\u7b2c3\u5929",
      focus: "\u8282\u594f\u4e0e\u8fde\u7eed\u6027",
      duration: "20\u5206\u949f",
      tasks: [
        "\u8ddf\u62cd 70-90 BPM \u8fdb\u884c 4 \u7ec4\u8fde\u7eed\u6ed1\u884c",
        "\u91cd\u70b9\u89c2\u5bdf\u5165\u52a8-\u6267\u884c-\u6536\u52bf\u7684\u8fde\u63a5",
        "\u8bad\u7ec3\u540e\u518d\u62cd 1 \u6bb5 8-12 \u79d2\u89c6\u9891\u8fdb\u884c\u590d\u76d8",
      ],
    },
  ];
};

const normalizePhaseScores = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        key: String(item && item.key ? item.key : ""),
        name: String(item && item.name ? item.name : ""),
        score: clamp(Math.round(toNumber(item && item.score, 0)), 0, 100),
        comment: String(item && item.comment ? item.comment : "").trim(),
      }))
      .filter((item) => item.key && item.name)
      .slice(0, 3)
    : [];

const normalizeNamedDetails = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        key: String(item && item.key ? item.key : ""),
        name: String(item && item.name ? item.name : ""),
        score: clamp(Math.round(toNumber(item && item.score, 0)), 0, 100),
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

const normalizeApiAnalysis = (raw) => {
  const payload = raw && typeof raw === "object"
    ? (raw.analysis || raw.result || raw.data || raw)
    : null;
  if (!payload || typeof payload !== "object") {
    return null;
  }

  let metrics = normalizeApiMetrics(payload.metrics || payload.subScores || payload.dimensionScores);
  const numericMetrics = metrics.filter((item) => typeof item.score === "number");

  let overallScore = toNumber(
    payload.overallScore || payload.score || payload.totalScore,
    NaN
  );
  if (Number.isNaN(overallScore) && numericMetrics.length) {
    overallScore = numericMetrics.reduce((sum, item) => sum + item.score, 0) / numericMetrics.length;
  }
  if (Number.isNaN(overallScore)) {
    return null;
  }
  overallScore = clamp(Math.round(overallScore), 0, 100);

  if (!metrics.length) {
    return null;
  }

  metrics = metrics.map((item) => ({
    ...item,
    score: typeof item.score === "number" ? item.score : clamp(overallScore, 0, 100),
  }));

  const summary = String(payload.summary || payload.comment || payload.description || "").trim();
  const tipsCandidate = payload.tips || payload.suggestions || payload.advice;
  const tips = normalizeStringList(tipsCandidate, 6);
  const confidence = clamp(Math.round(toNumber(payload.confidence, overallScore)), 0, 100);
  const phaseScores = normalizePhaseScores(payload.phaseScores);
  const details = buildStrengthWeakness(metrics);
  const strengths = normalizeNamedDetails(payload.strengths);
  const weaknesses = normalizeNamedDetails(payload.weaknesses);
  const riskAlerts = normalizeStringList(payload.riskAlerts, 5);
  const trainingPlan = normalizeTrainingPlan(payload.trainingPlan);
  const rawVideoQuality = payload.videoQuality && typeof payload.videoQuality === "object"
    ? payload.videoQuality
    : {};
  const videoQuality = {
    score: clamp(Math.round(toNumber(rawVideoQuality.score, 0)), 0, 100),
    issues: normalizeStringList(rawVideoQuality.issues, 4),
    recommendation: String(rawVideoQuality.recommendation || "").trim(),
  };
  const noteEcho = String(payload.noteEcho || "").trim();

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
    trainingPlan: trainingPlan.length ? trainingPlan : buildTrainingPlan({ actionType: "\u7efc\u5408\u52a8\u4f5c", metrics }),
    videoQuality: videoQuality.score
      ? videoQuality
      : buildVideoQualityInsight(payload.videoInfo && typeof payload.videoInfo === "object" ? payload.videoInfo : {}),
    noteEcho: noteEcho || "\u672a\u63d0\u4f9b\u8bad\u7ec3\u5907\u6ce8\uff0c\u7cfb\u7edf\u6309\u89c6\u9891\u7279\u5f81\u8bc4\u4f30\u3002",
    generatedAt: new Date().toISOString(),
  };
};

const buildAnalysis = ({ fileID, actionType, note, videoInfo }) => {
  const profile = getActionProfile(actionType);
  const qualityAdj = computeQualityAdjustment(videoInfo);
  const seed = hashText(`${fileID}|${actionType}|${note}`);

  const metrics = [
    { key: "balance", name: "\u91cd\u5fc3\u5e73\u8861", base: profile.balance },
    { key: "stability", name: "\u52a8\u4f5c\u7a33\u5b9a", base: profile.stability },
    { key: "posture", name: "\u59ff\u6001\u63a7\u5236", base: profile.posture },
    { key: "legDrive", name: "\u8e6c\u4f38\u53d1\u529b", base: profile.legDrive },
    { key: "rhythm", name: "\u8282\u594f\u8fde\u8d2f", base: profile.rhythm },
  ].map((item, index) => {
    const noise = buildNoise(seed, index) * 6;
    return {
      key: item.key,
      name: item.name,
      score: clamp(Math.round(item.base + qualityAdj + noise), 45, 98),
    };
  });

  const overallScore = Math.round(
    metrics.reduce((sum, item) => sum + item.score, 0) / metrics.length
  );
  const confidence = clamp(Math.round(76 + qualityAdj * 1.5 + buildNoise(seed, 30) * 8), 58, 96);
  const phaseScores = buildPhaseScores(metrics, seed);
  const { strengths, weaknesses } = buildStrengthWeakness(metrics);
  const riskAlerts = buildRiskAlerts(metrics);
  const trainingPlan = buildTrainingPlan({ actionType, metrics });
  const videoQuality = buildVideoQualityInsight(videoInfo);
  const noteEcho = note
    ? `\u5df2\u7ed3\u5408\u4f60\u7684\u5907\u6ce8\uff1a\u300c${String(note).slice(0, 30)}${String(note).length > 30 ? "..." : ""}\u300d`
    : "\u672a\u63d0\u4f9b\u8bad\u7ec3\u5907\u6ce8\uff0c\u7cfb\u7edf\u6309\u89c6\u9891\u7279\u5f81\u8bc4\u4f30\u3002";

  return {
    overallScore,
    summary: buildSummary(overallScore),
    metrics,
    tips: buildTips(metrics),
    confidence,
    phaseScores,
    strengths,
    weaknesses,
    riskAlerts,
    trainingPlan,
    videoQuality,
    noteEcho,
    generatedAt: new Date().toISOString(),
  };
};

const mergeAnalysis = (remoteAnalysis, fallbackAnalysis) => {
  if (!remoteAnalysis) {
    return fallbackAnalysis;
  }
  if (!fallbackAnalysis) {
    return remoteAnalysis;
  }

  const remoteMetricMap = {};
  (remoteAnalysis.metrics || []).forEach((item) => {
    if (!item || !item.key) {
      return;
    }
    remoteMetricMap[item.key] = item;
  });

  const metrics = (fallbackAnalysis.metrics || []).map((item) => {
    const remote = remoteMetricMap[item.key];
    if (!remote || typeof remote.score !== "number") {
      return item;
    }
    return {
      key: item.key,
      name: item.name,
      score: clamp(Math.round(remote.score), 0, 100),
    };
  });

  let overallScore = toNumber(remoteAnalysis.overallScore, NaN);
  if (Number.isNaN(overallScore)) {
    overallScore = metrics.reduce((sum, item) => sum + item.score, 0) / metrics.length;
  }
  if (Number.isNaN(overallScore)) {
    overallScore = toNumber(fallbackAnalysis.overallScore, 0);
  }
  overallScore = clamp(Math.round(overallScore), 0, 100);

  return {
    overallScore,
    summary: String(remoteAnalysis.summary || "").trim() || fallbackAnalysis.summary,
    metrics,
    tips: Array.isArray(remoteAnalysis.tips) && remoteAnalysis.tips.length
      ? remoteAnalysis.tips
      : fallbackAnalysis.tips,
    confidence: clamp(
      Math.round(
        toNumber(
          remoteAnalysis.confidence,
          fallbackAnalysis.confidence || overallScore
        )
      ),
      0,
      100
    ),
    phaseScores: Array.isArray(remoteAnalysis.phaseScores) && remoteAnalysis.phaseScores.length
      ? remoteAnalysis.phaseScores
      : fallbackAnalysis.phaseScores,
    strengths: Array.isArray(remoteAnalysis.strengths) && remoteAnalysis.strengths.length
      ? remoteAnalysis.strengths
      : fallbackAnalysis.strengths,
    weaknesses: Array.isArray(remoteAnalysis.weaknesses) && remoteAnalysis.weaknesses.length
      ? remoteAnalysis.weaknesses
      : fallbackAnalysis.weaknesses,
    riskAlerts: Array.isArray(remoteAnalysis.riskAlerts) && remoteAnalysis.riskAlerts.length
      ? remoteAnalysis.riskAlerts
      : fallbackAnalysis.riskAlerts,
    trainingPlan: Array.isArray(remoteAnalysis.trainingPlan) && remoteAnalysis.trainingPlan.length
      ? remoteAnalysis.trainingPlan
      : fallbackAnalysis.trainingPlan,
    videoQuality: remoteAnalysis.videoQuality && typeof remoteAnalysis.videoQuality === "object"
      ? remoteAnalysis.videoQuality
      : fallbackAnalysis.videoQuality,
    noteEcho: String(remoteAnalysis.noteEcho || "").trim() || fallbackAnalysis.noteEcho,
    generatedAt: remoteAnalysis.generatedAt || new Date().toISOString(),
  };
};

const callRemoteFunctionInference = async (config, payload) => {
  if (!config.functionName) {
    return { analysis: null, error: "api_function_not_configured" };
  }

  const resp = await cloud.callFunction({
    name: config.functionName,
    data: {
      scene: "inline_skating_action_analysis",
      version: "v1",
      input: payload,
    },
  });

  const raw = resp && typeof resp === "object" && resp.result
    ? resp.result
    : resp;
  const analysis = normalizeApiAnalysis(raw);
  if (!analysis) {
    return { analysis: null, error: "api_invalid_result" };
  }

  return { analysis, error: "" };
};

const callRemoteInference = async (config, payload) => {
  if (!config.enabled) {
    return { analysis: null, error: "api_disabled" };
  }
  if (!config.url && config.functionName) {
    return callRemoteFunctionInference(config, payload);
  }
  if (!config.url) {
    return { analysis: null, error: "api_url_or_function_not_configured" };
  }

  const headers = {};
  if (config.token) {
    headers.Authorization = `Bearer ${config.token}`;
  }

  const response = await requestJson({
    url: config.url,
    method: "POST",
    headers,
    timeoutMs: config.timeoutMs,
    body: {
      scene: "inline_skating_action_analysis",
      version: "v1",
      input: payload,
    },
  });

  if (response.statusCode < 200 || response.statusCode >= 300) {
    return { analysis: null, error: `api_http_${response.statusCode}` };
  }

  const analysis = normalizeApiAnalysis(response.data);
  if (!analysis) {
    return { analysis: null, error: "api_invalid_result" };
  }
  return { analysis, error: "" };
};

const saveAnalysisRecord = async ({ userId, openid, fileID, actionType, note, videoInfo, analysis, inferenceMode, apiError }) => {
  try {
    const res = await db.collection(RECORD_COLLECTION).add({
      data: {
        userId: String(userId || ""),
        openid: String(openid || ""),
        fileID: String(fileID || ""),
        actionType: String(actionType || ""),
        note: String(note || ""),
        videoInfo: videoInfo && typeof videoInfo === "object" ? videoInfo : {},
        analysis,
        inferenceMode: String(inferenceMode || "local_rule"),
        apiError: String(apiError || ""),
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });
    return res && res._id ? res._id : "";
  } catch (e) {
    return "";
  }
};

exports.main = async (event) => {
  try {
    if (!event || event.type !== "analyze") {
      return {
        success: false,
        message: "unsupported_type",
      };
    }

    const fileID = String(event.fileID || "").trim();
    const actionType = String(event.actionType || "").trim();
    const note = String(event.note || "").trim();
    const videoInfo = event.videoInfo && typeof event.videoInfo === "object"
      ? event.videoInfo
      : {};

    if (!fileID) {
      return {
        success: false,
        message: "file_id_required",
      };
    }

    const fallbackAnalysis = buildAnalysis({
      fileID,
      actionType,
      note,
      videoInfo,
    });
    const remoteConfig = getRemoteConfig();
    let inferenceMode = "local_rule";
    let apiError = "";
    let analysis = fallbackAnalysis;

    try {
      const remoteResult = await callRemoteInference(remoteConfig, {
        fileID,
        actionType,
        note,
        videoInfo,
      });
      if (remoteResult && remoteResult.analysis) {
        analysis = mergeAnalysis(remoteResult.analysis, fallbackAnalysis);
        inferenceMode = "api_keypoint";
      } else {
        apiError = remoteResult && remoteResult.error ? remoteResult.error : "api_unavailable";
        inferenceMode = "local_fallback";
      }
    } catch (e) {
      apiError = e && e.message ? e.message : "api_request_failed";
      inferenceMode = "local_fallback";
    }

    const wxContext = cloud.getWXContext();
    const openid = wxContext && wxContext.OPENID ? String(wxContext.OPENID) : "";
    const recordId = await saveAnalysisRecord({
      userId: String(event.userId || ""),
      openid,
      fileID,
      actionType,
      note,
      videoInfo,
      analysis,
      inferenceMode,
      apiError,
    });

    return {
      success: true,
      analysis,
      recordId,
      inferenceMode,
      apiError,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "analyze_failed",
      errMsg: e,
    };
  }
};
