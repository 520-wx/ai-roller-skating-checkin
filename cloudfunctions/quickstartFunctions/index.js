const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const COMMUNITY_POST_COLLECTION = "community_posts";
const USER_COLLECTION = "users";
const ACTIVITY_COLLECTION = "activities";
const NOTIFICATION_COLLECTION = "notifications";
const TRAINING_REPORT_COLLECTION = "training_reports";
const SCHEDULE_SLOT_COLLECTION = "schedule_slots";
const SCHEDULE_BOOKING_COLLECTION = "schedule_bookings";
const LESSON_TOTAL_FIELD = "lessonTotal";
const LESSON_REMAINING_FIELD = "lessonRemaining";
const LESSON_USED_FIELD = "lessonUsed";
const COMMUNITY_MUTE_THRESHOLD = 3;
const COMMUNITY_MUTE_THRESHOLD_EXTREME = 7;
const COMMUNITY_MUTE_HOURS_BASE = 2;
const COMMUNITY_MUTE_HOURS_SEVERE = 48;
const COMMUNITY_MUTE_HOURS_EXTREME = 24 * 30;
const NOTIFICATION_FETCH_LIMIT = 100;
const TRAINING_REPORT_FETCH_LIMIT = 100;
const SCHEDULE_FETCH_LIMIT = 500;
const SCHEDULE_FETCH_BATCH_SIZE = 100;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SCHEDULE_DEFAULT_TITLE = "轮滑训练课程";
const DEFAULT_SCHEDULE_BOOKING_SUBSCRIBE_PAGE = "pages/coach/schedule/manage/manage";
const SCHEDULE_BOOKING_SUBSCRIBE_TEMPLATE_ID = String(
  process.env.SCHEDULE_BOOKING_SUBSCRIBE_TEMPLATE_ID || ""
).trim();
const SCHEDULE_BOOKING_SUBSCRIBE_PAGE = String(
  process.env.SCHEDULE_BOOKING_SUBSCRIBE_PAGE || DEFAULT_SCHEDULE_BOOKING_SUBSCRIBE_PAGE
)
  .trim()
  .replace(/^\//, "");

const parseObjectFromEnv = (raw) => {
  const text = String(raw || "").trim();
  if (!text) {
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
    return {};
  } catch (e) {
    return {};
  }
};

const DEFAULT_SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP = {
  studentName: "thing1",
  scheduleTime: "time2",
  courseTitle: "thing3",
  remark: "thing4",
};

const SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP = {
  ...DEFAULT_SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP,
  ...parseObjectFromEnv(process.env.SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP),
};

const getOpenId = async () => {
  const wxContext = cloud.getWXContext();
  return {
    openid: wxContext.OPENID,
    appid: wxContext.APPID,
    unionid: wxContext.UNIONID,
  };
};

const getMiniProgramCode = async () => {
  const resp = await cloud.openapi.wxacode.get({
    path: "pages/index/index",
  });
  const { buffer } = resp;
  const upload = await cloud.uploadFile({
    cloudPath: "code.png",
    fileContent: buffer,
  });
  return upload.fileID;
};

const createCollection = async () => {
  try {
    await db.createCollection("sales");
    await db.collection("sales").add({
      data: {
        region: "??",
        city: "??",
        sales: 11,
      },
    });
    await db.collection("sales").add({
      data: {
        region: "??",
        city: "??",
        sales: 11,
      },
    });
    await db.collection("sales").add({
      data: {
        region: "??",
        city: "??",
        sales: 22,
      },
    });
    await db.collection("sales").add({
      data: {
        region: "??",
        city: "??",
        sales: 22,
      },
    });
    return {
      success: true,
    };
  } catch (e) {
    return {
      success: true,
      data: "create collection success",
    };
  }
};

const selectRecord = async () => {
  return await db.collection("sales").get();
};

const updateRecord = async (event) => {
  try {
    for (let i = 0; i < event.data.length; i += 1) {
      await db
        .collection("sales")
        .where({
          _id: event.data[i]._id,
        })
        .update({
          data: {
            sales: event.data[i].sales,
          },
        });
    }
    return {
      success: true,
      data: event.data,
    };
  } catch (e) {
    return {
      success: false,
      errMsg: e,
    };
  }
};

const insertRecord = async (event) => {
  try {
    const insertData = event.data;
    await db.collection("sales").add({
      data: {
        region: insertData.region,
        city: insertData.city,
        sales: Number(insertData.sales),
      },
    });
    return {
      success: true,
      data: event.data,
    };
  } catch (e) {
    return {
      success: false,
      errMsg: e,
    };
  }
};

const deleteRecord = async (event) => {
  try {
    await db
      .collection("sales")
      .where({
        _id: event.data._id,
      })
      .remove();
    return {
      success: true,
    };
  } catch (e) {
    return {
      success: false,
      errMsg: e,
    };
  }
};

const resolveNumber = (value) => {
  const num = Number(value);
  if (Number.isNaN(num)) {
    return 0;
  }
  return num;
};

const hasOwn = (obj, key) =>
  !!obj && Object.prototype.hasOwnProperty.call(obj, key);

const toNonNegativeInt = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return 0;
  }
  return Math.max(0, Math.floor(n));
};

const normalizeFlowerCount = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(5, n));
  return Math.round(clamped * 2) / 2;
};

const sumFlowerCount = (list) => {
  const arr = Array.isArray(list) ? list : [];
  const total = arr.reduce((sum, item) => {
    const count = normalizeFlowerCount(item && item.flowerCount);
    return sum + count;
  }, 0);
  return Math.round(total * 10) / 10;
};

const mapStudentLessonPackage = (userDoc) => {
  const safe = userDoc && typeof userDoc === "object" ? userDoc : {};
  const hasTotal = hasOwn(safe, LESSON_TOTAL_FIELD);
  const hasRemaining = hasOwn(safe, LESSON_REMAINING_FIELD);
  const hasUsed = hasOwn(safe, LESSON_USED_FIELD);
  const enabled = hasTotal || hasRemaining || hasUsed;
  if (!enabled) {
    return {
      enabled: false,
      totalLessons: 0,
      remainingLessons: 0,
      usedLessons: 0,
    };
  }

  const total = toNonNegativeInt(safe[LESSON_TOTAL_FIELD]);
  const used = toNonNegativeInt(safe[LESSON_USED_FIELD]);
  const remaining = hasRemaining
    ? toNonNegativeInt(safe[LESSON_REMAINING_FIELD])
    : Math.max(0, total - used);
  const normalizedUsed = hasUsed ? used : Math.max(0, total - remaining);
  const normalizedTotal = hasTotal ? total : (remaining + normalizedUsed);

  return {
    enabled: true,
    totalLessons: Math.max(0, normalizedTotal),
    remainingLessons: Math.max(0, remaining),
    usedLessons: Math.max(0, normalizedUsed),
  };
};

const adjustStudentLessonPackage = async (studentId, delta) => {
  const targetStudentId = String(studentId || "").trim();
  if (!targetStudentId) {
    return { success: false, message: "student_id_required" };
  }

  return db.runTransaction(async (transaction) => {
    const studentRes = await transaction.collection(USER_COLLECTION).doc(targetStudentId).get().catch(() => null);
    const student = studentRes && studentRes.data ? studentRes.data : null;
    if (!student) {
      return { success: false, message: "student_not_found" };
    }

    const current = mapStudentLessonPackage(student);
    if (!current.enabled) {
      return { success: false, message: "lesson_quota_not_set" };
    }

    const step = toNonNegativeInt(Math.abs(delta));
    let nextRemaining = current.remainingLessons;
    let nextUsed = current.usedLessons;
    if (delta < 0) {
      if (nextRemaining < step) {
        return { success: false, message: "no_remaining_lessons" };
      }
      nextRemaining -= step;
      nextUsed += step;
    } else if (delta > 0) {
      nextRemaining += step;
      nextUsed = Math.max(0, nextUsed - step);
    }

    const nextTotal = Math.max(current.totalLessons, nextRemaining + nextUsed);
    await transaction.collection(USER_COLLECTION).doc(targetStudentId).update({
      data: {
        [LESSON_TOTAL_FIELD]: nextTotal,
        [LESSON_REMAINING_FIELD]: nextRemaining,
        [LESSON_USED_FIELD]: nextUsed,
        lessonUpdatedAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });

    return {
      success: true,
      lessonPackage: {
        enabled: true,
        totalLessons: nextTotal,
        remainingLessons: nextRemaining,
        usedLessons: nextUsed,
      },
    };
  }).catch((e) => ({
    success: false,
    message: e && e.message ? e.message : "adjust_lesson_quota_failed",
    errMsg: e,
  }));
};

const normalizePhone = (phone) => String(phone || "").replace(/\s+/g, "");

const isValidPhone = (phone) => /^1\d{10}$/.test(phone);

const normalizeRole = (role) => {
  const raw = String(role || "").trim().toLowerCase();
  if (raw === "admin") {
    return "admin";
  }
  if (raw === "coach") {
    return "coach";
  }
  if (raw === "student") {
    return "student";
  }
  return "user";
};

const normalizeAvatarUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  const lower = raw.toLowerCase();
  if (lower === "none" || lower === "null" || lower === "undefined") {
    return "";
  }
  return raw;
};

const normalizeIdList = (value) => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => String(item || "").trim())
    .filter(Boolean);
};

const normalizeOpenIdList = (value) => normalizeIdList(value);

const normalizeMediaImages = (images) => {
  if (!Array.isArray(images)) {
    return [];
  }
  return images
    .map((item) => {
      if (typeof item === "string") {
        return item;
      }
      if (item && typeof item === "object") {
        return item.fileID || item.url || "";
      }
      return "";
    })
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 9);
};

const normalizeMediaVideo = (video) => {
  if (!video) {
    return null;
  }
  if (typeof video === "string") {
    const fileID = String(video || "").trim();
    return fileID ? { fileID } : null;
  }
  if (video && typeof video === "object") {
    const fileID = String(video.fileID || video.url || "").trim();
    if (!fileID) {
      return null;
    }
    return {
      fileID,
      duration: resolveNumber(video.duration),
      size: resolveNumber(video.size),
      width: resolveNumber(video.width),
      height: resolveNumber(video.height),
    };
  }
  return null;
};

const normalizeCommunityPostType = (value, hasVideo) => {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "video") {
    return "video";
  }
  if (raw === "post") {
    return "post";
  }
  return hasVideo ? "video" : "post";
};

const normalizeDateLike = (value) => {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (value && typeof value.toDate === "function") {
    const dateObj = value.toDate();
    return dateObj && !Number.isNaN(dateObj.getTime()) ? dateObj : null;
  }
  if (value && typeof value._seconds === "number") {
    const dateObj = new Date(value._seconds * 1000);
    return Number.isNaN(dateObj.getTime()) ? null : dateObj;
  }
  const dateObj = new Date(value);
  return Number.isNaN(dateObj.getTime()) ? null : dateObj;
};

const getCommentCount = (doc) => {
  if (!doc || typeof doc !== "object") {
    return 0;
  }
  if (typeof doc.commentCount === "number") {
    return doc.commentCount;
  }
  if (typeof doc.comments === "number") {
    return doc.comments;
  }

  const countFromList = (list) => list.reduce((sum, item) => {
    const replyLen = Array.isArray(item && item.replies) ? item.replies.length : 0;
    return sum + 1 + replyLen;
  }, 0);

  if (Array.isArray(doc.commentList)) {
    return countFromList(doc.commentList);
  }
  if (Array.isArray(doc.comments)) {
    return countFromList(doc.comments);
  }
  return 0;
};

const stringifyDate = (dateObj) => {
  if (!dateObj || !(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) {
    return "";
  }
  return dateObj.toISOString();
};

const resolveCurrentUser = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext && wxContext.OPENID ? String(wxContext.OPENID).trim() : "";
  const eventUserId = event && event.userId ? String(event.userId).trim() : "";
  let user = null;

  if (openid) {
    const byOpenIdRes = await db.collection(USER_COLLECTION).where({ openid }).limit(1).get();
    const byOpenIdList = byOpenIdRes && byOpenIdRes.data ? byOpenIdRes.data : [];
    if (byOpenIdList.length) {
      user = byOpenIdList[0];
    }
  }

  if (!user && eventUserId) {
    try {
      const byIdRes = await db.collection(USER_COLLECTION).doc(eventUserId).get();
      user = byIdRes && byIdRes.data ? byIdRes.data : null;
    } catch (e) {
      user = null;
    }
  }

  if (user && openid && !user.openid) {
    await db.collection(USER_COLLECTION).doc(user._id).update({
      data: {
        openid,
        updatedAt: db.serverDate(),
      },
    });
    user = {
      ...user,
      openid,
    };
  }

  return {
    user,
    openid,
  };
};

