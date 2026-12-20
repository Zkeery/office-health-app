const sounds = {
  start: [660],
  count: [520],
  change: [660, 880],
  finish: [523, 659, 784],
}

// Only schedule the current cue. Pause, mute or leaving the page closes the
// context, cancelling even the remaining notes in a multi-note chime.
export class ExerciseBell {
  private context: AudioContext | null = null

  start(unavailable: () => void, cue: keyof typeof sounds = 'start') {
    this.stop()
    try {
      const audio = new AudioContext()
      this.context = audio
      const ready = () => {
        if (this.context === audio && !this.play(cue)) unavailable()
      }
      if (audio.state === 'running') ready()
      else audio.resume().then(ready, () => {
        if (this.context === audio) { this.stop(); unavailable() }
      })
    } catch {
      this.stop()
      unavailable()
    }
  }

  play(cue: keyof typeof sounds) {
    const audio = this.context
    if (!audio || audio.state !== 'running') return false
    try {
      const now = audio.currentTime
      const duration = cue === 'count' ? 0.11 : 0.32
      sounds[cue].forEach((frequency, index) => {
        const tone = audio.createOscillator()
        const gain = audio.createGain()
        const time = now + index * 0.18
        tone.frequency.value = frequency
        gain.gain.setValueAtTime(0, time)
        gain.gain.linearRampToValueAtTime(cue === 'count' ? 0.08 : 0.14, time + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
        tone.connect(gain)
        gain.connect(audio.destination)
        tone.onended = () => {
          tone.disconnect()
          gain.disconnect()
          if (cue === 'finish' && index === sounds.finish.length - 1 && this.context === audio) this.stop()
        }
        tone.start(time)
        tone.stop(time + duration)
      })
      return true
    } catch {
      this.stop()
      return false
    }
  }

  stop() {
    const audio = this.context
    this.context = null
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
  }
}
