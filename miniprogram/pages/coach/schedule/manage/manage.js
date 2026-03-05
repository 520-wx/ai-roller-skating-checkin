const DEFAULT_TITLE = "\u8f6e\u6ed1\u8bad\u7ec3\u8bfe\u7a0b";
const DEFAULT_WEEKLY_TEMPLATE = [
  { weekday: 2, startTime: "18:50", endTime: "20:30" },
  { weekday: 4, startTime: "18:50", endTime: "20:30" },
  { weekday: 5, startTime: "18:50", endTime: "20:30" },
  { weekday: 6, startTime: "10:00", endTime: "11:30" },
  { weekday: 6, startTime: "18:50", endTime: "20:30" },
  { weekday: 7, startTime: "15:00", endTime: "16:30" },
  { weekday: 7, startTime: "18:50", endTime: "20:30" },
];

const CREATE_ERROR_TEXT = {
  date_required: "\u8bf7\u5148\u9009\u62e9\u65e5\u671f",
  time_required: "\u8bf7\u5b8c\u6574\u9009\u62e9\u65f6\u95f4",
  invalid_time_range: "\u7ed3\u675f\u65f6\u95f4\u9700\u5927\u4e8e\u5f00\u59cb\u65f6\u95f4",
  slot_conflict: "\u8be5\u65f6\u95f4\u6bb5\u5df2\u6709\u5176\u4ed6\u8bfe\u8868",
  permission_denied: "\u4ec5\u6559\u7ec3\u53ef\u53d1\u5e03\u8bfe\u8868",
};

const LOAD_ERROR_TEXT = {
  permission_denied: "\u4ec5\u6559\u7ec3\u53ef\u67e5\u770b\u8bfe\u8868",
};

