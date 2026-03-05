const COLLECTION_NAME = 'users';

Page({
  data: {
    students: [],
    originalStudents: [],
    assignableUsers: [],
    searchKeyword: '',
    coachId: '',
    loading: false,
    loadError: '',
    i18n: {
      searchPlaceholder: '\u641c\u7d22\u5b66\u751f',
      addStudent: '\u6dfb\u52a0\u5b66\u751f',
      loadingStudents: '\u6b63\u5728\u52a0\u8f7d\u5b66\u751f\u6570\u636e...',
      emptyIcon: '\ud83d\udc65',
      emptyNoStudent: '\u6682\u65e0\u5b66\u751f',
      emptyTip: '\u8bf7\u5148\u5728 users \u96c6\u5408\u7ed9\u5b66\u751f\u8bbe\u7f6e role=student\uff0c\u5e76\u586b\u5199 coachId'
    }
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setTabBarList();
      this.getTabBar().setData({
        selected: 1
      });
    }
    this.loadStudents();
  },

  onPullDownRefresh() {
    this.loadStudents(true);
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

  normalizePhone(phone) {
    return String(phone || '').replace(/\s+/g, '');
  },

  maskPhone(phone) {
    const raw = this.normalizePhone(phone);
    if (!/^1\d{10}$/.test(raw)) {
      return raw || '\u672a\u8bbe\u7f6e\u624b\u673a\u53f7';
    }
    return `${raw.slice(0, 3)}****${raw.slice(7)}`;
  },

  isValidPhone(phone) {
    return /^1\d{10}$/.test(phone);
  },

  normalizeStatus(status) {
    const raw = String(status || '').toLowerCase();
    if (raw === 'leave' || raw === 'paused') {
      return { value: 'leave', text: '\u8bf7\u5047' };
    }
    if (raw === 'inactive' || raw === 'disabled') {
      return { value: 'leave', text: '\u505c\u7528' };
    }
    return { value: 'active', text: '\u6d3b\u8dc3' };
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

  hasOwn(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  },

  parseLessonPackage(item) {
    const safe = item || {};
    const hasTotal = this.hasOwn(safe, 'lessonTotal');
    const hasRemaining = this.hasOwn(safe, 'lessonRemaining');
    const hasUsed = this.hasOwn(safe, 'lessonUsed');
    const configured = hasTotal || hasRemaining || hasUsed;
    if (!configured) {
      return {
        lessonConfigured: false,
        lessonTotal: 0,
        lessonRemaining: 0,
        lessonUsed: 0,
        lessonSummary: '课时未设置'
      };
    }

    const total = Math.max(0, Math.floor(Number(safe.lessonTotal || 0)));
    const used = Math.max(0, Math.floor(Number(safe.lessonUsed || 0)));
    const remaining = hasRemaining
      ? Math.max(0, Math.floor(Number(safe.lessonRemaining || 0)))
      : Math.max(0, total - used);
    const normalizedUsed = hasUsed ? used : Math.max(0, total - remaining);
    const normalizedTotal = hasTotal ? total : (remaining + normalizedUsed);

    return {
      lessonConfigured: true,
      lessonTotal: normalizedTotal,
      lessonRemaining: remaining,
      lessonUsed: normalizedUsed,
      lessonSummary: `剩余课时：${remaining}/${normalizedTotal}`
    };
  },

  normalizeStudent(item) {
    const safeItem = item || {};
    const statusInfo = this.normalizeStatus(safeItem.status);
    const rawPhone = this.normalizePhone(safeItem.phone || safeItem.mobile || '');
    const lesson = this.parseLessonPackage(safeItem);

    return {
      id: safeItem._id || safeItem.id || '',
      name: safeItem.name || safeItem.nickName || '\u672a\u547d\u540d\u5b66\u5458',
      phone: this.maskPhone(rawPhone),
      rawPhone,
      avatarUrl: this.normalizeAvatarUrl(safeItem.avatarUrl),
      status: statusInfo.value,
      statusText: statusInfo.text,
      lessonConfigured: lesson.lessonConfigured,
      lessonTotal: lesson.lessonTotal,
      lessonRemaining: lesson.lessonRemaining,
      lessonUsed: lesson.lessonUsed,
      lessonSummary: lesson.lessonSummary
    };
  },

  normalizeAssignableUser(item) {
    const safeItem = item || {};
    const role = String(safeItem.role || '').toLowerCase();
    return {
      id: safeItem._id || safeItem.id || '',
      name: safeItem.name || safeItem.nickName || '\u672a\u547d\u540d\u7528\u6237',
      phone: safeItem.phone || '',
      role: role === 'student' ? 'student' : 'user'
    };
  },

  fetchAllStudents(db, useOrderBy, skip, list) {
    const currentSkip = typeof skip === 'number' ? skip : 0;
    const currentList = Array.isArray(list) ? list : [];
    const pageSize = 20;

    const filter = { role: 'student' };
    if (this.data.coachId) {
      filter.coachId = this.data.coachId;
    }

    let query = db.collection(COLLECTION_NAME).where(filter);
    if (useOrderBy) {
      query = query.orderBy('createdAt', 'desc');
    }

    return query
      .skip(currentSkip)
      .limit(pageSize)
      .get()
      .then((res) => {
        const data = res && res.data ? res.data : [];
        const merged = currentList.concat(data);
        const canContinue = data.length === pageSize && merged.length < 500;
        if (!canContinue) {
          return merged;
        }
        return this.fetchAllStudents(db, useOrderBy, currentSkip + data.length, merged);
      });
  },

  loadStudents(isPullDown) {
    if (!this.initCloud()) {
      this.setData({
        students: [],
        originalStudents: [],
        loading: false,
        loadError: '\u5f53\u524d\u57fa\u7840\u5e93\u4e0d\u652f\u6301\u4e91\u5f00\u53d1'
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

    const localUserInfo = wx.getStorageSync('userInfo') || {};
    const coachId = localUserInfo.id || localUserInfo._id || '';
    this.setData({ coachId });

    const db = wx.cloud.database();
    Promise.all([
      this.fetchAllStudents(db, true).catch(() => this.fetchAllStudents(db, false)),
      this.fetchAssignableUsers(db)
    ])
      .then(([docs, assignableUsers]) => {
        const originalStudents = (docs || []).map((item) => this.normalizeStudent(item));
        this.setData({
          originalStudents,
          assignableUsers: assignableUsers || []
        });
        this.searchStudents();
      })
      .catch((error) => {
        console.error('load students failed:', error);
        this.setData({
          students: [],
          originalStudents: [],
          assignableUsers: [],
          loadError: '\u52a0\u8f7d\u5b66\u751f\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5'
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
    this.searchStudents();
  },

  searchStudents() {
    const keyword = (this.data.searchKeyword || '').trim().toLowerCase();
    const original = Array.isArray(this.data.originalStudents) ? this.data.originalStudents : [];

    const students = keyword
      ? original.filter((item) => {
        const fields = [item.name, item.phone, item.rawPhone];
        return fields.some((value) => String(value || '').toLowerCase().includes(keyword));
      })
      : original;

    this.setData({ students });
  },

  assignStudentByPhone(phone) {
    return this.assignStudent({
      phone
    });
  },

  assignStudentById(studentId) {
    return this.assignStudent({
      studentId
    });
  },

  assignStudent(params) {
    if (!this.data.coachId) {
      wx.showToast({ title: '\u6559\u7ec3\u4fe1\u606f\u7f3a\u5931\uff0c\u8bf7\u91cd\u65b0\u767b\u5f55', icon: 'none' });
      return Promise.resolve(false);
    }
    if (!this.initCloud()) {
      wx.showToast({ title: '\u5f53\u524d\u57fa\u7840\u5e93\u4e0d\u652f\u6301\u4e91\u5f00\u53d1', icon: 'none' });
      return Promise.resolve(false);
    }

    wx.showLoading({ title: '\u5206\u914d\u4e2d...', mask: true });
    return wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'assignStudentToCoach',
        phone: params && params.phone ? params.phone : '',
        studentId: params && params.studentId ? params.studentId : '',
        coachId: this.data.coachId
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (typeof result.success === 'undefined') {
          throw new Error('function_not_updated');
        }
        if (!result.success) {
          throw new Error(result.message || 'assign_student_failed');
        }
        wx.showToast({ title: '\u5206\u914d\u6210\u529f', icon: 'success' });
        this.loadStudents();
        return true;
      })
      .catch((error) => {
        console.error('assign student failed:', error);
        const msg = String((error && error.message) || '');
        if (msg.includes('student_not_found')) {
          wx.showToast({ title: '\u624b\u673a\u53f7\u672a\u627e\u5230\u7528\u6237', icon: 'none' });
          return;
        }
        if (msg.includes('function_not_updated')) {
          wx.showToast({ title: '\u8bf7\u91cd\u65b0\u90e8\u7f72 quickstartFunctions', icon: 'none' });
          return;
        }
        wx.showToast({ title: '\u5206\u914d\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5', icon: 'none' });
        return false;
      })
      .finally(() => {
        wx.hideLoading();
      });
  },

  fetchAssignableUsers(db) {
    const _ = db.command;
    const roleCondition = _.in(['user', 'student']);
    const queryA = db.collection(COLLECTION_NAME)
      .where({
        role: roleCondition,
        coachId: _.exists(false)
      })
      .limit(100)
      .get()
      .catch(() => ({ data: [] }));
    const queryB = db.collection(COLLECTION_NAME)
      .where({
        role: roleCondition,
        coachId: ''
      })
      .limit(100)
      .get()
      .catch(() => ({ data: [] }));
    const queryC = db.collection(COLLECTION_NAME)
      .where({
        role: roleCondition,
        coachId: null
      })
      .limit(100)
      .get()
      .catch(() => ({ data: [] }));

    return Promise.all([queryA, queryB, queryC]).then((resList) => {
      const merged = [];
      const idSet = {};
      resList.forEach((res) => {
        const data = res && res.data ? res.data : [];
        data.forEach((item) => {
          const id = item && item._id ? item._id : '';
          if (!id || idSet[id]) {
            return;
          }
          idSet[id] = true;
          merged.push(this.normalizeAssignableUser(item));
        });
      });
      return merged;
    });
  },

  addStudentByPhoneInput() {
    wx.showModal({
      title: '\u5206\u914d\u5b66\u5458',
      editable: true,
      placeholderText: '\u8bf7\u8f93\u5165\u5b66\u5458\u624b\u673a\u53f7',
      success: (res) => {
        if (!res.confirm) {
          return;
        }
        const phone = this.normalizePhone(res.content);
        if (!this.isValidPhone(phone)) {
          wx.showToast({ title: '\u8bf7\u8f93\u5165\u6b63\u786e\u624b\u673a\u53f7', icon: 'none' });
          return;
        }
        this.assignStudentByPhone(phone);
      }
    });
  },

  addStudent() {
    const candidates = Array.isArray(this.data.assignableUsers) ? this.data.assignableUsers : [];
    if (!candidates.length) {
      this.addStudentByPhoneInput();
      return;
    }

    const maxCount = 9;
    const sliced = candidates.slice(0, maxCount);
    const labels = sliced.map((item) => {
      const roleText = item.role === 'student' ? '\u5b66\u5458' : '\u666e\u901a\u7528\u6237';
      const phoneText = item.phone || '\u672a\u7ed1\u5b9a\u624b\u673a\u53f7';
      return `${item.name} - ${phoneText} - ${roleText}`;
    });
    labels.push('\u624b\u52a8\u8f93\u5165\u624b\u673a\u53f7');

    wx.showActionSheet({
      itemList: labels,
      success: (res) => {
        const index = Number(res.tapIndex);
        if (Number.isNaN(index)) {
          return;
        }
        if (index === labels.length - 1) {
          this.addStudentByPhoneInput();
          return;
        }
        const target = sliced[index];
        if (!target || !target.id) {
          return;
        }
        this.assignStudentById(target.id);
      }
    });
  },

  onSetLessonQuota(e) {
    const dataset = (e && e.currentTarget && e.currentTarget.dataset) ? e.currentTarget.dataset : {};
    const studentId = String(dataset.id || '').trim();
    const studentName = String(dataset.name || '').trim() || '瀛﹀憳';
    const currentTotal = Number(dataset.total || 0);
    const currentRemaining = Number(dataset.remaining || 0);
    if (!studentId) {
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: '\u5f53\u524d\u57fa\u7840\u5e93\u4e0d\u652f\u6301\u4e91\u5f00\u53d1', icon: 'none' });
      return;
    }

    wx.showModal({
      title: `设置课时 - ${studentName}`,
      editable: true,
      placeholderText: '请输入剩余课时/总课时，例如 20/20',
      content: `${Math.max(0, currentRemaining)}/${Math.max(0, currentTotal)}`,
      success: (res) => {
        if (!res.confirm) {
          return;
        }
        const text = String(res.content || '').trim();
        const matched = text.match(/^(\d+)\s*[\/／]\s*(\d+)$/);
        if (!matched) {
          wx.showToast({ title: '请输入 剩余/总课时（非负整数）', icon: 'none' });
          return;
        }
        const remainingLessons = Number(matched[1]);
        const totalLessons = Number(matched[2]);
        if (remainingLessons > totalLessons) {
          wx.showToast({ title: '剩余课时不能大于总课时', icon: 'none' });
          return;
        }
        wx.showLoading({ title: '保存中...', mask: true });
        wx.cloud.callFunction({
          name: 'quickstartFunctions',
          data: {
            type: 'setStudentLessonQuota',
            studentId,
            totalLessons,
            remainingLessons
          }
        })
          .then((callRes) => {
            const result = callRes && callRes.result ? callRes.result : {};
            if (!result.success) {
              throw new Error(result.message || 'set_student_lesson_quota_failed');
            }
            wx.showToast({ title: '课时已更新', icon: 'success' });
            this.loadStudents();
          })
          .catch((error) => {
            console.error('set lesson quota failed:', error);
            const msg = String((error && error.message) || '');
            if (msg.includes('permission_denied')) {
              wx.showToast({ title: '无权设置该学员课时', icon: 'none' });
              return;
            }
            if (msg.includes('remaining_exceed_total')) {
              wx.showToast({ title: '剩余课时不能大于总课时', icon: 'none' });
              return;
            }
            if (msg.includes('function_not_found') || msg.includes('unsupported_type')) {
              wx.showToast({ title: '请重新部署 quickstartFunctions', icon: 'none' });
              return;
            }
            wx.showToast({ title: '设置失败，请重试', icon: 'none' });
          })
          .finally(() => {
            wx.hideLoading();
          });
      }
    });
  },

  viewReports() {
    wx.showToast({
      title: '\u62a5\u544a\u5206\u6790\u529f\u80fd\u5df2\u4e0b\u7ebf',
      icon: 'none'
    });
  }
});




