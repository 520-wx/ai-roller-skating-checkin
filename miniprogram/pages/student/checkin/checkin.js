const COLLECTION_NAME = 'checkins';

const EARTH_RADIUS_METERS = 6378137;

Page({
  data: {
    currentDate: '',
    currentDay: '',
    userFilter: null,
    isCheckedIn: false,
    checkInTime: '',
    loading: false,
    submitting: false,
    loadError: ''
  },

  onLoad() {
    this.initDate();
    this.checkCheckInStatus();
  },

  onShow() {
    this.initDate();
    this.checkCheckInStatus();
  },

  initDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];

    this.setData({
      currentDate: `${year}-${month}-${day}`,
      currentDay: weekday
    });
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

  formatTime(value) {
    const timestamp = this.getTimestamp(value);
    if (Number.isNaN(timestamp)) {
      return '';
    }
    const date = new Date(timestamp);
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return `${hour}:${minute}`;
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

  findTodayCompletedRecord(records) {
    const list = Array.isArray(records) ? records : [];
    const matched = list
      .map((item) => {
        const ts = this.getTimestamp(item.checkInAt || item.createdAt || item.time);
        return {
          raw: item,
          timestamp: ts
        };
      })
      .filter((item) => this.isToday(item.timestamp) && String(item.raw.status || '') === 'completed')
      .sort((a, b) => b.timestamp - a.timestamp);

    return matched.length ? matched[0] : null;
  },

  findTodayRecord(records) {
    const list = Array.isArray(records) ? records : [];
    const matched = list
      .map((item) => {
        const ts = this.getTimestamp(item.checkInAt || item.createdAt || item.time);
        return {
          raw: item,
          timestamp: ts
        };
      })
      .filter((item) => this.isToday(item.timestamp))
      .sort((a, b) => b.timestamp - a.timestamp);

    return matched.length ? matched[0] : null;
  },

  getGeoFenceConfig() {
    const app = getApp();
    const raw = (app && app.globalData && app.globalData.checkinGeoFence) || {};
    const parseNumber = (value) => {
      if (value === '' || value === null || value === undefined) {
        return NaN;
      }
      const number = Number(value);
      return Number.isFinite(number) ? number : NaN;
    };
    const name = String(raw.name || '训练场地');
    const latitude = parseNumber(raw.latitude);
    const longitude = parseNumber(raw.longitude);
    const radiusMeters = parseNumber(raw.radiusMeters);

    return {
      enabled: raw.enabled !== false,
      name,
      latitude,
      longitude,
      radiusMeters
    };
  },

  toRadians(degree) {
    return degree * Math.PI / 180;
  },

  calcDistanceMeters(lat1, lng1, lat2, lng2) {
    const phi1 = this.toRadians(lat1);
    const phi2 = this.toRadians(lat2);
    const deltaPhi = this.toRadians(lat2 - lat1);
    const deltaLambda = this.toRadians(lng2 - lng1);

    const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2)
      + Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_METERS * c;
  },

  isLocationPermissionDenied(error) {
    const errMsg = String((error && error.errMsg) || '').toLowerCase();
    return errMsg.includes('auth deny')
      || errMsg.includes('auth denied')
      || errMsg.includes('authorize no response')
      || errMsg.includes('scope.userlocation');
  },

  getCurrentLocation() {
    return new Promise((resolve, reject) => {
      wx.getLocation({
        type: 'gcj02',
        success: (res) => resolve(res),
        fail: (error) => reject(error)
      });
    });
  },

  verifyCheckInRange() {
    const fence = this.getGeoFenceConfig();
    if (!fence.enabled) {
      return Promise.resolve({
        fenceName: fence.name,
        distanceMeters: null,
        radiusMeters: null,
        latitude: null,
        longitude: null
      });
    }

    const validConfig = Number.isFinite(fence.latitude)
      && Number.isFinite(fence.longitude)
      && Number.isFinite(fence.radiusMeters)
      && fence.radiusMeters >= 0;

    if (!validConfig) {
      return Promise.reject({
        __rangeValidation: true,
        type: 'config'
      });
    }

    return this.getCurrentLocation()
      .then((location) => {
        const distanceMeters = this.calcDistanceMeters(
          location.latitude,
          location.longitude,
          fence.latitude,
          fence.longitude
        );

        if (distanceMeters > fence.radiusMeters) {
          return Promise.reject({
            __rangeValidation: true,
            type: 'outOfRange',
            fenceName: fence.name,
            distanceMeters,
            radiusMeters: fence.radiusMeters
          });
        }

        return {
          fenceName: fence.name,
          distanceMeters,
          radiusMeters: fence.radiusMeters,
          latitude: location.latitude,
          longitude: location.longitude
        };
      })
      .catch((error) => {
        if (error && error.__rangeValidation) {
          throw error;
        }
        if (this.isLocationPermissionDenied(error)) {
          throw {
            __rangeValidation: true,
            type: 'permissionDenied'
          };
        }
        throw {
          __rangeValidation: true,
          type: 'locationFailed',
          rawError: error
        };
      });
  },

  handleRangeValidationError(error) {
    if (!error || !error.__rangeValidation) {
      return;
    }

    if (error.type === 'config') {
      wx.showToast({
        title: '请先配置打卡范围',
        icon: 'none'
      });
      return;
    }

    if (error.type === 'permissionDenied') {
      wx.showModal({
        title: '需要定位权限',
        content: '请开启定位权限后再打卡',
        confirmText: '去设置',
        success: (res) => {
          if (res.confirm) {
            wx.openSetting();
          }
        }
      });
      return;
    }

    if (error.type === 'outOfRange') {
      const distance = Math.round(Number(error.distanceMeters || 0));
      const radius = Math.round(Number(error.radiusMeters || 0));
      wx.showModal({
        title: '不在打卡范围内',
        content: `当前距${error.fenceName || '训练场地'}约${distance}米，需在${radius}米内打卡`,
        showCancel: false
      });
      return;
    }

    wx.showToast({
      title: '定位失败，请重试',
      icon: 'none'
    });
  },

  checkCheckInStatus() {
    if (!this.initCloud()) {
      this.setData({
        loadError: '当前基础库不支持云开发'
      });
      return;
    }

    const userFilter = this.resolveUserFilter();
    if (!userFilter) {
      this.setData({
        loading: false,
        loadError: '用户信息缺失，请重新登录'
      });
      return;
    }

    this.setData({
      loading: true,
      loadError: '',
      userFilter
    });

    const db = wx.cloud.database();
    const fetch = (query) => query
      .limit(100)
      .get()
      .then((res) => (res && res.data ? res.data : []));

    fetch(db.collection(COLLECTION_NAME).where(userFilter).orderBy('createdAt', 'desc'))
      .catch(() => fetch(db.collection(COLLECTION_NAME).where(userFilter)))
      .then((records) => {
        const matched = this.findTodayCompletedRecord(records);
        if (!matched) {
          this.setData({
            isCheckedIn: false,
            checkInTime: ''
          });
          return;
        }
        this.setData({
          isCheckedIn: true,
          checkInTime: this.formatTime(matched.timestamp)
        });
      })
      .catch((error) => {
        console.error('检查打卡状态失败:', error);
        this.setData({
          loadError: '检查打卡状态失败'
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  checkIn() {
    if (this.data.submitting) {
      return;
    }
    if (this.data.isCheckedIn) {
      wx.showToast({ title: '今日已打卡', icon: 'none' });
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: '当前基础库不支持云开发', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: '打卡中...', mask: true });

    const db = wx.cloud.database();
    const userFilter = this.resolveUserFilter();
    if (!userFilter) {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: '用户信息缺失，请重新登录', icon: 'none' });
      return;
    }

    const userInfo = wx.getStorageSync('userInfo') || {};
    let now = new Date();
    let rangeResult = null;
    const fetch = (query) => query
      .limit(100)
      .get()
      .then((res) => (res && res.data ? res.data : []));
    const fetchRecords = () => fetch(db.collection(COLLECTION_NAME).where(userFilter).orderBy('createdAt', 'desc'))
      .catch(() => fetch(db.collection(COLLECTION_NAME).where(userFilter)));

    this.verifyCheckInRange()
      .then((result) => {
        rangeResult = result;
        now = new Date();
        return fetchRecords();
      })
      .then((records) => {
        const todayRecord = this.findTodayRecord(records);
        const completedData = {
          checkInAt: now.toISOString(),
          status: 'completed',
          location: (rangeResult && rangeResult.fenceName) || '训练场地',
          notes: '今日训练打卡',
          checkinDistanceMeters: rangeResult && Number.isFinite(rangeResult.distanceMeters)
            ? Math.round(rangeResult.distanceMeters)
            : null,
          checkinRangeRadiusMeters: rangeResult && Number.isFinite(rangeResult.radiusMeters)
            ? Math.round(rangeResult.radiusMeters)
            : null,
          checkinLatitude: rangeResult && Number.isFinite(rangeResult.latitude) ? rangeResult.latitude : null,
          checkinLongitude: rangeResult && Number.isFinite(rangeResult.longitude) ? rangeResult.longitude : null,
          userId: userInfo.id || userInfo._id || '',
          userPhone: userInfo.phone || ''
        };

        if (todayRecord && todayRecord.raw && todayRecord.raw._id) {
          return db.collection(COLLECTION_NAME)
            .doc(todayRecord.raw._id)
            .update({
              data: completedData
            });
        }

        return db.collection(COLLECTION_NAME).add({
          data: {
            ...completedData,
            createdAt: db.serverDate()
          }
        });
      })
      .then(() => {
        const localUserInfo = wx.getStorageSync('userInfo') || {};
        const nextTotalCheckins = Math.max(0, Number(localUserInfo.totalCheckins || 0) + 1);
        wx.setStorageSync('userInfo', {
          ...localUserInfo,
          totalCheckins: nextTotalCheckins
        });
        this.setData({
          isCheckedIn: true,
          checkInTime: this.formatTime(now)
        });
        wx.showToast({
          title: '打卡成功',
          icon: 'success'
        });
      })
      .catch((error) => {
        if (error && error.__rangeValidation) {
          this.handleRangeValidationError(error);
          return;
        }
        console.error('打卡失败:', error);
        wx.showToast({ title: '打卡失败，请重试', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
      });
  }
});
