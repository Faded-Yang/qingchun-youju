Component({
  options: { addGlobalClass: true, multipleSlots: true },

  properties: {
    title: { type: String, value: '' },
    sub: { type: String, value: '' },
    // true → --t-large-title(34sp/700)，false → --t-title-1(30sp/400)
    big: { type: Boolean, value: false },
    extClass: { type: String, value: '' }
  }
})
