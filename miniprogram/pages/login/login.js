const USER_COLLECTION = 'users';

Page({
  data: {
    phone: '',
    password: '',
    submitting: false
  },

  bindPhoneInput(e) {
    this.setData({ phone: e.detail.value || '' });
  },

  bindPasswordInput(e) {
    this.setData({ password: e.detail.value || '' });
  },

  normalizePhone(phone) {
    return String(phone || '').replace(/\s+/g, '');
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

  isValidPhone(phone) {
    return /^1\d{10}$/.test(phone);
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

  resolveRole(role) {
    const raw = String(role || '').toLowerCase();
    if (raw === 'admin') {
      return 'admin';
    }
    if (raw === 'coach') {
      return 'coach';
    }
    if (raw === 'student') {
      return 'student';
    }
    return 'user';
  },

  saveSession(user) {
    const accountRole = this.resolveRole(user.role);
    let runtimeRole = 'student';
    if (accountRole === 'admin') {
      runtimeRole = 'admin';
    } else if (accountRole === 'coach') {
      runtimeRole = 'coach';
    }
    const userInfo = {
      id: user._id || user.id || '',
      name: user.name || user.nickName || '',
      phone: user.phone || '',
      avatarUrl: this.normalizeAvatarUrl(user.avatarUrl),
      level: user.level,
      role: accountRole,
      status: user.status || 'active',
      coachId: user.coachId || '',
      openid: user.openid || ''
    };

    wx.setStorageSync('accountRole', accountRole);
    wx.setStorageSync('userRole', runtimeRole);
    wx.setStorageSync('userInfo', userInfo);
    return runtimeRole;
  },

  redirectByRole(runtimeRole) {
    if (runtimeRole === 'admin') {
      wx.reLaunch({ url: '/pages/coach/community/manage/manage' });
      return;
    }
    if (runtimeRole === 'coach') {
      wx.reLaunch({ url: '/pages/coach/index/index' });
      return;
    }
    wx.switchTab({ url: '/pages/student/index/index' });
  },

  fetchUserByPhone(phone) {
    const db = wx.cloud.database();
    return db.collection(USER_COLLECTION)
      .where({ phone })
      .limit(1)
      .get()
      .then((res) => {
        const list = res && res.data ? res.data : [];
        return list.length ? list[0] : null;
      });
  },

  buildDefaultPhoneUser(phone) {
    const tail = phone.slice(-4);
    return {
      name: `鐢ㄦ埛${tail}`,
      phone,
      role: 'user',
      status: 'active',
      avatarUrl: '',
      createdAt: new Date(),
      updatedAt: new Date()
    };
  },

  fetchOrCreateUserByPhone(phone) {
    const db = wx.cloud.database();
    return this.fetchUserByPhone(phone)
      .then((user) => {
        if (user) {
          return user;
        }
        const data = this.buildDefaultPhoneUser(phone);
        return db.collection(USER_COLLECTION)
          .add({ data })
          .then((addRes) => ({
            _id: addRes && addRes._id ? addRes._id : '',
            ...data
          }));
      });
  },

  getOpenIdFromCloud() {
    return wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: { type: 'getOpenId' }
    }).then((res) => {
      const result = res && res.result ? res.result : {};
      const openid = result.openid || '';
      if (!openid) {
        throw new Error('openid_not_found');
      }
      return openid;
    });
  },

  fetchUserByOpenId(openid) {
    const db = wx.cloud.database();
    return db.collection(USER_COLLECTION)
      .where({ openid })
      .limit(1)
      .get()
      .then((res) => {
        const list = res && res.data ? res.data : [];
        return list.length ? list[0] : null;
      });
  },

  buildDefaultWechatUser(openid, phone) {
    const tail = openid.slice(-6);
    const data = {
      name: `微信用户${tail}`,
      role: 'user',
      status: 'active',
      avatarUrl: '',
      openid,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    if (phone) {
      data.phone = phone;
    }
    return data;
  },

  updateUserDoc(docId, patch) {
    if (!docId) {
      return Promise.resolve();
    }
    const db = wx.cloud.database();
    return db.collection(USER_COLLECTION).doc(docId).update({
      data: {
        ...patch,
        updatedAt: new Date()
      }
    });
  },

  fetchOrCreateUserByOpenId(openid, phone) {
    const db = wx.cloud.database();
    return this.fetchUserByOpenId(openid)
      .then((openIdUser) => {
        if (openIdUser) {
          if (phone && !openIdUser.phone) {
            return this.updateUserDoc(openIdUser._id, { phone })
              .then(() => ({
                ...openIdUser,
                phone
              }));
          }
          return openIdUser;
        }

        if (phone) {
          return this.fetchUserByPhone(phone)
            .then((phoneUser) => {
              if (!phoneUser) {
                return null;
              }
              if (phoneUser.openid && phoneUser.openid !== openid) {
                throw new Error('phone_bound_to_other_wechat');
              }
              const patch = {};
              if (!phoneUser.openid) {
                patch.openid = openid;
              }
              if (Object.keys(patch).length) {
                return this.updateUserDoc(phoneUser._id, patch)
                  .then(() => ({
                    ...phoneUser,
                    ...patch
                  }));
              }
              return phoneUser;
            });
        }

        return null;
      })
      .then((resolvedUser) => {
        if (resolvedUser) {
          return resolvedUser;
        }
        const data = this.buildDefaultWechatUser(openid, phone);
        return db.collection(USER_COLLECTION)
          .add({ data })
          .then((addRes) => ({
            _id: addRes && addRes._id ? addRes._id : '',
            ...data
          }));
      });
  },

  loginByPhone(requirePassword) {
    if (this.data.submitting) {
      return;
    }

    const phone = this.normalizePhone(this.data.phone);
    const password = this.data.password || '';

    if (!this.isValidPhone(phone)) {
      wx.showToast({ title: '请输入正确手机号', icon: 'none' });
      return;
    }
    if (requirePassword && !password) {
      wx.showToast({ title: '请输入密码', icon: 'none' });
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: '当前基础库不支持云开发', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: '登录中...', mask: true });

    this.fetchOrCreateUserByPhone(phone)
      .then((user) => {
        if (!user) {
          throw new Error('user_not_found');
        }
        const runtimeRole = this.saveSession(user);
        wx.showToast({ title: '登录成功', icon: 'success' });
        setTimeout(() => {
          this.redirectByRole(runtimeRole);
        }, 300);
      })
      .catch((error) => {
        console.error('登录失败:', error);
        wx.showToast({ title: '登录失败，请重试', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
      });
  },

  loginWithPassword() {
    this.loginByPhone(true);
  },

  loginWithWechat() {
    if (this.data.submitting) {
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: '当前基础库不支持云开发', icon: 'none' });
      return;
    }

    const rawPhone = this.normalizePhone(this.data.phone);
    const phone = this.isValidPhone(rawPhone) ? rawPhone : '';

    this.setData({ submitting: true });
    wx.showLoading({ title: '微信登录中...', mask: true });

    this.getOpenIdFromCloud()
      .then((openid) => this.fetchOrCreateUserByOpenId(openid, phone))
      .then((user) => {
        if (!user) {
          throw new Error('wechat_login_failed');
        }
        const runtimeRole = this.saveSession(user);
        wx.showToast({ title: '登录成功', icon: 'success' });
        setTimeout(() => {
          this.redirectByRole(runtimeRole);
        }, 300);
      })
      .catch((error) => {
        console.error('微信登录失败:', error);
        const msg = String((error && error.message) || '');
        if (msg.includes('phone_bound_to_other_wechat')) {
          wx.showToast({ title: '该手机号已绑定其他微信', icon: 'none' });
          return;
        }
        wx.showToast({ title: '微信登录失败，请重试', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
      });
  }
});