const resolveScheduleActorUser = async (event) => {
  const safeEvent = event && typeof event === "object" ? event : {};
  const requestedUserId = String(safeEvent.userId || "").trim();

  const buildResult = (user, actorOpenid) => ({
    user: user || null,
    actorOpenid: String(actorOpenid || "").trim(),
  });

  const { user: currentUser, openid } = await resolveCurrentUser({});
  const selfOpenid = String(openid || (currentUser && currentUser.openid) || "").trim();

  if (!currentUser || !currentUser._id) {
    if (!requestedUserId) {
      return buildResult(null, "");
    }
    const byIdRes = await db.collection(USER_COLLECTION).doc(requestedUserId).get().catch(() => null);
    const byIdUser = byIdRes && byIdRes.data ? byIdRes.data : null;
    return buildResult(byIdUser, String((byIdUser && byIdUser.openid) || "").trim());
  }

  const currentId = String(currentUser._id || "").trim();
  if (!requestedUserId || requestedUserId === currentId) {
    return buildResult(currentUser, selfOpenid);
  }

  const currentRole = normalizeRole(currentUser.role);
  if (currentRole !== "coach" && currentRole !== "admin") {
    return buildResult(currentUser, selfOpenid);
  }

  const targetRes = await db.collection(USER_COLLECTION).doc(requestedUserId).get().catch(() => null);
  const targetUser = targetRes && targetRes.data ? targetRes.data : null;
  if (!targetUser || !targetUser._id) {
    return buildResult(currentUser, selfOpenid);
  }

  const targetRole = normalizeRole(targetUser.role);
  if (targetRole !== "student" && targetRole !== "user") {
    return buildResult(currentUser, selfOpenid);
  }

  if (currentRole === "coach") {
    const targetCoachId = String(targetUser.coachId || "").trim();
    if (!targetCoachId || targetCoachId !== currentId) {
      return buildResult(currentUser, selfOpenid);
    }
  }

  return buildResult(targetUser, String(targetUser.openid || "").trim());
};

const buildNotificationReceiverFilter = (userId, openid) => {
  const _ = db.command;
  const conditionList = [];
  if (userId) {
    conditionList.push({ receiverUserId: userId });
  }
  if (openid) {
    conditionList.push({ receiverOpenId: openid });
  }
  if (!conditionList.length) {
    return null;
  }
  if (conditionList.length === 1) {
    return conditionList[0];
  }
  return _.or(conditionList);
};

const appendReadStatusToFilter = (baseFilter, isRead) => {
  const _ = db.command;
  const readFilter = isRead
    ? { isRead: true }
    : { isRead: _.neq(true) };
  return _.and([
    baseFilter,
    readFilter,
  ]);
};

const isSameUser = (sourceId, sourceOpenid, targetId, targetOpenid) => {
  if (sourceId && targetId && sourceId === targetId) {
    return true;
  }
  if (sourceOpenid && targetOpenid && sourceOpenid === targetOpenid) {
    return true;
  }
  return false;
};

const createNotification = async (payload) => {
  const safePayload = payload && typeof payload === "object" ? payload : {};
  const receiverUserId = String(safePayload.receiverUserId || "").trim();
  const receiverOpenId = String(safePayload.receiverOpenId || "").trim();
  if (!receiverUserId && !receiverOpenId) {
    return null;
  }

  const title = String(safePayload.title || "").trim();
  const content = String(safePayload.content || "").trim();
  if (!title && !content) {
    return null;
  }

  const addRes = await db.collection(NOTIFICATION_COLLECTION).add({
    data: {
      receiverUserId,
      receiverOpenId,
      senderUserId: String(safePayload.senderUserId || "").trim(),
      senderOpenId: String(safePayload.senderOpenId || "").trim(),
      senderName: String(safePayload.senderName || "").trim(),
      type: String(safePayload.type || "system").trim() || "system",
      title: title || "濠电偞鍨甸悧濠冨閸涘瓨鐒绘慨妯夸含閸欌偓",
      content,
      relatedId: String(safePayload.relatedId || "").trim(),
      relatedType: String(safePayload.relatedType || "").trim(),
      relatedPath: String(safePayload.relatedPath || "").trim(),
      isRead: false,
      readAt: null,
      extra: safePayload.extra && typeof safePayload.extra === "object" ? safePayload.extra : {},
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  });
  return addRes && addRes._id ? addRes._id : null;
};

const truncateSubscribeValue = (value, maxLength) =>
  String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);

const appendSubscribeDataField = (data, fieldName, value) => {
  const key = String(fieldName || "").trim();
  if (!key) {
    return;
  }
  const text = String(value || "").trim();
  if (!text) {
    return;
  }
  data[key] = { value: text };
};

const buildScheduleBookingSubscribeData = (payload) => {
  const safePayload = payload && typeof payload === "object" ? payload : {};
  const data = {};
  appendSubscribeDataField(
    data,
    SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP.studentName,
    truncateSubscribeValue(safePayload.studentName, 20)
  );
  appendSubscribeDataField(
    data,
    SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP.scheduleTime,
    truncateSubscribeValue(safePayload.scheduleTime, 32)
  );
  appendSubscribeDataField(
    data,
    SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP.courseTitle,
    truncateSubscribeValue(safePayload.courseTitle, 20)
  );
  appendSubscribeDataField(
    data,
    SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP.remark,
    truncateSubscribeValue(safePayload.remark, 20)
  );
  return data;
};

const sendScheduleBookingSubscribeMessage = async (payload) => {
  const safePayload = payload && typeof payload === "object" ? payload : {};
  const receiverOpenId = String(safePayload.receiverOpenId || "").trim();
  if (!SCHEDULE_BOOKING_SUBSCRIBE_TEMPLATE_ID || !receiverOpenId) {
    return { success: false, reason: "subscribe_config_missing" };
  }

  const data = buildScheduleBookingSubscribeData(safePayload);
  if (!Object.keys(data).length) {
    return { success: false, reason: "subscribe_data_empty" };
  }

  await cloud.openapi.subscribeMessage.send({
    touser: receiverOpenId,
    templateId: SCHEDULE_BOOKING_SUBSCRIBE_TEMPLATE_ID,
    page: SCHEDULE_BOOKING_SUBSCRIBE_PAGE || DEFAULT_SCHEDULE_BOOKING_SUBSCRIBE_PAGE,
    lang: "zh_CN",
    data,
  });
  return { success: true };
};

const getUsersByRole = async (roles) => {
  const list = Array.isArray(roles) ? roles : [];
  const normalizedRoles = list
    .map((item) => normalizeRole(item))
    .filter(Boolean);
  if (!normalizedRoles.length) {
    return [];
  }
  const _ = db.command;
  const res = await db.collection(USER_COLLECTION).where({
    role: _.in(normalizedRoles),
  }).limit(200).get();
  return res && res.data ? res.data : [];
};

const listNotifications = async (event) => {
  try {
    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", notifications: [], unreadCount: 0 };
    }

    const where = buildNotificationReceiverFilter(user._id, openid || user.openid);
    if (!where) {
      return { success: true, notifications: [], unreadCount: 0 };
    }

    const listRes = await db.collection(NOTIFICATION_COLLECTION)
      .where(where)
      .orderBy("createdAt", "desc")
      .limit(NOTIFICATION_FETCH_LIMIT)
      .get()
      .catch(() => ({ data: [] }));
    const unreadRes = await db.collection(NOTIFICATION_COLLECTION)
      .where(appendReadStatusToFilter(where, false))
      .count()
      .catch(() => ({ total: 0 }));

    const list = listRes && listRes.data ? listRes.data : [];
    return {
      success: true,
      notifications: list.map((item) => ({
        id: item._id || "",
        type: item.type || "system",
        title: item.title || "濠电偞鍨甸悧濠冨閸涘瓨鐒绘慨妯夸含閸欌偓",
        content: item.content || "",
        senderName: item.senderName || "",
        relatedId: item.relatedId || "",
        relatedType: item.relatedType || "",
        relatedPath: item.relatedPath || "",
        isRead: !!item.isRead,
        createdAt: item.createdAt || item.updatedAt || null,
      })),
      unreadCount: unreadRes && typeof unreadRes.total === "number" ? unreadRes.total : 0,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_notifications_failed",
      notifications: [],
      unreadCount: 0,
      errMsg: e,
    };
  }
};

const markNotificationRead = async (event) => {
  try {
    const notificationId = event && event.notificationId ? String(event.notificationId).trim() : "";
    if (!notificationId) {
      return { success: false, message: "notification_id_required" };
    }

    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const docRes = await db.collection(NOTIFICATION_COLLECTION).doc(notificationId).get();
    const doc = docRes && docRes.data ? docRes.data : null;
    if (!doc) {
      return { success: false, message: "notification_not_found" };
    }

    const belongsToCurrentUser = isSameUser(
      String(doc.receiverUserId || ""),
      String(doc.receiverOpenId || ""),
      String(user._id || ""),
      String(openid || user.openid || "")
    );
    if (!belongsToCurrentUser) {
      return { success: false, message: "permission_denied" };
    }

    if (!doc.isRead) {
      await db.collection(NOTIFICATION_COLLECTION).doc(notificationId).update({
        data: {
          isRead: true,
          readAt: db.serverDate(),
          updatedAt: db.serverDate(),
        },
      });
    }
    return { success: true };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "mark_notification_read_failed",
      errMsg: e,
    };
  }
};

const markAllNotificationsRead = async (event) => {
  try {
    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const where = buildNotificationReceiverFilter(user._id, openid || user.openid);
    if (!where) {
      return { success: true, updated: 0 };
    }

    const updateRes = await db.collection(NOTIFICATION_COLLECTION).where(
      appendReadStatusToFilter(where, false)
    ).update({
      data: {
        isRead: true,
        readAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });
    const updated = updateRes && updateRes.stats && updateRes.stats.updated
      ? updateRes.stats.updated
      : 0;
    return {
      success: true,
      updated,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "mark_all_notifications_read_failed",
      errMsg: e,
    };
  }
};

const getNotificationUnreadCount = async (event) => {
  try {
    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", unreadCount: 0 };
    }

    const where = buildNotificationReceiverFilter(user._id, openid || user.openid);
    if (!where) {
      return { success: true, unreadCount: 0 };
    }
    const res = await db.collection(NOTIFICATION_COLLECTION)
      .where(appendReadStatusToFilter(where, false))
      .count();
    return {
      success: true,
      unreadCount: res && typeof res.total === "number" ? res.total : 0,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "get_unread_count_failed",
      unreadCount: 0,
      errMsg: e,
    };
  }
};

const getCommunityMuteInfo = (user) => {
  const muteUntil = normalizeDateLike(
    user && (user.communityMutedUntil || user.communityBanUntil || user.muteUntil)
  );
  if (!muteUntil) {
    return {
      blocked: false,
      blockedUntil: "",
      remainingMinutes: 0,
    };
  }
  const nowMs = Date.now();
  const untilMs = muteUntil.getTime();
  if (untilMs <= nowMs) {
    return {
      blocked: false,
      blockedUntil: "",
      remainingMinutes: 0,
    };
  }
  return {
    blocked: true,
    blockedUntil: stringifyDate(muteUntil),
    remainingMinutes: Math.max(1, Math.ceil((untilMs - nowMs) / 60000)),
  };
};

const createCommunityBlockedResult = (muteInfo) => ({
  success: false,
  message: "community_blocked",
  blockedUntil: muteInfo.blockedUntil || "",
  remainingMinutes: resolveNumber(muteInfo.remainingMinutes),
});

const getAuthorNameByRole = (role) => {
  if (role === "admin") {
    return "管理员";
  }
  if (role === "coach") {
    return "教练";
  }
  return "学员";
};

const buildAuthorFromUser = (user, openid) => {
  const role = normalizeRole(user && user.role);
  const fallbackName = getAuthorNameByRole(role);
  const authorName = role === "admin"
    ? fallbackName
    : ((user && (user.name || user.nickName)) || fallbackName);
  return {
    id: (user && (user._id || user.id)) || "",
    openid: (user && user.openid) || openid || "",
    source: role === "coach" ? "coach" : (role === "admin" ? "admin" : "student"),
    author: {
      name: authorName,
      avatarUrl: normalizeAvatarUrl(user && user.avatarUrl),
    },
  };
};

const createCommunityActivity = async (text, relatedId, extra) => {
  if (!text) {
    return;
  }
  const safeExtra = extra && typeof extra === "object" ? extra : {};
  await db.collection(ACTIVITY_COLLECTION).add({
    data: {
      icon: "📣",
      text,
      relatedType: "community_post",
      relatedId: relatedId || "",
      visibleForCoach: typeof safeExtra.visibleForCoach === "boolean" ? safeExtra.visibleForCoach : true,
      relatedSource: String(safeExtra.relatedSource || "").trim(),
      createdAt: db.serverDate(),
    },
  });
};

