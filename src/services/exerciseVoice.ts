import type { ExerciseItem } from '../types'
import { timerStage } from '../store/exerciseSession.ts'

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return (minutes ? minutes + '分钟' : '') + (seconds % 60 ? seconds % 60 + '秒' : '')
}

function introduction(ex: ExerciseItem) {
  const name = ex.name.replace(/\s*\d+\s*分钟$/, '').replace(/×(\d+)/, '$1次')
  return name + '，共' + duration(ex.durationMin * 60) + '。'
}

export function voiceLine(ex: ExerciseItem, remaining: number,
  cue: 'start' | 'resume' | 'change' | 'count' | 'finish', next?: ExerciseItem) {
  if (cue === 'finish') {
    return '这一项结束了。' + (next ? '下一项，' + introduction(next) : '辛苦了。') + '完成后，记得确认。'
  }
  const stage = timerStage(ex.steps, remaining)
  if (!stage) return ''
  if (stage.left <= 3) return ['', '一', '二', '三'][stage.left]
  const time = duration(stage.left)
  if (cue === 'resume') return '继续，还剩' + time + '。'
  const lead = cue === 'start'
    ? introduction(ex) + (ex.steps.length > 1 ? '先做' + time + '。' : '')
    : '接下来，' + time + '。'
  return lead + stage.instruction.replace(/\s+/g, '')
}

// Some browsers populate this list asynchronously. Warm it up on mount,
// then check again on the user's start gesture. Never select a network voice.
export function coachVoices(): SpeechSynthesisVoice[] {
  try {
    const voices = speechSynthesis.getVoices().filter(v =>
      v.localService && /^(zh|cmn)([-_](Hans|Hant))?([-_](CN|SG|TW))?$/i.test(v.lang))
    const rank = (v: SpeechSynthesisVoice) => {
      if (!/CN$|Hans$/i.test(v.lang)) return 5
      if (/Tingting|婷婷/i.test(v.name)) return 0
      if (v.default) return 1
      if (/Flo/i.test(v.name)) return 2
      if (/Reed/i.test(v.name)) return 3
      return 4
    }
    const sorted = voices.sort((a, b) => rank(a) - rank(b))
    return sorted.filter((v, i) => sorted.findIndex(other => other.name === v.name) === i).slice(0, 3)
  } catch {
    return []
  }
}

export class ExerciseVoice {
  private active: SpeechSynthesisUtterance | null = null
  private watchdog?: ReturnType<typeof setTimeout>
  private pending?: ReturnType<typeof setTimeout>
  private cancelledAt = 0

  say(text: string, unavailable: () => void, name?: string, ended?: () => void) {
    this.stop()
    // Chromium can cancel the next utterance too if speak() follows cancel()
    // in the same turn (e.g. starting a timer while previewing a voice).
    const delay = this.cancelledAt + 120 - Date.now()
    if (delay > 0) {
      this.pending = setTimeout(() => this.speak(text, unavailable, name, ended), Math.min(delay, 120))
    } else {
      this.speak(text, unavailable, name, ended)
    }
  }

  private speak(text: string, unavailable: () => void, name?: string, ended?: () => void) {
    const choices = coachVoices()
    const voice = choices.find(v => v.name === name) ?? choices[0]
    if (!voice || !text) return unavailable()
    try {
      const line = new SpeechSynthesisUtterance(text)
      this.active = line
      line.voice = voice
      line.lang = voice.lang
      const counting = text.length === 1
      line.rate = counting ? 1.12 : 1
      line.onstart = () => {
        if (this.active === line) clearTimeout(this.watchdog)
      }
      line.onend = () => {
        if (this.active !== line) return
        clearTimeout(this.watchdog)
        this.active = null
        ended?.()
      }
      const fail = () => {
        if (this.active !== line) return
        this.stop()
        unavailable()
      }
      line.onerror = fail
      this.watchdog = setTimeout(fail, counting ? 800 : 2500)
      speechSynthesis.speak(line)
    } catch {
      this.stop()
      unavailable()
    }
  }

  stop() {
    clearTimeout(this.pending)
    if (!this.active) return
    // cancel() can itself dispatch an error, including after a new cue starts.
    this.active = null
    this.cancelledAt = Date.now()
    clearTimeout(this.watchdog)
    try { speechSynthesis.cancel() } catch { /* Speech engine no longer available. */ }
  }
}
