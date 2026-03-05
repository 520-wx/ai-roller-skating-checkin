const CHECKIN_COLLECTION = "checkins";
const TRAINING_TASK_COLLECTION = "training_tasks";
const USER_COLLECTION = "users";

Page({
  data: {
    isCheckedIn: false,
    trainingPlans: [],
    unreadNotificationCount: 0,
    loading: false,
    loadError: "",
  },

  onLoad() {
    this.refreshData();
  },

  onShow() {
    if (typeof this.getTabBar === "function" && this.getTabBar()) {
      this.getTabBar().setData({
        selected: 0,
      });
    }
    this.refreshData();
  },

  refreshData() {
    this.checkCheckInStatus();
    this.loadTrainingPlans();
    this.loadNotificationUnreadCount();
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

  resolveUserFilter() {
    const userInfo = wx.getStorageSync("userInfo") || {};
    const userId = userInfo.id || userInfo._id || "";
    const phone = userInfo.phone || "";
    if (userId) {
      return { userId };
    }
    if (phone) {
      return { userPhone: phone };
    }
    return null;
  },

  resolveStudentCoachId(db) {
    const userInfo = wx.getStorageSync("userInfo") || {};
    const localCoachId = String(userInfo.coachId || "").trim();
    if (localCoachId) {
      return Promise.resolve(localCoachId);
    }

    const userId = String(userInfo.id || userInfo._id || "").trim();
    const userPhone = String(userInfo.phone || "").trim();

    const saveCoachId = (coachId) => {
      if (!coachId) {
        return "";
      }
      wx.setStorageSync("userInfo", {
        ...userInfo,
        coachId,
      });
      return coachId;
    };

    if (userId) {
      return db
        .collection(USER_COLLECTION)
        .doc(userId)
        .get()
        .then((res) => {
          const data = res && res.data ? res.data : {};
          return saveCoachId(String(data.coachId || "").trim());
        })
        .catch(() => "");
    }

    if (!userPhone) {
      return Promise.resolve("");
    }

    return db
      .collection(USER_COLLECTION)
      .where({ phone: userPhone })
      .limit(1)
      .get()
      .then((res) => {
        const list = res && res.data ? res.data : [];
        const data = list.length ? list[0] : {};
        return saveCoachId(String(data.coachId || "").trim());
      })
      .catch(() => "");
  },

  getTimestamp(value) {
    if (!value) {
      return NaN;
    }
    if (value instanceof Date) {
      return value.getTime();
    }
    if (typeof value === "string") {
      return new Date(value).getTime();
    }
    if (value && typeof value.toDate === "function") {
      return value.toDate().getTime();
    }
    if (value && typeof value._seconds === "number") {
      return value._seconds * 1000;
    }
    return new Date(value).getTime();
  },

  isToday(timestamp) {
    if (Number.isNaN(timestamp)) {
      return false;
    }
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const end = start + 24 * 60 * 60 * 1000;
    return timestamp >= start && timestamp < end;
  },

  formatDate(value) {
    const timestamp = this.getTimestamp(value);
    if (Number.isNaN(timestamp)) {
      return "-";
    }
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  },

  normalizeTrainingStatus(status) {
    const raw = String(status || "").toLowerCase();
    if (raw === "completed" || raw === "finished") {
      return { text: "已完成", className: "completed" };
    }
    if (raw === "active" || raw === "in_progress" || raw === "ongoing") {
      return { text: "进行中", className: "active" };
    }
    return { text: "待完成", className: "pending" };
  },

  normalizeTrainingPlan(item) {
    const safe = item || {};
    const statusInfo = this.normalizeTrainingStatus(safe.status);
    const planTime = this.getTimestamp(safe.trainingDate || safe.startDate || safe.createdAt);
    return {
      id: safe._id || safe.id || "",
      trainingDate: this.formatDate(safe.trainingDate || safe.startDate || safe.createdAt),
      trainingType: safe.trainingType || safe.title || "训练任务",
      statusText: statusInfo.text,
      statusClass: statusInfo.className,
      sortTime: Number.isNaN(planTime) ? 0 : planTime,
    };
  },

  fetchTrainingTasksByFilter(db, filter, useOrderBy) {
    let query = db.collection(TRAINING_TASK_COLLECTION).where(filter);
    if (useOrderBy) {
      query = query.orderBy("trainingDate", "asc");
    }
    return query
      .limit(100)
      .get()
      .then((res) => (res && res.data ? res.data : []));
  },

  loadTrainingPlans() {
    if (!this.initCloud()) {
      this.setData({ trainingPlans: [] });
      return;
    }

    const db = wx.cloud.database();
    this.resolveStudentCoachId(db)
      .then((coachId) => {
        if (!coachId) {
          this.setData({ trainingPlans: [] });
          return [];
        }
        return this.fetchTrainingTasksByFilter(db, { coachId }, true).catch(() =>
          this.fetchTrainingTasksByFilter(db, { coachId }, false)
        );
      })
      .then((records) => {
        const plans = (records || [])
          .map((item) => this.normalizeTrainingPlan(item))
          .sort((a, b) => a.sortTime - b.sortTime)
          .slice(0, 3);

        this.setData({ trainingPlans: plans });
      })
      .catch((error) => {
        console.error("load training plans failed:", error);
        this.setData({ trainingPlans: [] });
      });
  },

  checkCheckInStatus() {
    if (!this.initCloud()) {
      this.setData({
        isCheckedIn: false,
        loading: false,
        loadError: "当前基础库不支持云开发",
      });
      return;
    }

    const userFilter = this.resolveUserFilter();
    if (!userFilter) {
      this.setData({
        isCheckedIn: false,
        loadError: "用户信息缺失，请重新登录",
      });
      return;
    }

    this.setData({
      loading: true,
      loadError: "",
    });

    const db = wx.cloud.database();
    const fetch = (query) =>
      query
        .limit(100)
        .get()
        .then((res) => (res && res.data ? res.data : []));

    fetch(db.collection(CHECKIN_COLLECTION).where(userFilter).orderBy("createdAt", "desc"))
      .catch(() => fetch(db.collection(CHECKIN_COLLECTION).where(userFilter)))
      .then((records) => {
        const completedRecords = (records || []).filter((item) => {
          if (String(item.status || "") !== "completed") {
            return false;
          }
          const timestamp = this.getTimestamp(item.checkInAt || item.createdAt || item.time);
          return this.isToday(timestamp);
        });
        this.setData({
          isCheckedIn: completedRecords.length > 0,
        });
      })
      .catch((error) => {
        console.error("check checkin status failed:", error);
        this.setData({
          isCheckedIn: false,
          loadError: "检查打卡状态失败",
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  loadNotificationUnreadCount() {
    if (!this.initCloud()) {
      return;
    }

    wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "getNotificationUnreadCount",
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          return;
        }
        this.setData({
          unreadNotificationCount: Number(result.unreadCount || 0),
        });
      })
      .catch(() => {});
  },

  goToNotificationList() {
    wx.navigateTo({
      url: "/pages/notification/list/list",
    });
  },

  goToTrainingPlanIndex() {
    wx.navigateTo({
      url: "/pages/student/training/plans/plans",
    });
  },
});