const createCommunityPost = async (event) => {
  try {
    const title = event && event.title ? String(event.title).trim() : "";
    const content = event && event.content ? String(event.content).trim() : "";
    const tag = event && event.tag ? String(event.tag).trim() : "";
    const images = normalizeMediaImages(event && event.images);
    const video = normalizeMediaVideo(event && event.video);
    const postType = normalizeCommunityPostType(event && event.postType, !!video);

    if (!title) {
      return { success: false, message: "title_required" };
    }
    if (title.length < 3) {
      return { success: false, message: "title_too_short" };
    }
    if (!content && images.length === 0 && !video) {
      return { success: false, message: "content_or_media_required" };
    }

    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const muteInfo = getCommunityMuteInfo(user);
    if (muteInfo.blocked) {
      return createCommunityBlockedResult(muteInfo);
    }

    const role = normalizeRole(user.role);
    const authorInfo = buildAuthorFromUser(user, openid);
    const isAdminPost = role === "admin";
    const defaultTag = role === "coach" ? "教练发布" : (isAdminPost ? "管理员发布" : "学员发布");
    const pinUntil = isAdminPost ? new Date(Date.now() + ONE_DAY_MS) : null;

    const addRes = await db.collection(COMMUNITY_POST_COLLECTION).add({
      data: {
        title,
        content,
        tag: isAdminPost ? defaultTag : (tag || defaultTag),
        author: authorInfo.author,
        authorId: authorInfo.id,
        authorOpenId: authorInfo.openid,
        authorRole: role,
        status: "active",
        likes: 0,
        comments: 0,
        commentList: [],
        commentCount: 0,
        views: 0,
        isNotice: isAdminPost,
        pinUntil,
        source: authorInfo.source,
        images,
        video: video || null,
        postType,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });

    const postId = addRes && addRes._id ? addRes._id : "";
    if (!isAdminPost) {
      await createCommunityActivity(`${authorInfo.author.name}???????`, postId, {
        visibleForCoach: true,
        relatedSource: authorInfo.source,
      }).catch(() => {});
    }

    const adminUsers = await getUsersByRole(["admin"]).catch(() => []);
    await Promise.all(
      (adminUsers || []).map((adminUser) => {
        if (!adminUser || !adminUser._id) {
          return Promise.resolve();
        }
        if (isSameUser(authorInfo.id, authorInfo.openid, adminUser._id, adminUser.openid)) {
          return Promise.resolve();
        }
        return createNotification({
          receiverUserId: adminUser._id,
          receiverOpenId: adminUser.openid || "",
          senderUserId: authorInfo.id,
          senderOpenId: authorInfo.openid,
          senderName: authorInfo.author.name,
          type: "community_post_created",
          title: "?????",
          content: `${authorInfo.author.name} ??????${title.slice(0, 18)}`,
          relatedId: postId,
          relatedType: "community_post",
          relatedPath: `/pages/student/community/detail/detail?id=${postId}`,
        }).catch(() => null);
      })
    );

    return {
      success: true,
      postId,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "create_post_failed",
      errMsg: e,
    };
  }
};

const addCommunityComment = async (event) => {
  try {
    const postId = event && event.postId ? String(event.postId) : "";
    const content = event && event.content ? String(event.content).trim() : "";
    const images = normalizeMediaImages(event && event.images);
    const parentCommentId = event && event.parentCommentId ? String(event.parentCommentId).trim() : "";
    const replyToNameInput = event && event.replyToName ? String(event.replyToName).trim() : "";
    const now = new Date();

    if (!postId) {
      return { success: false, message: "post_id_required" };
    }
    if (!content && images.length === 0) {
      return { success: false, message: "content_or_images_required" };
    }
    if (content.length > 200) {
      return { success: false, message: "content_too_long" };
    }

    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const muteInfo = getCommunityMuteInfo(user);
    if (muteInfo.blocked) {
      return createCommunityBlockedResult(muteInfo);
    }

    const postRes = await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).get();
    const doc = postRes && postRes.data ? postRes.data : null;
    if (!doc) {
      return { success: false, message: "post_not_found" };
    }

    const postStatus = String(doc.status || "active").toLowerCase();
    if (postStatus === "offline" || postStatus === "removed" || postStatus === "blocked") {
      return { success: false, message: "post_unavailable" };
    }

    const currentList = Array.isArray(doc.commentList)
      ? doc.commentList.slice()
      : (Array.isArray(doc.comments) ? doc.comments.slice() : []);

    const nextCount = getCommentCount(doc) + 1;
    const authorInfo = buildAuthorFromUser(user, openid);
    const commentBase = {
      id: `comment_${Date.now()}`,
      author: authorInfo.author,
      authorId: authorInfo.id,
      authorOpenId: authorInfo.openid,
      authorName: authorInfo.author.name,
      content,
      images,
      source: authorInfo.source,
      time: now,
      createdAt: now,
    };

    const postAuthorId = String(doc.authorId || "").trim();
    const postAuthorOpenId = String(doc.authorOpenId || "").trim();
    const postDetailPath = `/pages/student/community/detail/detail?id=${postId}`;
    const notificationTasks = [];
    let commentDoc = null;

    if (parentCommentId) {
      const targetIndex = currentList.findIndex(
        (item) => String((item && item.id) || (item && item._id) || "").trim() === parentCommentId
      );
      if (targetIndex < 0) {
        return { success: false, message: "parent_comment_not_found" };
      }

      const parentComment = currentList[targetIndex] || {};
      const parentReplies = Array.isArray(parentComment.replies) ? parentComment.replies.slice() : [];
      const replyToName = String(
        parentComment.authorName
        || (parentComment.author && parentComment.author.name)
        || replyToNameInput
        || "??"
      ).trim();
      const replyToAuthorId = String(parentComment.authorId || "").trim();
      const replyToAuthorOpenId = String(parentComment.authorOpenId || "").trim();

      commentDoc = {
        ...commentBase,
        parentCommentId,
        replyTo: {
          commentId: parentCommentId,
          authorId: replyToAuthorId,
          authorOpenId: replyToAuthorOpenId,
          name: replyToName,
        },
      };

      parentReplies.push(commentDoc);
      currentList[targetIndex] = {
        ...parentComment,
        replies: parentReplies,
        replyCount: parentReplies.length,
      };

      if (
        !isSameUser(authorInfo.id, authorInfo.openid, replyToAuthorId, replyToAuthorOpenId)
      ) {
        notificationTasks.push(
          createNotification({
            receiverUserId: replyToAuthorId,
            receiverOpenId: replyToAuthorOpenId,
            senderUserId: authorInfo.id,
            senderOpenId: authorInfo.openid,
            senderName: authorInfo.author.name,
            type: "community_comment_reply",
            title: "???????",
            content: `${authorInfo.author.name} ???????`,
            relatedId: postId,
            relatedType: "community_post",
            relatedPath: postDetailPath,
          }).catch(() => null)
        );
      }

      if (
        !isSameUser(authorInfo.id, authorInfo.openid, postAuthorId, postAuthorOpenId)
        && !isSameUser(postAuthorId, postAuthorOpenId, replyToAuthorId, replyToAuthorOpenId)
      ) {
        notificationTasks.push(
          createNotification({
            receiverUserId: postAuthorId,
            receiverOpenId: postAuthorOpenId,
            senderUserId: authorInfo.id,
            senderOpenId: authorInfo.openid,
            senderName: authorInfo.author.name,
            type: "community_post_reply",
            title: "???????",
            content: `${authorInfo.author.name} ???????????`,
            relatedId: postId,
            relatedType: "community_post",
            relatedPath: postDetailPath,
          }).catch(() => null)
        );
      }
    } else {
      commentDoc = {
        ...commentBase,
        replies: [],
        replyCount: 0,
      };
      currentList.push(commentDoc);

      if (!isSameUser(authorInfo.id, authorInfo.openid, postAuthorId, postAuthorOpenId)) {
        notificationTasks.push(
          createNotification({
            receiverUserId: postAuthorId,
            receiverOpenId: postAuthorOpenId,
            senderUserId: authorInfo.id,
            senderOpenId: authorInfo.openid,
            senderName: authorInfo.author.name,
            type: "community_post_comment",
            title: "???????",
            content: `${authorInfo.author.name} ???????`,
            relatedId: postId,
            relatedType: "community_post",
            relatedPath: postDetailPath,
          }).catch(() => null)
        );
      }
    }

    await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).update({
      data: {
        commentList: currentList,
        comments: nextCount,
        commentCount: nextCount,
        updatedAt: db.serverDate(),
      },
    });

    if (notificationTasks.length) {
      await Promise.all(notificationTasks);
    }

    return {
      success: true,
      comment: commentDoc,
      commentCount: nextCount,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "add_comment_failed",
      errMsg: e,
    };
  }
};

const viewCommunityPost = async (event) => {
  try {
    const postId = event && event.postId ? String(event.postId) : "";
    if (!postId) {
      return { success: false, message: "post_id_required" };
    }

    const postRes = await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).get();
    const doc = postRes && postRes.data ? postRes.data : null;
    if (!doc) {
      return { success: false, message: "post_not_found" };
    }

    const wxContext = cloud.getWXContext();
    const openid = wxContext && wxContext.OPENID ? String(wxContext.OPENID) : "";
    const userId = event && event.userId ? String(event.userId).trim() : "";
    const viewedOpenIds = normalizeOpenIdList(doc.viewedOpenIds);
    const viewedUserIds = normalizeIdList(doc.viewedUserIds);
    const currentViews = Math.max(
      resolveNumber(doc.views || doc.viewCount || 0),
      viewedOpenIds.length,
      viewedUserIds.length
    );

    const useUserId = !!userId;
    const viewerKey = useUserId ? userId : openid;
    if (!viewerKey) {
      return {
        success: true,
        views: currentViews,
        counted: false,
      };
    }

    const viewedList = useUserId ? viewedUserIds : viewedOpenIds;
    if (viewedList.includes(viewerKey)) {
      return {
        success: true,
        views: currentViews,
        counted: false,
      };
    }

    const nextViewedOpenIds = useUserId ? viewedOpenIds : viewedOpenIds.concat(viewerKey);
    const nextViewedUserIds = useUserId ? viewedUserIds.concat(viewerKey) : viewedUserIds;
    const nextViews = currentViews + 1;

    await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).update({
      data: {
        views: nextViews,
        viewCount: nextViews,
        viewedOpenIds: nextViewedOpenIds,
        viewedUserIds: nextViewedUserIds,
        updatedAt: db.serverDate(),
      },
    });

    return {
      success: true,
      views: nextViews,
      counted: true,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "view_post_failed",
      errMsg: e,
    };
  }
};

const toggleCommunityLike = async (event) => {
  try {
    const postId = event && event.postId ? String(event.postId) : "";
    if (!postId) {
      return { success: false, message: "post_id_required" };
    }

    const wxContext = cloud.getWXContext();
    const openid = wxContext && wxContext.OPENID ? String(wxContext.OPENID) : "";
    if (!openid) {
      return { success: false, message: "openid_not_found" };
    }

    const postRes = await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).get();
    const doc = postRes && postRes.data ? postRes.data : null;
    if (!doc) {
      return { success: false, message: "post_not_found" };
    }

    const likeList = normalizeOpenIdList(doc.likedOpenIds);
    const likedIndex = likeList.indexOf(openid);
    const hasLiked = likedIndex > -1;
    const nextLiked = !hasLiked;

    const nextLikeList = likeList.slice();
    if (nextLiked) {
      nextLikeList.push(openid);
    } else {
      nextLikeList.splice(likedIndex, 1);
    }

    const currentLikes = resolveNumber(doc.likes || doc.likeCount || 0);
    const nextLikes = nextLiked
      ? currentLikes + 1
      : Math.max(0, currentLikes - 1);

    await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).update({
      data: {
        likes: nextLikes,
        likeCount: nextLikes,
        likedOpenIds: nextLikeList,
        updatedAt: db.serverDate(),
      },
    });

    return {
      success: true,
      liked: nextLiked,
      likes: nextLikes,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "toggle_like_failed",
      errMsg: e,
    };
  }
};

const resolveViolationHistory = (value) => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item) => item && typeof item === "object")
    .slice(-19);
};

const getUserByDocId = async (docId) => {
  if (!docId) {
    return null;
  }
  try {
    const res = await db.collection(USER_COLLECTION).doc(docId).get();
    return res && res.data ? res.data : null;
  } catch (e) {
    return null;
  }
};

