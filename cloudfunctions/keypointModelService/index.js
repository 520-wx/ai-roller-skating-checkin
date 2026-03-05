const cloud = require("wx-server-sdk");
const http = require("http");
const https = require("https");
const { URL } = require("url");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const clamp = (num, min, max) => Math.max(min, Math.min(max, num));

const toNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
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

const parseRootPayload = (event) => {
  if (!event || typeof event !== "object") return {};
  if (event.body) {
    if (typeof event.body === "string") {
      try {
        return JSON.parse(event.body);
      } catch (e) {
        return {};
      }
    }
    if (typeof event.body === "object") return event.body;
  }
  return event;
};

const requestJson = ({ url, method = "POST", headers = {}, body, timeoutMs = 20000 }) =>
  new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      reject(new Error("invalid_upstream_url"));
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
            reject(new Error("upstream_invalid_json"));
            return;
          }
          resolve({ statusCode: Number(res.statusCode || 0), data });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("upstream_timeout"));
    });
    req.on("error", (err) => reject(err));
    req.write(payload);
    req.end();
  });

const resolveVideoTempUrl = async (fileID) => {
  const safeFileId = String(fileID || "").trim();
  if (!safeFileId) return "";
  const res = await cloud.getTempFileURL({ fileList: [safeFileId] });
  const list = res && Array.isArray(res.fileList) ? res.fileList : [];
  const item = list[0] || {};
  return String(item.tempFileURL || item.download_url || "").trim();
};

const buildStubAnalysis = ({ fileID, actionType, note }) => {
  const seed = hashText(`${fileID}|${actionType}|${note}`);
  const metrics = [
    { key: "balance", name: "\u91cd\u5fc3\u5e73\u8861", base: 76 },
    { key: "stability", name: "\u52a8\u4f5c\u7a33\u5b9a", base: 75 },
    { key: "posture", name: "\u59ff\u6001\u63a7\u5236", base: 77 },
    { key: "legDrive", name: "\u8e6c\u4f38\u53d1\u529b", base: 74 },
    { key: "rhythm", name: "\u8282\u594f\u8fde\u8d2f", base: 76 },
  ].map((item, index) => ({
    key: item.key,
    name: item.name,
    score: clamp(Math.round(item.base + buildNoise(seed, index) * 7), 50, 98),
  }));

  const overallScore = Math.round(metrics.reduce((sum, item) => sum + item.score, 0) / metrics.length);
  const noteText = String(note || "").trim();
  return {
    overallScore,
    metrics,
    summary: "\u52a8\u4f5c\u5206\u6790\u5b8c\u6210\uff0c\u4e0b\u9762\u662f\u7ed3\u679c\u5206\u6790\u3002",
    tips: [
      "\u7ee7\u7eed\u4fdd\u6301\u89c6\u9891\u62cd\u6444\u89d2\u5ea6\u7a33\u5b9a\uff0c\u63d0\u9ad8\u5173\u952e\u70b9\u53ef\u8bc6\u522b\u7387\u3002",
    ],
    noteEcho: noteText
      ? `\u5df2\u6536\u5230\u5907\u6ce8\uff1a\u300c${noteText.slice(0, 30)}${noteText.length > 30 ? "..." : ""}\u300d`
      : "\u672a\u63d0\u4f9b\u5907\u6ce8",
    generatedAt: new Date().toISOString(),
  };
};

const getConfig = () => {
  const upstreamURL = String(process.env.UPSTREAM_KEYPOINT_URL || "").trim();
  const upstreamToken = String(process.env.UPSTREAM_KEYPOINT_TOKEN || "").trim();
  const timeoutMs = Math.max(3000, toNumber(process.env.UPSTREAM_TIMEOUT_MS, 20000));
  const stubOnErrorRaw = String(process.env.STUB_ON_ERROR || "true").trim().toLowerCase();
  const stubOnError = stubOnErrorRaw !== "false";
  return { upstreamURL, upstreamToken, timeoutMs, stubOnError };
};

exports.main = async (event = {}) => {
  const root = parseRootPayload(event);
  const input = root.input && typeof root.input === "object" ? root.input : root;

  const fileID = String(input.fileID || "").trim();
  const actionType = String(input.actionType || "\u57fa\u7840\u6ed1\u884c").trim() || "\u57fa\u7840\u6ed1\u884c";
  const note = String(input.note || "").trim();
  const videoInfo = input.videoInfo && typeof input.videoInfo === "object" ? input.videoInfo : {};
  const inputVideoURL = String(input.videoURL || "").trim();

  const config = getConfig();
  const videoURL = inputVideoURL || await resolveVideoTempUrl(fileID);
  const payload = {
    scene: "inline_skating_action_analysis",
    input: {
      fileID,
      actionType,
      note,
      videoInfo,
      videoURL,
    },
  };

  if (config.upstreamURL) {
    try {
      const headers = {};
      if (config.upstreamToken) {
        headers.Authorization = config.upstreamToken.startsWith("Bearer ")
          ? config.upstreamToken
          : `Bearer ${config.upstreamToken}`;
      }

      const response = await requestJson({
        url: config.upstreamURL,
        method: "POST",
        headers,
        timeoutMs: config.timeoutMs,
        body: payload,
      });

      if (response.statusCode >= 200 && response.statusCode < 300) {
        const data = response.data && typeof response.data === "object" ? response.data : {};
        return {
          success: true,
          provider: "keypointModelService_upstream",
          ...data,
        };
      }

      if (!config.stubOnError) {
        return {
          success: false,
          error: `upstream_http_${response.statusCode}`,
        };
      }
    } catch (err) {
      if (!config.stubOnError) {
        return {
          success: false,
          error: err && err.message ? String(err.message) : "upstream_failed",
        };
      }
    }
  }

  return {
    success: true,
    provider: "keypointModelService_stub",
    warning: config.upstreamURL
      ? "upstream_failed_fallback_stub"
      : "upstream_not_configured_stub",
    analysis: buildStubAnalysis({ fileID, actionType, note }),
  };
};
