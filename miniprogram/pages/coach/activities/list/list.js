const COLLECTION_NAME = "activity_events";
const GOODS_PLACEHOLDER = "/images/goods-placeholder.png";
const { hasAdminAccessInStorage } = require("../../../../utils/permission");

const MALL_CATEGORIES = [
  { key: "skates", label: "轮滑鞋", icon: "/images/icons/mall-cat-skates.svg" },
  { key: "protective", label: "护具", icon: "/images/icons/mall-cat-protective.svg" },
  { key: "helmet", label: "头盔", icon: "/images/icons/mall-cat-helmet.svg" },
  { key: "clothes", label: "服饰", icon: "/images/icons/mall-cat-clothes.svg" },
  { key: "parts", label: "配件", icon: "/images/icons/mall-cat-parts.svg" }
];

const MOCK_PRODUCTS = [
  {
    _id: "mock_goods_001",
    title: "专业儿童轮滑鞋 平花休闲两用",
    description: "高品质儿童轮滑鞋，可调节鞋码，舒适内胆，透气网布，安全锁扣。适合4-12岁儿童初学入门及进阶使用。",
    category: "skates",
    price: 299,
    originalPrice: 399,
    location: "线上发货",
    quota: 100,
    bannerImage: "",
    extraImages: [],
    enrolledCount: 128,
    showEnrollCount: true,
    status: "published",
    createdAt: new Date(Date.now() - 86400000 * 3)
  },
  {
    _id: "mock_goods_002",
    title: "运动护具套装6件套",
    description: "护手掌、护肘、护膝各一对，高密度EPS缓冲材料，透气面料，魔术贴调节。儿童/成人款可选。",
    category: "protective",
    price: 89,
    originalPrice: 129,
    location: "线上发货",
    quota: 500,
    bannerImage: "",
    extraImages: [],
    enrolledCount: 256,
    showEnrollCount: true,
    status: "published",
    createdAt: new Date(Date.now() - 86400000 * 5)
  },
  {
    _id: "mock_goods_003",
    title: "专业轮滑头盔 多色可选",
    description: "一体成型工艺，EPS发泡内层，PC外壳，12孔通风设计，可调节头围。安全认证，骑行滑板通用。",
    category: "helmet",
    price: 159,
    originalPrice: 199,
    location: "线上发货",
    quota: 200,
    bannerImage: "",
    extraImages: [],
    enrolledCount: 87,
    showEnrollCount: true,
    status: "published",
    createdAt: new Date(Date.now() - 86400000 * 2)
  },
  {
    _id: "mock_goods_004",
    title: "速滑专用护具",
    description: "专业级速滑护具，碳纤维增强，轻量化设计，人体工学剪裁。适合高阶训练与比赛使用。",
    category: "protective",
    price: 269,
    originalPrice: 329,
    location: "线上发货",
    quota: 50,
    bannerImage: "",
    extraImages: [],
    enrolledCount: 42,
    showEnrollCount: true,
    status: "published",
    createdAt: new Date(Date.now() - 86400000 * 7)
  },
  {
    _id: "mock_goods_005",
    title: "儿童轮滑T恤 速干透气",
    description: "速干功能性面料，排汗透气，不粘身，色彩鲜艳，卡通图案，宽松舒适，上课训练日常都能穿。",
    category: "clothes",
    price: 49,
    originalPrice: 79,
    location: "线上发货",
    quota: 300,
    bannerImage: "",
    extraImages: [],
    enrolledCount: 176,
    showEnrollCount: true,
    status: "published",
    createdAt: new Date(Date.now() - 86400000 * 1)
  },
  {
    _id: "mock_goods_006",
    title: "轮滑轴承保养套装",
    description: "进口轴承润滑油，精密轴承清洁瓶，防锈保养油，拆装扳手小工具一套配齐。延长轮子寿命。",
    category: "parts",
    price: 39,
    originalPrice: 59,
    location: "线上发货",
    quota: 400,
    bannerImage: "",
    extraImages: [],
    enrolledCount: 93,
    showEnrollCount: true,
    status: "published",
    createdAt: new Date(Date.now() - 86400000 * 4)
  }
];

