const COLLECTION_NAME = {
  USERS: 'users',
  CHECKINS: 'checkins',
  ACTIVITIES: 'activities'
};

const LEVEL_LABEL_BY_CODE = {
  1: '助理',
  2: '初级教练员',
  3: '中级教练员',
  4: '高级教练员'
};

Page({
  data: {
    coachInfo: {
      name: '教练',
      avatarUrl: '',
      levelLabel: ''
    },
    stats: {
      studentCount: 0,
      todayCheckins: 0
    },
    unreadNotificationCount: 0,
    recentActivities: [],
    totalActivities: 0,
    hasMoreActivities: false,
    loading: false,
    loadError: ''
  },

  onLoad(options) {
    const accountRole = String(wx.getStorageSync('accountRole') || '').toLowerCase();
    if (accountRole === 'coach') {
      wx.setStorageSync('userRole', 'coach');
    }
    if (options.role) {
      wx.setStorageSync('userRole', options.role);
    }
    this.loadAllData();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setTabBarList();
      this.getTabBar().setData({
        selected: 0
      });
    }
    this.loadCoachInfo();
    this.loadNotificationUnreadCount();
  },

  onPullDownRefresh() {
    this.loadAllData(true);
  },

  loadAllData(isPullDown) {
    this.setData({ loading: true, loadError: '' });

    Promise.all([
      this.loadCoachInfo(),
      this.loadStats(),
      this.loadRecentActivities(),
      this.loadNotificationUnreadCount()
    ])
      .catch((error) => {
        console.error('load all coach data failed:', error);
        this.setData({ loadError: '加载数据失败，请重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
      });
  },

  loadNotificationUnreadCount() {
    if (!this.initCloud()) {
      return Promise.resolve();
    }

    return wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'getNotificationUnreadCount'
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          return;
        }
        this.setData({
          unreadNotificationCount: Number(result.unreadCount || 0)
        });
      })
      .catch(() => {});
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

  getCurrentCoachId() {
    const userInfo = wx.getStorageSync('userInfo') || {};
    return userInfo.id || userInfo._id || '';
  },

  getDefaultCoachInfo() {
    return {
      name: '教练',
      avatarUrl: '',
      levelLabel: ''
    };
  },

  normalizeAvatarUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) {
      return '';
    }
    const lower = raw.toLowerCase();
    if (lower === 'none' || lower === 'null' || lower === 'undefined') {
      return '';
    }
    if (
      lower.includes('/__tmp__/')
      || lower.startsWith('http://127.0.0.1')
      || lower.startsWith('wxfile://')
      || lower.startsWith('file://')
      || lower.startsWith('blob:')
    ) {
      return '';
    }
    return raw;
  },

  resolveCoachLevelLabel(level) {
    if (typeof level === 'number' && Number.isFinite(level)) {
      return LEVEL_LABEL_BY_CODE[level] || '';
    }

    const raw = String(level || '').trim();
    if (!raw) {
      return '';
    }

    if (LEVEL_LABEL_BY_CODE[raw]) {
      return LEVEL_LABEL_BY_CODE[raw];
    }
    if (Object.values(LEVEL_LABEL_BY_CODE).includes(raw)) {
      return raw;
    }

    const directAlias = {
      '助理教练': '1',
      '初级教练': '2',
      '中级教练': '3',
      '高级教练': '4'
    };
    if (directAlias[raw]) {
      return LEVEL_LABEL_BY_CODE[directAlias[raw]] || '';
    }

    const normalized = raw.toLowerCase().replace(/[\s_-]+/g, '');
    const aliasCode = {
      assistant: '1',
      junior: '2',
      primary: '2',
      intermediate: '3',
      middle: '3',
      senior: '4'
    }[normalized];

    return LEVEL_LABEL_BY_CODE[aliasCode] || '';
  },

  buildCoachInfo(item) {
    const safeItem = item || {};
    return {
      name: safeItem.name || '教练',
      avatarUrl: this.normalizeAvatarUrl(safeItem.avatarUrl),
      levelLabel: this.resolveCoachLevelLabel(safeItem.level)
    };
  },

  fetchCoachById(db, coachId) {
    if (!coachId) {
      return Promise.resolve(null);
    }

    return db.collection(COLLECTION_NAME.USERS)
      .doc(coachId)
      .get()
      .then((res) => (res && res.data ? res.data : null))
      .catch(() => null);
  },

  fetchAnyCoach(db) {
    return db.collection(COLLECTION_NAME.USERS)
      .where({ role: 'coach' })
      .limit(1)
      .get()
      .then((res) => {
        const list = res && res.data ? res.data : [];
        return list.length ? list[0] : null;
      });
  },

  syncLocalCoachInfo(coachDoc) {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    if (!localUserInfo || (!localUserInfo.id && !localUserInfo._id)) {
      return;
    }

    wx.setStorageSync('userInfo', {
      ...localUserInfo,
      name: coachDoc.name || localUserInfo.name || '',
      avatarUrl: this.normalizeAvatarUrl(coachDoc.avatarUrl) || this.normalizeAvatarUrl(localUserInfo.avatarUrl),
      level: typeof coachDoc.level === 'undefined' ? localUserInfo.level : coachDoc.level
    });
  },

  loadCoachInfo() {
    if (!this.initCloud()) {
      this.setData({ coachInfo: this.getDefaultCoachInfo() });
      return Promise.resolve();
    }

    const db = wx.cloud.database();
    const coachId = this.getCurrentCoachId();
    const request = coachId
      ? this.fetchCoachById(db, coachId).then((doc) => doc || this.fetchAnyCoach(db))
      : this.fetchAnyCoach(db);

    return Promise.resolve(request)
      .then((coachDoc) => {
        if (!coachDoc) {
          this.setData({ coachInfo: this.getDefaultCoachInfo() });
          return;
        }

        this.setData({
          coachInfo: this.buildCoachInfo(coachDoc)
        });
        this.syncLocalCoachInfo(coachDoc);
      })
      .catch((error) => {
        console.error('load coach info failed:', error);
        this.setData({ coachInfo: this.getDefaultCoachInfo() });
      });
  },

  loadStats() {
    if (!this.initCloud()) {
      return Promise.resolve();
    }

    const db = wx.cloud.database();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const getStudentCount = db.collection(COLLECTION_NAME.USERS)
      .where({ role: 'student' })
      .count()
      .catch(() => ({ total: 0 }));

    const getCheckinsCount = db.collection(COLLECTION_NAME.CHECKINS)
      .where({
        createdAt: {
          $gte: today,
          $lt: tomorrow
        },
        status: 'completed'
      })
      .count()
      .catch(() => ({ total: 0 }));

    return Promise.all([getStudentCount, getCheckinsCount])
      .then(([studentsResult, checkinsResult]) => {
        this.setData({
          stats: {
            studentCount: studentsResult && studentsResult.total ? studentsResult.total : 0,
            todayCheckins: checkinsResult && checkinsResult.total ? checkinsResult.total : 0
          }
        });
      })
      .catch((error) => {
        console.error('load coach stats failed:', error);
        this.setData({
          stats: {
            studentCount: 0,
            todayCheckins: 0
          }
        });
      });
  },

  isCoachVisibleActivity(item) {
    const safe = item || {};
    if (safe.visibleForCoach === false) {
      return false;
    }

    const relatedType = String(safe.relatedType || '').toLowerCase();
    const relatedSource = String(safe.relatedSource || safe.source || '').toLowerCase();
    if (relatedType === 'community_post' && relatedSource === 'admin') {
      return false;
    }

    const text = String(safe.text || '');
    if (relatedType === 'community_post' && text.includes('管理员发布了社区帖子')) {
      return false;
    }

    return true;
  },

  loadRecentActivities() {
    if (!this.initCloud()) {
      this.setData({
        recentActivities: [],
        totalActivities: 0,
        hasMoreActivities: false
      });
      return Promise.resolve();
    }

    const db = wx.cloud.database();
    const previewLimit = 3;
    const listRequest = db.collection(COLLECTION_NAME.ACTIVITIES)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    return Promise.resolve(listRequest)
      .then((res) => {
        const data = res && res.data ? res.data : [];
        const filteredData = data.filter((item) => this.isCoachVisibleActivity(item));
        const activities = filteredData.slice(0, previewLimit).map((item) => ({
          id: item._id || item.id,
          icon: item.icon || '📋',
          text: item.text || '活动',
          time: this.formatTime(item.createdAt || item.time)
        }));
        const total = filteredData.length;
        this.setData({
          recentActivities: activities,
          totalActivities: total,
          hasMoreActivities: total > activities.length
        });
      })
      .catch((error) => {
        console.error('load recent activities failed:', error);
        this.setData({
          recentActivities: [],
          totalActivities: 0,
          hasMoreActivities: false
        });
      });
  },

  goToActivityList() {
    wx.navigateTo({
      url: '/pages/coach/activities/list/list'
    });
  },

  goToNotificationList() {
    wx.navigateTo({
      url: '/pages/notification/list/list'
    });
  },

  canManageSchedule() {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    const roles = [
      wx.getStorageSync('accountRole'),
      wx.getStorageSync('userRole'),
      localUserInfo.role
    ];
    return roles.some((role) => {
      const raw = String(role || '').trim().toLowerCase();
      return raw === 'coach' || raw === 'admin';
    });
  },

  goToScheduleManage() {
    if (!this.canManageSchedule()) {
      wx.showToast({ title: '学生端不能制作课表', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/coach/schedule/manage/manage'
    });
  },

  formatTime(value) {
    if (!value) {
      return '-';
    }
    if (typeof value === 'string') {
      return value;
    }

    let dateObj = null;
    if (value instanceof Date) {
      dateObj = value;
    } else if (value && typeof value.toDate === 'function') {
      dateObj = value.toDate();
    } else {
      dateObj = new Date(value);
    }

    if (!dateObj || Number.isNaN(dateObj.getTime())) {
      return '-';
    }

    const pad = (num) => String(num).padStart(2, '0');
    return `${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  }
});
