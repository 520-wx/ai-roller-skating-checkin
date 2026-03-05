const COLLECTION_NAME = {
  USERS: 'users',
  CHECKINS: 'checkins',
  COURSES: 'courses'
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
      id: '',
      name: '未设置',
      phone: '',
      organization: '',
      joinDate: '',
      avatarUrl: '',
      levelLabel: ''
    },
    stats: {
      studentCount: 0,
      totalCheckins: 0,
      courseCount: 0
    }
  },

  onLoad() {
    const accountRole = String(wx.getStorageSync('accountRole') || '').toLowerCase();
    if (accountRole === 'coach') {
      wx.setStorageSync('userRole', 'coach');
    }
    this.loadAllData();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setTabBarList();
      this.getTabBar().setData({ selected: 3 });
    }
    this.loadAllData();
  },

  initCloud() {
    if (!wx.cloud) {
      return false;
    }
    wx.cloud.init({ env: getApp().globalData.env, traceUser: true });
    return true;
  },

  getCurrentCoachId() {
    const userInfo = wx.getStorageSync('userInfo') || {};
    return userInfo.id || userInfo._id || '';
  },

  getCurrentLocalUser() {
    return wx.getStorageSync('userInfo') || {};
  },

  getFileExt(filePath, fallbackExt) {
    const match = String(filePath || '').match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    return match && match[1] ? match[1].toLowerCase() : fallbackExt;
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

  normalizeAvatarUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    if (lower === 'none' || lower === 'null' || lower === 'undefined') return '';
    if (
      lower.includes('/__tmp__/')
      || lower.startsWith('http://127.0.0.1')
      || lower.startsWith('wxfile://')
      || lower.startsWith('file://')
      || lower.startsWith('blob:')
    ) return '';
    return raw;
  },

  resolveCoachLevelLabel(level) {
    if (typeof level === 'number' && Number.isFinite(level)) {
      return LEVEL_LABEL_BY_CODE[level] || '';
    }
    const raw = String(level || '').trim();
    if (!raw) return '';

    if (LEVEL_LABEL_BY_CODE[raw]) return LEVEL_LABEL_BY_CODE[raw];
    if (Object.values(LEVEL_LABEL_BY_CODE).includes(raw)) return raw;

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
      id: safeItem._id || safeItem.id || '',
      name: safeItem.name || '未设置',
      phone: safeItem.phone || '',
      organization: safeItem.organization || '',
      joinDate: this.formatDate(safeItem.joinDate || safeItem.createdAt) || '未设置',
      avatarUrl: this.normalizeAvatarUrl(safeItem.avatarUrl),
      levelLabel: this.resolveCoachLevelLabel(safeItem.level)
    };
  },

  syncLocalCoachInfo(coachDoc) {
    const localUserInfo = this.getCurrentLocalUser();
    if (!localUserInfo || (!localUserInfo.id && !localUserInfo._id)) return;

    wx.setStorageSync('userInfo', {
      ...localUserInfo,
      name: coachDoc.name || localUserInfo.name || '',
      phone: coachDoc.phone || localUserInfo.phone || '',
      avatarUrl: this.normalizeAvatarUrl(coachDoc.avatarUrl) || this.normalizeAvatarUrl(localUserInfo.avatarUrl),
      level: typeof coachDoc.level === 'undefined' ? localUserInfo.level : coachDoc.level,
      openid: coachDoc.openid || localUserInfo.openid || ''
    });
  },

  fetchCoachById(db, coachId) {
    if (!coachId) return Promise.resolve(null);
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

  loadCoachInfo() {
    if (!this.initCloud()) return Promise.resolve(null);

    const db = wx.cloud.database();
    const coachId = this.getCurrentCoachId();
    const request = coachId
      ? this.fetchCoachById(db, coachId).then((doc) => doc || this.fetchAnyCoach(db))
      : this.fetchAnyCoach(db);

    return Promise.resolve(request)
      .then((coachDoc) => {
        if (!coachDoc) return null;
        this.setData({ coachInfo: this.buildCoachInfo(coachDoc) });
        this.syncLocalCoachInfo(coachDoc);
        return coachDoc;
      });
  },

  loadStats() {
    if (!this.initCloud()) return Promise.resolve();

    const db = wx.cloud.database();
    const coachId = this.getCurrentCoachId();
    const studentFilter = { role: 'student' };
    if (coachId) studentFilter.coachId = coachId;

    const checkinFilter = { status: 'completed' };
    if (coachId) checkinFilter.coachId = coachId;

    const courseFilter = coachId ? { coachId } : {};

    const getStudentCount = db.collection(COLLECTION_NAME.USERS).where(studentFilter).count().catch(() => ({ total: 0 }));
    const getCheckinsCount = db.collection(COLLECTION_NAME.CHECKINS).where(checkinFilter).count().catch(() => ({ total: 0 }));
    const getCourseCount = db.collection(COLLECTION_NAME.COURSES).where(courseFilter).count().catch(() => ({ total: 0 }));

    return Promise.all([getStudentCount, getCheckinsCount, getCourseCount])
      .then(([studentsRes, checkinsRes, coursesRes]) => {
        this.setData({
          stats: {
            studentCount: studentsRes && studentsRes.total ? studentsRes.total : 0,
            totalCheckins: checkinsRes && checkinsRes.total ? checkinsRes.total : 0,
            courseCount: coursesRes && coursesRes.total ? coursesRes.total : 0
          }
        });
      })
      .catch((error) => {
        console.error('load coach profile stats failed:', error);
        this.setData({ stats: { studentCount: 0, totalCheckins: 0, courseCount: 0 } });
      });
  },

  loadAllData() {
    return Promise.all([this.loadCoachInfo(), this.loadStats()])
      .catch((error) => {
        console.error('load coach profile data failed:', error);
      });
  },

  updateCoachProfileInCloud(patch) {
    if (!this.initCloud()) {
      return Promise.reject(new Error('cloud_not_supported'));
    }

    const db = wx.cloud.database();
    const data = { ...patch, updatedAt: new Date() };
    const coachId = this.getCurrentCoachId();
    if (coachId) {
      return db.collection(COLLECTION_NAME.USERS).doc(coachId).update({ data });
    }

    const localUserInfo = this.getCurrentLocalUser();
    const openid = String(localUserInfo.openid || '').trim();
    const phone = String(localUserInfo.phone || '').replace(/\s+/g, '');

    if (openid) {
      return db.collection(COLLECTION_NAME.USERS).where({ openid }).limit(1).get()
        .then((res) => {
          const list = res && Array.isArray(res.data) ? res.data : [];
          const user = list[0] || null;
          if (!user || !user._id) throw new Error('user_not_found');
          return db.collection(COLLECTION_NAME.USERS).doc(user._id).update({ data });
        });
    }

    if (phone && /^1\d{10}$/.test(phone)) {
      return db.collection(COLLECTION_NAME.USERS).where({ phone }).limit(1).get()
        .then((res) => {
          const list = res && Array.isArray(res.data) ? res.data : [];
          const user = list[0] || null;
          if (!user || !user._id) throw new Error('user_not_found');
          return db.collection(COLLECTION_NAME.USERS).doc(user._id).update({ data });
        });
    }

    return Promise.reject(new Error('user_not_found'));
  },

  applyLocalCoachPatch(patch) {
    const localUserInfo = this.getCurrentLocalUser();
    wx.setStorageSync('userInfo', { ...localUserInfo, ...patch });
  },

  uploadAvatarToCloud(tempFilePath) {
    if (!this.initCloud()) {
      return Promise.reject(new Error('cloud_not_supported'));
    }
    const ext = this.getFileExt(tempFilePath, 'jpg');
    const coachId = this.getCurrentCoachId() || 'coach';
    const cloudPath = `users/avatars/${coachId}_${Date.now()}.${ext}`;
    return wx.cloud.uploadFile({ cloudPath, filePath: tempFilePath })
      .then((res) => {
        const fileID = res && res.fileID ? res.fileID : '';
        if (!fileID) {
          throw new Error('avatar_upload_failed');
        }
        return fileID;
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
        const previousAvatar = this.normalizeAvatarUrl(this.data.coachInfo.avatarUrl);
        if (!tempFilePath) {
          wx.showToast({ title: '图片读取失败', icon: 'none' });
          return;
        }

        this.applyLocalCoachPatch({ avatarUrl: tempFilePath });
        this.setData({ coachInfo: { ...this.data.coachInfo, avatarUrl: tempFilePath } });

        wx.showLoading({ title: '同步中...', mask: true });
        let cloudAvatarUrl = '';
        this.uploadAvatarToCloud(tempFilePath)
          .then((fileID) => {
            cloudAvatarUrl = fileID;
            return this.updateCoachProfileInCloud({ avatarUrl: cloudAvatarUrl });
          })
          .then(() => {
            this.applyLocalCoachPatch({ avatarUrl: cloudAvatarUrl });
            this.setData({ coachInfo: { ...this.data.coachInfo, avatarUrl: cloudAvatarUrl } });
            wx.showToast({ title: '头像已更新', icon: 'success' });
          })
          .catch((error) => {
            console.error('更新头像失败:', error);
            this.applyLocalCoachPatch({ avatarUrl: previousAvatar });
            this.setData({ coachInfo: { ...this.data.coachInfo, avatarUrl: previousAvatar } });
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

  editPhone() {
    wx.showToast({ title: '修改手机号功能开发中', icon: 'none' });
  },

  goToCommunityManage() {
    wx.navigateTo({ url: '/pages/coach/community/manage/manage' });
  },

  editProfile() {
    const currentName = String(this.data.coachInfo.name || '').trim();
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

        this.applyLocalCoachPatch({ name, nickName: name });
        this.setData({ coachInfo: { ...this.data.coachInfo, name } });

        wx.showLoading({ title: '同步中...', mask: true });
        this.updateCoachProfileInCloud({ name, nickName: name })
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
  }
});


