const COLLECTION_NAME = 'community_posts';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

Page({
  data: {
    posts: [],
    originalPosts: [],
    searchKeyword: '',
    activeTab: 'post',
    isAdmin: false,
    moderating: false,
    unreadNotificationCount: 0,
    loading: false,
    loadError: ''
  },

  onLoad() {
    // 首次进入会触发 onShow，这里无需重复请求
  },

  onShow() {
    const userRole = wx.getStorageSync('userRole');
    const selectedIndex = userRole === 'admin' ? 0 : 2;
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setTabBarList();
      this.getTabBar().setData({
        selected: selectedIndex
      });
    }

    this.setData({
      isAdmin: this.isAdminAccount()
    });
    this.loadPosts();
    this.loadUnreadNotificationCount();
  },

  onPullDownRefresh() {
    this.loadPosts(true);
  },

  isAdminAccount() {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    const roleList = [
      wx.getStorageSync('accountRole'),
      wx.getStorageSync('userRole'),
      localUserInfo.role
    ];
    return roleList.some((role) => String(role || '').toLowerCase() === 'admin');
  },

  loadPosts(isPullDown) {
    if (!wx.cloud) {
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

    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true
    });

    const db = wx.cloud.database();
    this.fetchAllPosts(db, true)
      .catch(() => this.fetchAllPosts(db, false))
      .then((docs) => {
        const normalized = (docs || []).map((item) => this.normalizePost(item));
        const deduped = this.dedupeWelcomePosts(normalized);
        return this.resolveVideoSources(this.sortPosts(deduped));
      })
      .then((list) => {
        this.setData({
          originalPosts: Array.isArray(list) ? list : []
        });
        this.searchPosts();
      })
      .catch((error) => {
        console.error('加载帖子失败:', error);
        this.setData({
          originalPosts: [],
          loadError: '加载帖子失败，请稍后重试'
        });
        this.searchPosts();
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
      });
  },

  fetchAllPosts(db, useOrderBy, skip, list) {
    const currentSkip = typeof skip === 'number' ? skip : 0;
    const currentList = Array.isArray(list) ? list : [];
    const pageSize = 20;

    let query = db.collection(COLLECTION_NAME).where({ status: 'active' });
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
        const canContinue = data.length === pageSize && merged.length < 200;
        if (!canContinue) {
          return merged;
        }
        return this.fetchAllPosts(db, useOrderBy, currentSkip + data.length, merged);
      });
  },

  getCommentCount(post) {
    if (!post || typeof post !== 'object') {
      return 0;
    }
    if (typeof post.commentCount === 'number') {
      return post.commentCount;
    }
    if (typeof post.comments === 'number') {
      return post.comments;
    }

    const countWithReplies = (list) => list.reduce((sum, item) => {
      const replyLen = Array.isArray(item && item.replies) ? item.replies.length : 0;
      return sum + 1 + replyLen;
    }, 0);

    if (Array.isArray(post.commentList)) {
      return countWithReplies(post.commentList);
    }
    if (Array.isArray(post.comments)) {
      return countWithReplies(post.comments);
    }
    return 0;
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

  parseLegacyTcbUrl(value) {
    const raw = String(value || '').trim();
    const match = raw.match(/^https?:\/\/([^/]+)\.tcb\.qcloud\.la\/(.+)$/i);
    if (!match) {
      return null;
    }
    const bucket = String(match[1] || '').trim();
    const filePath = String(match[2] || '').replace(/^\/+/, '').trim();
    if (!bucket || !filePath) {
      return null;
    }
    return { bucket, filePath };
  },

  normalizePreviewMediaRef(value) {
    const raw = String(value || '').trim();
    if (!raw) {
      return '';
    }
    if (raw.startsWith('cloud://')) {
      return raw;
    }
    const legacy = this.parseLegacyTcbUrl(raw);
    if (!legacy) {
      return raw;
    }
    // 历史 tcb 外链经常失效，列表页直接过滤，避免反复触发网络层错误
    return '';
  },

  resolvePreviewImage(post) {
    const safePost = post || {};
    const rawList = Array.isArray(safePost.images)
      ? safePost.images
      : (Array.isArray(safePost.imageList) ? safePost.imageList : []);
    if (!rawList.length) {
      return '';
    }
    const first = rawList[0];
    const ref = typeof first === 'string'
      ? first
      : (first && typeof first === 'object' ? (first.fileID || first.url || '') : '');
    return this.normalizePreviewMediaRef(ref);
  },

  resolveHasVideo(post) {
    const safePost = post || {};
    const video = safePost.video;
    if (!video) {
      return false;
    }
    if (typeof video === 'string') {
      return !!String(video).trim();
    }
    if (typeof video === 'object') {
      return !!String(video.fileID || video.url || '').trim();
    }
    return false;
  },

  resolveVideoFileId(post) {
    const safePost = post || {};
    const video = safePost.video;
    if (!video) {
      return '';
    }
    if (typeof video === 'string') {
      return String(video || '').trim();
    }
    if (typeof video === 'object') {
      return String(video.fileID || video.url || '').trim();
    }
    return '';
  },

  resolveVideoSource(fileId) {
    const raw = String(fileId || '').trim();
    if (!raw) {
      return Promise.resolve('');
    }
    if (!raw.startsWith('cloud://') || !wx.cloud || typeof wx.cloud.getTempFileURL !== 'function') {
      return Promise.resolve(raw);
    }
    return wx.cloud.getTempFileURL({
      fileList: [raw]
    })
      .then((res) => {
        const list = res && Array.isArray(res.fileList) ? res.fileList : [];
        const first = list[0] || {};
        return String(first.tempFileURL || first.tempFileUrl || raw).trim();
      })
      .catch(() => raw);
  },

  resolveVideoSources(posts) {
    const source = Array.isArray(posts) ? posts : [];
    if (!source.length) {
      return Promise.resolve([]);
    }
    const tasks = source.map((item) => {
      const videoFileId = String(item && item.videoFileId ? item.videoFileId : '').trim();
      if (!videoFileId) {
        return Promise.resolve(item);
      }
      return this.resolveVideoSource(videoFileId)
        .then((videoSrc) => ({
          ...item,
          videoSrc: String(videoSrc || '').trim()
        }))
        .catch(() => item);
    });
    return Promise.all(tasks);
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

  normalizePost(post) {
    const safePost = post || {};
    const author = safePost.author && typeof safePost.author === 'object' ? safePost.author : {};
    const source = String(safePost.source || '').toLowerCase();
    const role = String(safePost.authorRole || '').toLowerCase();
    const isAdminPost = source === 'admin' || role === 'admin';
    const createdTs = this.toTimestamp(safePost.createdAt || safePost.time || safePost.createdTime);
    let pinUntilTs = this.toTimestamp(safePost.pinUntil);
    if (Number.isNaN(pinUntilTs) && isAdminPost && !Number.isNaN(createdTs)) {
      pinUntilTs = createdTs + ONE_DAY_MS;
    }
    const isPinned = !Number.isNaN(pinUntilTs) && pinUntilTs > Date.now();
    const authorName = isAdminPost
      ? '管理员'
      : (author.name || safePost.authorName || '匿名用户');
    const tag = isAdminPost ? '通知' : (safePost.tag || '未分类');
    const content = safePost.content || '';
    const videoFileId = this.resolveVideoFileId(safePost);
    const hasVideo = !!videoFileId;
    const postType = String(safePost.postType || '').trim().toLowerCase();
    const isVideoOnlyPost = postType === 'video'
      || (hasVideo && !String(content).trim() && tag === '瑙嗛');

    return {
      id: safePost._id || safePost.id || '',
      title: safePost.title || '未命名帖子',
      content,
      author: {
        name: authorName,
        avatarUrl: this.normalizeAvatarUrl(author.avatarUrl) || this.normalizeAvatarUrl(safePost.authorAvatarUrl)
      },
      time: this.formatTime(safePost.createdAt || safePost.time || safePost.createdTime),
      createdTs,
      likes: safePost.likes || safePost.likeCount || 0,
      comments: this.getCommentCount(safePost),
      views: safePost.views || safePost.viewCount || 0,
      tag,
      isPinned,
      previewImage: this.resolvePreviewImage(safePost),
      hasVideo,
      videoFileId,
      videoSrc: videoFileId,
      isVideoOnlyPost
    };
  },

  handlePreviewImageError(e) {
    const id = String(e.currentTarget.dataset.id || '').trim();
    if (!id) {
      return;
    }
    const sanitize = (list) => (Array.isArray(list) ? list : []).map((item) => {
      if (!item || item.id !== id) {
        return item;
      }
      return {
        ...item,
        previewImage: ''
      };
    });
    this.setData({
      originalPosts: sanitize(this.data.originalPosts),
      posts: sanitize(this.data.posts)
    });
  },

  handleVideoError(e) {
    const id = String(e.currentTarget.dataset.id || '').trim();
    if (!id) {
      return;
    }
    const sanitize = (list) => (Array.isArray(list) ? list : []).map((item) => {
      if (!item || item.id !== id) {
        return item;
      }
      return {
        ...item,
        videoSrc: ''
      };
    });
    this.setData({
      originalPosts: sanitize(this.data.originalPosts),
      posts: sanitize(this.data.posts)
    });
  },

  goToAiAnalyze(e) {
    const fileId = String(e.currentTarget.dataset.fileId || '').trim();
    const videoSrc = String(e.currentTarget.dataset.videoSrc || '').trim();
    const query = ['from=community_manage_video_list'];
    if (fileId) {
      query.push(`fileID=${encodeURIComponent(fileId)}`);
    }
    if (videoSrc) {
      query.push(`videoUrl=${encodeURIComponent(videoSrc)}`);
    }
    wx.navigateTo({
      url: `/pages/student/ai/analyze/analyze?${query.join('&')}`
    });
  },

  sortPosts(posts) {
    const list = Array.isArray(posts) ? posts.slice() : [];
    return list.sort((a, b) => {
      const aPinned = !!(a && a.isPinned);
      const bPinned = !!(b && b.isPinned);
      if (aPinned !== bPinned) {
        return aPinned ? -1 : 1;
      }
      const aTs = Number(a && a.createdTs) || 0;
      const bTs = Number(b && b.createdTs) || 0;
      return bTs - aTs;
    });
  },

  dedupeWelcomePosts(posts) {
    const list = Array.isArray(posts) ? posts : [];
    const seenWelcome = new Set();

    return list.filter((post) => {
      const title = String((post && post.title) || '').trim().toLowerCase();
      if (!title) {
        return true;
      }
      const isWelcomePost = title === '欢迎来到轮滑社区';
      if (!isWelcomePost) {
        return true;
      }
      if (seenWelcome.has(title)) {
        return false;
      }
      seenWelcome.add(title);
      return true;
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
    const year = dateObj.getFullYear();
    const month = pad(dateObj.getMonth() + 1);
    const day = pad(dateObj.getDate());
    const hour = pad(dateObj.getHours());
    const minute = pad(dateObj.getMinutes());
    return `${year}-${month}-${day} ${hour}:${minute}`;
  },

  bindSearchInput(e) {
    this.setData({ searchKeyword: e.detail.value || '' });
    this.searchPosts();
  },

  switchTab(e) {
    const tab = String(e.currentTarget.dataset.tab || '').trim();
    if (!tab || tab === this.data.activeTab) {
      return;
    }
    this.setData({ activeTab: tab });
    this.searchPosts();
  },

  searchPosts() {
    const { searchKeyword, originalPosts, activeTab } = this.data;
    const keyword = (searchKeyword || '').trim().toLowerCase();

    let filteredPosts = Array.isArray(originalPosts) ? originalPosts : [];
    if (activeTab === 'post') {
      filteredPosts = filteredPosts.filter((post) => !(post && post.isVideoOnlyPost));
    } else if (activeTab === 'video') {
      filteredPosts = filteredPosts.filter((post) => !!(post && post.hasVideo));
    }
    if (keyword) {
      filteredPosts = filteredPosts.filter((post) => (
        (post.title || '').toLowerCase().includes(keyword)
        || (post.content || '').toLowerCase().includes(keyword)
        || (post.tag || '').toLowerCase().includes(keyword)
      ));
    }

    this.setData({ posts: this.sortPosts(filteredPosts) });
  },

  addPost() {
    const mode = this.data.activeTab === 'video' ? 'video' : 'post';
    wx.navigateTo({
      url: `/pages/coach/community/publish/publish?mode=${mode}`
    });
  },

  loadUnreadNotificationCount() {
    if (!wx.cloud) {
      this.setData({ unreadNotificationCount: 0 });
      return;
    }

    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true
    });

    wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'getNotificationUnreadCount'
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          this.setData({ unreadNotificationCount: 0 });
          return;
        }
        this.setData({
          unreadNotificationCount: Number(result.unreadCount || 0)
        });
      })
      .catch(() => {
        this.setData({ unreadNotificationCount: 0 });
      });
  },

  goToNotificationList() {
    wx.navigateTo({
      url: '/pages/notification/list/list'
    });
  },

  formatBlockedUntil(value) {
    if (!value) {
      return '';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    const pad = (num) => String(num).padStart(2, '0');
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hour = pad(date.getHours());
    const minute = pad(date.getMinutes());
    return `${month}-${day} ${hour}:${minute}`;
  },

  confirmModeratePost(e) {
    if (!this.data.isAdmin || this.data.moderating) {
      return;
    }
    const postId = String(e.currentTarget.dataset.id || '').trim();
    const postTitle = String(e.currentTarget.dataset.title || '').trim() || '该帖子';
    if (!postId) {
      wx.showToast({ title: '帖子不存在', icon: 'none' });
      return;
    }

    const reasons = ['广告引流', '辱骂攻击', '不实信息', '违规营销', '其他违规'];
    wx.showActionSheet({
      itemList: reasons,
      success: (res) => {
        const index = Number(res.tapIndex || 0);
        const reason = reasons[index] || reasons[0];
        this.moderatePost(postId, postTitle, reason);
      }
    });
  },

  moderatePost(postId, postTitle, reason) {
    if (!wx.cloud) {
      wx.showToast({ title: '当前基础库不支持云开发', icon: 'none' });
      return;
    }

    this.setData({ moderating: true });
    wx.showLoading({ title: '处理中...', mask: true });

    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true
    });

    wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'moderateCommunityPost',
        postId,
        reason: String(reason || '').trim() || '发布违规内容'
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          const message = String(result.message || '');
          if (message === 'permission_denied') {
            wx.showToast({ title: '仅管理员可操作', icon: 'none' });
            return;
          }
          if (message === 'unsupported_type') {
            wx.showToast({ title: '云函数未更新，请重新部署', icon: 'none' });
            return;
          }
          wx.showToast({ title: '处理失败，请重试', icon: 'none' });
          return;
        }

        const warningCount = Number(result.warningCount || 0);
        const blockedUntilText = this.formatBlockedUntil(result.blockedUntil);
        const toastText = blockedUntilText
          ? `已处理，违规${warningCount}次，禁言至${blockedUntilText}`
          : `已删除并警告（第${warningCount}次）`;

        const nextPosts = (this.data.originalPosts || []).filter((item) => item.id !== postId);
        this.setData({
          originalPosts: nextPosts
        });
        this.searchPosts();
        wx.showToast({
          title: toastText,
          icon: 'none',
          duration: 2000
        });
      })
      .catch((error) => {
        console.error('moderate post failed:', error);
        wx.showToast({ title: '处理失败，请稍后重试', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ moderating: false });
      });
  }
});