Page({
  data: {
    form: {
      date: "",
      startTime: "",
      endTime: "",
      title: DEFAULT_TITLE,
      notes: "",
    },
    creating: false,
    generatingWeekly: false,
    loading: false,
    loadError: "",
    slots: [],
  },

  onLoad() {
    if (!this.guardCoachAccess()) {
      return;
    }
    this.setTodayDate();
    this.loadSlots();
  },

  onShow() {
    if (!this.guardCoachAccess()) {
      return;
    }
    this.loadSlots();
  },

  isCoachOrAdmin() {
    const localUserInfo = wx.getStorageSync("userInfo") || {};
    const roleList = [
      wx.getStorageSync("accountRole"),
      wx.getStorageSync("userRole"),
      localUserInfo.role,
    ];
    return roleList.some((role) => {
      const raw = String(role || "").trim().toLowerCase();
      return raw === "coach" || raw === "admin";
    });
  },

  guardCoachAccess() {
    if (this.isCoachOrAdmin()) {
      return true;
    }
    wx.showToast({ title: "学生端不能制作课表", icon: "none" });
    setTimeout(() => {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack({ delta: 1 });
        return;
      }
      wx.switchTab({ url: "/pages/student/index/index" });
    }, 280);
    return false;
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

  setTodayDate() {
    if (this.data.form.date) {
      return;
    }
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const today = `${now.getFullYear()}-${month}-${day}`;
    this.setData({
      "form.date": today,
    });
  },

  getLocalCoachId() {
    const userInfo = wx.getStorageSync("userInfo") || {};
    return String(userInfo.id || userInfo._id || "").trim();
  },

  onDateChange(e) {
    this.setData({
      "form.date": String(e && e.detail ? e.detail.value : "").trim(),
    });
  },

  onStartTimeChange(e) {
    this.setData({
      "form.startTime": String(e && e.detail ? e.detail.value : "").trim(),
    });
  },

  onEndTimeChange(e) {
    this.setData({
      "form.endTime": String(e && e.detail ? e.detail.value : "").trim(),
    });
  },

  onTitleInput(e) {
    this.setData({
      "form.title": String(e && e.detail ? e.detail.value : "").slice(0, 40),
    });
  },

  onNotesInput(e) {
    this.setData({
      "form.notes": String(e && e.detail ? e.detail.value : "").slice(0, 300),
    });
  },

  buildCreatePayload() {
    const form = this.data.form || {};
    return {
      coachId: this.getLocalCoachId(),
      date: String(form.date || "").trim(),
      startTime: String(form.startTime || "").trim(),
      endTime: String(form.endTime || "").trim(),
      title: DEFAULT_TITLE,
      maxStudents: 0,
      notes: String(form.notes || "").trim(),
    };
  },

  buildWeeklyTemplatePayload() {
    const form = this.data.form || {};
    const title = DEFAULT_TITLE;
    const notes = String(form.notes || "").trim();
    return DEFAULT_WEEKLY_TEMPLATE.map((item) => ({
      ...item,
      title,
      notes,
      maxStudents: 0,
    }));
  },

  onCreateSlot() {
    if (!this.guardCoachAccess()) {
      return;
    }
    if (this.data.creating) {
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: "\u5f53\u524d\u4e0d\u652f\u6301\u4e91\u5f00\u53d1", icon: "none" });
      return;
    }

    const payload = this.buildCreatePayload();
    if (!payload.date) {
      wx.showToast({ title: CREATE_ERROR_TEXT.date_required, icon: "none" });
      return;
    }
    if (!payload.startTime || !payload.endTime) {
      wx.showToast({ title: CREATE_ERROR_TEXT.time_required, icon: "none" });
      return;
    }

    this.setData({ creating: true });
    wx.showLoading({ title: "\u53d1\u5e03\u4e2d...", mask: true });

    wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "createScheduleSlot",
          ...payload,
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(String(result.message || "create_schedule_slot_failed"));
        }

        wx.showToast({ title: "\u8bfe\u8868\u53d1\u5e03\u6210\u529f", icon: "success" });
        this.setData({
          "form.startTime": "",
          "form.endTime": "",
          "form.notes": "",
          "form.title": DEFAULT_TITLE,
        });
        this.loadSlots();
      })
      .catch((error) => {
        const msg = String((error && error.message) || "");
        wx.showToast({
          title: CREATE_ERROR_TEXT[msg] || "\u53d1\u5e03\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5",
          icon: "none",
        });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ creating: false });
      });
  },

  onGenerateWeeklySlots() {
    if (!this.guardCoachAccess()) {
      return;
    }
    if (this.data.generatingWeekly || this.data.creating) {
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: "\u5f53\u524d\u4e0d\u652f\u6301\u4e91\u5f00\u53d1", icon: "none" });
      return;
    }

    const template = this.buildWeeklyTemplatePayload();
    wx.showModal({
      title: "\u4e00\u952e\u751f\u6210",
      content: "\u5c06\u6309\u56fa\u5b9a\u6a21\u677f\u751f\u6210\u672c\u5468\u8bfe\u8868\uff0c\u91cd\u590d\u65f6\u95f4\u4f1a\u81ea\u52a8\u8df3\u8fc7\u3002",
      success: (modalRes) => {
        if (!modalRes.confirm) {
          return;
        }

        this.setData({ generatingWeekly: true });
        wx.showLoading({ title: "\u751f\u6210\u4e2d...", mask: true });

        wx.cloud
          .callFunction({
            name: "quickstartFunctions",
            data: {
              type: "createWeeklyScheduleSlots",
              coachId: this.getLocalCoachId(),
              template,
            },
          })
          .then((res) => {
            const result = res && res.result ? res.result : {};
            if (!result.success) {
              throw new Error(String(result.message || "create_weekly_schedule_slots_failed"));
            }
            const createdCount = Number(result.createdCount || 0);
            const skippedCount = Number(result.skippedCount || 0);
            wx.showModal({
              title: "\u751f\u6210\u7ed3\u679c",
              content: `\u65b0\u589e ${createdCount} \u8282\uff0c\u8df3\u8fc7 ${skippedCount} \u8282`,
              showCancel: false,
            });
            this.loadSlots();
          })
          .catch((error) => {
            const msg = String((error && error.message) || "");
            if (msg.includes("permission_denied")) {
              wx.showToast({ title: "\u4ec5\u6559\u7ec3\u53ef\u751f\u6210\u8bfe\u8868", icon: "none" });
              return;
            }
            wx.showToast({ title: "\u751f\u6210\u5931\u8d25", icon: "none" });
          })
          .finally(() => {
            wx.hideLoading();
            this.setData({ generatingWeekly: false });
          });
      },
    });
  },

  loadSlots() {
    if (!this.guardCoachAccess()) {
      return Promise.resolve();
    }
    if (!this.initCloud()) {
      this.setData({
        slots: [],
        loadError: "\u5f53\u524d\u4e0d\u652f\u6301\u4e91\u5f00\u53d1",
      });
      return Promise.resolve();
    }

    this.setData({
      loading: true,
      loadError: "",
    });

    return wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "listCoachScheduleSlots",
          coachId: this.getLocalCoachId(),
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(String(result.message || "list_coach_schedule_slots_failed"));
        }
        const slots = Array.isArray(result.slots) ? result.slots : [];
        this.setData({
          slots: slots.map((item) => this.mapSlot(item)),
        });
      })
      .catch((error) => {
        const msg = String((error && error.message) || "");
        this.setData({
          slots: [],
          loadError: LOAD_ERROR_TEXT[msg] || "\u52a0\u8f7d\u8bfe\u8868\u5931\u8d25",
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  mapSlot(item) {
    const safe = item || {};
    const status = String(safe.status || "open").toLowerCase();
    let statusText = "\u5df2\u5f00\u653e";
    let statusClass = "open";
    if (status === "cancelled") {
      statusText = "\u5df2\u53d6\u6d88";
      statusClass = "cancelled";
    } else if (status === "closed") {
      statusText = "\u5df2\u7ed3\u675f";
      statusClass = "closed";
    }
    return {
      id: String(safe.id || safe._id || "").trim(),
      title: DEFAULT_TITLE,
      date: String(safe.date || ""),
      startTime: String(safe.startTime || ""),
      endTime: String(safe.endTime || ""),
      notes: String(safe.notes || ""),
      bookedCount: Number(safe.bookedCount || 0),
      statusText,
      statusClass,
      canCancel: status === "open",
    };
  },

  onCancelSlot(e) {
    if (!this.guardCoachAccess()) {
      return;
    }
    const slotId = String(e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.id : "").trim();
    if (!slotId) {
      return;
    }
    wx.showModal({
      title: "\u786e\u8ba4\u53d6\u6d88",
      content: "\u53d6\u6d88\u540e\uff0c\u5df2\u7ea6\u5b66\u751f\u4f1a\u6536\u5230\u901a\u77e5\u3002",
      success: (modalRes) => {
        if (!modalRes.confirm) {
          return;
        }
        wx.showLoading({ title: "\u53d6\u6d88\u4e2d...", mask: true });
        wx.cloud
          .callFunction({
            name: "quickstartFunctions",
            data: {
              type: "cancelScheduleSlot",
              slotId,
            },
          })
          .then((res) => {
            const result = res && res.result ? res.result : {};
            if (!result.success) {
              throw new Error(String(result.message || "cancel_schedule_slot_failed"));
            }
            wx.showToast({ title: "\u5df2\u53d6\u6d88", icon: "success" });
            this.loadSlots();
          })
          .catch(() => {
            wx.showToast({ title: "\u53d6\u6d88\u5931\u8d25", icon: "none" });
          })
          .finally(() => {
            wx.hideLoading();
          });
      },
    });
  },
});
