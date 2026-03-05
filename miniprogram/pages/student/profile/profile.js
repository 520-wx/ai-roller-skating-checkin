const USER_COLLECTION = 'users';
const CHECKIN_COLLECTION = 'checkins';

Page({
  data: {
    userInfo: {
      name: '',
      phone: '',
      avatarUrl: '',
      joinDate: '',
      level: 0,
      totalCheckins: 0,
      continuousDays: 0,
      courseCount: 0,
      totalFlowers: 0
    },
    accountRole: 'user',
    displayRole: '普通用户',
    loading: false
  },

  onLoad() {
    this.loadUserInfo();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
    this.loadUserInfo();
  },

  initCloud() {
    if (!wx.cloud) {
      return false;
    }
    wx.cloud.init({ env: getApp().globalData.env, traceUser: true });
    return true;
  },

  normalizePhone(phone) {
    return String(phone || '').replace(/\s+/g, '');
  },

  isValidPhone(phone) {
    return /^1\d{10}$/.test(phone);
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

  getCurrentUserId() {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    return localUserInfo.id || localUserInfo._id || '';
  },

  getCurrentLocalUser() {
    return wx.getStorageSync('userInfo') || {};
  },

  resolveUserFilter() {
    const localUserInfo = this.getCurrentLocalUser();
    const userId = localUserInfo.id || localUserInfo._id || '';
    const phone = this.normalizePhone(localUserInfo.phone);
    if (userId) {
      return { userId };
    }
    if (phone) {
      return { userPhone: phone };
    }
    return null;
  },

  getFileExt(filePath, fallbackExt) {
    const match = String(filePath || '').match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    return match && match[1] ? match[1].toLowerCase() : fallbackExt;
  },

  uploadAvatarToCloud(tempFilePath) {
    if (!this.initCloud()) {
      return Promise.reject(new Error('cloud_not_supported'));
    }
    const ext = this.getFileExt(tempFilePath, 'jpg');
    const userId = this.getCurrentUserId() || 'user';
    const cloudPath = `users/avatars/${userId}_${Date.now()}.${ext}`;
    return wx.cloud.uploadFile({ cloudPath, filePath: tempFilePath })
      .then((res) => {
        const fileID = res && res.fileID ? res.fileID : '';
        if (!fileID) {
          throw new Error('avatar_upload_failed');
        }
        return fileID;
      });
  },

  updateUserProfileInCloud(patch) {
    if (!this.initCloud()) {
      return Promise.reject(new Error('cloud_not_supported'));
    }

    const db = wx.cloud.database();
    const data = { ...patch, updatedAt: new Date() };
    const userId = this.getCurrentUserId();
    if (userId) {
      return db.collection(USER_COLLECTION).doc(userId).update({ data });
    }

    const localUserInfo = this.getCurrentLocalUser();
    const openid = String(localUserInfo.openid || '').trim();
    const phone = this.normalizePhone(localUserInfo.phone);

    if (openid) {
      return db.collection(USER_COLLECTION).where({ openid }).limit(1).get()
        .then((res) => {
          const list = res && Array.isArray(res.data) ? res.data : [];
          const user = list[0] || null;
          if (!user || !user._id) {
            throw new Error('user_not_found');
          }
          return db.collection(USER_COLLECTION).doc(user._id).update({ data });
        });
    }

    if (phone && this.isValidPhone(phone)) {
      return db.collection(USER_COLLECTION).where({ phone }).limit(1).get()
        .then((res) => {
          const list = res && Array.isArray(res.data) ? res.data : [];
          const user = list[0] || null;
          if (!user || !user._id) {
            throw new Error('user_not_found');
          }
          return db.collection(USER_COLLECTION).doc(user._id).update({ data });
        });
    }

    return Promise.reject(new Error('user_not_found'));
  },

  applyLocalUserPatch(patch) {
    const localUserInfo = this.getCurrentLocalUser();
    wx.setStorageSync('userInfo', { ...localUserInfo, ...patch });
  },

  resolveAccountRole(role) {
    const raw = String(role || '').toLowerCase();
    if (raw === 'coach') return 'coach';
    if (raw === 'student') return 'student';
    return 'user';
  },

  resolveDisplayRole(role) {
    if (role === 'coach') return '教练';
    if (role === 'student') return '学员';
    return '普通用户';
  },

  formatDate(value) {
    if (!value) return '';
    if (typeof value === 'string') return value.slice(0, 10);

    let dateObj = null;
    if (value instanceof Date) {
      dateObj = value;
    } else if (value && typeof value.toDate === 'function') {
      dateObj = value.toDate();
    } else if (value && typeof value._seconds === 'number') {
      dateObj = new Date(value._seconds * 1000);
    } else {
      dateObj = new Date(value);
    }

    if (!dateObj || Number.isNaN(dateObj.getTime())) return '';

    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  },

  toDateObject(value) {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === 'string' || typeof value === 'number') {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (value && typeof value.toDate === 'function') {
      const d = value.toDate();
      return d && !Number.isNaN(d.getTime()) ? d : null;
    }
    if (value && typeof value._seconds === 'number') {
      const d = new Date(value._seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  },

  formatDateKey(value) {
    const dateObj = this.toDateObject(value);
    if (!dateObj) {
      return '';
    }
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  calcContinuousDays(records) {
    const list = Array.isArray(records) ? records : [];
    if (!list.length) {
      return 0;
    }
    const daySet = new Set(
      list
        .map((item) => this.formatDateKey(item && (item.checkInAt || item.createdAt || item.time)))
        .filter(Boolean)
    );
    if (!daySet.size) {
      return 0;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = this.formatDateKey(today);
    if (!daySet.has(todayKey)) {
      return 0;
    }

    let continuousDays = 0;
    const cursor = new Date(today.getTime());
    while (true) {
      const key = this.formatDateKey(cursor);
      if (!daySet.has(key)) {
        break;
      }
      continuousDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return continuousDays;
  },

  loadUserInfo() {
    const localUserInfo = this.getCurrentLocalUser();
    const accountRole = this.resolveAccountRole(wx.getStorageSync('accountRole') || localUserInfo.role);

    this.setData({
      userInfo: {
        name: localUserInfo.name || '未设置',
        phone: localUserInfo.phone || '未设置',
        avatarUrl: this.normalizeAvatarUrl(localUserInfo.avatarUrl),
        joinDate: this.formatDate(localUserInfo.joinDate || localUserInfo.createdAt) || '未设置',
        level: Number(localUserInfo.level || 0),
        totalCheckins: Number(localUserInfo.totalCheckins || 0),
        continuousDays: Number(localUserInfo.continuousDays || 0),
        courseCount: Number(localUserInfo.courseCount || 0),
        totalFlowers: Number(localUserInfo.totalFlowers || 0)
      },
      accountRole,
      displayRole: this.resolveDisplayRole(accountRole),
      loading: false
    });
    this.refreshCheckinStatsFromCloud();
    this.refreshFlowerSummaryFromCloud();
  },

  refreshCheckinStatsFromCloud() {
    if (!this.initCloud()) {
      return;
    }
    const userFilter = this.resolveUserFilter();
    if (!userFilter) {
      return;
    }
    const db = wx.cloud.database();
    const completedFilter = {
      ...userFilter,
      status: 'completed'
    };
    const countTask = db.collection(CHECKIN_COLLECTION).where(completedFilter).count().catch(() => ({ total: 0 }));
    const listTask = db.collection(CHECKIN_COLLECTION).where(completedFilter).limit(500).get().catch(() => ({ data: [] }));

    Promise.all([countTask, listTask])
      .then(([countRes, listRes]) => {
        const nextTotalCheckins = Math.max(0, Number(countRes && countRes.total ? countRes.total : 0));
        const records = listRes && Array.isArray(listRes.data) ? listRes.data : [];
        const nextContinuousDays = Math.max(0, this.calcContinuousDays(records));
        this.applyLocalUserPatch({
          totalCheckins: nextTotalCheckins,
          continuousDays: nextContinuousDays
        });
        this.setData({
          userInfo: {
            ...this.data.userInfo,
            totalCheckins: nextTotalCheckins,
            continuousDays: nextContinuousDays
          }
        });
      })
      .catch((error) => {
        console.error('加载打卡统计失败:', error);
      });
  },

  refreshFlowerSummaryFromCloud() {
    if (!this.initCloud()) {
      return;
    }
    wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'getStudentFlowerSummary'
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          return;
        }
        const totalFlowers = Math.max(0, Number(result.totalFlowerCount || 0));
        this.applyLocalUserPatch({ totalFlowers });
        this.setData({
          userInfo: {
            ...this.data.userInfo,
            totalFlowers
          }
        });
      })
      .catch((error) => {
        console.error('加载小红花统计失败:', error);
      });
  },

  bindPhoneInCloud(phone) {
    if (!this.initCloud()) {
      return Promise.reject(new Error('cloud_not_supported'));
    }

    const localUserInfo = this.getCurrentLocalUser();
    return wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'bindUserPhone',
        phone,
        userId: localUserInfo.id || localUserInfo._id || ''
      }
    }).then((res) => {
      const result = res && res.result ? res.result : {};
      if (typeof result.success === 'undefined') {
        throw new Error('function_not_updated');
      }
      if (!result.success) {
        throw new Error(result.message || 'bind_phone_failed');
      }
      return result.user || {};
    });
  },

  changeAvatar() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const list = res && res.tempFilePaths ? res.tempFilePaths : [];
        const tempFilePath = list[0] || '';
        const previousAvatar = this.normalizeAvatarUrl(this.data.userInfo.avatarUrl);
        if (!tempFilePath) {
          wx.showToast({ title: '图片读取失败', icon: 'none' });
          return;
        }

        this.applyLocalUserPatch({ avatarUrl: tempFilePath });
        this.setData({ userInfo: { ...this.data.userInfo, avatarUrl: tempFilePath } });

        wx.showLoading({ title: '上传中...', mask: true });
        let cloudAvatarUrl = '';
        this.uploadAvatarToCloud(tempFilePath)
          .then((fileID) => {
            cloudAvatarUrl = fileID;
            return this.updateUserProfileInCloud({ avatarUrl: cloudAvatarUrl });
          })
          .then(() => {
            this.applyLocalUserPatch({ avatarUrl: cloudAvatarUrl });
            this.setData({ userInfo: { ...this.data.userInfo, avatarUrl: cloudAvatarUrl } });
            wx.showToast({ title: '头像已更新', icon: 'success' });
          })
          .catch((error) => {
            console.error('更新头像失败:', error);
            this.applyLocalUserPatch({ avatarUrl: previousAvatar });
            this.setData({ userInfo: { ...this.data.userInfo, avatarUrl: previousAvatar } });
            wx.showToast({ title: '头像上传失败，请重试', icon: 'none' });
          })
          .finally(() => {
            wx.hideLoading();
          });
      },
      fail: () => {
        wx.showToast({ title: '选择图片失败', icon: 'none' });
      }
    });
  },

  editProfile() {
    const currentName = String(this.data.userInfo.name || '').trim();
    wx.showModal({
      title: '编辑昵称',
      editable: true,
      placeholderText: '请输入昵称',
      content: currentName,
      success: (res) => {
        if (!res.confirm) {
          return;
        }
        const name = String(res.content || '').trim();
        if (!name) {
          wx.showToast({ title: '昵称不能为空', icon: 'none' });
          return;
        }
        if (name.length > 20) {
          wx.showToast({ title: '昵称最多20个字', icon: 'none' });
          return;
        }

        this.applyLocalUserPatch({ name, nickName: name });
        this.setData({ userInfo: { ...this.data.userInfo, name } });

        wx.showLoading({ title: '保存中...', mask: true });
        this.updateUserProfileInCloud({ name, nickName: name })
          .then(() => {
            wx.showToast({ title: '昵称已更新', icon: 'success' });
          })
          .catch((error) => {
            console.error('更新昵称失败:', error);
            wx.showToast({ title: '昵称已本地更新，云端同步失败', icon: 'none' });
          })
          .finally(() => {
            wx.hideLoading();
          });
      }
    });
  },

  editPhone() {
    const currentPhone = this.normalizePhone(this.data.userInfo.phone);
    wx.showModal({
      title: '绑定手机号',
      editable: true,
      placeholderText: '请输入11位手机号',
      content: this.isValidPhone(currentPhone) ? currentPhone : '',
      success: (modalRes) => {
        if (!modalRes.confirm) {
          return;
        }

        const phone = this.normalizePhone(modalRes.content);
        if (!this.isValidPhone(phone)) {
          wx.showToast({ title: '请输入正确手机号', icon: 'none' });
          return;
        }

        wx.showLoading({ title: '绑定中...', mask: true });
        this.bindPhoneInCloud(phone)
          .then(() => {
            this.applyLocalUserPatch({ phone });
            this.setData({ userInfo: { ...this.data.userInfo, phone } });
            wx.showToast({ title: '绑定成功', icon: 'success' });
          })
          .catch((error) => {
            console.error('绑定手机号失败:', error);
            const msg = String((error && error.message) || '');
            if (msg.includes('phone_in_use')) {
              wx.showToast({ title: '手机号已被使用', icon: 'none' });
              return;
            }
            if (msg.includes('function_not_updated')) {
              wx.showToast({ title: '请重新部署 quickstartFunctions', icon: 'none' });
              return;
            }
            wx.showToast({ title: '绑定失败，请重试', icon: 'none' });
          })
          .finally(() => {
            wx.hideLoading();
          });
      }
    });
  },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('userRole');
          wx.removeStorageSync('accountRole');
          wx.removeStorageSync('userInfo');
          wx.reLaunch({ url: '/pages/login/login' });
        }
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '轮滑训练打卡',
      path: '/pages/login/login',
      imageUrl: '/images/avatar.png'
    };
  }
});