const getUserByOpenId = async (openid) => {
  if (!openid) {
    return null;
  }
  const res = await db.collection(USER_COLLECTION).where({ openid }).limit(1).get();
  const list = res && res.data ? res.data : [];
  return list.length ? list[0] : null;
};

const moderateCommunityPost = async (event) => {
  try {
    const postId = event && event.postId ? String(event.postId).trim() : "";
    const reasonRaw = event && event.reason ? String(event.reason).trim() : "";
    const reason = reasonRaw || "内容违规，已处理";

    if (!postId) {
      return { success: false, message: "post_id_required" };
    }

    const { user: adminUser } = await resolveCurrentUser(event);
    const adminRole = normalizeRole(adminUser && adminUser.role);
    if (!adminUser || !adminUser._id) {
      return { success: false, message: "admin_user_not_found" };
    }
    if (adminRole !== "admin") {
      return { success: false, message: "permission_denied" };
    }

    const postRes = await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).get();
    const postDoc = postRes && postRes.data ? postRes.data : null;
    if (!postDoc) {
      return { success: false, message: "post_not_found" };
    }

    await db.collection(COMMUNITY_POST_COLLECTION).doc(postId).remove();

    const authorId = String(postDoc.authorId || "").trim();
    const authorOpenId = String(postDoc.authorOpenId || "").trim();
    let targetUser = await getUserByDocId(authorId);
    if (!targetUser) {
      targetUser = await getUserByOpenId(authorOpenId);
    }

    let warningApplied = false;
    let warningCount = 0;
    let blockedUntil = "";
    let muted = false;
    let targetUserId = "";

    if (targetUser && targetUser._id) {
      warningApplied = true;
      targetUserId = targetUser._id;

      const now = new Date();
      const currentWarningCount = resolveNumber(
        targetUser.communityWarningCount || targetUser.warningCount || 0
      );
      warningCount = currentWarningCount + 1;

      const currentViolationCount = resolveNumber(targetUser.communityViolationCount || 0);
      const nextViolationCount = currentViolationCount + 1;
      const existingMutedUntil = normalizeDateLike(targetUser.communityMutedUntil);
      let muteHours = COMMUNITY_MUTE_HOURS_BASE;
      if (warningCount >= COMMUNITY_MUTE_THRESHOLD_EXTREME) {
        muteHours = COMMUNITY_MUTE_HOURS_EXTREME;
      } else if (warningCount >= COMMUNITY_MUTE_THRESHOLD) {
        muteHours = COMMUNITY_MUTE_HOURS_SEVERE;
      }
      const baseDate = existingMutedUntil && existingMutedUntil.getTime() > now.getTime()
        ? existingMutedUntil
        : now;
      const nextMutedUntil = new Date(baseDate.getTime() + muteHours * 60 * 60 * 1000);

      muted = true;
      blockedUntil = muted ? stringifyDate(nextMutedUntil) : "";
      const history = resolveViolationHistory(targetUser.communityViolationHistory);
      history.push({
        postId,
        reason,
        adminId: adminUser._id,
        at: now,
      });

      const updatePayload = {
        warningCount,
        communityWarningCount: warningCount,
        communityViolationCount: nextViolationCount,
        lastViolationReason: reason,
        lastViolationAt: now,
        communityViolationHistory: history,
        updatedAt: db.serverDate(),
      };
      updatePayload.communityMutedUntil = nextMutedUntil;
      if (warningCount >= COMMUNITY_MUTE_THRESHOLD_EXTREME) {
        updatePayload.communityMuteReason = "??????7??????????30?";
      } else if (warningCount >= COMMUNITY_MUTE_THRESHOLD) {
        updatePayload.communityMuteReason = "??????3??????????2?";
      } else {
        updatePayload.communityMuteReason = "??????????2??";
      }
      updatePayload.communityMuteDurationHours = muteHours;

      await db.collection(USER_COLLECTION).doc(targetUser._id).update({
        data: updatePayload,
      });

      await createNotification({
        receiverUserId: targetUser._id,
        receiverOpenId: targetUser.openid || "",
        senderUserId: adminUser._id,
        senderOpenId: adminUser.openid || "",
        senderName: adminUser.name || "???",
        type: "community_violation_warning",
        title: "????????",
        content: updatePayload.communityMuteReason || "?????????????????",
        relatedId: postId,
        relatedType: "community_post",
        relatedPath: `/pages/student/community/list/list`,
        extra: {
          reason,
          warningCount,
          blockedUntil,
        },
      }).catch(() => null);
    }

    await createCommunityActivity(
      `${adminUser.name || "???"}???????`,
      postId
    ).catch(() => {});

    return {
      success: true,
      warningApplied,
      warningCount,
      muted,
      blockedUntil,
      targetUserId,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "moderate_post_failed",
      errMsg: e,
    };
  }
};

const bindUserPhone = async (event) => {
  try {
    const phone = normalizePhone(event && event.phone);
    const userId = event && event.userId ? String(event.userId) : "";

    if (!isValidPhone(phone)) {
      return { success: false, message: "invalid_phone" };
    }

    const wxContext = cloud.getWXContext();
    const openid = wxContext && wxContext.OPENID ? String(wxContext.OPENID) : "";

    let currentUser = null;
    if (openid) {
      const res = await db.collection(USER_COLLECTION).where({ openid }).limit(1).get();
      const list = res && res.data ? res.data : [];
      if (list.length) {
        currentUser = list[0];
      }
    }
    if (!currentUser && userId) {
      const doc = await db.collection(USER_COLLECTION).doc(userId).get();
      currentUser = doc && doc.data ? doc.data : null;
    }
    if (!currentUser || !currentUser._id) {
      return { success: false, message: "user_not_found" };
    }

    const conflictRes = await db.collection(USER_COLLECTION).where({ phone }).limit(1).get();
    const conflictList = conflictRes && conflictRes.data ? conflictRes.data : [];
    if (conflictList.length && conflictList[0]._id !== currentUser._id) {
      return { success: false, message: "phone_in_use" };
    }

    await db.collection(USER_COLLECTION).doc(currentUser._id).update({
      data: {
        phone,
        updatedAt: db.serverDate(),
      },
    });

    return {
      success: true,
      user: {
        id: currentUser._id,
        phone,
      },
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "bind_phone_failed",
      errMsg: e,
    };
  }
};

const assignStudentToCoach = async (event) => {
  try {
    const coachId = event && event.coachId ? String(event.coachId).trim() : "";
    const studentId = event && event.studentId ? String(event.studentId).trim() : "";
    const phone = normalizePhone(event && event.phone);

    if (!coachId) {
      return { success: false, message: "coach_id_required" };
    }
    if (!studentId && !isValidPhone(phone)) {
      return { success: false, message: "student_phone_or_id_required" };
    }

    const coachDoc = await db.collection(USER_COLLECTION).doc(coachId).get();
    const coach = coachDoc && coachDoc.data ? coachDoc.data : null;
    if (!coach) {
      return { success: false, message: "coach_not_found" };
    }

    let student = null;
    if (studentId) {
      const doc = await db.collection(USER_COLLECTION).doc(studentId).get();
      student = doc && doc.data ? doc.data : null;
    } else {
      const res = await db.collection(USER_COLLECTION).where({ phone }).limit(1).get();
      const list = res && res.data ? res.data : [];
      student = list.length ? list[0] : null;
    }

    if (!student || !student._id) {
      return { success: false, message: "student_not_found" };
    }
    if (student._id === coachId) {
      return { success: false, message: "invalid_student" };
    }

    await db.collection(USER_COLLECTION).doc(student._id).update({
      data: {
        role: "student",
        coachId,
        status: student.status || "active",
        updatedAt: db.serverDate(),
      },
    });

    return {
      success: true,
      student: {
        id: student._id,
        phone: student.phone || phone,
        name: student.name || "",
      },
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "assign_student_failed",
      errMsg: e,
    };
  }
};

const normalizeDateText = (value) => {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
};

const normalizeTimeText = (value) => {
  const text = String(value || "").trim();
  if (!/^\d{2}:\d{2}$/.test(text)) {
    return "";
  }
  const [h, m] = text.split(":").map((item) => Number(item));
  if (!Number.isInteger(h) || !Number.isInteger(m)) {
    return "";
  }
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    return "";
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const toScheduleMinutes = (timeText) => {
  const normalized = normalizeTimeText(timeText);
  if (!normalized) {
    return -1;
  }
  const [h, m] = normalized.split(":").map((item) => Number(item));
  return h * 60 + m;
};

const isScheduleSlotExpired = (dateText, endTimeText, now) => {
  const dateObj = toScheduleDateObject(dateText);
  const endMinutes = toScheduleMinutes(endTimeText);
  if (!dateObj || endMinutes < 0) {
    return false;
  }
  const endHour = Math.floor(endMinutes / 60);
  const endMinute = endMinutes % 60;
  const endDateTime = new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    endHour,
    endMinute,
    59,
    999
  );
  const nowDate = now instanceof Date ? now : new Date();
  return nowDate.getTime() > endDateTime.getTime();
};

const isScheduleTimeConflict = (startA, endA, startB, endB) => {
  const aStart = toScheduleMinutes(startA);
  const aEnd = toScheduleMinutes(endA);
  const bStart = toScheduleMinutes(startB);
  const bEnd = toScheduleMinutes(endB);
  if (aStart < 0 || aEnd < 0 || bStart < 0 || bEnd < 0) {
    return false;
  }
  return Math.max(aStart, bStart) < Math.min(aEnd, bEnd);
};

const clampScheduleMaxStudents = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.max(1, Math.min(99, Math.floor(num)));
};

