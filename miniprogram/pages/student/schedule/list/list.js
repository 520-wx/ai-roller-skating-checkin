const BOOK_ERROR_TEXT = {
  slot_not_found: "\u8be5\u8bfe\u8868\u4e0d\u5b58\u5728",
  slot_not_open: "\u8be5\u8bfe\u8868\u5df2\u4e0d\u53ef\u7ea6",
  already_booked: "\u4f60\u5df2\u7ecf\u9884\u7ea6\u8fc7\u8fd9\u4e2a\u8bfe\u8868",
  booking_conflict: "\u4f60\u5df2\u6709\u540c\u65f6\u95f4\u6bb5\u8bfe\u8868",
  not_your_coach_slot: "\u53ea\u80fd\u9884\u7ea6\u81ea\u5df1\u6559\u7ec3\u7684\u8bfe\u8868",
  permission_denied: "\u5f53\u524d\u8d26\u53f7\u65e0\u6cd5\u9884\u7ea6",
  lesson_quota_not_set: "\u8bfe\u65f6\u672a\u8bbe\u7f6e\uff0c\u8bf7\u8054\u7cfb\u6559\u7ec3",
  no_remaining_lessons: "\u5269\u4f59\u8bfe\u65f6\u4e0d\u8db3",
};

const LOAD_ERROR_TEXT = {
  permission_denied: "\u8d26\u53f7\u65e0\u6743\u67e5\u770b\u8bfe\u8868",
};
const DEFAULT_SCHEDULE_TITLE = "\u8f6e\u6ed1\u8bad\u7ec3\u8bfe\u7a0b";

