Page({
  data: {
    checkins: [],
    loading: false,
    loadError: ''
  },

  onLoad() {
    this.loadCheckins();
  },

  onShow() {
    this.loadCheckins();
  },

  onPullDownRefresh() {
    this.loadCheckins(true);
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

  resolveUserFilter() {
    const userInfo = wx.getStorageSync('userInfo') || {};
    const userId = userInfo.id || userInfo._id || '';
    const phone = userInfo.phone || '';

    if (userId) {
      return { userId };
    }
    if (phone) {
      return { userPhone: phone };
    }
    return null;
  },

  getTimestamp(value) {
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
      return new Date(value).getTime();
    }
    if (value && typeof value.toDate === 'function') {
      return value.toDate().getTime();
    }
    if (value && typeof value._seconds === 'number') {
      return value._seconds * 1000;
    }
    return new Date(value).getTime();
  },

  formatDatePart(timestamp) {
    if (Number.isNaN(timestamp)) {
      return '-';
    }
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  },

  formatTimePart(timestamp) {
    if (Number.isNaN(timestamp)) {
      return '-';
    }
    const date = new Date(timestamp);
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    const second = String(date.getSeconds()).padStart(2, '0');
    return `${hour}:${minute}:${second}`;
  },

  normalizeStatus(status) {
    const raw = String(status || '').toLowerCase();
    if (raw === 'completed') {
      return { text: '已打卡', className: 'completed' };
    }
    if (raw === 'abnormal') {
      return { text: '异常', className: 'abnormal' };
    }
    return { text: '未完成', className: 'pending' };
  },

  normalizeCheckin(item) {
    const safeItem = item || {};
    const timestamp = this.getTimestamp(safeItem.checkInAt || safeItem.createdAt || safeItem.time);
    const statusInfo = this.normalizeStatus(safeItem.status);

    return {
      id: safeItem._id || safeItem.id || `checkin_${Date.now()}`,
      date: this.formatDatePart(timestamp),
      time: this.formatTimePart(timestamp),
      statusText: statusInfo.text,
      statusClass: statusInfo.className,
      sortTime: Number.isNaN(timestamp) ? 0 : timestamp,
      location: safeItem.location || '训练场地',
      notes: safeItem.notes || '无备注'
    };
  },

  loadCheckins(isPullDown) {
    if (!this.initCloud()) {
      this.setData({
        loading: false,
        loadError: '当前基础库不支持云开发'
      });
      if (isPullDown) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    const userFilter = this.resolveUserFilter();
    if (!userFilter) {
      this.setData({
        loading: false,
        loadError: '用户信息缺失，请重新登录'
      });
      if (isPullDown) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    this.setData({
      loading: true,
      loadError: ''
    });

    const db = wx.cloud.database();
    const fetch = (query) => query
      .limit(100)
      .get()
      .then((res) => (res && res.data ? res.data : []));

    fetch(db.collection('checkins').where(userFilter).orderBy('createdAt', 'desc'))
      .catch(() => fetch(db.collection('checkins').where(userFilter)))
      .then((records) => {
        const checkins = (records || [])
          .map((item) => this.normalizeCheckin(item))
          .sort((a, b) => b.sortTime - a.sortTime);

        this.setData({ checkins });
      })
      .catch((error) => {
        console.error('加载打卡记录失败:', error);
        this.setData({
          loadError: '加载打卡记录失败'
        });
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
      });
  }
});