const getTodayDateText = () => {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const toScheduleDateObject = (dateText) => {
  const normalized = normalizeDateText(dateText);
  if (!normalized) {
    return null;
  }
  const [year, month, day] = normalized.split("-").map((item) => Number(item));
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatScheduleDateObject = (dateObj) => {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) {
    return "";
  }
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getScheduleWeekStartDate = (dateObj) => {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) {
    return null;
  }
  const base = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = base.getDay(); // 0=Sunday, 1=Monday
  const diffToMonday = day === 0 ? -6 : 1 - day;
  base.setDate(base.getDate() + diffToMonday);
  return base;
};

const sortScheduleListByDateTime = (list, dateKey, startTimeKey) =>
  (Array.isArray(list) ? list.slice() : []).sort((a, b) => {
    const dateA = String((a && a[dateKey]) || "");
    const dateB = String((b && b[dateKey]) || "");
    if (dateA !== dateB) {
      return dateA.localeCompare(dateB);
    }
    const startA = toScheduleMinutes(a && a[startTimeKey]);
    const startB = toScheduleMinutes(b && b[startTimeKey]);
    return startA - startB;
  });

const buildGenericIdentityFilter = (userIdField, openIdField, userId, openid) => {
  const _ = db.command;
  const conditionList = [];
  const safeUserId = String(userId || "").trim();
  const safeOpenid = String(openid || "").trim();
  if (safeUserId) {
    conditionList.push({ [userIdField]: safeUserId });
  }
  if (safeOpenid) {
    conditionList.push({ [openIdField]: safeOpenid });
  }
  if (!conditionList.length) {
    return null;
  }
  if (conditionList.length === 1) {
    return conditionList[0];
  }
  return _.or(conditionList);
};

const mapScheduleSlot = (slot, bookedCount, isBookedByMe) => {
  const safe = slot && typeof slot === "object" ? slot : {};
  const maxStudents = clampScheduleMaxStudents(safe.maxStudents);
  const booked = Math.max(0, resolveNumber(bookedCount));
  const hasLimit = maxStudents > 0;
  const rawStatus = String(safe.status || "open").trim() || "open";
  const normalizedStatus = rawStatus.toLowerCase();
  const expired = isScheduleSlotExpired(safe.date, safe.endTime);
  const effectiveStatus = normalizedStatus === "open" && expired ? "closed" : normalizedStatus;
  return {
    id: safe._id || "",
    coachId: String(safe.coachId || "").trim(),
    coachOwnerId: String(safe.coachOwnerId || "").trim(),
    coachName: String(safe.coachName || "").trim() || "教练",
    title: String(safe.title || "").trim() || SCHEDULE_DEFAULT_TITLE,
    date: String(safe.date || "").trim(),
    startTime: String(safe.startTime || "").trim(),
    endTime: String(safe.endTime || "").trim(),
    notes: String(safe.notes || "").trim(),
    status: effectiveStatus,
    maxStudents,
    bookedCount: booked,
    remainingCount: hasLimit ? Math.max(0, maxStudents - booked) : 0,
    isBookedByMe: !!isBookedByMe,
    canBook: effectiveStatus === "open" && !isBookedByMe,
    expired,
    createdAt: safe.createdAt || null,
    updatedAt: safe.updatedAt || null,
  };
};

const mapScheduleBooking = (booking) => {
  const safe = booking && typeof booking === "object" ? booking : {};
  return {
    id: safe._id || "",
    slotId: String(safe.slotId || "").trim(),
    coachId: String(safe.coachId || "").trim(),
    coachOwnerId: String(safe.coachOwnerId || "").trim(),
    coachName: String(safe.coachName || "").trim() || "教练",
    studentId: String(safe.studentId || "").trim(),
    studentName: String(safe.studentName || "").trim() || "学员",
    title: String(safe.title || "").trim() || SCHEDULE_DEFAULT_TITLE,
    date: String(safe.date || "").trim(),
    startTime: String(safe.startTime || "").trim(),
    endTime: String(safe.endTime || "").trim(),
    status: String(safe.status || "active").trim() || "active",
    cancelReason: String(safe.cancelReason || "").trim(),
    createdAt: safe.createdAt || null,
    updatedAt: safe.updatedAt || null,
    cancelledAt: safe.cancelledAt || null,
  };
};

const getActiveBookingStatsBySlotIds = async (slotIds) => {
  const validIds = Array.isArray(slotIds)
    ? slotIds.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  if (!validIds.length) {
    return { countBySlotId: {}, activeBookings: [] };
  }
  const _ = db.command;
  const res = await db.collection(SCHEDULE_BOOKING_COLLECTION).where({
    slotId: _.in(validIds),
    status: "active",
  }).limit(500).get().catch(() => ({ data: [] }));
  const list = res && res.data ? res.data : [];
  const countBySlotId = {};
  list.forEach((item) => {
    const slotId = String(item && item.slotId ? item.slotId : "").trim();
    if (!slotId) {
      return;
    }
    countBySlotId[slotId] = resolveNumber(countBySlotId[slotId]) + 1;
  });
  return {
    countBySlotId,
    activeBookings: list,
  };
};

const queryScheduleCollectionByPages = async (collectionName, where, sortFields, orderAsc) => {
  const safeWhere = where && typeof where === "object" ? where : {};
  const safeCollection = String(collectionName || "").trim();
  if (!safeCollection) {
    return [];
  }

  const pageSize = Math.max(1, Math.min(SCHEDULE_FETCH_BATCH_SIZE, 100));
  const maxCount = Math.max(pageSize, SCHEDULE_FETCH_LIMIT);
  const sortDirection = orderAsc ? "asc" : "desc";

  const fetchPagedList = async (withSort) => {
    const all = [];
    let skip = 0;
    while (all.length < maxCount) {
      let query = db.collection(safeCollection).where(safeWhere).skip(skip).limit(
        Math.min(pageSize, maxCount - all.length)
      );
      if (withSort && Array.isArray(sortFields)) {
        sortFields.forEach((field) => {
          if (field) {
            query = query.orderBy(field, sortDirection);
          }
        });
      }

      const res = await query.get().catch(() => null);
      if (!res) {
        return null;
      }
      const data = Array.isArray(res.data) ? res.data : [];
      all.push(...data);
      if (data.length < pageSize) {
        break;
      }
      skip += pageSize;
      if (skip >= maxCount) {
        break;
      }
    }
    return all.slice(0, maxCount);
  };

  const orderedList = await fetchPagedList(true);
  if (orderedList) {
    return orderedList;
  }
  const plainList = await fetchPagedList(false);
  return plainList || [];
};

const queryScheduleSlots = async (where, orderAsc) => {
  const list = await queryScheduleCollectionByPages(
    SCHEDULE_SLOT_COLLECTION,
    where,
    ["date", "startTime"],
    orderAsc
  );
  const sorted = sortScheduleListByDateTime(list, "date", "startTime");
  return orderAsc ? sorted : sorted.reverse();
};

const queryScheduleBookings = async (where, orderAsc) => {
  const list = await queryScheduleCollectionByPages(
    SCHEDULE_BOOKING_COLLECTION,
    where,
    ["date", "startTime"],
    orderAsc
  );
  const sorted = sortScheduleListByDateTime(list, "date", "startTime");
  return orderAsc ? sorted : sorted.reverse();
};

const createScheduleSlot = async (event) => {
  try {
    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied" };
    }

    const coachOwnerId = String(user._id || "").trim();
    const coachId = String(event && event.coachId ? event.coachId : coachOwnerId).trim() || coachOwnerId;
    const coachOpenId = String(openid || user.openid || "").trim();
    const coachName = String(user.name || user.nickName || "").trim() || "教练";

    const date = normalizeDateText(event && event.date);
    const startTime = normalizeTimeText(event && event.startTime);
    const endTime = normalizeTimeText(event && event.endTime);
    const title = String(event && event.title ? event.title : "").trim().slice(0, 40) || SCHEDULE_DEFAULT_TITLE;
    const notes = String(event && event.notes ? event.notes : "").trim().slice(0, 300);
    const maxStudents = clampScheduleMaxStudents(event && event.maxStudents);

    if (!date) {
      return { success: false, message: "date_required" };
    }
    if (!startTime || !endTime) {
      return { success: false, message: "time_required" };
    }
    if (toScheduleMinutes(startTime) >= toScheduleMinutes(endTime)) {
      return { success: false, message: "invalid_time_range" };
    }

    const _ = db.command;
    const existingSlots = await db.collection(SCHEDULE_SLOT_COLLECTION).where({
      coachId,
      date,
      status: _.in(["open", "closed"]),
    }).limit(200).get().catch(() => ({ data: [] }));
    const slotList = existingSlots && existingSlots.data ? existingSlots.data : [];
    const hasConflict = slotList.some((item) =>
      isScheduleTimeConflict(startTime, endTime, item.startTime, item.endTime)
    );
    if (hasConflict) {
      return { success: false, message: "slot_conflict" };
    }

    const addRes = await db.collection(SCHEDULE_SLOT_COLLECTION).add({
      data: {
        coachId,
        coachOwnerId,
        coachOpenId,
        coachName,
        date,
        startTime,
        endTime,
        title,
        notes,
        maxStudents,
        bookedCount: 0,
        status: "open",
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });

    const slotId = addRes && addRes._id ? addRes._id : "";
    return {
      success: !!slotId,
      slotId,
      slot: {
        id: slotId,
        coachId,
        coachName,
        date,
        startTime,
        endTime,
        title,
        notes,
        maxStudents,
        bookedCount: 0,
        status: "open",
      },
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "create_schedule_slot_failed",
      errMsg: e,
    };
  }
};

const createWeeklyScheduleSlots = async (event) => {
  try {
    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied" };
    }

    const templateRaw = Array.isArray(event && event.template) ? event.template : [];
    if (!templateRaw.length) {
      return { success: false, message: "template_required" };
    }

    const coachOwnerId = String(user._id || "").trim();
    const coachId = String(event && event.coachId ? event.coachId : coachOwnerId).trim() || coachOwnerId;
    const coachOpenId = String(openid || user.openid || "").trim();
    const coachName = String(user.name || user.nickName || "").trim() || "教练";

    const weekOffsetNum = Number(event && event.weekOffset);
    const weekOffset = Number.isFinite(weekOffsetNum) ? Math.max(0, Math.min(8, Math.floor(weekOffsetNum))) : 0;
    const globalMaxStudents = clampScheduleMaxStudents(event && event.maxStudents);
    const globalTitle = String(event && event.title ? event.title : "").trim().slice(0, 40);
    const globalNotes = String(event && event.notes ? event.notes : "").trim().slice(0, 300);

    const template = templateRaw
      .map((item) => {
        const safe = item && typeof item === "object" ? item : {};
        const weekday = Number(safe.weekday);
        const startTime = normalizeTimeText(safe.startTime);
        const endTime = normalizeTimeText(safe.endTime);
        const title = String(safe.title || globalTitle || "").trim().slice(0, 40) || SCHEDULE_DEFAULT_TITLE;
        const notes = String(safe.notes || globalNotes || "").trim().slice(0, 300);
        const maxStudents = clampScheduleMaxStudents(
          typeof safe.maxStudents === "undefined" ? globalMaxStudents : safe.maxStudents
        );
        if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
          return null;
        }
        if (!startTime || !endTime) {
          return null;
        }
        if (toScheduleMinutes(startTime) >= toScheduleMinutes(endTime)) {
          return null;
        }
        return {
          weekday,
          startTime,
          endTime,
          title,
          notes,
          maxStudents,
        };
      })
      .filter(Boolean);

    if (!template.length) {
      return { success: false, message: "template_invalid" };
    }

    const todayText = getTodayDateText();
    const todayDate = toScheduleDateObject(todayText);
    const thisWeekStart = getScheduleWeekStartDate(todayDate);
    if (!thisWeekStart) {
      return { success: false, message: "invalid_today_date" };
    }
    const targetWeekStart = new Date(thisWeekStart.getTime());
    targetWeekStart.setDate(targetWeekStart.getDate() + weekOffset * 7);
    const targetWeekEnd = new Date(targetWeekStart.getTime());
    targetWeekEnd.setDate(targetWeekEnd.getDate() + 6);
    const weekStartText = formatScheduleDateObject(targetWeekStart);
    const weekEndText = formatScheduleDateObject(targetWeekEnd);

    const candidateSlots = template
      .map((item) => {
        const dateObj = new Date(targetWeekStart.getTime());
        dateObj.setDate(dateObj.getDate() + (item.weekday - 1));
        const dateText = formatScheduleDateObject(dateObj);
        return {
          ...item,
          date: dateText,
        };
      })
      .filter((item) => item.date && item.date >= todayText)
      .sort((a, b) => {
        if (a.date !== b.date) {
          return a.date.localeCompare(b.date);
        }
        return toScheduleMinutes(a.startTime) - toScheduleMinutes(b.startTime);
      });

    if (!candidateSlots.length) {
      return {
        success: true,
        createdCount: 0,
        skippedCount: template.length,
        skipped: [{ reason: "all_in_past_or_invalid" }],
      };
    }

    const _ = db.command;
    const existingRes = await db.collection(SCHEDULE_SLOT_COLLECTION).where({
      coachId,
      status: _.in(["open", "closed"]),
      date: _.gte(weekStartText),
    }).limit(500).get().catch(() => ({ data: [] }));
    const existingList = (existingRes && existingRes.data ? existingRes.data : [])
      .filter((item) => String(item && item.date ? item.date : "") <= weekEndText);

    const slotsByDate = {};
    existingList.forEach((item) => {
      const date = String(item && item.date ? item.date : "").trim();
      if (!date) {
        return;
      }
      if (!slotsByDate[date]) {
        slotsByDate[date] = [];
      }
      slotsByDate[date].push(item);
    });

    const created = [];
    const skipped = [];
    for (const slot of candidateSlots) {
      const sameDaySlots = Array.isArray(slotsByDate[slot.date]) ? slotsByDate[slot.date] : [];
      const hasConflict = sameDaySlots.some((item) =>
        isScheduleTimeConflict(slot.startTime, slot.endTime, item.startTime, item.endTime)
      );
      if (hasConflict) {
        skipped.push({
          date: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          reason: "slot_conflict",
        });
        continue;
      }

      const addRes = await db.collection(SCHEDULE_SLOT_COLLECTION).add({
        data: {
          coachId,
          coachOwnerId,
          coachOpenId,
          coachName,
          date: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          title: slot.title,
          notes: slot.notes,
          maxStudents: slot.maxStudents,
          bookedCount: 0,
          status: "open",
          createdAt: db.serverDate(),
          updatedAt: db.serverDate(),
        },
      });
      const slotId = addRes && addRes._id ? addRes._id : "";
      created.push({
        id: slotId,
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
      });
      sameDaySlots.push({
        startTime: slot.startTime,
        endTime: slot.endTime,
      });
      slotsByDate[slot.date] = sameDaySlots;
    }

    return {
      success: true,
      weekStart: weekStartText,
      weekEnd: weekEndText,
      createdCount: created.length,
      skippedCount: skipped.length,
      created,
      skipped,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "create_weekly_schedule_slots_failed",
      errMsg: e,
    };
  }
};

const listCoachScheduleSlots = async (event) => {
  try {
    const { user } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", slots: [] };
    }
    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied", slots: [] };
    }

    const coachOwnerId = String(user._id || "").trim();
    const coachOpenId = String(user.openid || "").trim();
    const coachId = String(event && event.coachId ? event.coachId : coachOwnerId).trim() || coachOwnerId;

    const _ = db.command;
    const whereList = [{ coachId }, { coachOwnerId }];
    if (coachOpenId) {
      whereList.push({ coachOpenId });
    }
    const where = _.or(whereList);
    const slots = await queryScheduleSlots(where, true);
    const slotIds = slots.map((item) => String(item && item._id ? item._id : "").trim()).filter(Boolean);
    const { countBySlotId } = await getActiveBookingStatsBySlotIds(slotIds);

    return {
      success: true,
      slots: sortScheduleListByDateTime(
        slots.map((item) => mapScheduleSlot(item, countBySlotId[item._id] || 0, false)),
        "date",
        "startTime"
      ),
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_coach_schedule_slots_failed",
      slots: [],
      errMsg: e,
    };
  }
};

