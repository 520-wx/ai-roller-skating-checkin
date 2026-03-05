const COLLECTION_NAME = 'activity_events';

Page({
  data: {
    i18n: {
      searchPlaceholder: '搜索商品',
      addButton: '发布商品',
      summaryTitle: '全部商品',
      summaryUnit: '个',
      loadingText: '正在加载...',
      noMoreText: '没有更多了',
      emptyText: '暂无商品',
      emptyTip: '去发布第一个商品吧',
      locationPrefix: '门店',
      timePrefix: '有效期',
      capacityPrefix: '库存',
      capacityUnlimited: '库存充足'
    },
    activities: [],
    filteredActivities: [],
    searchKeyword: '',
    statusOptions: ['全部', '在售', '已下架'],
    statusIndex: 0,
    page: 0,
    pageSize: 20,
    total: 0,
    hasMore: true,
    loading: false,
    loadError: ''
  },

  onLoad() {
    this.loadActivities(true);
  },

  onShow() {
    this.loadActivities(true);
  },

  onPullDownRefresh() {
    this.loadActivities(true);
  },

  onReachBottom() {
    this.loadActivities(false);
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

  resolveStatus(item) {
    const now = Date.now();
    const raw = String(item.status || 'active').toLowerCase();
    if (raw === 'cancelled') {
      return { key: 'ended', text: '已下架' };
    }

    const endTs = this.toTimestamp(item.endAt);
    if (!Number.isNaN(endTs) && endTs < now) {
      return { key: 'ended', text: '已下架' };
    }
    return { key: 'active', text: '在售' };
  },

  normalizeActivity(item) {
    const safe = item || {};
    const maxParticipants = Number(safe.maxParticipants || 0);
    const enrollCount = Number(safe.enrollCount || 0);
    const statusInfo = this.resolveStatus(safe);
    const capacityText = maxParticipants > 0
      ? `${Math.max(0, maxParticipants - enrollCount)}/${maxParticipants}`
      : this.data.i18n.capacityUnlimited;

    return {
      id: safe._id || safe.id || '',
      title: safe.title || '未命名商品',
      description: safe.description || '',
      imageUrl: String(safe.imageUrl || '').trim(),
      location: safe.location || '未填写',
      startAt: safe.startAt || '',
      endAt: safe.endAt || '',
      deadlineAt: safe.deadlineAt || '',
      statusKey: statusInfo.key,
      statusText: statusInfo.text,
      capacityText,
      enrollCount,
      maxParticipants
    };
  },

  fetchActivities(db, reset, useOrderBy) {
    const pageSize = this.data.pageSize;
    const currentPage = reset ? 0 : this.data.page;
    const skip = currentPage * pageSize;
    let listQuery = db.collection(COLLECTION_NAME);
    if (useOrderBy) {
      listQuery = listQuery.orderBy('createdAt', 'desc');
    }
    const listReq = listQuery.skip(skip).limit(pageSize).get();
    const countReq = reset
      ? db.collection(COLLECTION_NAME).count().catch(() => ({ total: 0 }))
      : Promise.resolve({ total: this.data.total });

    return Promise.all([listReq, countReq]).then(([listRes, countRes]) => {
      const list = listRes && listRes.data ? listRes.data : [];
      const normalized = list.map((item) => this.normalizeActivity(item));
      const merged = reset ? normalized : this.data.activities.concat(normalized);
      const total = countRes && typeof countRes.total === 'number'
        ? countRes.total
        : merged.length;

      this.setData({
        activities: merged,
        total,
        page: currentPage + 1,
        hasMore: merged.length < total
      });
      this.applyFilters();
    });
  },

  loadActivities(reset) {
    if (this.data.loading) {
      return;
    }
    if (!reset && !this.data.hasMore) {
      return;
    }

    if (!this.initCloud()) {
      this.setData({
        loadError: '当前微信基础库不支持云开发',
        activities: [],
        filteredActivities: [],
        hasMore: false
      });
      if (reset) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    const db = wx.cloud.database();
    this.setData({ loading: true, loadError: '' });

    this.fetchActivities(db, reset, true)
      .catch(() => this.fetchActivities(db, reset, false))
      .then(() => null)
      .catch((error) => {
        console.error('load products failed:', error);
        this.setData({ loadError: '加载商品失败，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
        if (reset) {
          wx.stopPullDownRefresh();
        }
      });
  },

  bindSearchInput(e) {
    this.setData({ searchKeyword: e.detail.value || '' });
    this.applyFilters();
  },

  bindStatusChange(e) {
    this.setData({ statusIndex: Number(e.detail.value || 0) });
    this.applyFilters();
  },

  applyFilters() {
    const keyword = String(this.data.searchKeyword || '').trim().toLowerCase();
    const statusIndex = Number(this.data.statusIndex || 0);
    const source = Array.isArray(this.data.activities) ? this.data.activities : [];

    const filtered = source.filter((item) => {
      if (statusIndex === 1 && item.statusKey !== 'active') {
        return false;
      }
      if (statusIndex === 2 && item.statusKey !== 'ended') {
        return false;
      }
      if (!keyword) {
        return true;
      }
      return [item.title, item.description, item.location]
        .some((field) => String(field || '').toLowerCase().includes(keyword));
    });

    this.setData({ filteredActivities: filtered });
  },

  goPublish() {
    wx.navigateTo({
      url: '/pages/coach/activities/publish/publish'
    });
  }
});