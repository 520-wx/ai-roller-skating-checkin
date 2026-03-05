Page({
  data: {
    reports: [],
    loading: false,
    loadError: "",
  },

  onLoad() {
    this.loadReports();
  },

  onShow() {
    this.loadReports();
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

  normalizeDate(value) {
    if (!value) {
      return "-";
    }

    let dateObj = null;
    if (typeof value === "string") {
      dateObj = new Date(value);
    } else if (value instanceof Date) {
      dateObj = value;
    } else if (value && typeof value.toDate === "function") {
      dateObj = value.toDate();
    } else if (value && typeof value._seconds === "number") {
      dateObj = new Date(value._seconds * 1000);
    } else {
      dateObj = new Date(value);
    }

    if (!dateObj || Number.isNaN(dateObj.getTime())) {
      return "-";
    }

    const pad = (num) => String(num).padStart(2, "0");
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
  },

  normalizeReport(item) {
    const safe = item || {};
    const studentFlowerCount = Number(safe.studentFlowerCount || 0);
    return {
      id: safe.id || safe._id || "",
      title: String(safe.title || "训练总反馈"),
      contentPreview: String(safe.contentPreview || ""),
      coachName: String(safe.coachName || "教练"),
      createdDate: this.normalizeDate(safe.createdAt || safe.updatedAt),
      studentCount: Number(safe.studentCount || 0),
      studentFlowerCount,
      flowerText: `🌸${studentFlowerCount}`,
    };
  },

  loadReports() {
    if (!this.initCloud()) {
      this.setData({
        reports: [],
        loadError: "当前基础库不支持云开发",
      });
      return;
    }

    this.setData({
      loading: true,
      loadError: "",
    });

    wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "listStudentTrainingReports",
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(result.message || "list_student_training_reports_failed");
        }

        const reports = Array.isArray(result.reports) ? result.reports : [];
        this.setData({
          reports: reports.map((item) => this.normalizeReport(item)),
        });
      })
      .catch((error) => {
        console.error("load student reports failed:", error);
        this.setData({
          reports: [],
          loadError: "加载训练报告失败",
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },
});
