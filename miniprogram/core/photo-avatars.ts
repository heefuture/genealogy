import type { Family } from './model'
import { accountId, current } from './session'

export function avatarRef(family: Family, index: number) {
  const person = family.people[index]
  return person?.avatar && person.life !== '待考'
    ? { familyId: family.id, index, photoId: person.avatar } : null
}

type Binding = ReturnType<typeof avatarRef>
type Reader = (familyId: string, index: number, photoId: string, size: 'thumb') => Promise<string>

// Independent slots keep binary data out of lists and graph redraws. Queue only
// visible slots, never the downloaded images. Hidden slots leave the queue.
export class AvatarSlot {
  private static pending = new Set<AvatarSlot>()
  private static running = 0
  private binding: Binding = null
  private revision = 0
  private visible = false
  private shown = true

  constructor(private paint: (src: string) => void, private read: Reader) {}

  bind(next: Binding) {
    const old = this.binding
    if (old?.familyId === next?.familyId && old?.index === next?.index && old?.photoId === next?.photoId) return
    this.binding = next && { ...next }
    this.refresh()
  }

  viewport(visible: boolean) {
    if (this.visible === visible) return
    this.visible = visible
    this.refresh()
  }

  page(shown: boolean) {
    if (shown === this.shown) return
    this.shown = shown
    this.refresh()
  }

  private refresh() {
    ++this.revision
    AvatarSlot.pending.delete(this)
    this.paint('')
    if (this.shown && this.visible && this.binding) {
      AvatarSlot.pending.add(this)
      AvatarSlot.drain()
    }
  }

  private static drain() {
    while (this.running < 3 && this.pending.size) {
      const slot = this.pending.values().next().value!
      this.pending.delete(slot)
      ++this.running
      void slot.load().finally(() => {
        --this.running
        this.drain()
      })
    }
  }

  private async load() {
    const rev = this.revision
    const user = accountId()
    const role = current()?.role
    const ref = this.binding
    if (!ref || !user) return
    const { familyId, index, photoId } = ref
    const matches = () => {
      const f = current()
      return rev === this.revision && user === accountId() && f?.id === familyId && f.role === role &&
        avatarRef(f, index)?.photoId === photoId
    }
    if (!matches()) return
    try {
      const src = await this.read(familyId, index, photoId, 'thumb')
      if (matches()) this.paint(src)
    } catch {
      // Revocation, expiry and transport failures all leave the monogram visible.
    }
  }
}
