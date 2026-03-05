const COLLECTION_NAME = 'community_posts';
const USER_COLLECTION = 'users';
const MAX_COMMENT_IMAGE_COUNT = 9;
const DEFAULT_VISIBLE_REPLY_COUNT = 2;

Page({
  data: {
    postId: '',
    post: {},
    postCardHeight: 0,
    windowHeightPx: 0,
    commentSectionTopPx: 260,
    commentSectionHeightPx: 420,
    comments: [],
    isLiked: false,
    likeUpdating: false,
    loading: false,
    loadError: '',
    commentText: '',
    commentImages: [],
    replyingCommentId: '',
    replyingToName: '',
    replyExpandedMap: {},
    canSubmitComment: false,
    submittingComment: false
  },

  onLoad(options) {
    const postId = options.id || '';
    let windowHeightPx = 0;
    try {
      if (typeof wx.getWindowInfo === 'function') {
        const info = wx.getWindowInfo();
        windowHeightPx = info && info.windowHeight ? Number(info.windowHeight) : 0;
      } else {
        const info = wx.getSystemInfoSync();
        windowHeightPx = info && info.windowHeight ? Number(info.windowHeight) : 0;
      }
    } catch (e) {
      windowHeightPx = 0;
    }
    this._mediaLocalCache = {};
    this.setData({ postId, windowHeightPx });
    this.loadPostDetail(postId, false, true);
  },

  onPullDownRefresh() {
    this.loadPostDetail(this.data.postId, true, false);
  },

  loadPostDetail(postId, isPullDown, shouldTrackView) {
    this.setData({ loading: true, loadError: '' });

    if (!wx.cloud || !postId) {
      this.loadLocalPost(postId);
      this.initLikeState(postId);
      this.refreshPostCardHeight();
      this.setData({ loading: false });
      if (isPullDown) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true
    });

    const db = wx.cloud.database();
    db.collection(COLLECTION_NAME)
      .doc(postId)
      .get()
      .then((res) => {
        const doc = res && res.data ? res.data : null;
        if (!doc) {
          throw new Error('post_not_found');
        }
        const normalized = this.normalizeCloudPost(doc);
        const currentPostId = normalized.post.id || postId;
        return this.resolveNormalizedMedia(normalized)
          .catch(() => normalized)
          .then((resolved) => {
            const finalData = resolved || normalized;
            const commentList = this.applyReplyExpandState(finalData.comments);
            this.setData({
              post: finalData.post,
              comments: commentList
            });
            this.refreshPostCardHeight();
            this.initLikeState(currentPostId);
            if (shouldTrackView) {
              this.increasePostView(currentPostId);
            }
          });
      })
      .catch((error) => {
        console.error('加载帖子详情失败:', error);
        this.loadLocalPost(postId);
        this.setData({
          loadError: '加载失败，已显示本地内容'
        });
        this.refreshPostCardHeight();
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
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

  normalizeImageList(post) {
    if (!post || typeof post !== 'object') {
      return [];
    }
    const rawList = Array.isArray(post.images)
      ? post.images
      : (Array.isArray(post.imageList) ? post.imageList : []);

    if (!rawList.length) {
      return [];
    }

    return rawList
      .map((item) => {
        if (typeof item === 'string') {
          return this.normalizeCloudFileRef(item);
        }
        if (item && typeof item === 'object') {
          return this.normalizeCloudFileRef(item.fileID || item.url || '');
        }
        return '';
      })
      .filter(Boolean);
  },

  normalizeCloudFileRef(value) {
    const raw = String(value || '').trim();
    if (!raw) {
      return '';
    }
    if (raw.startsWith('cloud://')) {
      return raw;
    }
    const candidates = this.buildCloudFileIdCandidates(raw);
    return candidates.length ? candidates[0] : raw;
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

  buildCloudFileIdCandidates(value) {
    const raw = String(value || '').trim();
    if (!raw) {
      return [];
    }
    if (raw.startsWith('cloud://')) {
      return [raw];
    }

    const legacy = this.parseLegacyTcbUrl(raw);
    if (!legacy) {
      return [raw];
    }

    const app = getApp && getApp();
    const envFromApp = app && app.globalData ? String(app.globalData.env || '').trim() : '';
    const envFromBucketMatch = legacy.bucket.match(/^[^-]+-([a-z0-9-]+)-\d+$/i);
    const envFromBucket = envFromBucketMatch && envFromBucketMatch[1]
      ? String(envFromBucketMatch[1]).trim()
      : '';
    const env = envFromApp || envFromBucket;
    if (!env) {
      return [];
    }

    const bucketCandidates = [legacy.bucket];
    const firstDash = legacy.bucket.indexOf('-');
    if (firstDash > 0) {
      const stripped = legacy.bucket.slice(firstDash + 1);
      if (stripped && stripped !== legacy.bucket) {
        bucketCandidates.push(stripped);
      }
    }

    const unique = [];
    bucketCandidates.forEach((bucket) => {
      const item = `cloud://${env}.${bucket}/${legacy.filePath}`;
      if (!unique.includes(item)) {
        unique.push(item);
      }
    });
    return unique;
  },

  resolveMediaRef(value) {
    const raw = String(value || '').trim();
    if (!raw) {
      return Promise.resolve('');
    }
    const candidates = this.buildCloudFileIdCandidates(raw);
    if (!candidates.length) {
      return Promise.resolve('');
    }

    const isLegacyTcb = !!this.parseLegacyTcbUrl(raw);
    const cache = this._mediaLocalCache || {};
    const tryCandidate = (index) => {
      if (index >= candidates.length) {
        return Promise.resolve('');
      }

      const candidate = String(candidates[index] || '').trim();
      if (!candidate) {
        return tryCandidate(index + 1);
      }
      if (cache[candidate]) {
        return Promise.resolve(cache[candidate]);
      }
      if (!candidate.startsWith('cloud://') || !wx.cloud) {
        return isLegacyTcb ? tryCandidate(index + 1) : Promise.resolve(candidate);
      }

      return wx.cloud.downloadFile({ fileID: candidate })
        .then((res) => {
          const localPath = String(res && res.tempFilePath ? res.tempFilePath : '').trim();
          if (!localPath) {
            throw new Error('download_empty_path');
          }
          cache[candidate] = localPath;
          this._mediaLocalCache = cache;
          return localPath;
        })
        .catch(() => tryCandidate(index + 1));
    };

    return tryCandidate(0)
      .then((url) => {
        const finalUrl = String(url || '').trim();
        return finalUrl;
      });
  },

  resolveMediaList(list) {
    const source = Array.isArray(list) ? list : [];
    if (!source.length) {
      return Promise.resolve([]);
    }
    return Promise.all(source.map((item) => this.resolveMediaRef(item)))
      .then((urls) => urls.filter((item) => String(item || '').trim()));
  },

  resolveCommentMedia(comment) {
    const safeComment = comment || {};
    const replies = Array.isArray(safeComment.replies) ? safeComment.replies : [];

    return Promise.all([
      this.resolveMediaList(safeComment.images),
      Promise.all(replies.map((reply) => this.resolveMediaList(reply && reply.images).then((replyImages) => ({
        ...(reply || {}),
        images: replyImages
      }))))
    ]).then(([images, nextReplies]) => ({
      ...safeComment,
      images,
      replies: nextReplies
    }));
  },

  resolveNormalizedMedia(normalized) {
    const safe = normalized && typeof normalized === 'object' ? normalized : {};
    const post = safe.post && typeof safe.post === 'object' ? safe.post : {};
    const comments = Array.isArray(safe.comments) ? safe.comments : [];

    return Promise.all([
      this.resolveMediaList(post.images),
      this.resolveVideoMedia(post.video),
      Promise.all(comments.map((comment) => this.resolveCommentMedia(comment)))
    ]).then(([postImages, postVideo, nextComments]) => ({
      post: {
        ...post,
        images: postImages,
        video: postVideo
      },
      comments: nextComments
    }));
  },

  normalizeVideo(post) {
    if (!post || typeof post !== 'object') {
      return null;
    }
    const rawVideo = post.video;
    if (!rawVideo) {
      return null;
    }
    if (typeof rawVideo === 'string') {
      return {
        fileID: rawVideo,
        src: rawVideo
      };
    }
    if (typeof rawVideo === 'object') {
      const fileID = rawVideo.fileID || rawVideo.url || '';
      if (!fileID) {
        return null;
      }
      return {
        fileID,
        src: fileID,
        duration: rawVideo.duration || 0,
        size: rawVideo.size || 0,
        width: rawVideo.width || 0,
        height: rawVideo.height || 0
      };
    }
    return null;
  },

  resolveVideoMedia(video) {
    const safeVideo = video && typeof video === 'object' ? video : null;
    if (!safeVideo || !safeVideo.fileID) {
      return Promise.resolve(null);
    }

    const rawFile = String(safeVideo.fileID || safeVideo.src || '').trim();
    if (!rawFile) {
      return Promise.resolve(null);
    }

    const candidates = this.buildCloudFileIdCandidates(rawFile);
    if (!candidates.length) {
      return Promise.resolve(null);
    }

    const tryCandidate = (index) => {
      if (index >= candidates.length) {
        return Promise.resolve(null);
      }
      const candidate = String(candidates[index] || '').trim();
      if (!candidate) {
        return tryCandidate(index + 1);
      }
      if (!candidate.startsWith('cloud://') || !wx.cloud) {
        return Promise.resolve({
          ...safeVideo,
          fileID: candidate,
          src: candidate
        });
      }
      return wx.cloud.getTempFileURL({
        fileList: [candidate]
      })
        .then((res) => {
          const list = res && Array.isArray(res.fileList) ? res.fileList : [];
          const item = list[0] || {};
          const tempUrl = String(item.tempFileURL || item.tempFileUrl || '').trim();
          if (!tempUrl) {
            throw new Error('video_temp_url_empty');
          }
          return {
            ...safeVideo,
            fileID: candidate,
            src: tempUrl
          };
        })
        .catch(() => tryCandidate(index + 1));
    };

    return tryCandidate(0);
  },

  resolveAuthorName(authorValue, fallbackName) {
    if (typeof authorValue === 'string' && authorValue) {
      return authorValue;
    }
    if (authorValue && typeof authorValue === 'object') {
      return authorValue.name || authorValue.nickName || fallbackName;
    }
    return fallbackName;
  },

  normalizeReply(item, index, parentComment) {
    const safeItem = item || {};
    const authorName = this.resolveAuthorName(safeItem.author, safeItem.authorName || '鍖垮悕鐢ㄦ埛');
    const replyTo = safeItem.replyTo && typeof safeItem.replyTo === 'object' ? safeItem.replyTo : {};
    const replyToName = String(
      replyTo.name
      || safeItem.replyToName
      || (parentComment && parentComment.author)
      || '鐢ㄦ埛'
    );

    return {
      id: safeItem.id || safeItem._id || `reply_${index + 1}`,
      parentCommentId: safeItem.parentCommentId || (parentComment && parentComment.id) || '',
      author: authorName,
      authorId: safeItem.authorId || '',
      authorOpenId: safeItem.authorOpenId || '',
      replyToName,
      time: this.formatTime(safeItem.createdAt || safeItem.time),
      content: safeItem.content || '',
      images: this.normalizeImageList(safeItem)
    };
  },

  normalizeComment(item, index) {
    const safeItem = item || {};
    const authorName = this.resolveAuthorName(safeItem.author, safeItem.authorName || '鍖垮悕鐢ㄦ埛');
    const rawReplies = Array.isArray(safeItem.replies) ? safeItem.replies : [];
    const baseComment = {
      id: safeItem.id || safeItem._id || `comment_${index + 1}`,
      author: authorName,
      authorId: safeItem.authorId || '',
      authorOpenId: safeItem.authorOpenId || '',
      time: this.formatTime(safeItem.createdAt || safeItem.time),
      content: safeItem.content || '',
      images: this.normalizeImageList(safeItem),
      replies: []
    };

    baseComment.replies = rawReplies.map((reply, replyIndex) => this.normalizeReply(reply, replyIndex, baseComment));
    return baseComment;
  },

  applyReplyExpandState(comments, replyExpandedMap) {
    const sourceList = Array.isArray(comments) ? comments : [];
    const expandedMap = replyExpandedMap || this.data.replyExpandedMap || {};

    return sourceList.map((comment) => {
      const replies = Array.isArray(comment && comment.replies) ? comment.replies : [];
      const total = replies.length;
      const canExpandReplies = total > DEFAULT_VISIBLE_REPLY_COUNT;
      const isRepliesExpanded = canExpandReplies ? !!expandedMap[comment.id] : false;
      const displayReplies = canExpandReplies && !isRepliesExpanded
        ? replies.slice(0, DEFAULT_VISIBLE_REPLY_COUNT)
        : replies;

      return {
        ...comment,
        displayReplies,
        canExpandReplies,
        isRepliesExpanded,
        hiddenReplyCount: canExpandReplies ? Math.max(0, total - DEFAULT_VISIBLE_REPLY_COUNT) : 0
      };
    });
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

  normalizeCloudPost(doc) {
    const safeDoc = doc || {};
    const author = safeDoc.author && typeof safeDoc.author === 'object' ? safeDoc.author : {};
    const source = String(safeDoc.source || '').toLowerCase();
    const role = String(safeDoc.authorRole || '').toLowerCase();
    const isAdminPost = source === 'admin' || role === 'admin';
    const authorName = isAdminPost
      ? '管理员'
      : (author.name || safeDoc.authorName || '匿名用户');
    const rawComments = Array.isArray(safeDoc.commentList)
      ? safeDoc.commentList
      : (Array.isArray(safeDoc.comments) ? safeDoc.comments : []);

    return {
      post: {
        id: safeDoc._id || safeDoc.id || '',
        title: safeDoc.title || '未命名帖子',
        content: safeDoc.content || '',
        author: {
          name: authorName,
          avatarUrl: this.normalizeAvatarUrl(author.avatarUrl) || this.normalizeAvatarUrl(safeDoc.authorAvatarUrl)
        },
        time: this.formatTime(safeDoc.createdAt || safeDoc.time || safeDoc.createdTime),
        likes: safeDoc.likes || safeDoc.likeCount || 0,
        comments: this.getCommentCount(safeDoc),
        views: safeDoc.views || safeDoc.viewCount || 0,
        tag: isAdminPost ? '通知' : (safeDoc.tag || '未分类'),
        images: this.normalizeImageList(safeDoc),
        video: this.normalizeVideo(safeDoc)
      },
      comments: rawComments.map((item, index) => this.normalizeComment(item, index))
    };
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

  getLikeStorageKey(postId) {
    return `community_post_liked_${postId}`;
  },

  initLikeState(postId) {
    if (!postId) {
      this.setData({ isLiked: false });
      return;
    }
    const liked = !!wx.getStorageSync(this.getLikeStorageKey(postId));
    this.setData({ isLiked: liked });
  },

  persistLikeState(postId, liked) {
    if (!postId) {
      return;
    }
    const key = this.getLikeStorageKey(postId);
    if (liked) {
      wx.setStorageSync(key, 1);
    } else {
      wx.removeStorageSync(key);
    }
  },

  increasePostView(postId) {
    if (!wx.cloud || !postId) {
      return;
    }

    const userId = String(this.getCurrentUserId() || '').trim();

    wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'viewCommunityPost',
        postId,
        userId
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success || typeof result.views !== 'number') {
          return;
        }
        this.setData({
          post: {
            ...this.data.post,
            views: result.views
          }
        });
      })
      .catch((error) => {
        console.error('浏览量更新失败:', error);
      });
  },

  togglePostLike() {
    if (this.data.likeUpdating) {
      return;
    }

    const postId = this.data.post.id || this.data.postId;
    if (!postId) {
      return;
    }

    if (!wx.cloud) {
      const nextLiked = !this.data.isLiked;
      const currentLikes = Number(this.data.post.likes || 0);
      const nextLikes = nextLiked ? currentLikes + 1 : Math.max(0, currentLikes - 1);
      this.setData({
        isLiked: nextLiked,
        post: {
          ...this.data.post,
          likes: nextLikes
        }
      });
      this.persistLikeState(postId, nextLiked);
      return;
    }

    this.setData({ likeUpdating: true });
    wx.cloud.callFunction({
      name: 'quickstartFunctions',
      data: {
        type: 'toggleCommunityLike',
        postId
      }
    })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (typeof result.success === 'undefined') {
          throw new Error('function_not_updated');
        }
        if (!result.success) {
          throw new Error(result.message || 'toggle_like_failed');
        }

        const liked = !!result.liked;
        const likes = typeof result.likes === 'number'
          ? result.likes
          : Number(this.data.post.likes || 0);

        this.setData({
          isLiked: liked,
          post: {
            ...this.data.post,
            likes
          }
        });
        this.persistLikeState(postId, liked);
      })
      .catch((error) => {
        console.error('点赞失败:', error);
        const errorText = String((error && error.message) || '');
        const isMissingFunction = errorText.includes('FunctionName parameter could not be found')
          || errorText.includes('function not found')
          || errorText.includes('quickstartFunctions');
        const isOldFunction = errorText.includes('function_not_updated');
        wx.showToast({
          title: isMissingFunction || isOldFunction ? '请先重新部署 quickstartFunctions' : '点赞失败，请稍后重试',
          icon: 'none'
        });
      })
      .finally(() => {
        this.setData({ likeUpdating: false });
      });
  },

  getCurrentRole() {
    const role = wx.getStorageSync('userRole');
    return role === 'coach' ? 'coach' : 'student';
  },

  resolveCurrentAuthor() {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    const localName = localUserInfo.name || localUserInfo.nickName || '';
    const localAvatar = this.normalizeAvatarUrl(localUserInfo.avatarUrl);

    if (localName) {
      return Promise.resolve({
        name: localName,
        avatarUrl: localAvatar
      });
    }

    const role = this.getCurrentRole();
    const defaultName = role === 'coach' ? '\u6559\u7ec3' : '\u5b66\u5458';

    if (!wx.cloud) {
      return Promise.resolve({
        name: defaultName,
        avatarUrl: ''
      });
    }

    const db = wx.cloud.database();
    return db.collection(USER_COLLECTION)
      .where({ role })
      .limit(1)
      .get()
      .then((res) => {
        const list = res && res.data ? res.data : [];
        if (!list.length) {
          return { name: defaultName, avatarUrl: '' };
        }
        const item = list[0] || {};
        return {
          name: item.name || defaultName,
          avatarUrl: this.normalizeAvatarUrl(item.avatarUrl)
        };
      })
      .catch(() => ({
        name: defaultName,
        avatarUrl: ''
      }));
  },

  bindCommentInput(e) {
    this.setData({
      commentText: (e.detail.value || '').slice(0, 200)
    });
    this.updateCommentSubmitState();
  },

  updateCommentSubmitState() {
    const hasText = (this.data.commentText || '').trim().length > 0;
    const hasImages = Array.isArray(this.data.commentImages) && this.data.commentImages.length > 0;
    this.setData({ canSubmitComment: hasText || hasImages });
  },

  chooseCommentImages() {
    const current = this.data.commentImages || [];
    const remain = MAX_COMMENT_IMAGE_COUNT - current.length;
    if (remain <= 0) {
      wx.showToast({
        title: `\u6700\u591a\u4e0a\u4f20${MAX_COMMENT_IMAGE_COUNT}\u5f20\u56fe\u7247`,
        icon: 'none'
      });
      return;
    }

    wx.chooseImage({
      count: Math.min(9, remain),
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const selected = res && res.tempFilePaths ? res.tempFilePaths : [];
        this.setData({
          commentImages: current.concat(selected).slice(0, MAX_COMMENT_IMAGE_COUNT)
        });
        this.updateCommentSubmitState();
      }
    });
  },

  removeCommentImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (Number.isNaN(index)) {
      return;
    }
    const nextImages = (this.data.commentImages || []).filter((_, i) => i !== index);
    this.setData({ commentImages: nextImages });
    this.updateCommentSubmitState();
  },

  previewSelectedCommentImage(e) {
    const index = Number(e.currentTarget.dataset.index) || 0;
    const images = this.data.commentImages || [];
    if (!images.length) {
      return;
    }
    wx.previewImage({
      current: images[index] || images[0],
      urls: images
    });
  },

  getFileExt(filePath, fallbackExt) {
    const match = String(filePath || '').match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
    return match && match[1] ? match[1].toLowerCase() : fallbackExt;
  },

  uploadFileToCloud(filePath, folder, fallbackExt) {
    const ext = this.getFileExt(filePath, fallbackExt);
    const cloudPath = `community/comments/${folder}/${Date.now()}_${Math.floor(Math.random() * 100000)}.${ext}`;
    return wx.cloud.uploadFile({
      cloudPath,
      filePath
    }).then((res) => (res && res.fileID ? res.fileID : ''));
  },

  uploadCommentImages() {
    const images = Array.isArray(this.data.commentImages) ? this.data.commentImages : [];

    const imageTasks = images.map((path) => this.uploadFileToCloud(path, 'images', 'jpg'));
    return Promise.all(imageTasks).then((imageFileIDs) => imageFileIDs.filter(Boolean));
  },

  previewPostImage(e) {
    const index = Number(e.currentTarget.dataset.index) || 0;
    const images = (this.data.post && Array.isArray(this.data.post.images)) ? this.data.post.images : [];
    if (!images.length) {
      return;
    }
    wx.previewImage({
      current: images[index] || images[0],
      urls: images
    });
  },

  handlePostImageError(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (Number.isNaN(index)) {
      return;
    }
    const currentImages = (this.data.post && Array.isArray(this.data.post.images))
      ? this.data.post.images
      : [];
    if (!currentImages.length) {
      return;
    }
    const nextImages = currentImages.filter((_, i) => i !== index);
    this.setData({
      post: {
        ...(this.data.post || {}),
        images: nextImages
      }
    });
  },

  handlePostVideoError() {
    this.setData({
      post: {
        ...(this.data.post || {}),
        video: null
      }
    });
  },

  requestPostVideoFullScreen() {
    if (typeof wx.createVideoContext !== 'function') {
      return;
    }
    const ctx = wx.createVideoContext('postVideoPlayer', this);
    if (!ctx || typeof ctx.requestFullScreen !== 'function') {
      wx.showToast({ title: '当前设备不支持全屏播放', icon: 'none' });
      return;
    }
    try {
      if (typeof ctx.play === 'function') {
        ctx.play();
      }
      ctx.requestFullScreen({ direction: 0 });
    } catch (error) {
      console.error('request post video fullscreen failed:', error);
      wx.showToast({ title: '全屏播放失败，请重试', icon: 'none' });
    }
  },

  goToAiAnalyze() {
    const post = this.data.post || {};
    const video = post.video && typeof post.video === 'object' ? post.video : null;
    const rawFileID = String(video && video.fileID ? video.fileID : '').trim();
    const rawSrc = String(video && video.src ? video.src : '').trim();
    const query = [
      'from=community_detail',
      `postId=${encodeURIComponent(String(post.id || this.data.postId || '').trim())}`
    ];
    if (rawFileID) {
      query.push(`fileID=${encodeURIComponent(rawFileID)}`);
    }
    if (rawSrc) {
      query.push(`videoUrl=${encodeURIComponent(rawSrc)}`);
    }
    wx.navigateTo({
      url: `/pages/student/ai/analyze/analyze?${query.join('&')}`
    });
  },

  previewCommentImage(e) {
    const commentIndex = Number(e.currentTarget.dataset.commentIndex);
    const imageIndex = Number(e.currentTarget.dataset.imageIndex) || 0;
    const replyIndexRaw = e.currentTarget.dataset.replyIndex;
    const replyIndex = typeof replyIndexRaw === 'undefined' || replyIndexRaw === '' ? NaN : Number(replyIndexRaw);
    if (Number.isNaN(commentIndex)) {
      return;
    }
    const comments = Array.isArray(this.data.comments) ? this.data.comments : [];
    const comment = comments[commentIndex] || {};
    let images = Array.isArray(comment.images) ? comment.images : [];
    if (!Number.isNaN(replyIndex)) {
      const replies = Array.isArray(comment.replies) ? comment.replies : [];
      const reply = replies[replyIndex] || {};
      images = Array.isArray(reply.images) ? reply.images : [];
    }
    if (!images.length) {
      return;
    }
    wx.previewImage({
      current: images[imageIndex] || images[0],
      urls: images
    });
  },

  handleCommentImageError(e) {
    const commentIndex = Number(e.currentTarget.dataset.commentIndex);
    const imageIndex = Number(e.currentTarget.dataset.imageIndex);
    const replyIndexRaw = e.currentTarget.dataset.replyIndex;
    const replyIndex = typeof replyIndexRaw === 'undefined' || replyIndexRaw === '' ? NaN : Number(replyIndexRaw);

    if (Number.isNaN(commentIndex) || Number.isNaN(imageIndex)) {
      return;
    }

    const source = Array.isArray(this.data.comments) ? this.data.comments : [];
    if (!source.length || !source[commentIndex]) {
      return;
    }

    const nextComments = source.map((comment, cIdx) => {
      if (cIdx !== commentIndex) {
        return comment;
      }
      const safeComment = comment || {};
      if (Number.isNaN(replyIndex)) {
        const commentImages = Array.isArray(safeComment.images) ? safeComment.images : [];
        return {
          ...safeComment,
          images: commentImages.filter((_, idx) => idx !== imageIndex)
        };
      }

      const replies = Array.isArray(safeComment.replies) ? safeComment.replies : [];
      const displayReplies = Array.isArray(safeComment.displayReplies) ? safeComment.displayReplies : [];
      const nextReplies = replies.map((reply, rIdx) => {
        if (rIdx !== replyIndex) {
          return reply;
        }
        const replyImages = Array.isArray(reply && reply.images) ? reply.images : [];
        return {
          ...(reply || {}),
          images: replyImages.filter((_, idx) => idx !== imageIndex)
        };
      });
      const nextDisplayReplies = displayReplies.map((reply, rIdx) => {
        if (rIdx !== replyIndex) {
          return reply;
        }
        const replyImages = Array.isArray(reply && reply.images) ? reply.images : [];
        return {
          ...(reply || {}),
          images: replyImages.filter((_, idx) => idx !== imageIndex)
        };
      });
      return {
        ...safeComment,
        replies: nextReplies,
        displayReplies: nextDisplayReplies
      };
    });

    this.setData({ comments: nextComments });
  },

  getCurrentUserId() {
    const localUserInfo = wx.getStorageSync('userInfo') || {};
    return localUserInfo.id || localUserInfo._id || '';
  },

  formatBlockedUntil(value) {
    if (!value) {
      return '';
    }
    const dateObj = new Date(value);
    if (Number.isNaN(dateObj.getTime())) {
      return String(value).slice(0, 16);
    }
    const pad = (num) => String(num).padStart(2, '0');
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  },

  handleCommentSubmitFailure(result) {
    const message = String(result && result.message ? result.message : '');
    if (message.includes('community_blocked')) {
      const blockedUntil = this.formatBlockedUntil(result.blockedUntil);
      const remain = Number(result.remainingMinutes || 0);
      const detail = blockedUntil
        ? `\u4f60\u5df2\u88ab\u9650\u5236\u8bc4\u8bba\uff0c\u8bf7\u5728 ${blockedUntil} \u540e\u91cd\u8bd5\u3002`
        : `\u4f60\u5df2\u88ab\u9650\u5236\u8bc4\u8bba\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5\uff08\u7ea6 ${remain || 1} \u5206\u949f\uff09\u3002`;
      wx.showModal({
        title: '评论受限',
        content: detail,
        showCancel: false
      });
      return;
    }
    if (message.includes('post_unavailable')) {
      wx.showToast({ title: '帖子暂不可评论', icon: 'none' });
      return;
    }
    if (message.includes('user_not_found')) {
      wx.showToast({ title: '用户信息缺失，请重新登录', icon: 'none' });
      return;
    }
    if (message.includes('parent_comment_not_found')) {
      wx.showToast({ title: '原评论不存在，请刷新后重试', icon: 'none' });
      this.loadPostDetail(this.data.postId, false, false);
      this.cancelReply();
      return;
    }
    wx.showToast({ title: '评论失败，请稍后重试', icon: 'none' });
  },

  beginReply(e) {
    const commentId = String(e.currentTarget.dataset.commentId || '');
    const author = String(e.currentTarget.dataset.author || '');
    if (!commentId) {
      return;
    }
    this.setData({
      replyingCommentId: commentId,
      replyingToName: author || '用户'
    });
  },

  refreshPostCardHeight() {
    const measure = () => {
      const query = this.createSelectorQuery();
      query.select('.post-card').boundingClientRect();
      query.select('.comment-input-bar').boundingClientRect();
      query.exec((res) => {
        const rect = res && res[0] ? res[0] : null;
        const inputRect = res && res[1] ? res[1] : null;
        const height = rect && rect.height ? Math.ceil(rect.height) : 0;
        if (!height) {
          return;
        }
        const nextHeight = height + 12;
        const windowHeight = Number(this.data.windowHeightPx || 0);
        const safeWindowHeight = windowHeight > 0 ? windowHeight : 780;
        const postBottom = rect && rect.bottom ? Number(rect.bottom) : (20 + height);
        const commentTop = Math.max(0, Math.ceil(postBottom + 10));
        const inputTop = inputRect && inputRect.top ? Number(inputRect.top) : (safeWindowHeight - 120);
        const commentHeight = Math.max(420, Math.floor(inputTop - commentTop - 10));

        if (
          nextHeight === this.data.postCardHeight
          && commentTop === this.data.commentSectionTopPx
          && commentHeight === this.data.commentSectionHeightPx
        ) {
          return;
        }
        this.setData({
          postCardHeight: nextHeight,
          commentSectionTopPx: commentTop,
          commentSectionHeightPx: commentHeight
        });
      });
    };

    if (typeof wx.nextTick === 'function') {
      wx.nextTick(measure);
    } else {
      setTimeout(measure, 0);
    }
    setTimeout(measure, 240);
  },

  toggleReplyExpand(e) {
    const commentId = String(e.currentTarget.dataset.commentId || '');
    if (!commentId) {
      return;
    }

    const replyExpandedMap = {
      ...(this.data.replyExpandedMap || {})
    };
    replyExpandedMap[commentId] = !replyExpandedMap[commentId];

    this.setData({
      replyExpandedMap,
      comments: this.applyReplyExpandState(this.data.comments, replyExpandedMap)
    });
  },

  cancelReply() {
    this.setData({
      replyingCommentId: '',
      replyingToName: ''
    });
  },

  resetCommentDraft() {
    this.setData({
      commentText: '',
      commentImages: [],
      canSubmitComment: false
    });
  },

  submitComment() {
    if (this.data.submittingComment) {
      return;
    }

    const content = (this.data.commentText || '').trim();
    const hasImages = Array.isArray(this.data.commentImages) && this.data.commentImages.length > 0;

    if (!content && !hasImages) {
      wx.showToast({ title: '请输入文字或添加图片', icon: 'none' });
      return;
    }

    if (!wx.cloud) {
      wx.showToast({ title: '当前基础库不支持云开发', icon: 'none' });
      return;
    }

    const postId = this.data.post.id || this.data.postId;
    if (!postId) {
      wx.showToast({ title: '帖子不存在', icon: 'none' });
      return;
    }

    this.setData({ submittingComment: true });

    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true
    });

    const replyingCommentId = String(this.data.replyingCommentId || '');
    const replyingToName = String(this.data.replyingToName || '');

    Promise.all([this.resolveCurrentAuthor(), this.uploadCommentImages()])
      .then(([author, images]) => wx.cloud.callFunction({
        name: 'quickstartFunctions',
        data: {
          type: 'addCommunityComment',
          postId,
          content,
          author,
          source: this.getCurrentRole(),
          images: images || [],
          userId: this.getCurrentUserId(),
          parentCommentId: replyingCommentId,
          replyToName: replyingToName
        }
      }))
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (typeof result.success === 'undefined') {
          throw new Error('function_not_updated');
        }
        if (!result.success) {
          this.handleCommentSubmitFailure(result);
          return;
        }

        this.resetCommentDraft();
        this.cancelReply();
        this.loadPostDetail(postId, false, false);
        wx.showToast({ title: replyingCommentId ? '回复成功' : '评论成功', icon: 'success' });
      })
      .catch((error) => {
        console.error('评论失败:', error);
        const errorText = String((error && error.message) || '');
        const isMissingFunction = errorText.includes('FunctionName parameter could not be found')
          || errorText.includes('function not found')
          || errorText.includes('quickstartFunctions');
        const isOldFunction = errorText.includes('function_not_updated');
        if (errorText.includes('community_blocked')) {
          this.handleCommentSubmitFailure({ message: 'community_blocked' });
          return;
        }
        wx.showToast({
          title: isMissingFunction || isOldFunction ? '请先重新部署 quickstartFunctions' : '评论失败，请稍后重试',
          icon: 'none'
        });
      })
      .finally(() => {
        this.setData({ submittingComment: false });
      });
  },

  loadLocalPost(postId) {
    const mockPost = {
      id: postId || 'local_post',
      title: '欢迎来到轮滑社区',
      content: '这是本地示例帖子。云开发可用后会自动显示真实帖子内容。',
      author: {
        name: '系统',
        avatarUrl: ''
      },
      time: '2026-02-25 12:00',
      likes: 0,
      comments: 0,
      views: 0,
      tag: '鍏憡',
      images: [],
      video: null
    };

    this.setData({
      post: mockPost,
      comments: []
    });
  },

  onShareAppMessage() {
    const { post } = this.data;
    return {
      title: post.title || '训练社区帖子',
      path: `/pages/student/community/detail/detail?id=${post.id || this.data.postId || ''}`
    };
  }
});



