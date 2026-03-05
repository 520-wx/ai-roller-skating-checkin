const EVENT_COLLECTION = 'activity_events';
const ACTIVITY_LOG_COLLECTION = 'activities';

Page({
  data: {
    i18n: {
      titlePlaceholder: '请输入商品标题',
      descPlaceholder: '请输入商品描述',
      imageLabel: '商品图片',
      addImage: '添加图片',
      replaceImage: '更换图片',
      removeImage: '移除图片',
      submitButton: '发布商品',
      publishing: '发布中...'
    },
    title: '',
    description: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    deadlineDate: '',
    deadlineTime: '',
    maxParticipants: '',
    imageTempPath: '',
    submitting: false
  },

  onLoad() {
    this.initDefaultDateTime();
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

  pad(n) {
    return String(n).padStart(2, '0');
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
      return NaN;
    }
    return new Date(`${date} ${time}`.replace(/-/g, '/')).getTime();
  },

  bindTitleInput(e) {
    this.setData({ title: e.detail.value || '' });
  },

  bindDescriptionInput(e) {
    this.setData({ description: e.detail.value || '' });
  },

  bindStartDateChange(e) {
    this.setData({ startDate: e.detail.value || '' });
  },

  bindStartTimeChange(e) {
    this.setData({ startTime: e.detail.value || '' });
  },

  bindEndDateChange(e) {
    this.setData({ endDate: e.detail.value || '' });
  },

  bindEndTimeChange(e) {
    this.setData({ endTime: e.detail.value || '' });
  },

  bindDeadlineDateChange(e) {
    this.setData({ deadlineDate: e.detail.value || '' });
  },

  bindDeadlineTimeChange(e) {
    this.setData({ deadlineTime: e.detail.value || '' });
  },

  bindMaxParticipantsInput(e) {
    const raw = String(e.detail.value || '').replace(/[^\d]/g, '');
    this.setData({ maxParticipants: raw });
  },

  chooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const paths = res && res.tempFilePaths ? res.tempFilePaths : [];
        const picked = paths.length ? String(paths[0] || '') : '';
        if (!picked) {
          return;
        }
        this.setData({ imageTempPath: picked });
      }
    });
  },

  removeImage() {
    this.setData({ imageTempPath: '' });
  },

  previewImage() {
    const current = String(this.data.imageTempPath || '').trim();
    if (!current) {
      return;
    }
    wx.previewImage({ current, urls: [current] });
  },

  getFileExt(filePath, fallbackExt) {
    const match = String(filePath || '').match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    return match && match[1] ? match[1].toLowerCase() : fallbackExt;
  },

  uploadFileToCloud(filePath) {
    const ext = this.getFileExt(filePath, 'jpg');
    const cloudPath = `activity/events/images/${Date.now()}_${Math.floor(Math.random() * 100000)}.${ext}`;
    return wx.cloud.uploadFile({ cloudPath, filePath }).then((res) => (res && res.fileID ? res.fileID : ''));
  },

  uploadImageIfNeeded() {
    const imagePath = String(this.data.imageTempPath || '').trim();
    if (!imagePath) {
      return Promise.resolve('');
    }
    if (imagePath.startsWith('cloud://') || imagePath.startsWith('https://') || imagePath.startsWith('http://')) {
      return Promise.resolve(imagePath);
    }
    return this.uploadFileToCloud(imagePath);
  },

  createActivityLog(db, title, activityId) {
    return db.collection(ACTIVITY_LOG_COLLECTION).add({
      data: {
        icon: '🛍️',
        text: `发布商品：${title}`,
        relatedType: 'activity_event',
        relatedId: activityId || '',
        createdAt: db.serverDate()
      }
    }).catch(() => null);
  },

  submitPublish() {
    if (this.data.submitting) {
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: '当前微信基础库不支持云开发', icon: 'none' });
      return;
    }

    const title = String(this.data.title || '').trim();
    const description = String(this.data.description || '').trim();
    const startAt = `${this.data.startDate} ${this.data.startTime}`.trim();
    const endAt = `${this.data.endDate} ${this.data.endTime}`.trim();
    const deadlineAt = `${this.data.deadlineDate} ${this.data.deadlineTime}`.trim();
    const startTs = this.toTimestamp(this.data.startDate, this.data.startTime);
    const endTs = this.toTimestamp(this.data.endDate, this.data.endTime);
    const deadlineTs = this.toTimestamp(this.data.deadlineDate, this.data.deadlineTime);

    if (!title) {
      wx.showToast({ title: '请输入商品标题', icon: 'none' });
      return;
    }
    if (Number.isNaN(startTs) || Number.isNaN(endTs) || Number.isNaN(deadlineTs)) {
      wx.showToast({ title: '请完整选择时间', icon: 'none' });
      return;
    }
    if (endTs <= startTs) {
      wx.showToast({ title: '下架时间需晚于上架时间', icon: 'none' });
      return;
    }
    if (deadlineTs > startTs) {
      wx.showToast({ title: '开售时间不能晚于上架时间', icon: 'none' });
      return;
    }

    const userInfo = wx.getStorageSync('userInfo') || {};
    const coachId = String(userInfo.id || userInfo._id || '').trim();
    const coachName = String(userInfo.name || '').trim() || '教练';
    const maxParticipantsNum = Number(this.data.maxParticipants || 0);

    this.setData({ submitting: true });
    wx.showLoading({ title: this.data.i18n.publishing, mask: true });

    const db = wx.cloud.database();
    this.uploadImageIfNeeded()
      .then((imageUrl) => db.collection(EVENT_COLLECTION).add({
        data: {
          title,
          description,
          startAt,
          endAt,
          deadlineAt,
          imageUrl: imageUrl || '',
          maxParticipants: Number.isFinite(maxParticipantsNum) ? Math.max(0, maxParticipantsNum) : 0,
          enrollCount: 0,
          status: 'active',
          coachId,
          coachName,
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      }))
      .then((res) => {
        const activityId = res && res._id ? res._id : '';
        return this.createActivityLog(db, title, activityId);
      })
      .then(() => {
        wx.showToast({ title: '发布成功', icon: 'success' });
        setTimeout(() => {
          wx.navigateBack();
        }, 300);
      })
      .catch((error) => {
        console.error('publish product failed:', error);
        wx.showToast({ title: '发布失败，请重试', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
      });
  }
});