Page({
  data: {
    loading: false,
    loadError: "",
    bookingSlotId: "",
    cancelBookingId: "",
    slots: [],
    bookings: [],
    lessonPackage: {
      enabled: false,
      totalLessons: 0,
      remainingLessons: 0,
      usedLessons: 0,
    },
  },

  onLoad() {
    this.loadAll();
  },

  onShow() {
    this.loadAll();
  },

  initCloud() {
    if (!wx.cloud) {
      return false;
    }
    wx.cloud.init({
      env: getApp().globalData.env,
      traceUser: true,
    });
    return true;
  },

  getLocalCoachId() {
    const userInfo = wx.getStorageSync("userInfo") || {};
    return String(userInfo.coachId || "").trim();
  },

  getLocalUserId() {
    const userInfo = wx.getStorageSync("userInfo") || {};
    return String(userInfo.id || userInfo._id || "").trim();
  },

  loadAll() {
    if (!this.initCloud()) {
      this.setData({
        slots: [],
        bookings: [],
        loadError: "\u5f53\u524d\u4e0d\u652f\u6301\u4e91\u5f00\u53d1",
      });
      return Promise.resolve();
    }

    this.setData({
      loading: true,
      loadError: "",
    });

    return Promise.all([this.loadBookableSlots(), this.loadMyBookings()])
      .catch((error) => {
        const msg = String((error && error.message) || "");
        this.setData({
          loadError: LOAD_ERROR_TEXT[msg] || "\u52a0\u8f7d\u8bfe\u8868\u6570\u636e\u5931\u8d25",
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  loadBookableSlots() {
    return wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "listStudentBookableSlots",
          userId: this.getLocalUserId(),
          coachId: this.getLocalCoachId(),
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(String(result.message || "list_student_bookable_slots_failed"));
        }
        const slots = Array.isArray(result.slots) ? result.slots : [];
        this.setData({
          slots: slots.map((item) => this.mapSlot(item)),
          lessonPackage: this.mapLessonPackage(result.lessonPackage),
        });
      });
  },

  loadMyBookings() {
    return wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "listMyScheduleBookings",
          userId: this.getLocalUserId(),
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(String(result.message || "list_my_schedule_bookings_failed"));
        }
        const bookings = Array.isArray(result.bookings) ? result.bookings : [];
        this.setData({
          bookings: bookings.map((item) => this.mapBooking(item)),
        });
      });
  },

  mapSlot(item) {
    const safe = item || {};
    const canBook = !!safe.canBook;
    const status = String(safe.status || "").toLowerCase();
    let bookBtnText = "\u7acb\u5373\u9884\u7ea6";
    if (safe.isBookedByMe) {
      bookBtnText = "\u5df2\u9884\u7ea6";
    } else if (status === "closed") {
      bookBtnText = "\u5df2\u7ed3\u675f";
    } else if (status === "cancelled") {
      bookBtnText = "\u5df2\u53d6\u6d88";
    } else if (!canBook) {
      bookBtnText = "\u4e0d\u53ef\u9884\u7ea6";
    }

    return {
      id: String(safe.id || safe._id || ""),
      title: DEFAULT_SCHEDULE_TITLE,
      coachName: String(safe.coachName || "\u6559\u7ec3"),
      date: String(safe.date || ""),
      startTime: String(safe.startTime || ""),
      endTime: String(safe.endTime || ""),
      notes: String(safe.notes || ""),
      bookedCount: Number(safe.bookedCount || 0),
      canBook,
      bookBtnText,
    };
  },

  mapBooking(item) {
    const safe = item || {};
    return {
      id: String(safe.id || safe._id || ""),
      title: DEFAULT_SCHEDULE_TITLE,
      coachName: String(safe.coachName || "\u6559\u7ec3"),
      date: String(safe.date || ""),
      startTime: String(safe.startTime || ""),
      endTime: String(safe.endTime || ""),
    };
  },

  mapLessonPackage(input) {
    const safe = input && typeof input === "object" ? input : {};
    const enabled = !!safe.enabled;
    return {
      enabled,
      totalLessons: Math.max(0, Number(safe.totalLessons || 0)),
      remainingLessons: Math.max(0, Number(safe.remainingLessons || 0)),
      usedLessons: Math.max(0, Number(safe.usedLessons || 0)),
    };
  },

  onBookSlot(e) {
    const slotId = String(e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.id : "").trim();
    if (!slotId || this.data.bookingSlotId) {
      return;
    }

    this.setData({ bookingSlotId: slotId });
    wx.cloud
      .callFunction({
        name: "quickstartFunctions",
        data: {
          type: "bookScheduleSlot",
          userId: this.getLocalUserId(),
          slotId,
        },
      })
      .then((res) => {
        const result = res && res.result ? res.result : {};
        if (!result.success) {
          throw new Error(String(result.message || "book_schedule_slot_failed"));
        }
        wx.showToast({ title: "\u9884\u7ea6\u6210\u529f", icon: "success" });
        this.loadAll();
      })
      .catch((error) => {
        const msg = String((error && error.message) || "");
        wx.showToast({
          title: BOOK_ERROR_TEXT[msg] || "\u9884\u7ea6\u5931\u8d25",
          icon: "none",
        });
      })
      .finally(() => {
        this.setData({ bookingSlotId: "" });
      });
  },

  onCancelBooking(e) {
    const bookingId = String(e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.id : "").trim();
    if (!bookingId || this.data.cancelBookingId) {
      return;
    }

    wx.showModal({
      title: "\u786e\u8ba4\u53d6\u6d88",
      content: "\u786e\u5b9a\u53d6\u6d88\u8fd9\u6761\u9884\u7ea6\u5417\uff1f",
      success: (modalRes) => {
        if (!modalRes.confirm) {
          return;
        }
        this.setData({ cancelBookingId: bookingId });
        wx.cloud
          .callFunction({
            name: "quickstartFunctions",
            data: {
              type: "cancelScheduleBooking",
              userId: this.getLocalUserId(),
              bookingId,
            },
          })
          .then((res) => {
            const result = res && res.result ? res.result : {};
            if (!result.success) {
              throw new Error(String(result.message || "cancel_schedule_booking_failed"));
            }
            wx.showToast({ title: "\u5df2\u53d6\u6d88", icon: "success" });
            this.loadAll();
          })
          .catch(() => {
            wx.showToast({ title: "\u53d6\u6d88\u5931\u8d25", icon: "none" });
          })
          .finally(() => {
            this.setData({ cancelBookingId: "" });
          });
      },
    });
  },
});
