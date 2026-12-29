'use strict'

// A member can follow one family while choosing a fixed theme in another.
const Appearance = (() => {
  const {names, create} = window.ThemePrefs
  const entries = Object.entries(names)
  let storage = null
  try { storage = window.localStorage } catch { /* Private browsing */ }
  const saved = create(storage)
  const key = family => family.sampleId || family.sessionId
  const read = family => saved.read(key(family), family.account||'visitor')
  const valid = value => Object.hasOwn(names, value)
  const palette = document.querySelector('.palette')
  const picker = document.querySelector('#themePicker')
  const overview = document.querySelector('#overview')
  let family, draft, preview = null

  function paint() {
    const prefs = read(family)
    const theme = draft ? draft.value ?? prefs.family : preview ?? prefs.effective
    document.documentElement.dataset.theme = theme
    if (!picker) return
    picker.value = theme
    picker.disabled = Boolean(draft)
    for (const button of palette.querySelectorAll('[data-theme-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme))
      button.disabled = Boolean(draft)
    }
    document.querySelector('#endPreview').hidden = !preview
    document.querySelector('#showOverview').disabled = Boolean(draft)
  }

  // The comparison page is a sandbox. URL changes never write member settings.
  function setPreviewUrl(value) {
    try {
      const url = new URL(location.href)
      if (value) url.searchParams.set('theme', value)
      else url.searchParams.delete('theme')
      history.replaceState(null, '', url)
    } catch { /* file URLs can disallow history changes */ }
  }

  function setPreview(value) {
    if (!picker || draft) return
    preview = valid(value) ? value : null
    setPreviewUrl(preview)
    paint()
  }

  if (picker) {
    const requested = new URLSearchParams(location.search).get('theme')
    if (valid(requested)) preview = requested
    const show = document.querySelector('#showOverview')
    for (const [id, label] of entries) {
      const button = document.createElement('button')
      button.dataset.themeChoice = id
      button.append(document.createElement('i'), label)
      button.onclick = () => setPreview(id)
      show.before(button)
      picker.add(new Option(label, id))
      const pick = document.createElement('button')
      pick.dataset.preview = id
      pick.title = '切换到' + label
      pick.setAttribute('aria-label', pick.title)
      pick.onclick = () => { setPreview(id); overview.close() }
      overview.querySelector('.overviewGrid').append(pick)
    }
    picker.add(new Option('五版总览', 'overview'))
    picker.add(new Option('恢复我的设置', 'restore'))
    show.onclick = () => overview.showModal()
    document.querySelector('#closeOverview').onclick = () => overview.close()
    document.querySelector('#endPreview').onclick = () => setPreview(null)
    picker.onchange = () => {
      if (picker.value !== 'overview') return setPreview(picker.value)
      paint()
      overview.showModal()
    }
  }

  function applyFamily(next) {
    const switched = family && family !== next
    family = next
    draft = null
    if (switched && picker) setPreview(null)
    else paint()
  }

  function begin(scope = 'personal') {
    if (scope === 'family' && family.role !== '管理员') return
    draft = {scope, value:read(family)[scope]}
    paint()
  }

  function choose(id) {
    if (!draft) return false
    if (draft.scope === 'family') {
      if (family.role !== '管理员' || !valid(id)) return false
      draft.value = id
      paint()
      return true
    }
    if (id !== 'follow' && !valid(id)) return false
    const value = id === 'follow' ? null : id
    if (!saved.setPersonal(key(family), family.account||'visitor', value)) return false
    draft.value = value
    if (preview) {
      preview = null
      setPreviewUrl(null)
    }
    paint()
    return true
  }

  function commit() {
    if (!draft || draft.scope !== 'family' || family.role !== '管理员') return false
    const ok = saved.setFamily(key(family), 'owner', draft.value)
    if (!ok) return false
    draft = null
    if (picker) setPreview(null)
    else paint()
    return true
  }

  function reset() {
    saved.reset()
    draft = null
    if (picker) setPreview(null)
  }

  return {names, read, applyFamily, begin, choose, commit, reset, get draft(){return draft}}
})()