const listStudentBookableSlots = async (event) => {
  try {
    const { user, actorOpenid } = await resolveScheduleActorUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", slots: [] };
    }
    const role = normalizeRole(user.role);
    if (role !== "student" && role !== "user" && role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied", slots: [] };
    }

    const coachId = String(
      (event && event.coachId)
      || user.coachId
      || ""
    ).trim();
    if (!coachId) {
      return {
        success: true,
        lessonPackage: mapStudentLessonPackage(user),
        slots: [],
      };
    }

    const _ = db.command;
    const today = getTodayDateText();
    const slots = await queryScheduleSlots({
      coachId,
      status: "open",
      date: _.gte(today),
    }, true);

    const slotIds = slots.map((item) => String(item && item._id ? item._id : "").trim()).filter(Boolean);
    const { countBySlotId, activeBookings } = await getActiveBookingStatsBySlotIds(slotIds);
    const myUserId = String(user._id || "").trim();
    const myOpenid = String(actorOpenid || user.openid || "").trim();

    const myBookedSlotMap = {};
    (activeBookings || []).forEach((item) => {
      const same = isSameUser(
        String(item && item.studentId ? item.studentId : "").trim(),
        String(item && item.studentOpenId ? item.studentOpenId : "").trim(),
        myUserId,
        myOpenid
      );
      if (!same) {
        return;
      }
      const slotId = String(item && item.slotId ? item.slotId : "").trim();
      if (slotId) {
        myBookedSlotMap[slotId] = true;
      }
    });

    const lessonPackage = mapStudentLessonPackage(user);
    return {
      success: true,
      lessonPackage,
      slots: slots.map((item) => {
        const slotId = String(item && item._id ? item._id : "").trim();
        return mapScheduleSlot(item, countBySlotId[slotId] || 0, !!myBookedSlotMap[slotId]);
      }),
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_student_bookable_slots_failed",
      lessonPackage: {
        enabled: false,
        totalLessons: 0,
        remainingLessons: 0,
        usedLessons: 0,
      },
      slots: [],
      errMsg: e,
    };
  }
};

const setStudentLessonQuota = async (event) => {
  try {
    const studentId = String(event && event.studentId ? event.studentId : "").trim();
    if (!studentId) {
      return { success: false, message: "student_id_required" };
    }

    const totalRaw = event && event.totalLessons;
    if (typeof totalRaw === "undefined" || totalRaw === null || String(totalRaw).trim() === "") {
      return { success: false, message: "total_lessons_required" };
    }
    const totalLessons = toNonNegativeInt(totalRaw);
    const hasRemainingInput = !(
      typeof (event && event.remainingLessons) === "undefined"
      || (event && event.remainingLessons) === null
      || String(event && event.remainingLessons).trim() === ""
    );
    const remainingLessons = hasRemainingInput
      ? toNonNegativeInt(event.remainingLessons)
      : totalLessons;
    if (remainingLessons > totalLessons) {
      return { success: false, message: "remaining_exceed_total" };
    }

    const { user } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }
    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied" };
    }

    const studentRes = await db.collection(USER_COLLECTION).doc(studentId).get().catch(() => null);
    const student = studentRes && studentRes.data ? studentRes.data : null;
    if (!student) {
      return { success: false, message: "student_not_found" };
    }

    if (role === "coach") {
      const coachId = String(user._id || "").trim();
      const studentCoachId = String(student.coachId || "").trim();
      if (!coachId || !studentCoachId || coachId !== studentCoachId) {
        return { success: false, message: "permission_denied" };
      }
    }

    const usedLessons = Math.max(0, totalLessons - remainingLessons);
    await db.collection(USER_COLLECTION).doc(studentId).update({
      data: {
        [LESSON_TOTAL_FIELD]: totalLessons,
        [LESSON_REMAINING_FIELD]: remainingLessons,
        [LESSON_USED_FIELD]: usedLessons,
        lessonUpdatedAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });

    return {
      success: true,
      studentId,
      lessonPackage: {
        enabled: true,
        totalLessons,
        remainingLessons,
        usedLessons,
      },
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "set_student_lesson_quota_failed",
      errMsg: e,
    };
  }
};

const bookScheduleSlot = async (event) => {
  let consumedStudentId = "";
  let shouldRollbackLesson = false;
  try {
    const slotId = String(event && event.slotId ? event.slotId : "").trim();
    if (!slotId) {
      return { success: false, message: "slot_id_required" };
    }

    const { user, actorOpenid } = await resolveScheduleActorUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }
    const role = normalizeRole(user.role);
    if (role !== "student" && role !== "user") {
      return { success: false, message: "permission_denied" };
    }

    const slotRes = await db.collection(SCHEDULE_SLOT_COLLECTION).doc(slotId).get().catch(() => null);
    const slot = slotRes && slotRes.data ? slotRes.data : null;
    if (!slot) {
      return { success: false, message: "slot_not_found" };
    }
    if (String(slot.status || "open") !== "open" || isScheduleSlotExpired(slot.date, slot.endTime)) {
      return { success: false, message: "slot_not_open" };
    }

    const studentCoachId = String(user.coachId || "").trim();
    const slotCoachId = String(slot.coachId || "").trim();
    const slotCoachOwnerId = String(slot.coachOwnerId || "").trim();
    if (!studentCoachId || (studentCoachId !== slotCoachId && studentCoachId !== slotCoachOwnerId)) {
      return { success: false, message: "not_your_coach_slot" };
    }

    const studentId = String(user._id || "").trim();
    const studentOpenId = String(actorOpenid || user.openid || "").trim();
    const studentName = String(user.name || user.nickName || "").trim() || "学员";

    const _ = db.command;
    const identityFilter = buildGenericIdentityFilter("studentId", "studentOpenId", studentId, studentOpenId);
    if (!identityFilter) {
      return { success: false, message: "user_identity_missing" };
    }

    const duplicatedRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).where(_.and([
      { slotId, status: "active" },
      identityFilter,
    ])).limit(1).get().catch(() => ({ data: [] }));
    const duplicatedList = duplicatedRes && duplicatedRes.data ? duplicatedRes.data : [];
    if (duplicatedList.length) {
      return { success: false, message: "already_booked" };
    }

    const mySameDayRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).where(_.and([
      { status: "active", date: String(slot.date || "").trim() },
      identityFilter,
    ])).limit(100).get().catch(() => ({ data: [] }));
    const mySameDayBookings = mySameDayRes && mySameDayRes.data ? mySameDayRes.data : [];
    const hasTimeConflict = mySameDayBookings.some((item) =>
      isScheduleTimeConflict(slot.startTime, slot.endTime, item.startTime, item.endTime)
    );
    if (hasTimeConflict) {
      return { success: false, message: "booking_conflict" };
    }

    const consumeRes = await adjustStudentLessonPackage(studentId, -1);
    if (!consumeRes || !consumeRes.success) {
      return { success: false, message: (consumeRes && consumeRes.message) || "consume_lesson_failed" };
    }
    consumedStudentId = studentId;
    shouldRollbackLesson = true;

    const activeSlotBookingRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).where({
      slotId,
      status: "active",
    }).count().catch(() => ({ total: 0 }));
    const activeCount = activeSlotBookingRes && typeof activeSlotBookingRes.total === "number"
      ? activeSlotBookingRes.total
      : 0;

    const addRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).add({
      data: {
        slotId,
        coachId: slotCoachId,
        coachOwnerId: slotCoachOwnerId,
        coachOpenId: String(slot.coachOpenId || "").trim(),
        coachName: String(slot.coachName || "").trim() || "教练",
        studentId,
        studentOpenId,
        studentName,
        title: String(slot.title || "").trim() || SCHEDULE_DEFAULT_TITLE,
        date: String(slot.date || "").trim(),
        startTime: String(slot.startTime || "").trim(),
        endTime: String(slot.endTime || "").trim(),
        status: "active",
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });

    const bookingId = addRes && addRes._id ? addRes._id : "";
    if (!bookingId) {
      throw new Error("booking_create_failed");
    }

    await db.collection(SCHEDULE_SLOT_COLLECTION).doc(slotId).update({
      data: {
        bookedCount: activeCount + 1,
        updatedAt: db.serverDate(),
      },
    }).catch(() => null);

    await createNotification({
      receiverUserId: slotCoachOwnerId,
      receiverOpenId: String(slot.coachOpenId || "").trim(),
      senderUserId: studentId,
      senderOpenId: studentOpenId,
      senderName: studentName,
      type: "schedule_booking",
      title: "课表预约通知",
      content: `${studentName}预约了 ${slot.date} ${slot.startTime}-${slot.endTime}`,
      relatedId: bookingId,
      relatedType: "schedule_booking",
      relatedPath: "/pages/coach/schedule/manage/manage",
    }).catch(() => null);

    await sendScheduleBookingSubscribeMessage({
      receiverOpenId: String(slot.coachOpenId || "").trim(),
      studentName,
      scheduleTime: `${String(slot.date || "").trim()} ${String(slot.startTime || "").trim()}-${String(slot.endTime || "").trim()}`,
      courseTitle: String(slot.title || "").trim() || SCHEDULE_DEFAULT_TITLE,
      remark: "学员预约了新课节",
    }).catch(() => null);

    shouldRollbackLesson = false;
    return {
      success: true,
      bookingId,
      lessonPackage: consumeRes.lessonPackage || null,
    };
  } catch (e) {
    if (shouldRollbackLesson && consumedStudentId) {
      await adjustStudentLessonPackage(consumedStudentId, 1).catch(() => null);
    }
    return {
      success: false,
      message: e && e.message ? e.message : "book_schedule_slot_failed",
      errMsg: e,
    };
  }
};

const listMyScheduleBookings = async (event) => {
  try {
    const { user, actorOpenid } = await resolveScheduleActorUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", bookings: [] };
    }
    const role = normalizeRole(user.role);
    const includeCancelled = !!(event && event.includeCancelled);

    const _ = db.command;
    let where = null;
    if (role === "coach" || role === "admin") {
      const coachOwnerId = String(user._id || "").trim();
      const coachOpenId = String(actorOpenid || user.openid || "").trim();
      const list = [{ coachOwnerId }, { coachId: coachOwnerId }];
      if (coachOpenId) {
        list.push({ coachOpenId });
      }
      where = _.or(list);
    } else {
      const studentId = String(user._id || "").trim();
      const studentOpenId = String(actorOpenid || user.openid || "").trim();
      where = buildGenericIdentityFilter("studentId", "studentOpenId", studentId, studentOpenId);
    }

    if (!where) {
      return { success: true, bookings: [] };
    }

    if (!includeCancelled) {
      where = _.and([where, { status: "active" }]);
    }

    const bookings = await queryScheduleBookings(where, true);
    return {
      success: true,
      bookings: sortScheduleListByDateTime(
        bookings.map((item) => mapScheduleBooking(item)),
        "date",
        "startTime"
      ),
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_my_schedule_bookings_failed",
      bookings: [],
      errMsg: e,
    };
  }
};

const cancelScheduleBooking = async (event) => {
  try {
    const bookingId = String(event && event.bookingId ? event.bookingId : "").trim();
    if (!bookingId) {
      return { success: false, message: "booking_id_required" };
    }

    const { user, actorOpenid } = await resolveScheduleActorUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }
    const role = normalizeRole(user.role);

    const bookingRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).doc(bookingId).get().catch(() => null);
    const booking = bookingRes && bookingRes.data ? bookingRes.data : null;
    if (!booking) {
      return { success: false, message: "booking_not_found" };
    }
    if (String(booking.status || "") !== "active") {
      return { success: false, message: "booking_not_active" };
    }

    const currentUserId = String(user._id || "").trim();
    const currentOpenid = String(actorOpenid || user.openid || "").trim();
    const canByStudent = isSameUser(
      String(booking.studentId || "").trim(),
      String(booking.studentOpenId || "").trim(),
      currentUserId,
      currentOpenid
    );
    const canByCoach = isSameUser(
      String(booking.coachOwnerId || booking.coachId || "").trim(),
      String(booking.coachOpenId || "").trim(),
      currentUserId,
      currentOpenid
    );
    const canOperate = role === "admin" || canByStudent || canByCoach;
    if (!canOperate) {
      return { success: false, message: "permission_denied" };
    }

    const cancelReason = String(event && event.cancelReason ? event.cancelReason : "").trim().slice(0, 80);
    await db.collection(SCHEDULE_BOOKING_COLLECTION).doc(bookingId).update({
      data: {
        status: "cancelled",
        cancelReason: cancelReason || "",
        cancelledAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });

    const slotId = String(booking.slotId || "").trim();
    if (slotId) {
      const activeCountRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).where({
        slotId,
        status: "active",
      }).count().catch(() => ({ total: 0 }));
      const activeCount = activeCountRes && typeof activeCountRes.total === "number" ? activeCountRes.total : 0;
      await db.collection(SCHEDULE_SLOT_COLLECTION).doc(slotId).update({
        data: {
          bookedCount: Math.max(0, activeCount),
          updatedAt: db.serverDate(),
        },
      }).catch(() => null);
    }

    const bookingStudentId = String(booking.studentId || "").trim();
    if (bookingStudentId) {
      await adjustStudentLessonPackage(bookingStudentId, 1).catch(() => null);
    }

    return {
      success: true,
      bookingId,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "cancel_schedule_booking_failed",
      errMsg: e,
    };
  }
};

