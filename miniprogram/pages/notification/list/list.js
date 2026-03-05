Page({
  data: {
    notifications: [],
    unreadCount: 0,
    isStudentMode: false,
    loading: false,
    loadError: ''
  },

  onLoad() {
    this.setData({
      isStudentMode: this.resolveStudentMode()
    });
    this.loadNotifications();
  },

  onShow() {
    this.setData({
      isStudentMode: this.resolveStudentMode()
    });
    this.loadNotifications();
  },

  onPullDownRefresh() {
    this.loadNotifications(true);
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

  resolveStudentMode() {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    const roleList = [
      wx.getStorageSync('accountRole'),
      wx.getStorageSync('userRole'),
      localUserInfo.role
    ];
    const hasCoachAccess = roleList.some((role) => {
      const raw = String(role || '').trim().toLowerCase();
      return raw === 'coach' || raw === 'admin';
    });
    return !hasCoachAccess;
  },

  normalizeDate(value) {
    if (!value) {
      return '-';
    }
    if (typeof value === 'string') {
      return value.slice(0, 16).replace('T', ' ');
    }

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

    if (!dateObj || Number.isNaN(dateObj.getTime())) {
      return '-';
    }
    const pad = (num) => String(num).padStart(2, '0');
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  },

  normalizeItem(item) {
    const safeItem = item || {};
    const isStudentMode = !!this.data.isStudentMode;
    const title = safeItem.title || '消息通知';
    const content = safeItem.content || '';
    const rawText = content || title;
    const type = String(safeItem.type || 'system').toLowerCase();
    const senderName = String(safeItem.senderName || '').trim();
    const isBookingMessage = type === 'schedule_booking' || rawText.includes('预约了');
    let displayText = rawText || '消息通知';

    if (type === 'schedule_booking' || isBookingMessage) {
      const timeText = String(rawText).replace(/^[^，。:：]{1,20}(学生)?预约了/, '').trim();
      if (isStudentMode) {
        displayText = `您预约了${timeText ? ` ${timeText}` : ''}`.trim();
      } else {
        const name = senderName || '某某';
        displayText = `${name}预约了${timeText ? ` ${timeText}` : ''}`.trim();
      }
    } else if (type === 'community_comment_reply') {
      displayText = `${senderName || '有人'}回复了你的评论`;
    } else if (type === 'community_post_reply') {
      displayText = `${senderName || '有人'}回复了你的帖子`;
    } else if (type === 'community_post_comment') {
      displayText = `${senderName || '有人'}评论了你的帖子`;
    }

    return {
      id: safeItem.id || safeItem._id || '',
      type,
      relatedType: String(safeItem.relatedType || '').toLowerCase(),
      senderName,
      title,
      content,
      displayText,
      isBookingMessage,
      relatedPath: safeItem.relatedPath || '',
      isRead: !!safeItem.isRead,
      timeText: this.normalizeDate(safeItem.createdAt || safeItem.updatedAt)
    };
  },

  loadNotifications(isPullDown) {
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

    this.setData({
      loading: true,
      loadError: ''
    });

    wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'listNotifications'
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          const msg = String(result.message || '');
          if (msg.includes('user_not_found')) {
            this.setData({
              notifications: [],
              unreadCount: 0,
              loadError: '请重新登录后查看通知'
            });
            return;
          }
          if (msg.includes('unsupported_type')) {
            this.setData({
              notifications: [],
              unreadCount: 0,
              loadError: '云函数版本过旧，请重新部署 quickstartFunctions'
            });
            return;
          }
          throw new Error(msg || 'list_notifications_failed');
        }

        const list = Array.isArray(result.notifications) ? result.notifications : [];
        const normalizedList = list.map((item) => this.normalizeItem(item));
        const finalList = this.data.isStudentMode
          ? normalizedList
          : normalizedList.filter((item) => item.isBookingMessage);
        const unreadCount = finalList.reduce((count, item) => {
          return item.isRead ? count : count + 1;
        }, 0);
        this.setData({
          notifications: finalList,
          unreadCount
        });
      })
      .catch((error) => {
        console.error('加载通知失败:', error);
        const errorText = String((error && error.message) || '');
        this.setData({
          notifications: [],
          unreadCount: 0,
          loadError: errorText.includes('unsupported_type')
            ? '云函数版本过旧，请重新部署 quickstartFunctions'
            : '加载通知失败，请稍后重试'
        });
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
      });
  },

  markSingleRead(id) {
    if (!id || !this.initCloud()) {
      return Promise.resolve();
    }
    return wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'markNotificationRead',
        notificationId: id
      }
    }).then((res) => {
      const result = res && res.result ? res.result : {};
      if (!result.success) {
        return;
      }
      let unreadCount = this.data.unreadCount;
      const list = (this.data.notifications || []).map((item) => {
        if (item.id !== id || item.isRead) {
          return item;
        }
        unreadCount = Math.max(0, unreadCount - 1);
        return {
          ...item,
          isRead: true
        };
      });
      this.setData({
        notifications: list,
        unreadCount
      });
    }).catch(() => {});
  },

  openNotificationDetail(item) {
    const safeItem = item || {};
    const isBookingMessage = safeItem.type === 'schedule_booking' || safeItem.isBookingMessage;
    const title = encodeURIComponent(String(isBookingMessage ? '预约详情' : (safeItem.title || '消息详情')));
    const content = encodeURIComponent(String(isBookingMessage
      ? (safeItem.content || safeItem.displayText || '')
      : (safeItem.displayText || safeItem.content || '')));
    const timeText = encodeURIComponent(String(safeItem.timeText || ''));
    wx.navigateTo({
      url: `/pages/notification/detail/detail?title=${title}&content=${content}&timeText=${timeText}`
    });
  },

  tapItem(e) {
    const id = String(e.currentTarget.dataset.id || '');
    const targetItem = (this.data.notifications || []).find((item) => item.id === id) || {};
    this.markSingleRead(id).finally(() => {
      this.openNotificationDetail(targetItem);
    });
  }
});
