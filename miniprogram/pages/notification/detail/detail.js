Page({
  data: {
    title: "",
    content: "",
    timeText: "",
  },

  safeDecode(text) {
    try {
      return decodeURIComponent(String(text || ""));
    } catch (e) {
      return String(text || "");
    }
  },

  onLoad(options) {
    const safeOptions = options && typeof options === "object" ? options : {};
    const title = this.safeDecode(safeOptions.title) || "消息详情";
    const content = this.safeDecode(safeOptions.content);
    const timeText = this.safeDecode(safeOptions.timeText);

    this.setData({
      title,
      content,
      timeText,
    });
  },
});