const cancelScheduleSlot = async (event) => {
  try {
    const slotId = String(event && event.slotId ? event.slotId : "").trim();
    if (!slotId) {
      return { success: false, message: "slot_id_required" };
    }

    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }
    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied" };
    }

    const slotRes = await db.collection(SCHEDULE_SLOT_COLLECTION).doc(slotId).get().catch(() => null);
    const slot = slotRes && slotRes.data ? slotRes.data : null;
    if (!slot) {
      return { success: false, message: "slot_not_found" };
    }

    const canOperate = role === "admin" || isSameUser(
      String(slot.coachOwnerId || slot.coachId || "").trim(),
      String(slot.coachOpenId || "").trim(),
      String(user._id || "").trim(),
      String(openid || user.openid || "").trim()
    );
    if (!canOperate) {
      return { success: false, message: "permission_denied" };
    }

    const activeBookingRes = await db.collection(SCHEDULE_BOOKING_COLLECTION).where({
      slotId,
      status: "active",
    }).limit(200).get().catch(() => ({ data: [] }));
    const activeBookings = activeBookingRes && activeBookingRes.data ? activeBookingRes.data : [];

    await db.collection(SCHEDULE_SLOT_COLLECTION).doc(slotId).update({
      data: {
        status: "cancelled",
        bookedCount: 0,
        updatedAt: db.serverDate(),
      },
    });

    if (activeBookings.length) {
      await db.collection(SCHEDULE_BOOKING_COLLECTION).where({
        slotId,
        status: "active",
      }).update({
        data: {
          status: "cancelled",
          cancelReason: "coach_cancelled_slot",
          cancelledAt: db.serverDate(),
          updatedAt: db.serverDate(),
        },
      }).catch(() => null);

      await Promise.all(activeBookings.map((item) => {
        const studentId = String(item && item.studentId ? item.studentId : "").trim();
        if (!studentId) {
          return Promise.resolve(null);
        }
        return adjustStudentLessonPackage(studentId, 1).catch(() => null);
      }));

      await Promise.all(activeBookings.map((item) =>
        createNotification({
          receiverUserId: String(item.studentId || "").trim(),
          receiverOpenId: String(item.studentOpenId || "").trim(),
          senderUserId: String(slot.coachOwnerId || slot.coachId || "").trim(),
          senderOpenId: String(slot.coachOpenId || "").trim(),
          senderName: String(slot.coachName || "").trim() || "教练",
          type: "schedule_slot_cancelled",
          title: "课表取消通知",
          content: `${slot.date} ${slot.startTime}-${slot.endTime} 的课表已取消`,
          relatedId: slotId,
          relatedType: "schedule_slot",
          relatedPath: "/pages/student/schedule/list/list",
        }).catch(() => null)
      ));
    }

    return {
      success: true,
      slotId,
      cancelledBookingCount: activeBookings.length,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "cancel_schedule_slot_failed",
      errMsg: e,
    };
  }
};

const normalizeReportText = (value, maxLength) =>
  String(value || "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLength);

const maskPublisherName = (value) => {
  const raw = String(value || "").replace(/\s+/g, "").trim();
  if (!raw) {
    return "";
  }
  const chars = Array.from(raw);
  return chars[0] || "";
};

const splitPublisherNameAndTag = (value) => {
  const raw = String(value || "").trim();
  const match = raw.match(/(助理|教练|管理员)$/);
  if (!match) {
    return { name: raw, tag: "" };
  }
  const tag = String(match[1] || "");
  return {
    name: raw.slice(0, Math.max(0, raw.length - tag.length)).trim(),
    tag,
  };
};

const resolvePublisherTag = (user, event) => {
  const role = normalizeRole(user && user.role);
  const levelRaw = String(
    (event && event.publisherLevel)
    || (user && user.level)
    || ""
  ).trim();
  const levelNum = Number(levelRaw);
  if (levelRaw.includes("助理") || levelNum === 1 || levelRaw === "1") {
    return "助理";
  }
  if (role === "admin") {
    return "管理员";
  }
  return "教练";
};

const formatPublisherDisplayName = (name, fallbackTag) => {
  const parsed = splitPublisherNameAndTag(name);
  const roleTag = parsed.tag || String(fallbackTag || "教练").trim() || "教练";
  const baseName = parsed.name || String(name || "").trim();
  if (!baseName) {
    return roleTag;
  }
  const masked = maskPublisherName(baseName);
  return masked ? `${masked}${roleTag}` : roleTag;
};

const buildPublisherNameInfo = (user, event) => {
  const rawName = String(
    (event && event.publisherName)
    || (user && user.name)
    || (user && user.nickName)
    || ""
  ).trim();
  const roleTag = resolvePublisherTag(user, event);
  const displayName = formatPublisherDisplayName(rawName, roleTag);
  return {
    roleTag,
    displayName: displayName || roleTag || "教练",
  };
};

const buildReportPreview = (content) => {
  const text = String(content || "").replace(/\s+/g, " ").trim();
  if (!text) {
    return "";
  }
  return text.length > 80 ? `${text.slice(0, 80)}...` : text;
};

const getDateTimestamp = (value) => {
  const dateObj = normalizeDateLike(value);
  return dateObj ? dateObj.getTime() : 0;
};

const normalizeStudentFlowerList = (value) => {
  const list = Array.isArray(value) ? value : [];
  return list
    .map((item) => {
      const safe = item && typeof item === "object" ? item : {};
      const studentId = String(safe.studentId || "").trim();
      if (!studentId) {
        return null;
      }
      return {
        studentId,
        studentName: String(safe.studentName || "瀛﹀憳").trim() || "瀛﹀憳",
        flowerCount: normalizeFlowerCount(safe.flowerCount),
      };
    })
    .filter(Boolean);
};

const resolveViewerFlowerCount = (flowerList, viewerStudentId) => {
  const studentId = String(viewerStudentId || "").trim();
  if (!studentId) {
    return 0;
  }
  const matched = flowerList.find((item) => item.studentId === studentId);
  return matched ? normalizeFlowerCount(matched.flowerCount) : 0;
};

const mapTrainingReport = (item, options) => {
  const safeOptions = options && typeof options === "object" ? options : {};
  const includeContent = !!safeOptions.includeContent;
  const includeFlowerList = !!safeOptions.includeFlowerList;
  const viewerStudentId = String(safeOptions.viewerStudentId || "").trim();

  const safe = item && typeof item === "object" ? item : {};
  const coachRoleTag = String(safe.coachRoleTag || "").trim();
  const coachName = formatPublisherDisplayName(
    String(safe.coachName || "").trim(),
    coachRoleTag || "鏁欑粌"
  );

  const studentFlowerList = normalizeStudentFlowerList(safe.studentFlowerList);
  const totalFlowerCount = hasOwn(safe, "totalFlowerCount")
    ? Math.max(0, Math.round(resolveNumber(safe.totalFlowerCount) * 10) / 10)
    : sumFlowerCount(studentFlowerList);

  return {
    id: safe._id || "",
    title: safe.title || "训练总反馈",
    content: includeContent ? String(safe.content || "") : "",
    contentPreview: buildReportPreview(safe.content),
    coachId: String(safe.coachId || "").trim(),
    coachName: coachName || "鏁欑粌",
    coachRoleTag,
    studentCount: resolveNumber(safe.studentCount),
    totalFlowerCount,
    studentFlowerCount: resolveViewerFlowerCount(studentFlowerList, viewerStudentId),
    studentFlowerList: includeFlowerList ? studentFlowerList : [],
    status: String(safe.status || "published"),
    createdAt: safe.createdAt || safe.updatedAt || null,
    updatedAt: safe.updatedAt || safe.createdAt || null,
  };
};

const queryTrainingReports = async (where) => {
  const query = db.collection(TRAINING_REPORT_COLLECTION).where(where).limit(TRAINING_REPORT_FETCH_LIMIT);

  try {
    const orderedRes = await query.orderBy("createdAt", "desc").get();
    return orderedRes && orderedRes.data ? orderedRes.data : [];
  } catch (e) {
    const res = await query.get().catch(() => ({ data: [] }));
    const list = res && res.data ? res.data : [];
    return list.sort(
      (a, b) => getDateTimestamp(b.createdAt || b.updatedAt) - getDateTimestamp(a.createdAt || a.updatedAt)
    );
  }
};

const publishTrainingReport = async (event) => {
  try {
    const { user, openid } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied" };
    }

    const coachId = String(user._id || "").trim();
    const legacyCoachId = String(event && event.coachId ? event.coachId : "").trim();
    const coachOpenId = String(openid || user.openid || "").trim();
    const publisherInfo = buildPublisherNameInfo(user, event);
    const coachName = publisherInfo.displayName;
    const coachRoleTag = publisherInfo.roleTag;
    const title = normalizeReportText(event && event.title, 40) || "训练总反馈";
    const content = normalizeReportText(event && event.content, 3000);

    if (!content || content.length < 2) {
      return { success: false, message: "report_content_required" };
    }

    const primaryStudentRes = await db.collection(USER_COLLECTION).where({
      coachId,
    }).limit(500).get().catch(() => ({ data: [] }));
    let students = (primaryStudentRes && primaryStudentRes.data ? primaryStudentRes.data : [])
      .filter((item) => {
        const roleText = normalizeRole(item && item.role);
        return roleText !== "coach" && roleText !== "admin";
      });
    let effectiveCoachId = coachId;

    // 閸忕厧顔愰崢鍡楀蕉閺佺増宓侀敍姘冲鐎涳妇鏁撶紒鎴濈暰閸︺劍妫?coachId閿涘牊婀伴崷鎵处鐎涙ê鈧》绱氭稉濠忕礉閼奉亜濮╅崶鐐衡偓鈧拠璇插絿
    if (!students.length && legacyCoachId && legacyCoachId !== coachId) {
      const legacyStudentRes = await db.collection(USER_COLLECTION).where({
        coachId: legacyCoachId,
      }).limit(500).get().catch(() => ({ data: [] }));
      const legacyStudents = (legacyStudentRes && legacyStudentRes.data ? legacyStudentRes.data : [])
        .filter((item) => {
          const roleText = normalizeRole(item && item.role);
          return roleText !== "coach" && roleText !== "admin";
        });
      if (legacyStudents.length) {
        students = legacyStudents;
        effectiveCoachId = legacyCoachId;
      }
    }

    const rawStudentFlowers = Array.isArray(event && event.studentFlowers) ? event.studentFlowers : [];
    const inputFlowerMap = {};
    rawStudentFlowers.forEach((item) => {
      const safe = item && typeof item === "object" ? item : {};
      const studentId = String(safe.studentId || "").trim();
      if (!studentId) {
        return;
      }
      inputFlowerMap[studentId] = normalizeFlowerCount(safe.flowerCount);
    });

    const studentFlowerList = students
      .map((student) => {
        const studentId = String(student && student._id ? student._id : "").trim();
        if (!studentId) {
          return null;
        }
        return {
          studentId,
          studentName: String((student && (student.name || student.nickName)) || "瀛﹀憳").trim() || "瀛﹀憳",
          flowerCount: normalizeFlowerCount(inputFlowerMap[studentId]),
        };
      })
      .filter(Boolean);
    const totalFlowerCount = sumFlowerCount(studentFlowerList);

    const addRes = await db.collection(TRAINING_REPORT_COLLECTION).add({
      data: {
        title,
        content,
        coachId: effectiveCoachId,
        coachOwnerId: coachId,
        coachOpenId,
        coachName,
        coachRoleTag,
        receiverScope: "coach_students",
        status: "published",
        studentCount: students.length,
        totalFlowerCount,
        studentFlowerList,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
      },
    });
    const reportId = addRes && addRes._id ? addRes._id : "";
    if (!reportId) {
      return { success: false, message: "report_create_failed" };
    }

    const notifyTitle = "璁粌鎶ュ憡";
    const notifyContentBase = `${coachName}鍙戝竷浜嗚缁冩€诲弽棣堬細${title}`;
    const notifyPath = `/pages/student/report/detail/detail?id=${reportId}`;
    const notifyTasks = students
      .filter((student) => student && (student._id || student.openid))
      .map((student) => {
        const studentId = String(student._id || "").trim();
        const flowerInfo = studentFlowerList.find((item) => item.studentId === studentId);
        const flowerCount = normalizeFlowerCount(flowerInfo && flowerInfo.flowerCount);
        const notifyContent = flowerCount > 0
          ? `${notifyContentBase}，获得${flowerCount}朵小红花`
          : notifyContentBase;
        return createNotification({
          receiverUserId: String(student._id || "").trim(),
          receiverOpenId: String(student.openid || "").trim(),
          senderUserId: coachId,
          senderOpenId: coachOpenId,
          senderName: coachName,
          type: "training_report",
          title: notifyTitle,
          content: notifyContent,
          relatedId: reportId,
          relatedType: "training_report",
          relatedPath: notifyPath,
          extra: {
            coachId: effectiveCoachId,
            coachOwnerId: coachId,
            coachName,
            coachRoleTag,
            flowerCount,
          },
        }).catch(() => null);
      });

    if (notifyTasks.length) {
      await Promise.allSettled(notifyTasks);
    }

    return {
      success: true,
      reportId,
      studentCount: students.length,
      totalFlowerCount,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "publish_training_report_failed",
      errMsg: e,
    };
  }
};

