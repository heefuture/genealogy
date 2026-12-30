const { AvatarSlot } = require('../../core/photo-avatars')
const { photoImage } = require('../../core/photos')

Component({
  properties: { reference: Object },
  data: { src: '' },
  observers: {
    reference(ref) { this.slot?.bind(ref) }
  },
  lifetimes: {
    attached() {
      this.slot = new AvatarSlot(src => {
        if (this.data.src !== src) this.setData({ src })
      }, photoImage)
      this.slot.bind(this.data.reference)
    },
    ready() {
      this.bounds = this.createIntersectionObserver({ thresholds: [0, 0.01] })
      this.bounds.relativeToViewport().observe('.clip', result => {
        this.slot?.viewport(result.intersectionRatio > 0)
      })
    },
    detached() {
      this.bounds?.disconnect()
      this.slot?.page(false)
      this.slot = null
    }
  },
  pageLifetimes: {
    show() { this.slot?.page(true) },
    hide() { this.slot?.page(false) }
  }
})
