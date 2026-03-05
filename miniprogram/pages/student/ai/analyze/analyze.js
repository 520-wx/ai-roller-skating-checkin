const ACTION_TYPE_OPTIONS = [
  "\u57fa\u7840\u6ed1\u884c",
  "\u86c7\u5f62\u7ed5\u6869",
  "\u5355\u811a\u6ed1\u884c",
  "\u5239\u8f66\u63a7\u5236",
  "\u4ea4\u53c9\u6b65",
];

const I18N = {
  actionType: "\u52a8\u4f5c\u7c7b\u578b",
  actionVideo: "\u52a8\u4f5c\u89c6\u9891",
  chooseVideo: "\u9009\u62e9\u89c6\u9891",
  duration: "\u65f6\u957f",
  size: "\u5927\u5c0f",
  trainingNote: "\u8bad\u7ec3\u5907\u6ce8\uff08\u53ef\u9009\uff09",
  notePlaceholder: "\u4f8b\u5982\uff1a\u86c7\u5f62\u7ed5\u6869\u5de6\u8f6c\u65f6\u91cd\u5fc3\u4e0d\u592a\u7a33",
  analyzing: "\u5206\u6790\u4e2d...",
  runAnalysis: "\u5f00\u59cb AI \u5206\u6790",
  analysisResult: "\u5206\u6790\u7ed3\u679c",
  overallScore: "\u7efc\u5408\u8bc4\u5206",
  phaseScores: "\u9636\u6bb5\u5206\u6790",
  strengths: "\u52a8\u4f5c\u4f18\u52bf",
  weaknesses: "\u5f85\u63d0\u5347\u9879",
  riskAlerts: "\u98ce\u9669\u63d0\u793a",
  trainingPlan: "\u4e09\u65e5\u8bad\u7ec3\u8ba1\u5212",
  videoQuality: "\u89c6\u9891\u8d28\u91cf",
  scoreText: "\u8bc4\u5206",
  suggestions: "\u6539\u8fdb\u5efa\u8bae",
};

const formatDuration = (duration) => {
  const sec = Math.max(0, Number(duration) || 0);
  return `${sec.toFixed(1)}\u79d2`;
};

