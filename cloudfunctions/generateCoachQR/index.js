const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  try {
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: "coach",
      page: "pages/login/login",
      width: 430,
      autoColor: true,
      isHyaline: false,
      checkPath: false,
    });

    if (!result || !result.buffer) {
      return { success: false, message: "生成失败：未获取到图片数据" };
    }

    const base64 = result.buffer.toString("base64");
    return {
      success: true,
      qrBase64: base64,
      mimeType: result.contentType || "image/png",
    };
  } catch (error) {
    return {
      success: false,
      message: error.message || "生成小程序码失败",
    };
  }
};
