const EVENT_COLLECTION = 'activity_events';
const ENROLL_COLLECTION = 'activity_enrollments';
const ASSISTANT_WECHAT_ID = 'wxid_2c2q2dj6s4zu22';
const ASSISTANT_QR_LOCAL_URL = '/images/assistant-wechat-qr.png';
const ASSISTANT_QR_FALLBACK_URL = `https://api.qrserver.com/v1/create-qr-code/?size=800x800&data=${encodeURIComponent(ASSISTANT_WECHAT_ID)}`;

Page({
  data: {
    i18n: {
      searchPlaceholder: '搜索商品',
      all: '\u5168\u90e8',
      available: '可购买',
      enrolled: '已购买',
      timePrefix: '\u65f6\u95f4',
      locationPrefix: '门店',
      capacityPrefix: '库存',
      unlimited: '库存充足',
      emptyTitle: '暂无商品',
      emptyTip: '上架后会在这里显示',
      enrollNow: '立即购买',
      enrolling: '下单中...',
      enrolledText: '已购买',
      activeText: '在售',
      endedText: '已下架',
      fullText: '已售罄',
      cancelledText: '已下架'
    },
    activities: [],
    originalActivities: [],
    searchKeyword: '',
    filterOptions: [],
    filterIndex: 0,
    currentUser: {
      id: '',
      name: '',
      phone: ''
    },
    loading: false,
    loadError: '',
    enrollingId: ''
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({
        selected: 2
      });
    }
    this.setData({
      filterOptions: [this.data.i18n.all, this.data.i18n.available, this.data.i18n.enrolled]
    });
    this.loadActivities();
  },

  onPullDownRefresh() {
    this.loadActivities(true);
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

  getCurrentUser() {
    const userInfo = wx.getStorageSync('userInfo') || {};
    return {
      id: String(userInfo.id || userInfo._id || '').trim(),
      name: String(userInfo.name || '').trim() || '\u5b66\u5458',
      phone: String(userInfo.phone || '').replace(/\s+/g, '')
    };
  },

  getUserFilter(user) {
    const safe = user || {};
    return {
      studentId: String(safe.id || '').trim(),
      studentPhone: String(safe.phone || '').replace(/\s+/g, '')
    };
  },

  toTimestamp(value) {
    if (!value) {
      return NaN;
    }
    if (value instanceof Date) {
      return value.getTime();
    }
    if (typeof value === 'number') {
      return value;
    }
    if (typeof value === 'string') {
      return new Date(value.replace(/-/g, '/')).getTime();
    }
    if (value && typeof value.toDate === 'function') {
      return value.toDate().getTime();
    }
    if (value && typeof value._seconds === 'number') {
      return value._seconds * 1000;
    }
    return new Date(value).getTime();
  },

  resolveStatus(item, enrolled) {
    const raw = String(item.status || 'active').toLowerCase();
    if (enrolled) {
      return { key: 'enrolled', text: this.data.i18n.enrolledText };
    }
    if (raw === 'cancelled') {
      return { key: 'cancelled', text: this.data.i18n.cancelledText };
    }

    const now = Date.now();
    const endTs = this.toTimestamp(item.endAt);
    if (!Number.isNaN(endTs) && endTs < now) {
      return { key: 'ended', text: this.data.i18n.endedText };
    }

    const deadlineTs = this.toTimestamp(item.deadlineAt);
    if (!Number.isNaN(deadlineTs) && deadlineTs < now) {
      return { key: 'ended', text: this.data.i18n.endedText };
    }

    const maxParticipants = Number(item.maxParticipants || 0);
    const enrollCount = Number(item.enrollCount || 0);
    if (maxParticipants > 0 && enrollCount >= maxParticipants) {
      return { key: 'full', text: this.data.i18n.fullText };
    }

    return { key: 'active', text: this.data.i18n.activeText };
  },

  normalizeActivity(item, enrolledSet) {
    const safe = item || {};
    const id = safe._id || safe.id || '';
    const enrolled = !!(id && enrolledSet && enrolledSet[id]);
    const statusInfo = this.resolveStatus(safe, enrolled);
    const maxParticipants = Number(safe.maxParticipants || 0);
    const enrollCount = Number(safe.enrollCount || 0);

    return {
      id,
      title: safe.title || '未命名商品',
      description: safe.description || '',
      imageUrl: String(safe.imageUrl || '').trim(),
      location: safe.location || '\u672a\u586b\u5199',
      startAt: safe.startAt || '',
      endAt: safe.endAt || '',
      deadlineAt: safe.deadlineAt || '',
      statusKey: statusInfo.key,
      statusText: statusInfo.text,
      enrolled,
      canEnroll: statusInfo.key === 'active',
      enrollCount,
      maxParticipants,
      capacityText: maxParticipants > 0
        ? `${enrollCount}/${maxParticipants}`
        : this.data.i18n.unlimited
    };
  },

  loadMyEnrollments(db, userFilter) {
    const tasks = [];
    if (userFilter.studentId) {
      tasks.push(db.collection(ENROLL_COLLECTION).where({ studentId: userFilter.studentId }).limit(200).get());
    }
    if (userFilter.studentPhone) {
      tasks.push(db.collection(ENROLL_COLLECTION).where({ studentPhone: userFilter.studentPhone }).limit(200).get());
    }
    if (!tasks.length) {
      return Promise.resolve({});
    }

    return Promise.all(tasks)
      .then((resList) => {
        const enrolledMap = {};
        resList.forEach((res) => {
          const data = res && res.data ? res.data : [];
          data.forEach((item) => {
            const activityId = String(item.activityId || '').trim();
            if (activityId) {
              enrolledMap[activityId] = true;
            }
          });
        });
        return enrolledMap;
      })
      .catch(() => ({}));
  },

  loadActivities(isPullDown) {
    if (!this.initCloud()) {
      this.setData({
        loading: false,
        loadError: '\u5f53\u524d\u5fae\u4fe1\u57fa\u7840\u5e93\u4e0d\u652f\u6301\u4e91\u5f00\u53d1',
        activities: [],
        originalActivities: []
      });
      if (isPullDown) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    const currentUser = this.getCurrentUser();
    const userFilter = this.getUserFilter(currentUser);
    const db = wx.cloud.database();
    const fetchEvents = (useOrderBy) => {
      let query = db.collection(EVENT_COLLECTION).where({});
      if (useOrderBy) {
        query = query.orderBy('createdAt', 'desc');
      }
      return query.limit(200).get().then((res) => (res && res.data ? res.data : []));
    };

    this.setData({
      loading: true,
      loadError: '',
      currentUser
    });

    Promise.all([
      fetchEvents(true).catch(() => fetchEvents(false)),
      this.loadMyEnrollments(db, userFilter)
    ])
      .then(([events, enrolledMap]) => {
        const normalized = (events || []).map((item) => this.normalizeActivity(item, enrolledMap));
        this.setData({
          originalActivities: normalized
        });
        this.applyFilters();
      })
      .catch((error) => {
        console.error('load products failed:', error);
        this.setData({
          originalActivities: [],
          activities: [],
          loadError: '加载商品失败，请稍后重试'
        });
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
      });
  },

  bindSearchInput(e) {
    this.setData({ searchKeyword: e.detail.value || '' });
    this.applyFilters();
  },

  bindFilterChange(e) {
    this.setData({ filterIndex: Number(e.detail.value || 0) });
    this.applyFilters();
  },

  applyFilters() {
    const keyword = String(this.data.searchKeyword || '').trim().toLowerCase();
    const filterIndex = Number(this.data.filterIndex || 0);
    const source = Array.isArray(this.data.originalActivities) ? this.data.originalActivities : [];

    const filtered = source.filter((item) => {
      if (filterIndex === 1 && !item.canEnroll) {
        return false;
      }
      if (filterIndex === 2 && !item.enrolled) {
        return false;
      }
      if (!keyword) {
        return true;
      }
      return [item.title, item.description, item.location]
        .some((field) => String(field || '').toLowerCase().includes(keyword));
    });

    this.setData({ activities: filtered });
  },

  updateActivityLocal(activityId, patchBuilder) {
    const updateList = (list) => {
      const source = Array.isArray(list) ? list : [];
      return source.map((item) => {
        if (item.id !== activityId) {
          return item;
        }
        return patchBuilder(item);
      });
    };

    this.setData({
      originalActivities: updateList(this.data.originalActivities)
    });
    this.applyFilters();
  },

  previewAssistantQr(url) {
    wx.previewImage({
      current: url,
      urls: [url],
      fail: () => {
        wx.showModal({
          title: '添加助理微信',
          content: `请添加助理微信：${ASSISTANT_WECHAT_ID}`,
          showCancel: false
        });
      }
    });
  },

  enrollActivity() {
    wx.getImageInfo({
      src: ASSISTANT_QR_LOCAL_URL,
      success: () => this.previewAssistantQr(ASSISTANT_QR_LOCAL_URL),
      fail: () => this.previewAssistantQr(ASSISTANT_QR_FALLBACK_URL)
    });
  }
});

