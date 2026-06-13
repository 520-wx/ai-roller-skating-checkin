const cloud = require("wx-server-sdk");
const http = require("http");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const PREDICT_URL = "http://82.156.18.205:5002/predict-json";
const REQUEST_TIMEOUT_MS = 60000;

function httpPost(url, body, timeoutMs = REQUEST_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const data = JSON.stringify(body);

    console.log(`\n\n========== HTTP POST ${url} ==========`);
    console.log(`请求体 JSON 长度: ${Buffer.byteLength(data)} 字节`);
    console.log(`请求体前 200 字符: ${data.substring(0, 200)}...`);

    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port || 80,
      path: urlObj.pathname + urlObj.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data),
      },
      timeout: timeoutMs,
    };

    console.log("请求 options:", JSON.stringify(options, null, 2));

    const req = http.request(options, (res) => {
      console.log(`HTTP 响应状态码: ${res.statusCode}`);
      console.log("HTTP 响应 headers:", JSON.stringify(res.headers, null, 2));

      let chunks = [];
      res.on("data", (chunk) => {
        chunks.push(chunk);
      });
      res.on("end", () => {
        try {
          const raw = Buffer.concat(chunks).toString("utf-8");
          console.log(`HTTP 响应原始内容 (前 500 字符): ${raw.substring(0, 500)}${raw.length > 500 ? '...(共 ' + raw.length + ' 字符)' : ''}`);
          const json = JSON.parse(raw);
          console.log("HTTP 响应解析后 JSON:", JSON.stringify(json, null, 2));
          resolve({ statusCode: res.statusCode, headers: res.headers, body: json, rawString: raw });
        } catch (e) {
          console.error("HTTP 响应 JSON 解析失败:", e.message, "\n原始内容为:", raw);
          reject(new Error(`解析响应失败: ${e.message} | 原始内容前200字符: ${String(raw || '').substring(0, 200)}`));
        }
      });
      res.on("error", (err) => {
        console.error("HTTP 响应 error 事件:", err.code, err.message);
        reject(err);
      });
      res.on("timeout", () => {
        console.error("HTTP 响应 timeout 事件");
        reject(new Error("SOCKET_TIMEOUT"));
      });
    });

    req.on("error", (err) => {
      console.error("HTTP 请求 error 事件:", err.code, err.message, err.stack);
      reject(err);
    });
    req.on("timeout", () => {
      console.error("HTTP 请求 timeout 事件, 主动 destroy");
      req.destroy();
      reject(new Error("REQUEST_TIMEOUT"));
    });

    req.write(data);
    req.end();
    console.log("HTTP 请求已发送\n");
  });
}

exports.main = async (event, context) => {
  const { frames, sessionId, actionType } = event;

  console.log(`\n\n========== 云函数 predictAnalysis 入口 ==========`);
  console.log(`event keys: ${Object.keys(event).join(', ')}`);
  console.log(`frames: Array.isArray=${Array.isArray(frames)}, length=${Array.isArray(frames) ? frames.length : 'N/A'}`);

  if (Array.isArray(frames) && frames.length > 0) {
    console.log("frames[0] 完整结构:", JSON.stringify(frames[0], null, 2));
    if (frames.length > 1) {
      console.log(`frames[${frames.length-1}]:`, JSON.stringify(frames[frames.length-1]));
    }
  }

  if (!Array.isArray(frames) || frames.length === 0) {
    console.log("错误: frames 不是数组或为空");
    return {
      success: false,
      message: "缺少帧数据",
    };
  }

  const requestBody = { frames };
  console.log(`\n组装最终请求体 key 为 'frames'，包含 ${requestBody.frames.length} 帧\n`);

  try {
    const response = await httpPost(PREDICT_URL, requestBody);

    if (response.statusCode !== 200) {
      console.log(`错误: HTTP 状态码非 200: ${response.statusCode}`);
      return {
        success: false,
        message: `服务器返回异常状态码: ${response.statusCode}`,
      };
    }

    console.log("\n========== 请求成功 ==========\n");
    return {
      success: true,
      data: response.body.data || response.body,
    };
  } catch (error) {
    console.error("\n========== 云函数捕获异常 ==========\n");
    console.error("异常类型:", error.constructor.name);
    console.error("异常 code:", error.code);
    console.error("异常 message:", error.message);
    console.error("异常 stack:", error.stack);
    const errMsg = error.message || "未知网络错误";
    return {
      success: false,
      message: errMsg,
    };
  }
};