const formatSize = (size) => {
  const value = Math.max(0, Number(size) || 0);
  if (!value) {
    return "0KB";
  }
  const mb = value / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(2)}MB`;
  }
  return `${(value / 1024).toFixed(1)}KB`;
};

const normalizeStringList = (value, limit = 6) =>
  Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, limit)
    : [];

const normalizeDetailItems = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        key: String(item && item.key ? item.key : ""),
        name: String(item && item.name ? item.name : ""),
        score: Math.max(0, Math.min(100, Number(item && item.score) || 0)),
        note: String(item && item.note ? item.note : ""),
      }))
      .filter((item) => item.name)
      .slice(0, 4)
    : [];

const normalizePhaseScores = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        key: String(item && item.key ? item.key : ""),
        name: String(item && item.name ? item.name : ""),
        score: Math.max(0, Math.min(100, Number(item && item.score) || 0)),
        comment: String(item && item.comment ? item.comment : ""),
      }))
      .filter((item) => item.name)
      .slice(0, 4)
    : [];

const normalizeTrainingPlan = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        day: String(item && item.day ? item.day : ""),
        focus: String(item && item.focus ? item.focus : ""),
        duration: String(item && item.duration ? item.duration : ""),
        tasks: normalizeStringList(item && item.tasks, 5),
      }))
      .filter((item) => item.day || item.focus || item.tasks.length)
      .slice(0, 5)
    : [];

const pickTopAndLowMetrics = (metrics) => {
  const sorted = [...metrics].sort((a, b) => b.score - a.score);
  const strengths = sorted.slice(0, 2).map((item) => ({
    key: item.key,
    name: item.name,
    score: item.score,
    note: `\u300c${item.name}\u300d\u8868\u73b0\u8f83\u597d\uff0c\u53ef\u7ee7\u7eed\u7ec6\u5316\u96be\u5ea6\u3002`,
  }));
  const weaknesses = sorted.slice(-2).reverse().map((item) => ({
    key: item.key,
    name: item.name,
    score: item.score,
    note: `\u300c${item.name}\u300d\u5efa\u8bae\u52a0\u5927\u5206\u89e3\u7ec3\u4e60\u6bd4\u4f8b\u3002`,
  }));
  return { strengths, weaknesses };
};

const normalizeAnalysisResult = (raw, inferenceMode) => {
  const metrics = Array.isArray(raw && raw.metrics) ? raw.metrics : [];
  const tips = Array.isArray(raw && raw.tips) ? raw.tips : [];
  const overallScore = Number(raw && raw.overallScore) || 0;

  let riskLevelClass = "middle";
  let riskLevelText = "\u4e2d\u7b49\u98ce\u9669";
  if (overallScore >= 80) {
    riskLevelClass = "good";
    riskLevelText = "\u52a8\u4f5c\u826f\u597d";
  } else if (overallScore < 60) {
    riskLevelClass = "high";
    riskLevelText = "\u9700\u8981\u91cd\u70b9\u7ea0\u6b63";
  }

  const baseMetrics = metrics.map((item) => ({
    key: String(item.key || ""),
    name: String(item.name || ""),
    score: Math.max(0, Math.min(100, Number(item.score) || 0)),
  }));
  const detailGroups = pickTopAndLowMetrics(baseMetrics);
  const strengths = normalizeDetailItems(raw && raw.strengths);
  const weaknesses = normalizeDetailItems(raw && raw.weaknesses);
  const phaseScores = normalizePhaseScores(raw && raw.phaseScores);
  const riskAlerts = normalizeStringList(raw && raw.riskAlerts, 5);
  const trainingPlan = normalizeTrainingPlan(raw && raw.trainingPlan);
  const rawVideoQuality = raw && raw.videoQuality && typeof raw.videoQuality === "object"
    ? raw.videoQuality
    : {};
  const videoQualityScore = Math.max(0, Math.min(100, Number(rawVideoQuality.score) || 0));

  // 处理summary字段，移除占位文字
  let processedSummary = String((raw && raw.summary) || "");
  if (processedSummary.includes("keypointModelService") || processedSummary.includes("占位")) {
    processedSummary = "\u52a8\u4f5c\u5206\u6790\u5b8c\u6210\uff0c\u4e0b\u9762\u662f\u7ed3\u679c\u5206\u6790\u3002";
  }

  // 处理tips数组，去掉第二条建议
  let processedTips = tips.length ? tips : ["\u6570\u636e\u4e0d\u8db3\uff0c\u8bf7\u91cd\u65b0\u62cd\u6444\u66f4\u6e05\u6670\u4e14\u66f4\u5b8c\u6574\u7684\u52a8\u4f5c\u89c6\u9891\u3002"];
  if (processedTips.length > 1) {
    processedTips = processedTips.filter((_, index) => index !== 1);
  }

  // 过滤掉包含占位信息的tips
  processedTips = processedTips.filter(tip => 
    !tip.includes("keypointModelService") && 
    !tip.includes("UPSTREAM_KEYPOINT_URL") && 
    !tip.includes("占位")
  );

  return {
    overallScore,
    summary: processedSummary,
    noteEcho: String((raw && raw.noteEcho) || ""),

    metrics: baseMetrics,
    phaseScores,
    strengths: strengths.length ? strengths : detailGroups.strengths,
    weaknesses: weaknesses.length ? weaknesses : detailGroups.weaknesses,
    riskAlerts,
    trainingPlan,
    videoQuality: {
      score: videoQualityScore,
      issues: normalizeStringList(rawVideoQuality.issues, 4),
      recommendation: String(rawVideoQuality.recommendation || ""),
    },
    tips: processedTips,
    riskLevelClass,
    riskLevelText
  };
};

const mapAnalyzeErrorText = (msg) => {
  const text = String(msg || "").toLowerCase();
  if (!text) return "分析失败，请稍后重试";
  if (text.includes("video_required")) return "请先选择视频";
  if (text.includes("upload")) return "视频上传失败";
  if (text.includes("unsupported_type")) return "云函数参数错误";
  if (text.includes("file_id_required")) return "视频文件ID缺失";
  if (text.includes("function not found") || text.includes("functionname") || text.includes("function name")) {
    return "云函数未部署，请先部署 skateActionAnalyze";
  }
  if (text.includes("timeout")) return "云函数超时，请稍后重试";
  if (text.includes("network")) return "网络异常，请检查网络后重试";
  if (text.includes("permission")) return "权限不足，请检查云环境权限";
  return "分析失败，请稍后重试";
};

Page({
  data: {
    actionTypeOptions: ACTION_TYPE_OPTIONS,
    i18n: I18N,
    actionTypeIndex: 0,
    note: "",
    videoPath: "",
    videoCloudFileId: "",
    videoInfo: {
      duration: 0,
      size: 0,
      width: 0,
      height: 0,
      durationText: "",
      sizeText: "",
    },
    analyzing: false,
    analysisResult: null,
  },

  onLoad(options) {
    const sourceOptions = options || {};
    const fileID = this.decodeQueryValue(sourceOptions.fileID);
    const videoUrl = this.decodeQueryValue(sourceOptions.videoUrl);
    const normalizedFileID = fileID.startsWith("cloud://") ? fileID : "";
    const normalizedVideoPath = this.isLocalVideoPath(videoUrl) ? videoUrl : "";
    if (!normalizedFileID && !normalizedVideoPath) {
      return;
    }
    this.setData({
      videoCloudFileId: normalizedFileID,
      videoPath: normalizedVideoPath,
      analysisResult: null,
    });
  },

  decodeQueryValue(value) {
    const raw = String(value || "").trim();
    if (!raw) {
      return "";
    }
    try {
      return decodeURIComponent(raw);
    } catch (e) {
      return raw;
    }
  },

  isLocalVideoPath(path) {
    const raw = String(path || "").trim().toLowerCase();
    if (!raw) {
      return false;
    }
    return raw.startsWith("wxfile://")
      || raw.startsWith("file://")
      || raw.startsWith("/")
      || /^[a-z]:\\/.test(raw);
  },

  onActionTypeChange(e) {
    const index = Number(e && e.detail && e.detail.value);
    if (Number.isNaN(index)) {
      return;
    }
    this.setData({ actionTypeIndex: index });
  },

  onNoteInput(e) {
    const value = e && e.detail ? e.detail.value : "";
    this.setData({ note: String(value || "") });
  },

  initCloud() {
    if (!wx.cloud) {
      return false;
    }
    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true,
    });
    return true;
  },

  chooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["video"],
      sourceType: ["camera", "album"],
      maxDuration: 45,
      success: (res) => {
        const file = res && Array.isArray(res.tempFiles) ? res.tempFiles[0] : null;
        if (!file || !file.tempFilePath) {
          wx.showToast({ title: "\u672a\u9009\u62e9\u89c6\u9891", icon: "none" });
          return;
        }
        const videoInfo = {
          duration: Number(file.duration) || 0,
          size: Number(file.size) || 0,
          width: Number(file.width) || 0,
          height: Number(file.height) || 0,
          durationText: formatDuration(file.duration),
          sizeText: formatSize(file.size),
        };
        this.setData({
          videoPath: file.tempFilePath,
          videoCloudFileId: "",
          videoInfo,
          analysisResult: null,
        });
      },
      fail: () => {
        wx.showToast({ title: "\u9009\u62e9\u89c6\u9891\u5931\u8d25", icon: "none" });
      },
    });
  },

  uploadVideoIfNeeded() {
    const { videoPath, videoCloudFileId } = this.data;
    if (videoCloudFileId) {
      return Promise.resolve(videoCloudFileId);
    }
    if (!videoPath) {
      return Promise.reject(new Error("video_required"));
    }

    const extMatch = String(videoPath).match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1] : "mp4";
    const cloudPath = `ai/skating/videos/${Date.now()}_${Math.floor(Math.random() * 100000)}.${ext}`;

    return wx.cloud
      .uploadFile({
        cloudPath,
        filePath: videoPath,
      })
      .then((res) => {
        const fileID = res && res.fileID ? res.fileID : "";
        if (!fileID) {
          throw new Error("upload_failed");
        }
        this.setData({ videoCloudFileId: fileID });
        return fileID;
      });
  },

  analyzeAction() {
    if (!this.initCloud()) {
      wx.showToast({ title: "\u5f53\u524d\u57fa\u7840\u5e93\u4e0d\u652f\u6301\u4e91\u5f00\u53d1", icon: "none" });
      return;
    }
    if (!this.data.videoPath && !this.data.videoCloudFileId) {
      wx.showToast({ title: "\u8bf7\u5148\u9009\u62e9\u89c6\u9891", icon: "none" });
      return;
    }

    this.setData({ analyzing: true });
    wx.showLoading({ title: "\u5206\u6790\u4e2d...", mask: true });

    const actionType = this.data.actionTypeOptions[this.data.actionTypeIndex] || ACTION_TYPE_OPTIONS[0];

    this.uploadVideoIfNeeded()
      .then((fileID) =>
        wx.cloud.callFunction({
          name: "skateActionAnalyze",
          data: {
            type: "analyze",
            fileID,
            actionType,
            note: this.data.note,
            videoInfo: this.data.videoInfo,
          },
        })
      )
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(result.message || result.errMsg || "analyze_failed");
        }
        const inferenceMode = String(result.inferenceMode || "local_rule");
        this.setData({
          analysisResult: normalizeAnalysisResult(result.analysis || {}, inferenceMode),
        });
        if (inferenceMode === "api_keypoint") {
          wx.showToast({ title: "\u6a21\u578b\u5206\u6790\u5b8c\u6210", icon: "success" });
          return;
        }
        wx.showToast({ title: "\u5df2\u56de\u9000\u5230\u672c\u5730\u5206\u6790", icon: "none" });
      })
      .catch((error) => {
        const msg = String((error && error.message) || "");
        console.error("AI分析失败详情:", error);
        wx.showToast({ title: mapAnalyzeErrorText(msg), icon: "none" });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ analyzing: false });
      });
  },
});
