const EVENT_COLLECTION = "activity_events";
const ACTIVITY_LOG_COLLECTION = "activities";
const { hasAdminAccessInStorage } = require("../../../../utils/permission");
const PRODUCT_CATEGORIES = [
  { key: "skates", label: "轮滑鞋" },
  { key: "protective", label: "护具" },
  { key: "helmet", label: "头盔" },
  { key: "clothes", label: "服饰" },
  { key: "parts", label: "配件" },
];

Page({
  data: {
    i18n: {
      titlePlaceholder: "\u8bf7\u8f93\u5165\u5546\u54c1\u6807\u9898",
      descPlaceholder: "\u8bf7\u8f93\u5165\u5546\u54c1\u63cf\u8ff0",
      imageLabel: "\u5546\u54c1\u56fe\u7247",
      addImage: "\u6dfb\u52a0\u56fe\u7247",
      replaceImage: "\u66f4\u6362\u56fe\u7247",
      removeImage: "\u79fb\u9664\u56fe\u7247",
      submitButton: "\u53d1\u5e03\u5546\u54c1",
      publishing: "\u53d1\u5e03\u4e2d...",
      labelTitle: "\u5546\u54c1\u6807\u9898",
      labelDesc: "\u5546\u54c1\u63cf\u8ff0",
      labelCategory: "商品分类",
      labelPrice: "商品价格（元）",
      pricePlaceholder: "例如：299",
      labelStart: "\u4e0a\u67b6\u65f6\u95f4",
      labelEnd: "\u4e0b\u67b6\u65f6\u95f4",
      labelDeadline: "\u5f00\u552e\u65f6\u95f4",
      labelStock: "\u5e93\u5b58\uff080 \u8868\u793a\u4e0d\u9650\uff09",
      stockPlaceholder: "\u4f8b\u5982\uff1a10",
      toastInvalidTemp: "\u56fe\u7247\u4e34\u65f6\u8def\u5f84\u65e0\u6548",
      toastInvalidPath: "\u56fe\u7247\u8def\u5f84\u65e0\u6548",
      toastCloudUnavailable: "\u5f53\u524d\u73af\u5883\u4e0d\u652f\u6301\u4e91\u5f00\u53d1",
      toastNeedTitle: "\u8bf7\u8f93\u5165\u5546\u54c1\u6807\u9898",
      toastNeedTime: "\u8bf7\u5b8c\u6574\u9009\u62e9\u65f6\u95f4",
      toastEndAfterStart: "\u4e0b\u67b6\u65f6\u95f4\u9700\u665a\u4e8e\u4e0a\u67b6\u65f6\u95f4",
      toastDeadlineBeforeStart: "\u5f00\u552e\u65f6\u95f4\u4e0d\u80fd\u665a\u4e8e\u4e0a\u67b6\u65f6\u95f4",
      toastPublishSuccess: "\u53d1\u5e03\u6210\u529f",
      toastPublishFail: "\u53d1\u5e03\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5",
      toastNeedRealDevice: "\u5f00\u53d1\u8005\u5de5\u5177\u56fe\u7247\u4e34\u65f6\u8def\u5f84\u65e0\u6cd5\u4e0a\u4f20\uff0c\u8bf7\u771f\u673a\u91cd\u8bd5",
      toastNoPermission: "\u4ec5\u7ba1\u7406\u5458\u53ef\u53d1\u5e03\u5546\u54c1",
      defaultCoachName: "\u6559\u7ec3",
      logIcon: "\u5546\u54c1",
      logTextPrefix: "\u53d1\u5e03\u5546\u54c1\uff1a"
    },
    title: "",
    description: "",
    categoryOptions: PRODUCT_CATEGORIES,
    categoryIndex: 0,
    price: "99",
    startDate: "",
    startTime: "",
    endDate: "",
    endTime: "",
    deadlineDate: "",
    deadlineTime: "",
    maxParticipants: "0",
    imageTempPath: "",
    isAdmin: false,
    submitting: false
  },

  onLoad() {
    const isAdmin = this.isAdminAccount();
    this.setData({ isAdmin });
    if (!isAdmin) {
      wx.showToast({ title: this.data.i18n.toastNoPermission, icon: "none" });
      setTimeout(() => {
        wx.redirectTo({
          url: "/pages/coach/activities/list/list",
          fail: () => wx.navigateBack({ fail: () => {} }),
        });
      }, 300);
      return;
    }
    this.initDefaultDateTime();
  },

  onShow() {
    const current = String(this.data.imageTempPath || "").trim();
    if (current && this.isInvalidLocalImageUrl(current)) {
      this.setData({ imageTempPath: "" });
    }
  },

  onHide() {
    if (this.data.imageTempPath) {
      this.setData({ imageTempPath: "" });
    }
  },

  onUnload() {
    if (this.data.imageTempPath) {
      this.setData({ imageTempPath: "" });
    }
  },

  initCloud() {
    if (!wx.cloud) {
      return false;
    }
    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true
    });
    return true;
  },

  isAdminAccount() {
    return hasAdminAccessInStorage();
  },

  pad(n) {
    return String(n).padStart(2, "0");
  },

  formatDate(d) {
    return `${d.getFullYear()}-${this.pad(d.getMonth() + 1)}-${this.pad(d.getDate())}`;
  },

  formatTime(d) {
    return `${this.pad(d.getHours())}:${this.pad(d.getMinutes())}`;
  },

  initDefaultDateTime() {
    const now = new Date();
    const start = new Date(now.getTime() + 60 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);

    this.setData({
      startDate: this.formatDate(start),
      startTime: this.formatTime(start),
      endDate: this.formatDate(end),
      endTime: this.formatTime(end),
      deadlineDate: this.formatDate(start),
      deadlineTime: this.formatTime(start)
    });
  },

  toTimestamp(date, time) {
    if (!date || !time) {
      return Number.NaN;
    }
    return new Date(`${date} ${time}`.replace(/-/g, "/")).getTime();
  },

  bindTitleInput(e) {
    this.setData({ title: e.detail.value || "" });
  },

  bindDescriptionInput(e) {
    this.setData({ description: e.detail.value || "" });
  },

  bindCategoryChange(e) {
    this.setData({ categoryIndex: Number(e.detail.value || 0) });
  },

  bindStartDateChange(e) {
    this.setData({ startDate: e.detail.value || "" });
  },

  bindStartTimeChange(e) {
    this.setData({ startTime: e.detail.value || "" });
  },

  bindEndDateChange(e) {
    this.setData({ endDate: e.detail.value || "" });
  },

  bindEndTimeChange(e) {
    this.setData({ endTime: e.detail.value || "" });
  },

  bindDeadlineDateChange(e) {
    this.setData({ deadlineDate: e.detail.value || "" });
  },

  bindDeadlineTimeChange(e) {
    this.setData({ deadlineTime: e.detail.value || "" });
  },

  bindPriceInput(e) {
    const raw = String(e.detail.value || "").replace(/[^\d]/g, "");
    this.setData({ price: raw || "0" });
  },

  bindMaxParticipantsInput(e) {
    const raw = String(e.detail.value || "").replace(/[^\d]/g, "");
    this.setData({ maxParticipants: raw });
  },

  isInvalidLocalImageUrl(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (!raw) {
      return true;
    }
    return (
      raw.startsWith("blob:")
    );
  },

  isNonPersistentLocalImageUrl(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (!raw) {
      return false;
    }
    return (
      raw.startsWith("http://tmp/")
      || raw.startsWith("http://usr/")
      || raw.includes("/__tmp__/")
      || raw.startsWith("http://127.0.0.1")
      || raw.startsWith("http://localhost")
    );
  },

  isDevtoolsLocalHttpPath(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (!raw) {
      return false;
    }
    return (
      raw.startsWith("http://tmp/")
      || raw.startsWith("http://usr/")
      || raw.includes("/__tmp__/")
      || raw.includes("127.0.0.1")
      || raw.includes("localhost")
    );
  },

  normalizeTempPathForUpload(filePath) {
    const raw = String(filePath || "").trim();
    if (!raw) {
      return Promise.resolve("");
    }
    if (raw.startsWith("cloud://")) {
      return Promise.resolve(raw);
    }
    if (!this.isDevtoolsLocalHttpPath(raw)) {
      return Promise.resolve(raw);
    }
    return new Promise((resolve) => {
      wx.downloadFile({
        url: raw,
        success: (res) => {
          const code = Number(res && res.statusCode);
          const localPath = String(res && res.tempFilePath ? res.tempFilePath : "").trim();
          if (code >= 200 && code < 300 && localPath) {
            resolve(localPath);
            return;
          }
          resolve(raw);
        },
        fail: () => resolve(raw),
      });
    });
  },

  chooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ["compressed"],
      sourceType: ["album", "camera"],
      success: (res) => {
        const paths = res && res.tempFilePaths ? res.tempFilePaths : [];
        const picked = paths.length ? String(paths[0] || "").trim() : "";
        if (!picked) {
          return;
        }
        this.normalizeTempPathForUpload(picked).then((usablePath) => {
          const previewPath = String(usablePath || picked).trim();
          if (!previewPath || this.isInvalidLocalImageUrl(previewPath)) {
            this.setData({ imageTempPath: "" });
            wx.showToast({ title: this.data.i18n.toastInvalidTemp, icon: "none" });
            return;
          }
          this.setData({ imageTempPath: previewPath });
        });
      }
    });
  },

  removeImage() {
    this.setData({ imageTempPath: "" });
  },

  previewImage() {
    const current = String(this.data.imageTempPath || "").trim();
    if (!current) {
      return;
    }
    if (this.isInvalidLocalImageUrl(current)) {
      wx.showToast({ title: this.data.i18n.toastInvalidPath, icon: "none" });
      this.setData({ imageTempPath: "" });
      return;
    }
    wx.previewImage({ current, urls: [current] });
  },

  handleImagePreviewError() {
    wx.showToast({ title: this.data.i18n.toastInvalidPath, icon: "none" });
  },

  getFileExt(filePath, fallbackExt) {
    const match = String(filePath || "").match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    return match && match[1] ? match[1].toLowerCase() : fallbackExt;
  },

  uploadFileToCloud(filePath) {
    const ext = this.getFileExt(filePath, "jpg");
    const cloudPath = `activity/events/images/${Date.now()}_${Math.floor(Math.random() * 100000)}.${ext}`;
    return wx.cloud.uploadFile({ cloudPath, filePath }).then((res) => (res && res.fileID ? res.fileID : ""));
  },

  resolveLocalImagePathByInfo(imageUrl) {
    const raw = String(imageUrl || "").trim();
    if (!raw) {
      return Promise.resolve("");
    }
    return new Promise((resolve) => {
      wx.getImageInfo({
        src: raw,
        success: (res) => {
          const path = String(
            (res && (res.path || res.tempFilePath)) || ""
          ).trim();
          resolve(path || raw);
        },
        fail: () => resolve(raw),
      });
    });
  },

  uploadImageIfNeeded() {
    const imagePath = String(this.data.imageTempPath || "").trim();
    if (!imagePath) {
      return Promise.resolve("");
    }
    if (imagePath.startsWith("cloud://")) {
      return Promise.resolve(imagePath);
    }
    return this.uploadFileToCloud(imagePath).catch((err) => {
      console.error("upload failed:", err);
      throw new Error("LOCAL_IMAGE_NOT_UPLOADABLE");
    });
  },

  createActivityLog(db, title, activityId) {
    return db.collection(ACTIVITY_LOG_COLLECTION).add({
      data: {
        icon: this.data.i18n.logIcon,
        text: `${this.data.i18n.logTextPrefix}${title}`,
        relatedType: "activity_event",
        relatedId: activityId || "",
        createdAt: db.serverDate()
      }
    }).catch(() => null);
  },

  submitPublish() {
    if (this.data.submitting) {
      return;
    }
    if (!this.data.isAdmin) {
      wx.showToast({ title: this.data.i18n.toastNoPermission, icon: "none" });
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: this.data.i18n.toastCloudUnavailable, icon: "none" });
      return;
    }

    const title = String(this.data.title || "").trim();
    const description = String(this.data.description || "").trim();
    const categoryOption = PRODUCT_CATEGORIES[Number(this.data.categoryIndex || 0)] || PRODUCT_CATEGORIES[0];
    const startAt = `${this.data.startDate} ${this.data.startTime}`.trim();
    const endAt = `${this.data.endDate} ${this.data.endTime}`.trim();
    const deadlineAt = `${this.data.deadlineDate} ${this.data.deadlineTime}`.trim();
    const startTs = this.toTimestamp(this.data.startDate, this.data.startTime);
    const endTs = this.toTimestamp(this.data.endDate, this.data.endTime);
    const deadlineTs = this.toTimestamp(this.data.deadlineDate, this.data.deadlineTime);

    if (!title) {
      wx.showToast({ title: this.data.i18n.toastNeedTitle, icon: "none" });
      return;
    }
    if (Number.isNaN(startTs) || Number.isNaN(endTs) || Number.isNaN(deadlineTs)) {
      wx.showToast({ title: this.data.i18n.toastNeedTime, icon: "none" });
      return;
    }
    if (endTs <= startTs) {
      wx.showToast({ title: this.data.i18n.toastEndAfterStart, icon: "none" });
      return;
    }
    if (deadlineTs > startTs) {
      wx.showToast({ title: this.data.i18n.toastDeadlineBeforeStart, icon: "none" });
      return;
    }

    const userInfo = wx.getStorageSync("userInfo") || {};
    const coachId = String(userInfo.id || userInfo._id || "").trim();
    const coachName = String(userInfo.name || "").trim() || this.data.i18n.defaultCoachName;
    const maxParticipantsNum = Number(this.data.maxParticipants || 0);
    const priceValue = Number(this.data.price || 0);

    this.setData({ submitting: true });
    wx.showLoading({ title: this.data.i18n.publishing, mask: true });

    const db = wx.cloud.database();
    this.uploadImageIfNeeded()
      .then((imageUrl) => db.collection(EVENT_COLLECTION).add({
        data: {
          title,
          description,
          category: categoryOption.key,
          categoryLabel: categoryOption.label,
          price: priceValue,
          startAt,
          endAt,
          deadlineAt,
          imageUrl: imageUrl || "",
          maxParticipants: Number.isFinite(maxParticipantsNum) ? Math.max(0, maxParticipantsNum) : 0,
          enrollCount: 0,
          status: "active",
          coachId,
          coachName,
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      }))
      .then((res) => {
        const activityId = res && res._id ? res._id : "";
        return this.createActivityLog(db, title, activityId);
      })
      .then(() => {
        wx.showToast({ title: this.data.i18n.toastPublishSuccess, icon: "success" });
        setTimeout(() => {
          wx.navigateBack();
        }, 300);
      })
      .catch((error) => {
        console.error("publish product failed:", error);
        const message = String(error && error.message ? error.message : "");
        if (message === "LOCAL_IMAGE_NOT_UPLOADABLE") {
          wx.showToast({ title: this.data.i18n.toastNeedRealDevice, icon: "none" });
          return;
        }
        wx.showToast({ title: this.data.i18n.toastPublishFail, icon: "none" });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
      });
  }
});
