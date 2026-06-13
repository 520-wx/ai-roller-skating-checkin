Component({
  properties: {
    course: {
      type: Object,
      value: null
    }
  },

  methods: {
    handleEnroll() {
      wx.showModal({
        title: '购买咨询',
        content: '如需要购买或咨询商品，请联系自己的教练',
        showCancel: false
      });
    }
  }
});