const listCoachReportStudents = async (event) => {
  try {
    const { user } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", students: [], effectiveCoachId: "" };
    }

    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied", students: [], effectiveCoachId: "" };
    }

    const coachOwnerId = String(user._id || "").trim();
    const idSet = new Set();
    const eventCoachId = String(event && event.coachId ? event.coachId : "").trim();
    const eventCoachIds = normalizeIdList(event && event.coachIds);
    eventCoachIds.forEach((id) => {
      if (id) {
        idSet.add(id);
      }
    });
    if (role === "admin") {
      const adminTargetCoachId = eventCoachId || coachOwnerId;
      if (adminTargetCoachId) {
        idSet.add(adminTargetCoachId);
      }
    } else {
      if (coachOwnerId) {
        idSet.add(coachOwnerId);
      }
      if (eventCoachId) {
        idSet.add(eventCoachId);
      }

      const phone = normalizePhone((event && event.phone) || user.phone || "");
      if (isValidPhone(phone)) {
        const _ = db.command;
        const coachAliasRes = await db.collection(USER_COLLECTION).where({
          phone,
          role: _.in(["coach", "admin"]),
        }).limit(20).get().catch(() => ({ data: [] }));
        const aliasList = coachAliasRes && Array.isArray(coachAliasRes.data) ? coachAliasRes.data : [];
        aliasList.forEach((item) => {
          const id = String(item && item._id ? item._id : "").trim();
          if (id) {
            idSet.add(id);
          }
        });
      }
    }

    const coachIds = Array.from(idSet).filter(Boolean);
    if (!coachIds.length) {
      return {
        success: true,
        students: [],
        effectiveCoachId: coachOwnerId,
      };
    }

    const studentGroupRes = await Promise.all(
      coachIds.map((coachId) => db.collection(USER_COLLECTION).where({ coachId }).limit(500).get().catch(() => ({ data: [] })))
    );
    const rawStudents = [];
    studentGroupRes.forEach((res) => {
      const list = res && Array.isArray(res.data) ? res.data : [];
      list.forEach((item) => {
        const roleText = normalizeRole(item && item.role);
        if (roleText === "coach" || roleText === "admin") {
          return;
        }
        rawStudents.push(item);
      });
    });

    const dedupMap = {};
    const students = [];
    rawStudents.forEach((item) => {
      const id = String((item && (item._id || item.id || item.openid)) || "").trim();
      if (!id || dedupMap[id]) {
        return;
      }
      dedupMap[id] = true;
      students.push({
        id,
        coachId: String(item && item.coachId ? item.coachId : "").trim(),
        name: String((item && (item.name || item.nickName)) || "学员").trim() || "学员",
      });
    });

    const countMap = {};
    coachIds.forEach((id) => {
      countMap[id] = 0;
    });
    students.forEach((item) => {
      const id = String(item && item.coachId ? item.coachId : "").trim();
      if (!id) {
        return;
      }
      countMap[id] = Number(countMap[id] || 0) + 1;
    });
    let effectiveCoachId = coachIds[0] || coachOwnerId;
    let maxCount = Number(countMap[effectiveCoachId] || 0);
    coachIds.forEach((id) => {
      const count = Number(countMap[id] || 0);
      if (count > maxCount) {
        maxCount = count;
        effectiveCoachId = id;
      }
    });

    return {
      success: true,
      students,
      effectiveCoachId: effectiveCoachId || coachOwnerId,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_coach_report_students_failed",
      students: [],
      effectiveCoachId: "",
      errMsg: e,
    };
  }
};

const listCoachTrainingReports = async (event) => {
  try {
    const { user } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", reports: [] };
    }

    const role = normalizeRole(user.role);
    if (role !== "coach" && role !== "admin") {
      return { success: false, message: "permission_denied", reports: [] };
    }

    const coachId = role === "admin"
      ? String(event && event.coachId ? event.coachId : user._id).trim()
      : String(user._id).trim();
    const coachOpenId = String(user.openid || "").trim();
    if (!coachId && !coachOpenId) {
      return { success: true, reports: [] };
    }

    const _ = db.command;
    const whereList = [];
    if (coachId) {
      whereList.push({ coachId });
      whereList.push({ coachOwnerId: coachId });
    }
    if (coachOpenId) {
      whereList.push({ coachOpenId });
    }
    const where = whereList.length > 1 ? _.or(whereList) : (whereList[0] || {});
    const list = await queryTrainingReports(where);
    return {
      success: true,
      reports: list.map((item) => mapTrainingReport(item, {
        includeContent: false,
        includeFlowerList: false,
      })),
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_coach_training_reports_failed",
      reports: [],
      errMsg: e,
    };
  }
};

const listStudentTrainingReports = async (event) => {
  try {
    const { user } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", reports: [] };
    }

    const role = normalizeRole(user.role);
    let coachId = "";
    if (role === "coach" || role === "admin") {
      coachId = String(event && event.coachId ? event.coachId : user._id).trim();
    } else {
      coachId = String(user.coachId || "").trim();
    }

    if (!coachId) {
      return { success: true, reports: [] };
    }

    const list = await queryTrainingReports({
      coachId,
      status: "published",
    });
    const userId = String(user._id || "").trim();
    return {
      success: true,
      reports: list.map((item) => mapTrainingReport(item, {
        includeContent: false,
        includeFlowerList: false,
        viewerStudentId: userId,
      })),
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "list_student_training_reports_failed",
      reports: [],
      errMsg: e,
    };
  }
};

const getTrainingReportDetail = async (event) => {
  try {
    const reportId = String(event && event.reportId ? event.reportId : "").trim();
    if (!reportId) {
      return { success: false, message: "report_id_required" };
    }

    const { user } = await resolveCurrentUser(event);
    if (!user || !user._id) {
      return { success: false, message: "user_not_found" };
    }

    const docRes = await db.collection(TRAINING_REPORT_COLLECTION).doc(reportId).get().catch(() => null);
    const report = docRes && docRes.data ? docRes.data : null;
    if (!report) {
      return { success: false, message: "report_not_found" };
    }

    const role = normalizeRole(user.role);
    const reportCoachId = String(report.coachId || "").trim();
    const reportCoachOwnerId = String(report.coachOwnerId || "").trim();
    const reportCoachOpenId = String(report.coachOpenId || "").trim();
    const userId = String(user._id || "").trim();
    const userCoachId = String(user.coachId || "").trim();
    const userOpenId = String(user.openid || "").trim();

    const canRead = role === "admin"
      || (role === "coach" && (
        (userId && reportCoachId && userId === reportCoachId)
        || (userId && reportCoachOwnerId && userId === reportCoachOwnerId)
        || (userOpenId && reportCoachOpenId && userOpenId === reportCoachOpenId)
      ))
      || ((role === "student" || role === "user") && (
        (userCoachId && reportCoachId && userCoachId === reportCoachId)
        || (userCoachId && reportCoachOwnerId && userCoachId === reportCoachOwnerId)
      ));

    if (!canRead) {
      return { success: false, message: "permission_denied" };
    }

    const options = {
      includeContent: true,
      includeFlowerList: role === "coach" || role === "admin",
      viewerStudentId: role === "student" || role === "user" ? userId : "",
    };

    return {
      success: true,
      report: mapTrainingReport(report, options),
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "get_training_report_detail_failed",
      errMsg: e,
    };
  }
};

const getStudentFlowerSummary = async () => {
  try {
    const { user } = await resolveCurrentUser({});
    if (!user || !user._id) {
      return { success: false, message: "user_not_found", totalFlowerCount: 0 };
    }

    const role = normalizeRole(user.role);
    if (role !== "student" && role !== "user") {
      return { success: false, message: "permission_denied", totalFlowerCount: 0 };
    }

    const coachId = String(user.coachId || "").trim();
    const userId = String(user._id || "").trim();
    if (!coachId || !userId) {
      return { success: true, totalFlowerCount: 0 };
    }

    const list = await queryTrainingReports({
      coachId,
      status: "published",
    });
    const totalFlowerCount = Math.round(list.reduce((sum, item) => {
      const mapped = mapTrainingReport(item, {
        includeContent: false,
        includeFlowerList: false,
        viewerStudentId: userId,
      });
      return sum + normalizeFlowerCount(mapped.studentFlowerCount);
    }, 0) * 10) / 10;

    return {
      success: true,
      totalFlowerCount,
    };
  } catch (e) {
    return {
      success: false,
      message: e && e.message ? e.message : "get_student_flower_summary_failed",
      totalFlowerCount: 0,
      errMsg: e,
    };
  }
};

exports.main = async (event) => {
  switch (event.type) {
    case "getOpenId":
      return await getOpenId();
    case "getMiniProgramCode":
      return await getMiniProgramCode();
    case "createCollection":
      return await createCollection();
    case "selectRecord":
      return await selectRecord();
    case "updateRecord":
      return await updateRecord(event);
    case "insertRecord":
      return await insertRecord(event);
    case "deleteRecord":
      return await deleteRecord(event);
    case "createCommunityPost":
      return await createCommunityPost(event);
    case "addCommunityComment":
      return await addCommunityComment(event);
    case "moderateCommunityPost":
      return await moderateCommunityPost(event);
    case "viewCommunityPost":
      return await viewCommunityPost(event);
    case "toggleCommunityLike":
      return await toggleCommunityLike(event);
    case "listNotifications":
      return await listNotifications(event);
    case "markNotificationRead":
      return await markNotificationRead(event);
    case "markAllNotificationsRead":
      return await markAllNotificationsRead(event);
    case "getNotificationUnreadCount":
      return await getNotificationUnreadCount(event);
    case "bindUserPhone":
      return await bindUserPhone(event);
    case "assignStudentToCoach":
      return await assignStudentToCoach(event);
    case "setStudentLessonQuota":
      return await setStudentLessonQuota(event);
    case "publishTrainingReport":
      return await publishTrainingReport(event);
    case "listCoachReportStudents":
      return await listCoachReportStudents(event);
    case "listCoachTrainingReports":
      return await listCoachTrainingReports(event);
    case "listStudentTrainingReports":
      return await listStudentTrainingReports(event);
    case "getTrainingReportDetail":
      return await getTrainingReportDetail(event);
    case "getStudentFlowerSummary":
      return await getStudentFlowerSummary(event);
    case "createScheduleSlot":
      return await createScheduleSlot(event);
    case "createWeeklyScheduleSlots":
      return await createWeeklyScheduleSlots(event);
    case "listCoachScheduleSlots":
      return await listCoachScheduleSlots(event);
    case "listStudentBookableSlots":
      return await listStudentBookableSlots(event);
    case "bookScheduleSlot":
      return await bookScheduleSlot(event);
    case "listMyScheduleBookings":
      return await listMyScheduleBookings(event);
    case "cancelScheduleBooking":
      return await cancelScheduleBooking(event);
    case "cancelScheduleSlot":
      return await cancelScheduleSlot(event);
    default:
      return {
        success: false,
        message: "unsupported_type",
      };
  }
};