Page({
  data: {
    activities: [],
    originalActivities: [],
    categoryOptions: MALL_CATEGORIES,
    activeCategory: "",
    activeCategoryLabel: "",
    searchKeyword: "",
    loading: false,
    loadError: "",
    isAdmin: false,
    deletingId: "",
    emptyTip: "上架后会在这里显示"
  },

  onLoad() {
    this.setData({
      isAdmin: this.isAdminAccount()
    });
    this.loadActivities(true);
  },

  onShow() {
    this._imageResolveCache = {};
    this.setData({
      isAdmin: this.isAdminAccount(),
      activities: [],
      originalActivities: []
    });
    this.loadActivities(true);
  },

  onPullDownRefresh() {
    this.loadActivities(true);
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

  isAdminAccount() {
    return hasAdminAccessInStorage();
  },

  toTimestamp(value) {
    if (!value) {
      return NaN;
    }
    if (value instanceof Date) {
      return value.getTime();
    }
    if (typeof value === "number") {
      return value;
    }
    if (typeof value === "string") {
      return new Date(value.replace(/-/g, "/")).getTime();
    }
    if (value && typeof value.toDate === "function") {
      return value.toDate().getTime();
    }
    if (value && typeof value._seconds === "number") {
      return value._seconds * 1000;
    }
    return new Date(value).getTime();
  },

  normalizeImageUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) {
      return "";
    }
    const lower = raw.toLowerCase();
    if (
      lower.includes("__tmp__")
      || lower.includes("127.0.0.1")
      || lower.includes("localhost")
      || lower.startsWith("http://tmp/")
      || lower.startsWith("http://usr/")
      || lower.startsWith("wxfile://")
      || lower.startsWith("file://")
      || lower.startsWith("blob:")
    ) {
      return "";
    }
    return raw;
  },

  resolveCloudImageUrl(value) {
    const normalized = this.normalizeImageUrl(value);
    if (!normalized) {
      return Promise.resolve("");
    }
    this._imageResolveCache = this._imageResolveCache || {};
    if (Object.prototype.hasOwnProperty.call(this._imageResolveCache, normalized)) {
      return Promise.resolve(this._imageResolveCache[normalized]);
    }

    const saveCache = (resolved) => {
      const finalValue = this.normalizeImageUrl(resolved) || "";
      this._imageResolveCache[normalized] = finalValue;
      return finalValue;
    };

    if (normalized.startsWith("cloud://")) {
      return Promise.resolve(saveCache(normalized));
    }

    if (/^https?:\/\//i.test(normalized)) {
      return Promise.resolve(saveCache(normalized));
    }

    return Promise.resolve(saveCache(normalized));
  },

  resolveStatus(item) {
    const now = Date.now();
    const raw = String(item.status || "published").toLowerCase();
    if (raw === "cancelled") {
      return { key: "ended", text: "已下架" };
    }
    const endTs = this.toTimestamp(item.endAt);
    if (!Number.isNaN(endTs) && endTs < now) {
      return { key: "ended", text: "已下架" };
    }
    return { key: "active", text: "在售" };
  },

  normalizeActivity(item) {
    const safe = item || {};
    const id = safe._id || safe.id || "";
    const statusInfo = this.resolveStatus(safe);
    const imageUrl = this.normalizeImageUrl(safe.imageUrl);
    const priceValue = safe.price || safe.salePrice || safe.amount || safe.fee || "";
    const priceText = priceValue === ""
      ? "到店咨询"
      : `¥${Number(priceValue) > 0 ? Number(priceValue).toFixed(0) : String(priceValue)}`;

    return {
      id,
      rawImageRef: String(safe.imageUrl || "").trim(),
      title: safe.title || "未命名商品",
      description: safe.description || "",
      category: String(safe.category || "").trim(),
      categoryLabel: String(safe.categoryLabel || "").trim(),
      priceText,
      imageUrl,
      displayImageUrl: imageUrl || GOODS_PLACEHOLDER,
      location: safe.location || "未填写",
      startAt: safe.startAt || "",
      endAt: safe.endAt || "",
      statusKey: statusInfo.key,
      statusText: statusInfo.text
    };
  },

  normalizeActivityAsync(item) {
    const safe = item || {};
    return this.resolveCloudImageUrl(safe.imageUrl).then((resolvedImageUrl) => {
      const normalized = this.normalizeActivity(safe);
      const finalImageUrl = this.normalizeImageUrl(resolvedImageUrl);
      return {
        ...normalized,
        imageUrl: finalImageUrl,
        displayImageUrl: finalImageUrl || GOODS_PLACEHOLDER
      };
    });
  },

  getFallbackProducts() {
    return MOCK_PRODUCTS.map((item) => {
      const option = MALL_CATEGORIES.find((cat) => cat.key === item.category);
      return {
        id: item._id,
        title: item.title,
        description: item.description,
        category: item.category,
        categoryLabel: option ? option.label : item.category,
        categoryIcon: option ? option.icon : "",
        price: item.price,
        priceText: `¥${item.price}`,
        originalPrice: item.originalPrice,
        imageUrl: "",
        displayImageUrl: GOODS_PLACEHOLDER,
        location: item.location,
        enrolled: false,
        enrolledCount: item.enrolledCount || 0,
        statusKey: "active",
        statusText: "在售",
        rawImageRef: ""
      };
    });
  },

  fetchActivities(db, useOrderBy) {
    let query = db.collection(COLLECTION_NAME).where({});
    if (useOrderBy) {
      query = query.orderBy("createdAt", "desc");
    }
    return query.limit(200).get().then((res) => (res && res.data ? res.data : []));
  },

  loadActivities(isPullDown) {
    if (!this.initCloud()) {
      const fallbackProducts = this.getFallbackProducts();
      this.setData({
        loading: false,
        loadError: "",
        originalActivities: fallbackProducts
      });
      this.applyFilters();
      if (isPullDown) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    this.setData({ loading: true, loadError: "" });

    this.fetchActivities(wx.cloud.database(), true)
      .catch(() => this.fetchActivities(wx.cloud.database(), false))
      .then((events) => {
        const source = Array.isArray(events) ? events : [];
        return Promise.all(source.map((item) => this.normalizeActivityAsync(item)));
      })
      .then((normalized) => {
        const safeList = Array.isArray(normalized) ? normalized : [];
        if (!safeList.length) {
          const fallbackProducts = this.getFallbackProducts();
          this.setData({ originalActivities: fallbackProducts });
        } else {
          this.setData({ originalActivities: safeList });
        }
        this.applyFilters();
      })
      .catch((error) => {
        console.error("load products failed:", error);
        const fallbackProducts = this.getFallbackProducts();
        this.setData({
          originalActivities: fallbackProducts,
          loadError: ""
        });
        this.applyFilters();
      })
      .finally(() => {
        this.setData({ loading: false });
        if (isPullDown) {
          wx.stopPullDownRefresh();
        }
      });
  },

  bindSearchInput(e) {
    this.setData({ searchKeyword: e.detail.value || "" });
    this.applyFilters();
  },

  handleSearchTap() {
    this.applyFilters();
  },

  bindCategoryTap(e) {
    const category = String(e.currentTarget.dataset.category || "").trim();
    const current = String(this.data.activeCategory || "").trim();
    const nextCategory = category === current ? "" : category;
    const option = MALL_CATEGORIES.find((item) => item.key === nextCategory) || null;
    this.setData({
      activeCategory: nextCategory,
      activeCategoryLabel: option ? option.label : ""
    });
    this.applyFilters();
  },

  clearCategoryFilter() {
    this.setData({
      activeCategory: "",
      activeCategoryLabel: ""
    });
    this.applyFilters();
  },

  applyFilters() {
    const keyword = String(this.data.searchKeyword || "").trim().toLowerCase();
    const activeCategory = String(this.data.activeCategory || "").trim();
    const source = Array.isArray(this.data.originalActivities) ? this.data.originalActivities : [];

    const filtered = source.filter((item) => {
      if (activeCategory && item.category !== activeCategory) {
        return false;
      }
      if (!keyword) {
        return true;
      }
      return [item.title, item.description, item.location, item.categoryLabel]
        .some((field) => String(field || "").toLowerCase().includes(keyword));
    });

    this.setData({ activities: filtered });
  },

  handleActivityImageError(e) {
    const activityId = String(
      e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.id : ""
    ).trim();
    if (!activityId) {
      return;
    }

    const fixList = (list) => (Array.isArray(list) ? list.map((item) => {
      if (!item || item.id !== activityId) {
        return item;
      }
      return {
        ...item,
        imageUrl: "",
        displayImageUrl: GOODS_PLACEHOLDER
      };
    }) : []);

    this.setData({
      originalActivities: fixList(this.data.originalActivities),
      activities: fixList(this.data.activities)
    });
  },

  removeActivityLocal(activityId) {
    const safeId = String(activityId || "").trim();
    if (!safeId) {
      return;
    }
    const nextOriginal = (this.data.originalActivities || []).filter((item) => item && item.id !== safeId);
    this.setData({ originalActivities: nextOriginal });
    this.applyFilters();
  },

  confirmDeleteActivity(e) {
    if (!this.data.isAdmin || this.data.deletingId) {
      return;
    }
    const id = String(e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.id : "").trim();
    const imageRef = String(e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.imageRef : "").trim();
    if (!id) {
      return;
    }

    wx.showModal({
      title: "删除商品",
      content: "删除后无法恢复，是否继续？",
      confirmColor: "#d9534f",
      success: (res) => {
        if (!res || !res.confirm) {
          return;
        }
        this.deleteActivity(id, imageRef);
      }
    });
  },

  deleteActivity(activityId, imageRef) {
    if (!this.data.isAdmin) {
      wx.showToast({ title: "仅管理员有权限操作", icon: "none" });
      return;
    }
    if (!this.initCloud()) {
      wx.showToast({ title: "删除失败，请稍后重试", icon: "none" });
      return;
    }

    const safeId = String(activityId || "").trim();
    if (!safeId) {
      return;
    }

    this.setData({ deletingId: safeId });
    wx.showLoading({ title: "删除中...", mask: true });
    const db = wx.cloud.database();
    db.collection(COLLECTION_NAME).doc(safeId).remove()
      .then(() => {
        const safeRef = String(imageRef || "").trim();
        if (safeRef && safeRef.startsWith("cloud://") && wx.cloud) {
          return wx.cloud.deleteFile({ fileList: [safeRef] }).catch(() => null);
        }
        return null;
      })
      .then(() => {
        this.removeActivityLocal(safeId);
        wx.showToast({ title: "删除成功", icon: "success" });
      })
      .catch((error) => {
        console.error("delete product failed:", error);
        wx.showToast({ title: "删除失败，请稍后重试", icon: "none" });
      })
      .finally(() => {
        wx.hideLoading();
        this.setData({ deletingId: "" });
      });
  },

  openDetail(e) {
    const item = e.currentTarget.dataset;
    const activity = this.data.activities.find((x) => String(x.id) === String(item.id));
    if (!activity) {
      return;
    }
    wx.navigateTo({
      url: `/pages/student/payment/detail/detail?id=${activity.id}`
    });
  },

  goPublish() {
    if (!this.data.isAdmin) {
      wx.showToast({ title: "仅管理员有权限操作", icon: "none" });
      return;
    }
    wx.navigateTo({
      url: "/pages/coach/activities/publish/publish"
    });
  }
});
